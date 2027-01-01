'use strict';

// The relay that runs next to OpenClaw, driven for real: a stand-in office and
// gateway on loopback, and an `openclaw` command on PATH that takes its time.

const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const SCRIPT = path.resolve(__dirname, '..', 'scripts', 'openclaw-heartbeat.js');
const skip = process.platform === 'win32' ? 'the stand-in openclaw is a POSIX script' : false;

test('heartbeats continue while a goal runs, and a result the office missed is sent again, not redone', { skip }, async t => {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-relay-'));
  const runs = path.join(scratch, 'runs');
  const finish = path.join(scratch, 'finish');
  fs.writeFileSync(runs, '');
  // `agent` works until the test creates the finish file.
  fs.writeFileSync(path.join(scratch, 'openclaw'), [
    `#!${process.execPath}`,
    "const fs = require('node:fs');",
    "if (process.argv[2] !== 'agent') { console.log(JSON.stringify({ jobs: [] })); process.exit(0); }",
    `fs.appendFileSync(${JSON.stringify(runs)}, 'x');`,
    `setInterval(() => { if (fs.existsSync(${JSON.stringify(finish)})) { console.log(JSON.stringify({ reply: 'All done.' })); process.exit(0); } }, 50);`,
  ].join('\n'), { mode: 0o755 });

  const log = [];
  let claimed = false;
  let reports = 0;
  const office = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}');
    const answer = (status, value) => {
      res.writeHead(status, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(value));
    };
    if (req.url.endsWith('/heartbeat')) { log.push('beat'); return answer(200, { ok: true }); }
    if (req.url.endsWith('/goals/claim')) {
      if (claimed) return answer(200, { goal: null });
      claimed = true;
      log.push('claim');
      return answer(200, { goal: { id: 'goal-1', content: 'Do it.', orchestration_attempts: 1, orchestration_session_key: 'agent:oss:x' } });
    }
    if (req.method === 'PATCH') {
      reports += 1;
      log.push({ report: body });
      return reports === 1 ? answer(503, { error: 'The database is not answering.' }) : answer(200, {});
    }
    return answer(200, {});
  });
  office.listen(0, '127.0.0.1');
  await once(office, 'listening');
  const origin = `http://127.0.0.1:${office.address().port}`;

  const relay = spawn(process.execPath, [SCRIPT], {
    env: {
      ...process.env, HOME: scratch, PATH: `${scratch}:${process.env.PATH}`, TMPDIR: scratch,
      OFFICE_URL: origin, GATEWAY_URL: origin, GATEWAY_TOKEN: 'relay-test-token', HEARTBEAT_SECONDS: '5',
    },
    stdio: 'ignore',
  });
  t.after(async () => {
    const exited = once(relay, 'exit');
    fs.writeFileSync(finish, '');
    if (relay.exitCode === null) { relay.kill('SIGKILL'); await exited; }
    office.closeAllConnections();
    office.close();
    fs.rmSync(scratch, { recursive: true, force: true });
  });

  const until = async (check, ms, message) => {
    for (const deadline = Date.now() + ms; Date.now() < deadline; await new Promise(r => setTimeout(r, 50))) if (check()) return;
    assert.fail(message);
  };
  await until(() => fs.readFileSync(runs, 'utf8'), 15000, 'the goal never started');
  const beatsAtStart = log.filter(entry => entry === 'beat').length;
  await until(() => log.filter(entry => entry === 'beat').length > beatsAtStart, 10000, 'no heartbeat went out while the goal ran');

  fs.writeFileSync(finish, '');
  await until(() => reports >= 2, 10000, 'the result was not sent again');
  const sent = log.filter(entry => entry.report).map(entry => entry.report);
  assert.deepEqual(sent[1], { status: 'completed', result: 'All done.', attempt: 1 });
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(fs.readFileSync(runs, 'utf8'), 'x', 'the goal ran once');
});
