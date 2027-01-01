'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { startTestServer } = require('./helpers/test-server.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const PASSPHRASE = 'open-mission-control';
const GATEWAY_TOKEN = 'gateway-token-long-enough';

async function startServer() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-orchestration-'));
  const buildEnv = port => {
    const environment = {
      ...process.env, PORT: String(port), PUBLIC_APP_URL: `http://127.0.0.1:${port}`,
      APP_TIMEZONE: 'UTC', DROPS_PASSPHRASE: PASSPHRASE, GATEWAY_TOKEN,
      DROPS_FILE: path.join(scratch, 'drops.json'), PROJECTS_FILE: path.join(scratch, 'projects.json'),
      AGENTS_FILE: path.join(scratch, 'agents.json'), MEMORIES_FILE: path.join(scratch, 'memories.json'),
      APP_SETTINGS_FILE: path.join(scratch, 'settings.json'), CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar.json'),
      STREAKS_FILE: path.join(scratch, 'streaks.json'), STREAK_DAYS_FILE: path.join(scratch, 'streak-days.json'),
      VISITS_FILE: path.join(scratch, 'visits.json'),
    };
    ['DATABASE_URL', 'DROPS_PASSPHRASE_HASH', 'SHORTCUTS_TOKEN'].forEach(key => delete environment[key]);
    return environment;
  };
  const server = await startTestServer({ serverPath: path.join(DIST, 'server.js'), cwd: DIST, buildEnv });
  const login = await fetch(`${server.origin}/api/session`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ passphrase: PASSPHRASE }),
  });
  return { ...server, scratch, cookie: login.headers.get('set-cookie').split(';')[0] };
}

function stop(server) {
  server.child.kill();
  fs.rmSync(server.scratch, { recursive: true, force: true });
}

test('a goal is queued, atomically claimed, completed, and exposed in the Outbox', async () => {
  const server = await startServer();
  try {
    const createdResponse = await fetch(`${server.origin}/api/orchestration/goals`, {
      method: 'POST', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: 'Inspect Market Dashboard and recommend one improvement.', priority: 'urgent', source_url: 'https://chatgpt.com/share/example' }),
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.agent, 'oss');
    assert.equal(created.orchestration_status, 'queued');
    assert.equal(created.priority, 'urgent');
    assert.equal(created.orchestration_rank, 1);
    assert.deepEqual(created.links, ['https://chatgpt.com/share/example']);
    assert.match(created.orchestration_session_key, /^agent:oss:mission-control-/);

    const claimResponse = await fetch(`${server.origin}/api/orchestration/goals/claim`, {
      method: 'POST', headers: { 'X-Gateway-Token': GATEWAY_TOKEN },
    });
    const claimed = (await claimResponse.json()).goal;
    assert.equal(claimed.id, created.id);
    assert.equal(claimed.orchestration_status, 'running');
    assert.equal(claimed.orchestration_attempts, 1);

    const emptyClaim = await fetch(`${server.origin}/api/orchestration/goals/claim`, {
      method: 'POST', headers: { 'X-Gateway-Token': GATEWAY_TOKEN },
    });
    assert.equal((await emptyClaim.json()).goal, null);

    const waitingResponse = await fetch(`${server.origin}/api/orchestration/goals/${created.id}`, {
      method: 'PATCH', headers: { 'X-Gateway-Token': GATEWAY_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'needs_approval', result: '[BUILD_APPROVAL_REQUIRED] Proposed scope.' }),
    });
    assert.equal(waitingResponse.status, 200);

    const approvedResponse = await fetch(`${server.origin}/api/orchestration/goals/${created.id}/approve`, {
      method: 'POST', headers: { Cookie: server.cookie },
    });
    assert.equal(approvedResponse.status, 200);
    assert.equal((await approvedResponse.json()).orchestration_build_approved, true);

    const reclaimedResponse = await fetch(`${server.origin}/api/orchestration/goals/claim`, {
      method: 'POST', headers: { 'X-Gateway-Token': GATEWAY_TOKEN },
    });
    const reclaimed = (await reclaimedResponse.json()).goal;
    assert.equal(reclaimed.id, created.id);
    assert.equal(reclaimed.orchestration_attempts, 2);

    const completedResponse = await fetch(`${server.origin}/api/orchestration/goals/${created.id}`, {
      method: 'PATCH', headers: { 'X-Gateway-Token': GATEWAY_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', result: 'Recommended action: improve the signal review panel.' }),
    });
    assert.equal(completedResponse.status, 200);

    const listResponse = await fetch(`${server.origin}/api/orchestration/goals`, { headers: { Cookie: server.cookie } });
    const [finished] = await listResponse.json();
    assert.equal(finished.orchestration_status, 'completed');
    assert.match(finished.orchestration_result, /signal review panel/);
  } finally {
    stop(server);
  }
});

test('urgent goals are claimed in the manually saved order', async () => {
  const server = await startServer();
  try {
    const createdIds = [];
    for (const goal of ['First created goal', 'Second created goal']) {
      const response = await fetch(`${server.origin}/api/orchestration/goals`, {
        method: 'POST', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
        body: JSON.stringify({ goal, priority: 'urgent' }),
      });
      assert.equal(response.status, 201);
      createdIds.push((await response.json()).id);
    }
    const reorder = await fetch(`${server.origin}/api/orchestration/goals/order`, {
      method: 'PUT', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: createdIds }),
    });
    assert.equal(reorder.status, 200);
    const claim = await fetch(`${server.origin}/api/orchestration/goals/claim`, {
      method: 'POST', headers: { 'X-Gateway-Token': GATEWAY_TOKEN },
    });
    const claimed = (await claim.json()).goal;
    assert.equal(claimed.content, 'First created goal');
    assert.equal(claimed.orchestration_rank, 2);
  } finally {
    stop(server);
  }
});

test('saved queued mission goals can be edited by Jason', async () => {
  const server = await startServer();
  try {
    const create = await fetch(`${server.origin}/api/orchestration/goals`, {
      method: 'POST', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: 'Original saved goal', priority: 'normal' }),
    });
    const created = await create.json();
    const edit = await fetch(`${server.origin}/api/orchestration/goals/${created.id}/edit`, {
      method: 'PATCH', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: 'Updated saved goal', priority: 'urgent', source_url: 'https://chatgpt.com/share/updated' }),
    });
    assert.equal(edit.status, 200);
    const updated = await edit.json();
    assert.equal(updated.content, 'Updated saved goal');
    assert.equal(updated.priority, 'urgent');
    assert.deepEqual(updated.links, ['https://chatgpt.com/share/updated']);
  } finally {
    stop(server);
  }
});

test('goals can be deleted from Mission Control unless Penny is mid-run', async () => {
  const server = await startServer();
  try {
    const create = goal => fetch(`${server.origin}/api/orchestration/goals`, {
      method: 'POST', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify(goal),
    }).then(response => response.json());
    const remove = id => fetch(`${server.origin}/api/orchestration/goals/${encodeURIComponent(id)}`, {
      method: 'DELETE', headers: { Cookie: server.cookie },
    });

    const saved = await create({ goal: 'Saved idea nobody wants any more', priority: 'normal' });
    const deleted = await remove(saved.id);
    assert.equal(deleted.status, 200);
    assert.equal((await deleted.json()).ok, true);
    const remaining = await (await fetch(`${server.origin}/api/orchestration/goals`, {
      headers: { Cookie: server.cookie },
    })).json();
    assert.equal(remaining.find(goal => goal.id === saved.id), undefined, 'the goal leaves the board entirely');

    // A goal the relay is holding stays put: deleting it would leave a live
    // Penny session reporting back to a row that no longer exists.
    const running = await create({ goal: 'Something Penny is working on', priority: 'urgent' });
    const claimed = await (await fetch(`${server.origin}/api/orchestration/goals/claim`, {
      method: 'POST', headers: { 'X-Gateway-Token': GATEWAY_TOKEN },
    })).json();
    assert.equal(claimed.goal.id, running.id);
    const refused = await remove(running.id);
    assert.equal(refused.status, 409);
    assert.match((await refused.json()).error, /working on this goal/);

    // A completed goal is history, and history can be cleared.
    await fetch(`${server.origin}/api/orchestration/goals/${encodeURIComponent(running.id)}`, {
      method: 'PATCH', headers: { 'X-Gateway-Token': GATEWAY_TOKEN, 'Content-Type': 'application/json' },
      body: JSON.stringify({ status: 'completed', result: 'Done.' }),
    });
    assert.equal((await remove(running.id)).status, 200);

    assert.equal((await remove('not-a-real-goal')).status, 404);
    const unauthorized = await fetch(`${server.origin}/api/orchestration/goals/${encodeURIComponent(saved.id)}`, {
      method: 'DELETE',
    });
    assert.equal(unauthorized.status, 401);
  } finally {
    stop(server);
  }
});

test('Penny claims only urgent Mission Control goals', async () => {
  const server = await startServer();
  try {
    const createdResponse = await fetch(`${server.origin}/api/orchestration/goals`, {
      method: 'POST', headers: { Cookie: server.cookie, 'Content-Type': 'application/json' },
      body: JSON.stringify({ goal: 'Keep this idea for later.', priority: 'normal' }),
    });
    assert.equal(createdResponse.status, 201);
    const created = await createdResponse.json();
    assert.equal(created.priority, 'normal');
    assert.equal(created.orchestration_status, 'queued');

    const claimResponse = await fetch(`${server.origin}/api/orchestration/goals/claim`, {
      method: 'POST', headers: { 'X-Gateway-Token': GATEWAY_TOKEN },
    });
    assert.equal((await claimResponse.json()).goal, null);
  } finally {
    stop(server);
  }
});

test('claim and completion endpoints reject browser sessions without the relay token', async () => {
  const server = await startServer();
  try {
    const claim = await fetch(`${server.origin}/api/orchestration/goals/claim`, { method: 'POST' });
    assert.equal(claim.status, 401);
    const patch = await fetch(`${server.origin}/api/orchestration/goals/not-real`, {
      method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'completed' }),
    });
    assert.equal(patch.status, 401);
  } finally {
    stop(server);
  }
});

test('build approval requires an authenticated Jason session and the waiting state', async () => {
  const server = await startServer();
  try {
    const unauthorized = await fetch(`${server.origin}/api/orchestration/goals/not-real/approve`, { method: 'POST' });
    assert.equal(unauthorized.status, 401);
    const wrongState = await fetch(`${server.origin}/api/orchestration/goals/not-real/approve`, {
      method: 'POST', headers: { Cookie: server.cookie },
    });
    assert.equal(wrongState.status, 409);
  } finally {
    stop(server);
  }
});

// The saved goals, edited while the server runs: file storage reads the file
// again for every request.
function editGoal(server, id, change) {
  const file = path.join(server.scratch, 'drops.json');
  const drops = JSON.parse(fs.readFileSync(file, 'utf8'));
  Object.assign(drops.find(drop => drop.id === id), change);
  fs.writeFileSync(file, JSON.stringify(drops));
}

const minutesAgo = minutes => new Date(Date.now() - minutes * 60000).toISOString();

test('a goal nobody ever reports on is failed, and can be approved and claimed however often it ran', async () => {
  const server = await startServer();
  const owner = { Cookie: server.cookie, 'Content-Type': 'application/json' };
  const relay = { 'X-Gateway-Token': GATEWAY_TOKEN, 'Content-Type': 'application/json' };
  const claim = async () => (await (await fetch(`${server.origin}/api/orchestration/goals/claim`, { method: 'POST', headers: relay })).json()).goal;
  const sweep = () => fetch(`${server.origin}/api/calendar/runs/due`, { method: 'POST', headers: relay });
  const read = async () => (await (await fetch(`${server.origin}/api/orchestration/goals`, { headers: owner })).json())[0];
  try {
    const { id } = await (await fetch(`${server.origin}/api/orchestration/goals`, {
      method: 'POST', headers: owner, body: JSON.stringify({ goal: 'A long one.', priority: 'urgent' }),
    })).json();
    await claim();

    editGoal(server, id, { orchestration_attempts: 3, orchestration_claimed_at: minutesAgo(30) });
    await sweep();
    assert.equal((await read()).orchestration_status, 'running', 'a third attempt is given its full run');
    assert.equal(await claim(), null, 'and is not handed out a fourth time');

    editGoal(server, id, { orchestration_claimed_at: minutesAgo(61) });
    await sweep();
    const failed = await read();
    assert.equal(failed.orchestration_status, 'failed');
    assert.match(failed.orchestration_error, /never reported back/);

    // A goal in the queue is there because a person put it there.
    editGoal(server, id, { orchestration_status: 'queued' });
    assert.equal((await claim()).id, id);
  } finally {
    stop(server);
  }
});

test('the relay can report a long cron list and a long result', async () => {
  const server = await startServer();
  const relay = { 'X-Gateway-Token': GATEWAY_TOKEN, 'Content-Type': 'application/json' };
  try {
    const cron_jobs = Array.from({ length: 300 }, (_, i) => ({
      id: `job-${i}`, name: `Job ${i}`, description: 'd'.repeat(400), enabled: true, schedule: { kind: 'cron', expr: '0 9 * * *' },
    }));
    const beat = await fetch(`${server.origin}/api/gateway/heartbeat`, {
      method: 'POST', headers: relay, body: JSON.stringify({ host: 'desk', agents: [], cron_jobs }),
    });
    assert.equal(beat.status, 200);
    assert.equal((await beat.json()).cron_jobs, 300);
  } finally {
    stop(server);
  }
});
