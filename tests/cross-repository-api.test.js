'use strict';

// Workflow verification through the real server, against stand-in GitHub and
// FarmBot APIs: who may submit and read, idempotent intake, evidence that
// must not verify, restart recovery, Penny's news goals, and that the
// verifier only ever reads.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { once } = require('node:events');
const { startTestServer } = require('./helpers/test-server');
const { fakeGithub, fakeFarmbot, newsBatch } = require('./helpers/fake-sources');

const DIST = path.resolve(__dirname, '../agent-office-deploy/dist');
const GATEWAY = 'verification-gateway-token';
const NEWS_TOKEN = 'verification-news-service-token-'.repeat(2);
const READER = 'farmbot-reader-token-'.repeat(3);
const PASSPHRASE = 'verification-tests';
const SHA = 'c'.repeat(40);

async function setup(t, { mode = 'shadow' } = {}) {
  const github = await fakeGithub();
  const farmbot = await fakeFarmbot(READER);
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'office-verify-'));
  let server;
  const start = async () => {
    server = await startTestServer({ serverPath: path.join(DIST, 'server.js'), cwd: DIST, buildEnv: port => {
      const env = { ...process.env, PORT: String(port), PUBLIC_APP_URL: `http://127.0.0.1:${port}`, APP_TIMEZONE: 'UTC',
        DROPS_PASSPHRASE: PASSPHRASE, GATEWAY_TOKEN: GATEWAY, NEWS_BATCH_SERVICE_TOKEN: NEWS_TOKEN,
        WORKFLOW_VERIFICATION: mode, VERIFICATION_RETRY_BASE_MS: '1000',
        GITHUB_API_URL: github.origin, GITHUB_VERIFY_TOKEN: 'github-read-token',
        FARMBOT_NEWS_API_URL: farmbot.origin, FARMBOT_NEWS_READER_TOKEN: READER };
      for (const name of ['DROPS', 'PROJECTS', 'MEMORIES', 'AGENTS', 'CALENDAR_EVENTS', 'APP_SETTINGS', 'STREAKS', 'STREAK_DAYS', 'VISITS', 'EXECUTION_RECEIPTS']) {
        env[`${name}_FILE`] = path.join(scratch, `${name}.json`);
      }
      for (const name of ['DATABASE_URL', 'DROPS_PASSPHRASE_HASH', 'NODE_ENV', 'RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME']) delete env[name];
      return env;
    } });
  };
  const stop = async () => { if (server && server.child.exitCode === null) { const exited = once(server.child, 'exit'); server.child.kill(); await exited; } };
  await start();
  t.after(async () => { await stop(); await github.close(); await farmbot.close(); fs.rmSync(scratch, { recursive: true, force: true }); });

  let cookie = '';
  const session = async () => {
    if (cookie) return cookie;
    const login = await fetch(`${server.origin}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passphrase: PASSPHRASE }) });
    cookie = login.headers.get('set-cookie').split(';')[0];
    return cookie;
  };
  const call = (method, route, body, headers = {}) => fetch(`${server.origin}${route}`, { method,
    headers: { 'Content-Type': 'application/json', ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
  const api = {
    github, farmbot,
    restart: async () => { await stop(); cookie = ''; await start(); },
    raw: call,
    relay: (method, route, body) => call(method, route, body, { 'X-Gateway-Token': GATEWAY }),
    owner: async (method, route, body) => call(method, route, body, { Cookie: await session() }),
    news: (method, route, body) => call(method, route, body, { Authorization: `Bearer ${NEWS_TOKEN}` }),
    async receipts(query = '') { return (await (await api.owner('GET', `/api/verification${query}`)).json()); },
    async settled(id, { timeoutMs = 10000, accept = s => s !== 'pending' } = {}) {
      const deadline = Date.now() + timeoutMs;
      let receipt;
      while (Date.now() < deadline) {
        receipt = await (await api.owner('GET', `/api/verification/receipts/${id}`)).json();
        if (accept(receipt.verification_status, receipt)) return receipt;
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      assert.fail(`receipt ${id} stayed ${receipt && receipt.verification_status}: ${receipt && receipt.verification_reason}`);
    },
  };
  return api;
}

const prReceipt = overrides => ({ schema_version: 1, idempotency_key: 'codex-market-12', workflow: 'github-pull-request',
  repository: 'classical91/market-dashboard', agent: 'codex', evidence: { pull_request: 12, commit_sha: SHA }, ...overrides });

test('only the relay submits receipts; only the signed-in owner reads and re-checks them', async t => {
  const api = await setup(t);
  assert.equal((await api.raw('POST', '/api/verification/receipts', prReceipt())).status, 401);
  assert.equal((await api.raw('POST', '/api/verification/receipts', prReceipt(), { 'X-Gateway-Token': 'wrong' })).status, 401);
  assert.equal((await api.owner('POST', '/api/verification/receipts', prReceipt())).status, 401, 'a browser session cannot submit evidence');
  assert.equal((await api.raw('GET', '/api/verification')).status, 401);
  assert.equal((await api.relay('GET', '/api/verification')).status, 401, 'the relay cannot read the receipts back');
  const created = await (await api.relay('POST', '/api/verification/receipts', prReceipt({ workflow: 'goal-report', repository: '', evidence: {} }))).json();
  assert.equal((await api.relay('POST', `/api/verification/receipts/${created.receipt.id}/recheck`)).status, 401);
  for (const method of ['PUT', 'PATCH', 'DELETE']) {
    assert.equal((await api.owner(method, `/api/verification/receipts/${created.receipt.id}`, { verification_status: 'verified' })).status, 405,
      'no route sets a verification result');
  }
  assert.equal((await api.relay('POST', '/api/verification/receipts', prReceipt({ repository: 'someone/else' }))).status, 422);
});

test('a reported PR is verified against GitHub; duplicates collapse, conflicts are refused, and GitHub is only read', async t => {
  const api = await setup(t);
  api.github.state.pulls['classical91/market-dashboard#12'] = { head_sha: SHA, commits: [SHA] };
  api.github.state.checks[SHA] = [{ name: 'build', status: 'completed', conclusion: 'success' }];

  const responses = await Promise.all(Array.from({ length: 6 }, () => api.relay('POST', '/api/verification/receipts', prReceipt())));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 200, 200, 200, 200, 201]);
  const bodies = await Promise.all(responses.map(r => r.json()));
  assert.equal(new Set(bodies.map(body => body.receipt.id)).size, 1);
  assert.equal((await api.receipts()).receipts.length, 1);

  const receipt = await api.settled(bodies[0].receipt.id);
  assert.equal(receipt.verification_status, 'verified', receipt.verification_reason);
  assert.equal(receipt.reported_status, 'completed');
  assert.equal(receipt.observed_evidence.head_sha, SHA);
  assert.ok(receipt.links.some(link => link.url === 'https://github.com/classical91/market-dashboard/pull/12'));
  assert.deepEqual(receipt.events.map(event => event.to_status), ['pending', 'verified']);

  const conflict = await api.relay('POST', '/api/verification/receipts', prReceipt({ evidence: { pull_request: 13 } }));
  assert.equal(conflict.status, 409);
  assert.ok(api.github.requests.length > 0);
  assert.ok(api.github.requests.every(request => request.method === 'GET'), 'verification only reads GitHub');
});

test('a completion without evidence, failed CI and a skipped required check never verify', async t => {
  const api = await setup(t);
  const submit = async body => (await (await api.relay('POST', '/api/verification/receipts', body)).json()).receipt.id;

  const bare = await api.settled(await submit(prReceipt({ idempotency_key: 'bare', evidence: {} })));
  assert.equal(bare.verification_status, 'unverified');
  assert.match(bare.verification_reason, /without pull_request evidence/);

  api.github.state.pulls['classical91/market-dashboard#20'] = { head_sha: SHA };
  api.github.state.checks[SHA] = [{ name: 'build', status: 'completed', conclusion: 'failure' }];
  const failing = await api.settled(await submit(prReceipt({ idempotency_key: 'failing', evidence: { pull_request: 20 } })));
  assert.equal(failing.verification_status, 'failed');

  const skipSha = 'd'.repeat(40);
  api.github.state.pulls['classical91/agent-office#21'] = { head_sha: skipSha };
  api.github.state.checks[skipSha] = [{ name: 'test', status: 'completed', conclusion: 'skipped' }, { name: 'lint', status: 'completed', conclusion: 'success' }];
  const skipped = await api.settled(await submit(prReceipt({ idempotency_key: 'skipped', repository: 'classical91/agent-office', evidence: { pull_request: 21 } })));
  assert.equal(skipped.verification_status, 'failed');
  assert.match(skipped.verification_reason, /"test" did not pass \(skipped\)/);

  const counts = (await api.receipts()).summary;
  assert.deepEqual(counts, { pending: 0, verified: 0, failed: 2, unverified: 1 });
});

test('an unavailable source leaves work pending across a restart, and the heartbeat resumes it', async t => {
  const api = await setup(t);
  api.github.state.down = true;
  api.github.state.pulls['classical91/market-dashboard#12'] = { head_sha: SHA, commits: [SHA] };
  api.github.state.checks[SHA] = [{ name: 'build', status: 'completed', conclusion: 'success' }];
  const { receipt } = await (await api.relay('POST', '/api/verification/receipts', prReceipt())).json();
  const waiting = await api.settled(receipt.id, { accept: (status, r) => r.verify_attempts >= 1 });
  assert.equal(waiting.verification_status, 'pending', 'an outage is not a failure');
  assert.match(waiting.verification_reason, /HTTP 503/);

  await api.restart();
  api.github.state.down = false;
  await new Promise(resolve => setTimeout(resolve, 1100));
  assert.equal((await api.relay('POST', '/api/gateway/heartbeat', { host: 'test', agents: [] })).status, 200);
  const done = await api.settled(receipt.id);
  assert.equal(done.verification_status, 'verified', done.verification_reason);
});

test('a missing credential is unverified, and a re-check after it is fixed only reads again', async t => {
  const api = await setup(t);
  api.github.state.token = 'rotated-token';
  api.github.state.pulls['classical91/market-dashboard#12'] = { head_sha: SHA, commits: [SHA] };
  api.github.state.checks[SHA] = [{ name: 'build', status: 'completed', conclusion: 'success' }];
  const { receipt } = await (await api.relay('POST', '/api/verification/receipts', prReceipt())).json();
  const refused = await api.settled(receipt.id);
  assert.equal(refused.verification_status, 'unverified');
  assert.match(refused.verification_reason, /refused the read credential/);
  api.github.state.token = 'github-read-token';
  assert.equal((await api.owner('POST', `/api/verification/receipts/${receipt.id}/recheck`)).status, 200);
  assert.equal((await api.settled(receipt.id)).verification_status, 'verified');
  assert.ok(api.github.requests.every(request => request.method === 'GET'));
});

test('Penny\'s news goal is verified against FarmBot read-back, and the goal flow is unchanged', async t => {
  const api = await setup(t);
  const requestId = '00000000-0000-4000-8000-0000000000aa';
  const clientBatchId = `dashboard-top10-2026-11-16-ondemand-${requestId.replace(/-/g, '')}`;
  const batchId = `fnb_${'3'.repeat(8)}-3333-4333-8333-${'3'.repeat(12)}`;
  api.farmbot.state.batches[batchId] = newsBatch({ batchId, clientBatchId });

  const intake = await api.news('POST', `/api/integrations/news-batches/${requestId}`, { clientBatchId, requestedAt: '2026-11-16T10:00:00.000Z', windowHours: 24, instructions: '' });
  assert.equal(intake.status, 200);
  const { goal } = await (await api.relay('POST', '/api/orchestration/goals/claim')).json();
  assert.equal(goal.id, `goal-news-${requestId}`);
  const batch = api.farmbot.state.batches[batchId];
  const result = { attempt: goal.orchestration_attempts, clientBatchId, farmclaw: { agentId: 'commentfarm', executionId: 'child-run-1' },
    batchId, revision: batch.revision, payloadHash: batch.payloadHash };
  const patch = await api.relay('PATCH', `/api/orchestration/goals/${goal.id}`, { status: 'completed', result: JSON.stringify(result), attempt: goal.orchestration_attempts });
  assert.equal(patch.status, 200);
  const updated = await patch.json();
  assert.equal(updated.orchestration_status, 'completed');
  assert.equal(updated.status, 'done');
  // The relay retrying its write-back makes no second receipt.
  assert.equal((await api.relay('PATCH', `/api/orchestration/goals/${goal.id}`, { status: 'completed', result: JSON.stringify(result), attempt: goal.orchestration_attempts })).status, 409);

  const listed = (await api.receipts(`?goal_id=${goal.id}`)).receipts;
  assert.equal(listed.length, 1);
  const receipt = await api.settled(listed[0].id);
  assert.equal(receipt.verification_status, 'verified', receipt.verification_reason);
  assert.equal(receipt.workflow, 'farmbot-news-batch');
  assert.equal(receipt.run_id, 'child-run-1');
  assert.equal(receipt.observed_evidence.recomputed_hash, batch.payloadHash);
  assert.equal(receipt.observed_evidence.payload, undefined, 'the payload itself is not stored');
  assert.ok(api.farmbot.requests.every(request => request.method === 'GET' && request.authorization === `Bearer ${READER}`));

  // A normal goal Penny completes with no evidence is recorded, never verified.
  const created = await (await api.owner('POST', '/api/orchestration/goals', { title: 'Tidy repo', goal: 'Tidy the repo', priority: 'urgent' })).json();
  const claimed = (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;
  assert.equal(claimed.id, created.id);
  assert.equal((await api.relay('PATCH', `/api/orchestration/goals/${claimed.id}`, { status: 'completed', result: 'Done!' })).status, 200);
  const plain = (await api.receipts(`?goal_id=${claimed.id}`)).receipts[0];
  assert.equal((await api.settled(plain.id)).verification_status, 'unverified');
});

test('with verification off, nothing is recorded and Penny\'s completion works as before', async t => {
  const api = await setup(t, { mode: 'off' });
  const overview = await api.receipts();
  assert.equal(overview.mode, 'off');
  assert.deepEqual(overview.receipts, []);
  assert.equal((await api.relay('POST', '/api/verification/receipts', prReceipt())).status, 503);
  const created = await (await api.owner('POST', '/api/orchestration/goals', { title: 'Plain', goal: 'Plain goal', priority: 'urgent' })).json();
  const { goal } = await (await api.relay('POST', '/api/orchestration/goals/claim')).json();
  assert.equal(goal.id, created.id);
  const done = await api.relay('PATCH', `/api/orchestration/goals/${goal.id}`, { status: 'completed', result: 'ok' });
  assert.equal(done.status, 200);
  assert.equal((await done.json()).orchestration_status, 'completed');
  assert.equal(api.github.requests.length + api.farmbot.requests.length, 0);
});
