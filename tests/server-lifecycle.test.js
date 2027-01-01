'use strict';

// Health, readiness and shutdown.
//
// Railway asks /healthz whether a new deployment can take traffic, and retires
// the old one with SIGTERM. Both used to be unhandled: there was no health
// endpoint, a signal killed the process wherever it happened to be, and an
// idle PostgreSQL connection dropping (a database restart is enough) raised an
// 'error' event nothing listened for - which Node turns into a crash.
//
// The file-storage tests always run. The PostgreSQL ones skip themselves
// without DATABASE_URL, like tests/postgres-orchestration.test.js; CI has one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const test = require('node:test');

const { startTestServer, getFreePort } = require('./helpers/test-server.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const SERVER_PATH = path.join(DIST, 'server.js');
const PASSPHRASE = 'lifecycle-test-passphrase';
const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
const skipPostgres = DATABASE_URL ? false : 'set DATABASE_URL to run the PostgreSQL lifecycle tests';

function baseEnv(port, scratch, extra = {}) {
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
    EXECUTION_RECEIPTS_FILE: path.join(scratch, 'execution-receipts.json'),
    DROPS_PASSPHRASE: PASSPHRASE,
    RESET_TIMER_INTERVAL_MS: '0',
    CALENDAR_WELLNESS_SYNC_INTERVAL_MS: '0',
  };
  for (const key of [
    'DATABASE_URL', 'DROPS_PASSPHRASE_HASH', 'NODE_ENV', 'SESSION_SECRET', 'CLIENT_IP_HEADER',
    'RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID',
  ]) delete environment[key];
  return Object.assign(environment, extra);
}

// Boots a server with its output captured, so a test can read what it logged.
async function startServer(t, extra = {}) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-lifecycle-'));
  const server = await startTestServer({
    serverPath: SERVER_PATH,
    cwd: DIST,
    readyPath: '/healthz',
    stdio: 'pipe',
    buildEnv: port => baseEnv(port, scratch, extra),
  });
  let log = '';
  server.child.stdout.on('data', chunk => { log += chunk; });
  server.child.stderr.on('data', chunk => { log += chunk; });
  server.log = () => log;
  server.exited = new Promise(resolve => {
    if (server.child.exitCode !== null) resolve(server.child.exitCode);
    else server.child.once('exit', code => resolve(code));
  });
  t.after(() => { if (server.child.exitCode === null) server.child.kill('SIGKILL'); });
  return server;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

async function waitFor(predicate, timeoutMs, message) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return;
    await sleep(50);
  }
  throw new Error(message);
}

// A raw connection with a request on it whose body has not finished arriving:
// the server is mid-request until the test sends the rest.
function openSlowLogin(port) {
  const body = JSON.stringify({ passphrase: 'not-the-passphrase' });
  const socket = net.connect(port, '127.0.0.1');
  let received = '';
  socket.setEncoding('utf8');
  socket.on('data', chunk => { received += chunk; });
  socket.on('error', () => {});
  const closed = new Promise(resolve => socket.once('close', resolve));
  const connected = new Promise(resolve => socket.once('connect', resolve));
  return connected.then(() => {
    socket.write(
      'POST /api/session HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\n'
      + `Content-Length: ${Buffer.byteLength(body)}\r\n\r\n${body.slice(0, 5)}`
    );
    return {
      socket,
      closed,
      received: () => received,
      finish(extra = '') { socket.write(body.slice(5) + extra); },
    };
  });
}

function canConnect(port) {
  return new Promise(resolve => {
    const socket = net.connect(port, '127.0.0.1');
    socket.once('connect', () => { socket.destroy(); resolve(true); });
    socket.once('error', () => resolve(false));
  });
}

// -- /healthz on file storage -----------------------------------

test('/healthz answers without a session and says nothing beyond ok', async t => {
  const server = await startServer(t, {
    RAILWAY_SERVICE_ID: 'svc-lifecycle',
    SESSION_SECRET: 'lifecycle-session-secret-at-least-32-characters',
  });

  const response = await fetch(`${server.origin}/healthz`);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true, database: 'ok' });
  assert.equal(response.headers.get('cache-control'), 'no-store');
  assert.equal(response.headers.get('set-cookie'), null, 'a health check is not a visit and gets no cookies');

  const head = await fetch(`${server.origin}/healthz`, { method: 'HEAD' });
  assert.equal(head.status, 200);

  // Railway's checker sends its own Host header.
  const fromRailway = await fetch(`${server.origin}/healthz`, { headers: { Host: 'healthcheck.railway.app' } });
  assert.equal(fromRailway.status, 200);

  // The rest of the gate is untouched by the new public route.
  assert.equal((await fetch(`${server.origin}/api/drops`)).status, 401);
});

// -- Shutdown -----------------------------------------------------

test('SIGTERM lets an in-flight request finish, refuses new connections and exits 0', async t => {
  const server = await startServer(t);
  const slow = await openSlowLogin(server.port);
  await sleep(100);

  server.child.kill('SIGTERM');
  await waitFor(() => /SIGTERM received/.test(server.log()), 5000, 'the server never noticed SIGTERM');
  await waitFor(async () => !(await canConnect(server.port)), 5000, 'the listener should have closed');

  // A second signal while draining is noted, not acted on twice.
  server.child.kill('SIGTERM');
  await waitFor(() => /already shutting down/.test(server.log()), 5000, 'the second SIGTERM was not handled');
  assert.equal(server.child.exitCode, null, 'it must still be waiting for the in-flight request');

  slow.finish();
  assert.equal(await server.exited, 0);
  assert.match(slow.received(), /^HTTP\/1\.1 401 /, 'the in-flight request got its normal answer');
  assert.match(server.log(), /shutdown complete/);
  assert.equal(server.log().match(/SIGTERM received, shutting down/g).length, 1);
});

test('a request that arrives on an open connection after shutdown begins is turned away', async t => {
  const server = await startServer(t);
  const slow = await openSlowLogin(server.port);
  await sleep(100);

  server.child.kill('SIGTERM');
  await waitFor(() => /SIGTERM received/.test(server.log()), 5000, 'the server never noticed SIGTERM');

  // Finish the first request and pipeline a second behind it on the same
  // socket: the second starts after shutdown has begun.
  slow.finish('GET /api/session HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n');
  assert.equal(await server.exited, 0);
  await slow.closed;
  const responses = slow.received().match(/^HTTP\/1\.1 \d+/gm);
  assert.deepEqual(responses, ['HTTP/1.1 401', 'HTTP/1.1 503']);
  assert.match(slow.received(), /restarting/);
});

test('a request that never finishes cannot hold the exit up past the shutdown timeout', async t => {
  const server = await startServer(t, { SHUTDOWN_TIMEOUT_MS: '500' });
  const slow = await openSlowLogin(server.port);
  await sleep(100);

  const started = Date.now();
  server.child.kill('SIGTERM');
  assert.equal(await server.exited, 1, 'a forced exit reports failure');
  assert.ok(Date.now() - started < 4000, `exit took ${Date.now() - started}ms`);
  assert.match(server.log(), /did not finish within 500ms/);
  slow.socket.destroy();
});

test('SIGINT shuts down the same way', async t => {
  const server = await startServer(t);
  server.child.kill('SIGINT');
  assert.equal(await server.exited, 0);
  assert.match(server.log(), /SIGINT received/);
});

// -- Startup without its database ---------------------------------

test('production with an unreachable database exits instead of falling back, and logs no password', async t => {
  const port = await getFreePort();
  const deadDbPort = await getFreePort();
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-lifecycle-'));
  const child = spawn(process.execPath, [SERVER_PATH], {
    cwd: DIST,
    env: baseEnv(port, scratch, {
      NODE_ENV: 'production',
      SESSION_SECRET: 'lifecycle-session-secret-at-least-32-characters',
      DATABASE_URL: `postgresql://office:hunter2-db-password@127.0.0.1:${deadDbPort}/office`,
      POSTGRES_STARTUP_WAIT_MS: '0',
    }),
    stdio: 'pipe',
  });
  t.after(() => { if (child.exitCode === null) child.kill('SIGKILL'); });
  let log = '';
  child.stdout.on('data', chunk => { log += chunk; });
  child.stderr.on('data', chunk => { log += chunk; });

  const code = await new Promise(resolve => child.once('exit', resolve));
  assert.equal(code, 1);
  assert.match(log, /startup failed/);
  assert.match(log, /ECONNREFUSED/);
  assert.doesNotMatch(log, /hunter2/);
  assert.doesNotMatch(log, /Agent Office running/, 'it must never have started listening');
  assert.equal(await canConnect(port), false);
});

// -- PostgreSQL -----------------------------------------------------

// A TCP relay between the server and the real database, so a test can take
// the database away and give it back without touching the database itself.
function startDatabaseRelay() {
  const target = new URL(DATABASE_URL);
  const targetPort = Number(target.port || 5432);
  const sockets = new Set();
  let mode = 'up';
  const relay = net.createServer(client => {
    sockets.add(client);
    client.on('close', () => sockets.delete(client));
    client.on('error', () => {});
    if (mode === 'down') { client.destroy(); return; }
    if (mode === 'silent') return; // accepts and never answers
    const upstream = net.connect(targetPort, target.hostname);
    sockets.add(upstream);
    upstream.on('close', () => { sockets.delete(upstream); client.destroy(); });
    upstream.on('error', () => client.destroy());
    client.on('close', () => upstream.destroy());
    client.pipe(upstream).pipe(client);
  });
  return new Promise(resolve => relay.listen(0, '127.0.0.1', () => resolve({
    url(appName) {
      const url = new URL(DATABASE_URL);
      url.hostname = '127.0.0.1';
      url.port = String(relay.address().port);
      url.searchParams.set('application_name', appName);
      return url.toString();
    },
    set(next) {
      mode = next;
      if (next !== 'up') for (const socket of sockets) socket.destroy();
    },
    close() {
      for (const socket of sockets) socket.destroy();
      return new Promise(done => relay.close(done));
    },
  })));
}

async function adminQuery(sql, params) {
  const { Client } = require('pg');
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    return await client.query(sql, params);
  } finally {
    await client.end();
  }
}

test('an idle connection killed under the server does not take the process down', { skip: skipPostgres }, async t => {
  const appName = `ao-lifecycle-idle-${process.pid}`;
  const url = new URL(DATABASE_URL);
  url.searchParams.set('application_name', appName);
  const server = await startServer(t, { DATABASE_URL: url.toString() });
  assert.equal((await fetch(`${server.origin}/healthz`)).status, 200);

  // The pool now holds an idle client. Terminating it from the database side
  // is exactly what a Postgres restart or failover does to it.
  const killed = await adminQuery(
    'SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE application_name = $1',
    [appName]
  );
  assert.ok(killed.rowCount >= 1, 'there should have been an idle connection to kill');

  await waitFor(() => /idle connection lost/.test(server.log()), 5000, 'the pool error was not reported');
  assert.equal(server.child.exitCode, null, 'the process must survive an idle-client error');

  const after = await fetch(`${server.origin}/healthz`);
  assert.equal(after.status, 200, 'the pool replaces the dead client on its own');
  assert.match(server.log(), /connection recovered/);
});

test('/healthz reports a lost database as 503 within its bound, and its return', { skip: skipPostgres }, async t => {
  const relay = await startDatabaseRelay();
  t.after(() => relay.close());
  const server = await startServer(t, { DATABASE_URL: relay.url(`ao-lifecycle-relay-${process.pid}`) });
  assert.equal((await fetch(`${server.origin}/healthz`)).status, 200);

  relay.set('down');
  const refused = await fetch(`${server.origin}/healthz`);
  assert.equal(refused.status, 503);
  assert.deepEqual(await refused.json(), { ok: false, database: 'unavailable' });

  // A database that accepts the connection and then says nothing is the case
  // that hangs without a timeout.
  relay.set('silent');
  const started = Date.now();
  const silent = await fetch(`${server.origin}/healthz`);
  const took = Date.now() - started;
  assert.equal(silent.status, 503);
  assert.ok(took < 4000, `the health check took ${took}ms`);

  relay.set('up');
  await waitFor(async () => (await fetch(`${server.origin}/healthz`)).status === 200, 15000,
    'the health check never saw the database come back');
  assert.match(server.log(), /PostgreSQL: unavailable/);
  assert.match(server.log(), /connection recovered/);
  assert.equal(server.log().match(/PostgreSQL: unavailable/g).length, 1, 'an outage is logged once, not per check');
  assert.equal(server.child.exitCode, null);
});

test('shutdown closes the PostgreSQL pool', { skip: skipPostgres }, async t => {
  const appName = `ao-lifecycle-close-${process.pid}`;
  const url = new URL(DATABASE_URL);
  url.searchParams.set('application_name', appName);
  const server = await startServer(t, { DATABASE_URL: url.toString() });
  assert.equal((await fetch(`${server.origin}/healthz`)).status, 200);

  server.child.kill('SIGTERM');
  assert.equal(await server.exited, 0);
  const left = await adminQuery('SELECT count(*)::int AS n FROM pg_stat_activity WHERE application_name = $1', [appName]);
  assert.equal(left.rows[0].n, 0, 'no connection should outlive the process that opened it');
});

test('production waits for a database that is not up yet', { skip: skipPostgres }, async t => {
  const relay = await startDatabaseRelay();
  t.after(() => relay.close());
  relay.set('down');
  const up = setTimeout(() => relay.set('up'), 1500);
  t.after(() => clearTimeout(up));
  const server = await startServer(t, {
    DATABASE_URL: relay.url(`ao-lifecycle-wait-${process.pid}`),
    RAILWAY_ENVIRONMENT: 'production',
    SESSION_SECRET: 'lifecycle-session-secret-at-least-32-characters',
  });
  assert.deepEqual(await (await fetch(`${server.origin}/healthz`)).json(), { ok: true, database: 'ok' });
  assert.match(server.log(), /not reachable at startup/);
});

test('losing the connection in the middle of a transaction does not take the process down', { skip: skipPostgres }, async t => {
  // A schema of its own, so the lock below holds up no other test file.
  const schema = 'lifecycle_transaction_test';
  const appName = `ao-lifecycle-tx-${process.pid}`;
  await adminQuery(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  await adminQuery(`CREATE SCHEMA ${schema}`);
  const url = new URL(DATABASE_URL);
  url.searchParams.set('application_name', appName);
  url.searchParams.set('options', `-c search_path=${schema}`);
  const server = await startServer(t, {
    DATABASE_URL: url.toString(), GATEWAY_TOKEN: 'lifecycle-gateway-token', WORKFLOW_VERIFICATION: 'shadow',
  });
  const submit = key => fetch(`${server.origin}/api/verification/receipts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Gateway-Token': 'lifecycle-gateway-token' },
    body: JSON.stringify({
      idempotency_key: key, workflow: 'github-pull-request', repository: 'classical91/market-dashboard', agent: 'codex',
      evidence: { pull_request: 12 },
    }),
  });

  const { Client } = require('pg');
  const locker = new Client({ connectionString: DATABASE_URL });
  await locker.connect();
  t.after(() => locker.end());
  await locker.query('BEGIN');
  await locker.query(`LOCK TABLE ${schema}.execution_receipts IN ACCESS EXCLUSIVE MODE`);
  const waiting = submit('tx-lost');
  await waitFor(async () => (await adminQuery(
    `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
     WHERE application_name = $1 AND wait_event_type = 'Lock' AND query LIKE '%INSERT INTO execution_receipts%'`, [appName]
  )).rowCount > 0, 5000, 'the submission never reached the lock');
  const lost = await waiting;
  await locker.query('ROLLBACK');

  assert.equal(lost.status, 503);
  assert.match((await lost.json()).error, /database is not answering/i);
  assert.equal(server.child.exitCode, null);
  assert.equal((await submit('tx-after')).status, 201, 'the next submission gets a working connection');
});
