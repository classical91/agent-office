'use strict';

// Workflow verification storage against a real PostgreSQL: the unique key
// that makes intake idempotent, SKIP LOCKED leases, fenced write-backs, the
// event log, and recovery after a restart.
//
// These run in their own schema. tests/postgres-orchestration.test.js
// truncates every table in `public` between its tests and test files run in
// parallel, so sharing it would wipe this file's rows mid-test.
//
// Skips itself without DATABASE_URL, like the other PostgreSQL tests.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { once } = require('node:events');
const { startTestServer } = require('./helpers/test-server.js');
const { fakeGithub } = require('./helpers/fake-sources.js');
const R = require('../agent-office-deploy/dist/execution-receipts.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
const skip = DATABASE_URL ? false : 'set DATABASE_URL to run the PostgreSQL storage tests';
const GATEWAY = 'postgres-verification-gateway';
const PASSPHRASE = 'postgres-verification';
const SHA = 'e'.repeat(40);

function schemaUrl(schema) {
  const url = new URL(DATABASE_URL);
  url.searchParams.set('options', `-c search_path=${schema}`);
  return url.toString();
}

async function freshSchema(schema) {
  const { Client } = require('pg');
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    await client.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await client.query(`CREATE SCHEMA ${schema}`);
  } finally {
    await client.end();
  }
}

const submission = (key = 'pg-run-1', evidence = { pull_request: 12 }) => R.normalizeSubmission({
  idempotency_key: key, workflow: 'github-pull-request', repository: 'classical91/market-dashboard', agent: 'codex', evidence,
});

test('PostgreSQL receipts: one row per key under concurrency, exclusive leases, fenced writes, events', { skip }, async t => {
  await freshSchema('verify_store_test');
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: schemaUrl('verify_store_test') });
  t.after(() => pool.end());
  const store = await R.createPgReceiptStore(pool);
  // Creating the schema twice is harmless (every boot does it).
  await R.createPgReceiptStore(pool);

  const results = await Promise.all(Array.from({ length: 10 }, () => store.insert(R.newReceipt(submission()))));
  assert.equal(results.filter(item => item.created).length, 1);
  assert.equal(new Set(results.map(item => item.receipt.id)).size, 1);
  assert.equal((await pool.query('SELECT COUNT(*)::int AS n FROM execution_receipts')).rows[0].n, 1);
  const id = results[0].receipt.id;
  assert.equal(results[0].receipt.submission_hash, R.submissionHash(submission()));
  assert.deepEqual(results.find(item => item.created).receipt.reported_evidence, { pull_request: 12 });

  const claims = await Promise.all(Array.from({ length: 4 }, () => store.claimDue({ limit: 5 })));
  assert.equal(claims.flat().length, 1, 'only one checker holds a receipt');
  const lease = claims.flat()[0].lease_token;
  const patch = { verification_status: 'failed', verification_reason: 'CI failed', observed_evidence: { head_sha: SHA }, checks: [{ name: 'CI', state: 'fail', detail: 'x' }],
    verify_attempts: 1, next_verify_at: new Date().toISOString(), last_verified_at: new Date().toISOString() };
  assert.equal(await store.complete(id, 'stale-lease', patch), null);
  const done = await store.complete(id, lease, patch);
  assert.equal(done.verification_status, 'failed');
  assert.equal(done.lease_token, null);
  assert.deepEqual(done.observed_evidence, { head_sha: SHA });
  assert.deepEqual(await store.summary(), { pending: 0, verified: 0, failed: 1, unverified: 0 });
  assert.equal((await store.claimDue({})).length, 0, 'a settled receipt is not re-checked on its own');

  await store.recheck(id);
  assert.deepEqual((await store.events(id)).map(event => event.to_status), ['pending', 'failed', 'pending']);
  assert.equal((await store.list({ goalId: 'none' })).length, 0);
  await assert.rejects(pool.query(`UPDATE execution_receipts SET verification_status = 'done' WHERE id = $1`, [id]), /check constraint/);
  assert.equal(await store.prune(new Date(Date.now() + 60000)), 0, 'pending work is never pruned');
});

test('PostgreSQL server: verification survives a restart and resumes on the relay heartbeat', { skip }, async t => {
  await freshSchema('verify_server_test');
  const github = await fakeGithub();
  github.state.pulls['classical91/market-dashboard#12'] = { head_sha: SHA, commits: [SHA] };
  github.state.checks[SHA] = [{ name: 'build', status: 'completed', conclusion: 'success' }];
  github.state.down = true;
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'office-pg-verify-'));
  let server;
  const start = async () => {
    server = await startTestServer({ serverPath: path.join(DIST, 'server.js'), cwd: DIST, buildEnv: port => ({
      ...process.env, PORT: String(port), PUBLIC_APP_URL: `http://127.0.0.1:${port}`, APP_TIMEZONE: 'UTC',
      DROPS_PASSPHRASE: PASSPHRASE, GATEWAY_TOKEN: GATEWAY, DATABASE_URL: schemaUrl('verify_server_test'),
      CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar.json'),
      WORKFLOW_VERIFICATION: 'shadow', VERIFICATION_RETRY_BASE_MS: '1000',
      GITHUB_API_URL: github.origin, GITHUB_VERIFY_TOKEN: 'github-read-token',
    }) });
  };
  const stop = async () => { if (server.child.exitCode === null) { const exited = once(server.child, 'exit'); server.child.kill(); await exited; } };
  await start();
  t.after(async () => { await stop(); await github.close(); fs.rmSync(scratch, { recursive: true, force: true }); });

  const relay = (method, route, body) => fetch(`${server.origin}${route}`, { method,
    headers: { 'Content-Type': 'application/json', 'X-Gateway-Token': GATEWAY }, body: body === undefined ? undefined : JSON.stringify(body) });
  const owner = async route => {
    const login = await fetch(`${server.origin}/api/session`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ passphrase: PASSPHRASE }) });
    return (await fetch(`${server.origin}${route}`, { headers: { Cookie: login.headers.get('set-cookie').split(';')[0] } })).json();
  };
  const body = { idempotency_key: 'pg-server-1', workflow: 'github-pull-request', repository: 'classical91/market-dashboard', agent: 'codex', evidence: { pull_request: 12, commit_sha: SHA } };
  const responses = await Promise.all(Array.from({ length: 5 }, () => relay('POST', '/api/verification/receipts', body)));
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 200, 200, 200, 201]);
  const { receipt } = await responses.find(r => r.status === 201).json();

  const until = async accept => {
    const deadline = Date.now() + 10000;
    let current;
    while (Date.now() < deadline) {
      current = await owner(`/api/verification/receipts/${receipt.id}`);
      if (accept(current)) return current;
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail(`receipt stayed ${current && current.verification_status}: ${current && current.verification_reason}`);
  };
  const waiting = await until(r => r.verify_attempts >= 1);
  assert.equal(waiting.verification_status, 'pending');

  await stop();
  github.state.down = false;
  await start();
  await new Promise(resolve => setTimeout(resolve, 1100));
  await relay('POST', '/api/gateway/heartbeat', { host: 'pg-test', agents: [] });
  const done = await until(r => r.verification_status !== 'pending');
  assert.equal(done.verification_status, 'verified', done.verification_reason);
  assert.equal((await owner('/api/verification')).summary.verified, 1);
  assert.ok(github.requests.every(request => request.method === 'GET'));
});
