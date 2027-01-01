'use strict';

// The orchestration and calendar-execution paths, against a real PostgreSQL.
//
// The rest of the suite runs on file storage, so every line of SQL in the
// Postgres storage layer ships to Railway having never been executed. That is
// not a theoretical gap: `updateOrchestrationGoal` used one uncast parameter in
// both an assignment and a comparison, PostgreSQL refused the whole statement
// with "inconsistent types deduced for parameter $2", and every Mission Control
// result write-back failed with a 500 on the deployment while the file-backed
// tests stayed green. This file is where that class of bug gets caught.
//
// Skips itself without DATABASE_URL so `npm test` on a laptop is unchanged; CI
// provides one.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { startTestServer } = require('./helpers/test-server.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const PASSPHRASE = 'postgres-orchestration';
const GATEWAY_TOKEN = 'postgres-orchestration-token';
const DATABASE_URL = String(process.env.DATABASE_URL || '').trim();
const skip = DATABASE_URL ? false : 'set DATABASE_URL to run the PostgreSQL storage tests';

// Every test starts from an empty database: the event-metadata map lives in
// app_settings, so leftovers from a previous test would count against the
// concurrency cap and make the next one fail for the wrong reason.
async function resetDatabase() {
  const { Client } = require('pg');
  const client = new Client({ connectionString: DATABASE_URL });
  await client.connect();
  try {
    const tables = await client.query(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`
    );
    if (tables.rows.length) {
      const names = tables.rows.map(row => `"${row.tablename}"`).join(', ');
      await client.query(`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
    }
  } finally {
    await client.end();
  }
}

async function startServer(t) {
  await resetDatabase();
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-pg-'));
  const buildEnv = port => ({
    ...process.env,
    PORT: String(port),
    PUBLIC_APP_URL: `http://127.0.0.1:${port}`,
    APP_TIMEZONE: 'UTC',
    DROPS_PASSPHRASE: PASSPHRASE,
    GATEWAY_TOKEN,
    NEWS_BATCH_SERVICE_TOKEN: 'postgres-news-token-'.repeat(3),
    DATABASE_URL,
    // Calendar blocks stay file-backed either way; only the orchestration
    // storage under test is PostgreSQL.
    CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar.json'),
  });

  const server = await startTestServer({ serverPath: path.join(DIST, 'server.js'), cwd: DIST, buildEnv });
  const login = await fetch(`${server.origin}/api/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase: PASSPHRASE }),
  });
  const cookie = login.headers.get('set-cookie').split(';')[0];

  const api = {
    news(method, route, body) {
      return fetch(`${server.origin}${route}`, { method,
        headers: { Authorization: `Bearer ${'postgres-news-token-'.repeat(3)}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
    as(method, route, body) {
      return fetch(`${server.origin}${route}`, {
        method,
        headers: body === undefined ? { Cookie: cookie } : { Cookie: cookie, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
    relay(method, route, body) {
      const headers = { 'X-Gateway-Token': GATEWAY_TOKEN };
      if (body !== undefined) headers['Content-Type'] = 'application/json';
      return fetch(`${server.origin}${route}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
    },
  };

  await api.relay('POST', '/api/gateway/heartbeat', { host: 'pg-test', agents: [] });
  t.after(() => {
    server.child.kill();
    fs.rmSync(scratch, { recursive: true, force: true });
  });
  return api;
}

async function createAgentBlock(api, overrides = {}) {
  const start = new Date(Date.now() - 60 * 1000);
  const response = await api.as('POST', '/api/calendar/events', {
    title: overrides.title || 'Postgres repo review',
    start: start.toISOString(),
    end: new Date(start.getTime() + 60 * 60 * 1000).toISOString(),
    type: 'agent-run',
    meta: { agentId: 'codex', projectId: 'agent-office', taskId: 'pg-1', executionMode: 'agent-run', ...(overrides.meta || {}) },
  });
  assert.equal(response.status, 201);
  return (await response.json()).id;
}

const execution = (api, eventId) =>
  api.as('GET', `/api/calendar/events/${encodeURIComponent(eventId)}/execution`).then(r => r.json());

test('a Mission Control goal can be completed on PostgreSQL', { skip }, async t => {
  const api = await startServer(t);

  const created = await api.as('POST', '/api/orchestration/goals', {
    goal: 'Inspect the dashboard and recommend one improvement.', priority: 'urgent',
  });
  assert.equal(created.status, 201);
  const goalId = (await created.json()).id;

  await api.relay('POST', '/api/orchestration/goals/claim');

  // The statement that used to fail. All three terminal states go through it.
  for (const [status, body] of [
    ['needs_approval', { status: 'needs_approval', result: '[BUILD_APPROVAL_REQUIRED] Proposed scope.' }],
    ['completed', { status: 'completed', result: 'Recommended: tighten the signal review panel.' }],
    ['failed', { status: 'failed', error: 'Could not reach the host.' }],
  ]) {
    const patched = await api.relay('PATCH', `/api/orchestration/goals/${encodeURIComponent(goalId)}`, body);
    assert.equal(patched.status, 200, `PATCH to ${status} must succeed on PostgreSQL`);
    assert.equal((await patched.json()).orchestration_status, status);
  }

  const [stored] = await (await api.as('GET', '/api/orchestration/goals')).json();
  assert.equal(stored.orchestration_status, 'failed');
  assert.equal(stored.orchestration_error, 'Could not reach the host.');
});

test('deleting a Mission Control goal works on PostgreSQL and refuses a live claim', { skip }, async t => {
  const api = await startServer(t);

  const saved = await (await api.as('POST', '/api/orchestration/goals', {
    goal: 'A saved idea that is no longer wanted.', priority: 'normal',
  })).json();
  assert.equal((await api.as('DELETE', `/api/orchestration/goals/${encodeURIComponent(saved.id)}`)).status, 200);
  assert.deepEqual(await (await api.as('GET', '/api/orchestration/goals')).json(), []);

  const running = await (await api.as('POST', '/api/orchestration/goals', {
    goal: 'Something Penny is working on.', priority: 'urgent',
  })).json();
  await api.relay('POST', '/api/orchestration/goals/claim');
  assert.equal((await api.as('DELETE', `/api/orchestration/goals/${encodeURIComponent(running.id)}`)).status, 409);

  await api.relay('PATCH', `/api/orchestration/goals/${encodeURIComponent(running.id)}`, {
    status: 'completed', result: 'Finished.',
  });
  assert.equal((await api.as('DELETE', `/api/orchestration/goals/${encodeURIComponent(running.id)}`)).status, 200);
  assert.equal((await api.as('DELETE', '/api/orchestration/goals/never-existed')).status, 404);
});

test('the calendar execution bridge round-trips through PostgreSQL', { skip }, async t => {
  const api = await startServer(t);
  const eventId = await createAgentBlock(api);

  const swept = await (await api.relay('POST', '/api/calendar/runs/due')).json();
  assert.equal(swept.dispatched.length, 1);

  const submitted = await execution(api, eventId);
  assert.equal(submitted.runStatus, 'scheduled', 'submitted is not running');
  assert.equal(submitted.execution.state, 'queued');

  const goal = (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;
  assert.equal(goal.orchestration_calendar_event_id, eventId, 'the calendar column round-trips');
  assert.equal((await execution(api, eventId)).runStatus, 'running');

  await api.relay('PATCH', `/api/orchestration/goals/${encodeURIComponent(goal.id)}`, {
    status: 'completed', result: 'Repo health is fine. https://github.com/classical91/agent-office/pull/9',
  });

  const finished = await execution(api, eventId);
  assert.equal(finished.runStatus, 'completed');
  const events = await (await api.as('GET', '/api/calendar/events')).json();
  const block = events.events.find(item => item.id === eventId);
  assert.equal(block.meta.resultUrl, 'https://github.com/classical91/agent-office/pull/9');
  assert.match(block.meta.runSummary, /Repo health is fine/);

  // The memory write is inside a try/catch, so a backend that rejects it loses
  // the completion summary silently. It did: the caller sent `created_at` where
  // createMemory reads `date`, and PostgreSQL refused the null.
  const memories = await (await api.as('GET', '/api/memories')).json();
  const recorded = memories.find(item => item.agent === 'codex' && /Repo health is fine/.test(item.content));
  assert.ok(recorded, 'a completed run leaves a completion summary in agent memory');
});

test('the partial unique index stops a duplicate execution on PostgreSQL', { skip }, async t => {
  const api = await startServer(t);
  const eventId = await createAgentBlock(api);
  const route = `/api/calendar/events/${encodeURIComponent(eventId)}/dispatch`;

  const [a, b] = await Promise.all([api.as('POST', route, {}), api.as('POST', route, {})]);
  assert.deepEqual([a.status, b.status].sort(), [202, 409], 'exactly one dispatch wins the race');

  const goals = await (await api.as('GET', '/api/orchestration/goals')).json();
  assert.equal(goals.filter(goal => goal.orchestration_calendar_event_id === eventId).length, 1);

  // A finished execution leaves the index, so the block can be run again.
  const goal = (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;
  await api.relay('PATCH', `/api/orchestration/goals/${encodeURIComponent(goal.id)}`, {
    status: 'failed', error: 'Transient failure.',
  });
  assert.equal((await api.as('POST', `/api/calendar/events/${encodeURIComponent(eventId)}/run`, { action: 'reset' })).status, 200);
  assert.equal((await api.as('POST', route, {})).status, 202, 'a retry is allowed once the old goal is finished');
});

test('approval on PostgreSQL resumes the same Penny session', { skip }, async t => {
  const api = await startServer(t);
  const eventId = await createAgentBlock(api, { title: 'Add a health endpoint' });
  await api.relay('POST', '/api/calendar/runs/due');
  const goal = (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;

  await api.relay('PATCH', `/api/orchestration/goals/${encodeURIComponent(goal.id)}`, {
    status: 'needs_approval', result: '[BUILD_APPROVAL_REQUIRED] one route and a test.',
  });
  const waiting = await execution(api, eventId);
  assert.equal(waiting.runStatus, 'needs_input');
  assert.equal(waiting.approvalId, goal.id);

  assert.equal((await api.as('POST', `/api/orchestration/goals/${encodeURIComponent(goal.id)}/approve`)).status, 200);
  const resumed = (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;
  assert.equal(resumed.id, goal.id, 'the same goal resumes');
  assert.equal(resumed.orchestration_session_key, goal.orchestration_session_key, 'and the same Penny session');
  assert.equal(resumed.orchestration_build_approved, true);
  assert.equal((await execution(api, eventId)).runStatus, 'running');
});

test('cancelling before the claim removes the goal from the queue on PostgreSQL', { skip }, async t => {
  const api = await startServer(t);
  const eventId = await createAgentBlock(api);
  await api.relay('POST', '/api/calendar/runs/due');

  assert.equal((await api.as('DELETE', `/api/calendar/events/${encodeURIComponent(eventId)}/dispatch`)).status, 200);
  const released = await execution(api, eventId);
  assert.equal(released.executionId, '');
  assert.equal((await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal, null);
});

test('a goal moves to workflow reference and back on PostgreSQL, and is never claimed there', { skip }, async t => {
  const api = await startServer(t);

  const inventory = await (await api.as('POST', '/api/orchestration/goals', {
    title: 'ChatGPT task scheduling', goal: '- Daily reflection: every day at 9 PM', priority: 'urgent',
  })).json();
  const moved = await api.as('POST', `/api/orchestration/goals/${encodeURIComponent(inventory.id)}/reference`, {});
  assert.equal(moved.status, 200, 'the reference move must succeed on PostgreSQL');
  const archiveId = (await moved.json()).archive.id;

  assert.equal((await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal, null);
  assert.deepEqual(await (await api.as('GET', '/api/orchestration/goals')).json(), []);

  const restored = await api.as('POST', `/api/workflows/archive/${encodeURIComponent(archiveId)}/restore`, {});
  assert.equal(restored.status, 200);
  const goal = (await restored.json()).goal;
  assert.equal(goal.orchestration_status, 'queued');
  assert.equal(goal.priority, 'urgent');

  // A live claim is never pulled out from under Penny.
  await api.relay('POST', '/api/orchestration/goals/claim');
  assert.equal((await api.as('POST', `/api/orchestration/goals/${encodeURIComponent(inventory.id)}/reference`, {})).status, 409);
});


test('news intake and attempt-fenced result writes round-trip on PostgreSQL', { skip }, async t => {
  const api = await startServer(t);
  const requestId = '00000000-0000-4000-8000-000000000003';
  const route = `/api/integrations/news-batches/${requestId}`;
  const input = { clientBatchId: `dashboard-top10-2026-11-16-ondemand-${requestId.replace(/-/g, '')}`,
    requestedAt: '2026-11-16T10:00:00.000Z', windowHours: 48, instructions: 'Prefer original sources.' };
  const responses = await Promise.all(Array.from({ length: 5 }, () => api.news('POST', route, input)));
  assert.ok(responses.every(response => response.status === 200));
  const tickets = await Promise.all(responses.map(response => response.json()));
  assert.equal(new Set(tickets.map(ticket => ticket.goalId)).size, 1);
  assert.equal((await (await api.as('GET', '/api/orchestration/goals')).json()).length, 1);
  const goal = (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;
  const resultRoute = `/api/orchestration/goals/${goal.id}`;
  assert.equal((await api.relay('PATCH', resultRoute, { status: 'completed', result: '{}', attempt: 99 })).status, 409);
  assert.equal((await api.relay('PATCH', resultRoute, { status: 'completed', result: '{"attempt":1}', attempt: 1 })).status, 200);
  assert.equal((await api.relay('PATCH', resultRoute, { status: 'failed', error: 'late', attempt: 1 })).status, 409);
  const receipt = await (await api.news('GET', route)).json();
  assert.equal(receipt.status, 'completed');
  assert.equal(receipt.execution.attempt, 1);
  assert.deepEqual(receipt.result, { attempt: 1 });
});

test('a goal abandoned after its last claim is failed on PostgreSQL, and a queued one is always claimable', { skip }, async t => {
  const api = await startServer(t);
  const { Client } = require('pg');
  const db = new Client({ connectionString: DATABASE_URL });
  await db.connect();
  t.after(() => db.end());

  const { id } = await (await api.as('POST', '/api/orchestration/goals', { goal: 'A long one.', priority: 'urgent' })).json();
  await api.relay('POST', '/api/orchestration/goals/claim');
  const claimedAgo = minutes => db.query(
    `UPDATE drops SET orchestration_attempts = 3, orchestration_claimed_at = NOW() - ($2::integer * INTERVAL '1 minute') WHERE id = $1`,
    [id, minutes]
  );
  const read = async () => (await (await api.as('GET', '/api/orchestration/goals')).json())[0];
  const claim = async () => (await (await api.relay('POST', '/api/orchestration/goals/claim')).json()).goal;

  await claimedAgo(30);
  assert.equal((await api.relay('POST', '/api/calendar/runs/due')).status, 200);
  assert.equal((await read()).orchestration_status, 'running');
  assert.equal(await claim(), null);

  await claimedAgo(61);
  assert.equal((await api.relay('POST', '/api/calendar/runs/due')).status, 200);
  assert.equal((await read()).orchestration_status, 'failed');

  await db.query(`UPDATE drops SET orchestration_status = 'queued' WHERE id = $1`, [id]);
  assert.equal((await claim()).id, id);
});
