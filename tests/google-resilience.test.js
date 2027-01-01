'use strict';

// What the calendar does when Google misbehaves: says nothing, hangs up half
// way, revokes access, or refuses for a moment. The server under test is the
// real one; only the address Google's hosts resolve to is changed.

const assert = require('node:assert/strict');
const { once } = require('node:events');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const PASSPHRASE = 'google-resilience';
const EVENTS = '/calendar/v3/calendars/primary/events';

function googleEvent(id, extra = {}) {
  const start = new Date(Date.now() + 60 * 60 * 1000);
  return {
    id, summary: id,
    start: { dateTime: start.toISOString() },
    end: { dateTime: new Date(start.getTime() + 60 * 60 * 1000).toISOString() },
    ...extra,
  };
}

// `token(form)` and `api(request)` return { status, body }, or take over the
// response themselves and return nothing.
async function fakeGoogle(t, handlers) {
  const requests = [];
  const google = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const raw = Buffer.concat(chunks).toString('utf8');
    const isToken = req.headers['x-original-host'] === 'oauth2.googleapis.com';
    const call = {
      kind: isToken ? 'token' : 'api', method: req.method, path: req.url.split('?')[0],
      bearer: String(req.headers.authorization || '').replace('Bearer ', ''),
      body: isToken ? Object.fromEntries(new URLSearchParams(raw)) : raw ? JSON.parse(raw) : null,
    };
    requests.push(call);
    const answer = isToken ? await handlers.token(call.body, res) : await handlers.api(call, res);
    if (!answer) return;
    res.writeHead(answer.status || 200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(answer.body || {}));
  });
  google.listen(0, '127.0.0.1');
  await once(google, 'listening');
  t.after(() => { google.closeAllConnections(); google.close(); });
  return {
    port: google.address().port, requests,
    count: kind => requests.filter(call => call.kind === kind).length,
  };
}

async function startOffice(t, google, extra = {}) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-google-'));
  const server = await startTestServer({
    serverPath: path.join(DIST, 'server.js'),
    cwd: DIST,
    readyPath: '/healthz',
    buildEnv: port => {
      const environment = {
        ...process.env, PORT: String(port), PUBLIC_APP_URL: `http://127.0.0.1:${port}`, APP_TIMEZONE: 'UTC',
        DATA_DIR: scratch, DROPS_PASSPHRASE: PASSPHRASE,
        GOOGLE_CLIENT_ID: 'test-client', GOOGLE_CLIENT_SECRET: 'test-client-secret',
        GOOGLE_REFRESH_TOKEN: 'deployment-token', GOOGLE_REQUEST_TIMEOUT_MS: '400',
        RESET_TIMER_INTERVAL_MS: '0', CALENDAR_WELLNESS_SYNC_INTERVAL_MS: '0',
        FAKE_GOOGLE_PORT: String(google.port),
        NODE_OPTIONS: `--require ${JSON.stringify(path.join(__dirname, 'helpers', 'redirect-google.js'))}`,
      };
      ['DATABASE_URL', 'DROPS_PASSPHRASE_HASH', 'NODE_ENV', 'SESSION_SECRET', 'GOOGLE_REDIRECT_URI',
        'CALENDAR_TOKEN_ENCRYPTION_KEY'].forEach(key => delete environment[key]);
      return Object.assign(environment, extra);
    },
  });
  t.after(() => {
    server.child.kill();
    fs.rmSync(scratch, { recursive: true, force: true });
  });
  const login = await fetch(`${server.origin}/api/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passphrase: PASSPHRASE }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  return (method, route, body) => fetch(`${server.origin}${route}`, {
    method,
    redirect: 'manual',
    headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

const grant = (name = 'access') => ({ body: { access_token: name, expires_in: 3600 } });

const newEvent = () => {
  const { start, end } = googleEvent('x');
  return { title: 'Check', start: start.dateTime, end: end.dateTime, type: 'meeting' };
};

test('a Google that never answers is given up on, and the next request works', async t => {
  let silent = true;
  const google = await fakeGoogle(t, {
    token: () => grant(),
    api: () => (silent ? null : { body: { items: [googleEvent('a')], nextSyncToken: 's' } }),
  });
  const office = await startOffice(t, google);

  const started = Date.now();
  const stuck = await (await office('GET', '/api/calendar/events')).json();
  assert.ok(Date.now() - started < 5000, 'the page is answered, not left waiting');
  assert.notEqual(stuck.syncState, 'healthy');

  silent = false;
  const after = await (await office('GET', '/api/calendar/events')).json();
  assert.equal(after.syncState, 'healthy');
  assert.equal(after.events.length, 1);
});

test('an answer that is cut off part way is read again', async t => {
  let calls = 0;
  const google = await fakeGoogle(t, {
    token: () => grant(),
    api: (_call, res) => {
      calls += 1;
      if (calls > 1) return { body: { items: [googleEvent('a')], nextSyncToken: 's' } };
      res.writeHead(200, { 'Content-Type': 'application/json', 'Content-Length': '500' });
      res.write('{"items":[');
      setTimeout(() => res.destroy(), 30);
      return null;
    },
  });
  const office = await startOffice(t, google);

  const body = await (await office('GET', '/api/calendar/events')).json();
  assert.equal(body.syncState, 'healthy');
  assert.equal(body.events.length, 1);
  assert.equal(calls, 2);
});

test('a create that fails is not sent twice', async t => {
  const google = await fakeGoogle(t, { token: () => grant(), api: () => ({ status: 503, body: {} }) });
  const office = await startOffice(t, google);

  const response = await office('POST', '/api/calendar/events', newEvent());
  assert.equal(response.status, 503);
  assert.equal(google.count('api'), 1);
});

test('an access token refused early is refreshed once and the request repeated', async t => {
  let issued = 0;
  const google = await fakeGoogle(t, {
    token: () => grant(`access-${++issued}`),
    api: call => (call.bearer === 'access-1'
      ? { status: 401, body: { error: { message: 'Invalid Credentials' } } }
      : { body: googleEvent('made') }),
  });
  const office = await startOffice(t, google);

  const response = await office('POST', '/api/calendar/events', newEvent());
  assert.equal(response.status, 201);
  assert.equal(google.count('token'), 2);
  assert.equal(google.count('api'), 2);
});

test("Google refusing this server is not reported as the caller's session ending", async t => {
  const google = await fakeGoogle(t, {
    token: () => grant(),
    api: () => ({ status: 401, body: { error: { message: 'Invalid Credentials' } } }),
  });
  const office = await startOffice(t, google);

  const response = await office('POST', '/api/calendar/events', newEvent());
  assert.equal(response.status, 502, 'a 401 here would send the page to the passphrase screen');
  assert.ok((await response.json()).error);
});

test('requests arriving together share one token refresh', async t => {
  const google = await fakeGoogle(t, {
    token: async () => { await new Promise(resolve => setTimeout(resolve, 100)); return grant(); },
    api: () => ({ body: { items: [], nextSyncToken: 's' } }),
  });
  const office = await startOffice(t, google);

  await Promise.all(Array.from({ length: 6 }, () => office('GET', '/api/calendar/status')));
  assert.equal(google.count('token'), 1);
});

async function reconnect(office) {
  const begin = await office('GET', '/api/calendar/oauth/start');
  const state = new URL((await begin.json()).url).searchParams.get('state');
  return office('GET', `/api/calendar/oauth/callback?code=code&state=${encodeURIComponent(state)}`);
}

test('reconnecting replaces a dead GOOGLE_REFRESH_TOKEN, and a dead reconnect falls back to it', async t => {
  const revoked = new Set(['deployment-token']);
  const google = await fakeGoogle(t, {
    // Lasting no time at all, so every request has to refresh.
    token: form => {
      if (form.grant_type === 'authorization_code') {
        return { body: { access_token: 'from-code', refresh_token: 'reconnected-token', expires_in: 1 } };
      }
      return revoked.has(form.refresh_token)
        ? { status: 400, body: { error: 'invalid_grant' } }
        : { body: { access_token: `via-${form.refresh_token}`, expires_in: 1 } };
    },
    api: () => ({ body: { items: [], nextSyncToken: 's' } }),
  });
  const office = await startOffice(t, google);
  const status = async () => (await office('GET', '/api/calendar/status')).json();
  const lastBearer = () => google.requests.filter(call => call.kind === 'api').at(-1).bearer;

  assert.equal((await status()).tokenValid, false, 'the token on the deployment has been revoked');

  await reconnect(office);
  assert.equal((await status()).tokenValid, true);
  await office('GET', '/api/calendar/events');
  assert.equal(lastBearer(), 'via-reconnected-token');

  revoked.clear();
  revoked.add('reconnected-token');
  await office('GET', '/api/calendar/events');
  assert.equal(lastBearer(), 'via-deployment-token');
});

test('a field cleared on a block is deleted from the Google event, not left behind', async t => {
  const google = await fakeGoogle(t, {
    token: () => grant(),
    api: call => ({ body: googleEvent('block', { extendedProperties: { private: (call.body || {}).extendedProperties?.private } }) }),
  });
  const office = await startOffice(t, google);

  await office('PATCH', '/api/calendar/events/gcal%3Ablock', { meta: { agentId: 'codex', taskId: 'task-1' } });
  await office('PATCH', '/api/calendar/events/gcal%3Ablock', { meta: { taskId: '' } });
  const sent = google.requests.filter(call => call.method === 'PATCH').map(call => call.body.extendedProperties.private);
  assert.equal(sent[0].aoTaskId, 'task-1');
  assert.equal(sent[1].aoTaskId, null);
  assert.equal(sent[1].aoAgentId, 'codex');
});

test('deleting an event Google no longer has succeeds', async t => {
  const google = await fakeGoogle(t, {
    token: () => grant(),
    api: () => ({ status: 410, body: { error: { message: 'Resource has been deleted' } } }),
  });
  const office = await startOffice(t, google);
  assert.equal((await office('DELETE', '/api/calendar/events/gcal%3Agone')).status, 200);
});
