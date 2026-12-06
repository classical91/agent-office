'use strict';

// Which address a request is charged to.
//
// The login throttle, the phone-inbox throttle and the visit tracker's ceiling
// are all keyed on the client address. That address used to be the first entry
// of X-Forwarded-For - the one entry a caller writes for themselves - so a
// script guessing the passphrase could name a new "address" with every guess
// and never be throttled. These tests are the guesses it would try.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const PASSPHRASE = 'client-ip-test-passphrase';
const SESSION_SECRET = 'client-ip-test-session-secret-at-least-32-chars';

async function startServer(t, env = {}) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-client-ip-'));
  const buildEnv = port => {
    const environment = {
      ...process.env,
      PORT: String(port),
      PUBLIC_APP_URL: `http://127.0.0.1:${port}`,
      APP_TIMEZONE: 'UTC',
      APP_SETTINGS_FILE: path.join(scratch, 'settings.json'),
      CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar-events.json'),
      AGENTS_FILE: path.join(scratch, 'agents.json'),
      MEMORIES_FILE: path.join(scratch, 'memories.json'),
      DROPS_FILE: path.join(scratch, 'drops.json'),
      PROJECTS_FILE: path.join(scratch, 'projects.json'),
      DROPS_PASSPHRASE: PASSPHRASE,
    };
    for (const key of [
      'DATABASE_URL', 'DROPS_PASSPHRASE_HASH', 'NODE_ENV', 'SESSION_SECRET', 'CLIENT_IP_HEADER',
      'RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID',
    ]) delete environment[key];
    return Object.assign(environment, env);
  };
  const server = await startTestServer({ serverPath: path.join(DIST, 'server.js'), cwd: DIST, buildEnv });
  t.after(() => server.child.kill());
  return server;
}

function guess(origin, headers = {}, passphrase = 'wrong') {
  return fetch(`${origin}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify({ passphrase }),
  });
}

async function burnFailures(origin, headersFor) {
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await guess(origin, headersFor(attempt));
    assert.equal(response.status, 401, `guess ${attempt} should be answered normally`);
  }
}

test('with no trusted proxy, a forged X-Forwarded-For does not buy more guesses', async t => {
  const server = await startServer(t);
  await burnFailures(server.origin, attempt => ({ 'X-Forwarded-For': `198.51.100.${attempt}` }));
  const sixth = await guess(server.origin, { 'X-Forwarded-For': '198.51.100.99', 'X-Real-IP': '198.51.100.98' });
  assert.equal(sixth.status, 429, 'every guess came from the same socket, so they share one budget');
});

test('on Railway, X-Real-IP names the caller and X-Forwarded-For is ignored', async t => {
  const server = await startServer(t, { RAILWAY_SERVICE_ID: 'svc-client-ip', SESSION_SECRET });

  // A caller rotating X-Forwarded-For behind one real address stays one caller.
  await burnFailures(server.origin, attempt => ({ 'X-Real-IP': '203.0.113.5', 'X-Forwarded-For': `198.51.100.${attempt}` }));
  assert.equal((await guess(server.origin, { 'X-Real-IP': '203.0.113.5', 'X-Forwarded-For': '10.0.0.1' })).status, 429);

  // And a different real address is not caught up in that lockout.
  const owner = await guess(server.origin, { 'X-Real-IP': '203.0.113.6' }, PASSPHRASE);
  assert.equal(owner.status, 200, 'one address being locked out must not lock out the owner');
});

test('a missing or malformed forwarded address falls back to the socket, not to a free pass', async t => {
  const server = await startServer(t, { CLIENT_IP_HEADER: 'x-real-ip' });
  const garbage = ['not-an-ip', '999.1.1.1', '203.0.113.7, nonsense', '', '<script>'];
  await burnFailures(server.origin, attempt => (garbage[attempt - 1] ? { 'X-Real-IP': garbage[attempt - 1] } : {}));
  // All five landed on the socket's address, so a sixth with no header at all
  // is already over budget...
  assert.equal((await guess(server.origin)).status, 429);
  // ...while a well-formed address is its own caller.
  assert.equal((await guess(server.origin, { 'X-Real-IP': '203.0.113.8' }, PASSPHRASE)).status, 200);
});

test('behind a proxy that appends X-Forwarded-For, only the entry it appended counts', async t => {
  const server = await startServer(t, { CLIENT_IP_HEADER: 'x-forwarded-for' });
  // The proxy appends the real peer; everything to its left is the caller's own.
  await burnFailures(server.origin, attempt => ({ 'X-Forwarded-For': `198.51.100.${attempt}, 203.0.113.9` }));
  assert.equal((await guess(server.origin, { 'X-Forwarded-For': '1.1.1.1, 203.0.113.9' })).status, 429);
  assert.equal((await guess(server.origin, { 'X-Forwarded-For': '203.0.113.9, 203.0.113.10' }, PASSPHRASE)).status, 200);
});

test('IPv4-mapped and bracketed IPv6 forms resolve to the same caller', async t => {
  const server = await startServer(t, { CLIENT_IP_HEADER: 'x-real-ip' });
  const forms = ['203.0.113.11', '::ffff:203.0.113.11', '203.0.113.11', '::FFFF:203.0.113.11', '203.0.113.11'];
  await burnFailures(server.origin, attempt => ({ 'X-Real-IP': forms[attempt - 1] }));
  assert.equal((await guess(server.origin, { 'X-Real-IP': '203.0.113.11' })).status, 429);

  const v6 = ['2001:db8::1', '[2001:db8::1]', '2001:DB8::1', '2001:db8::1', '[2001:db8::1]'];
  await burnFailures(server.origin, attempt => ({ 'X-Real-IP': v6[attempt - 1] }));
  assert.equal((await guess(server.origin, { 'X-Real-IP': '2001:db8::1' })).status, 429);
});

test('an unrecognised CLIENT_IP_HEADER trusts nothing', async t => {
  const server = await startServer(t, { CLIENT_IP_HEADER: 'cf-connecting-ip' });
  await burnFailures(server.origin, attempt => ({ 'CF-Connecting-IP': `198.51.100.${attempt}`, 'X-Real-IP': `198.51.100.${attempt}` }));
  assert.equal((await guess(server.origin, { 'X-Real-IP': '198.51.100.50' })).status, 429);
});
