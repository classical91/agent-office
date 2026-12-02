'use strict';

// Receipt intake and the file-backed store: what a receipt may contain, how a
// repeat is recognised, and that leases keep two checks off one receipt.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const R = require('../agent-office-deploy/dist/execution-receipts.js');
const { submissionFromGoal, structuredReceipt } = require('../agent-office-deploy/dist/workflow-reconciliation.js');
const { contentFor, isNewsGoal, specFor } = require('../agent-office-deploy/dist/news-batch-integration.js');

const base = { idempotency_key: 'run-1', workflow: 'github-pull-request', repository: 'classical91/farm-bot', agent: 'codex', evidence: { pull_request: 4 } };

test('intake accepts only registered repositories, workflows and well-formed evidence', () => {
  const ok = R.normalizeSubmission(base);
  assert.equal(ok.repository, 'classical91/farm-bot');
  assert.deepEqual(ok.requirements.required_checks.length, 2);
  assert.equal(ok.delivery_status, 'unknown');
  assert.equal(ok.telemetry, null, 'cost is unknown, not zero');
  const refuse = (input, pattern) => assert.throws(() => R.normalizeSubmission(input), error => error.statusCode === 422 && pattern.test(error.message));
  refuse({ ...base, repository: 'someone/else' }, /Unknown repository/);
  refuse({ ...base, workflow: 'rm-rf' }, /Unknown workflow/);
  refuse({ ...base, repository: 'classical91/main-hub', workflow: 'farmbot-news-batch' }, /not registered for/);
  refuse({ ...base, evidence: { pull_request: 'https://evil.example' } }, /pull_request is malformed/);
  refuse({ ...base, reported_status: 'failed' }, /reported_status/);
  refuse({ ...base, idempotency_key: '' }, /idempotency_key/);
  refuse({ ...base, schema_version: 2 }, /schema_version/);
  // Unknown fields are dropped, not stored.
  assert.deepEqual(R.normalizeSubmission({ ...base, evidence: { pull_request: 4, url: 'https://x' } }).reported_evidence, { pull_request: 4 });
});

test('the submission hash ignores key order and the source, and changes with content', () => {
  const a = R.normalizeSubmission(base);
  const b = R.normalizeSubmission({ evidence: { pull_request: 4 }, agent: 'codex', repository: 'classical91/farm-bot', workflow: 'github-pull-request', idempotency_key: 'run-1' }, { source: 'goal' });
  assert.equal(R.submissionHash(a), R.submissionHash(b));
  assert.notEqual(R.submissionHash(a), R.submissionHash(R.normalizeSubmission({ ...base, evidence: { pull_request: 5 } })));
});

test('telemetry is kept only when a provider reported numbers', () => {
  assert.deepEqual(R.normalizeSubmission({ ...base, telemetry: { provider: 'openai', input_tokens: 10, output_tokens: 5 } }).telemetry,
    { provider: 'openai', input_tokens: 10, output_tokens: 5, cost_usd: null });
  assert.equal(R.normalizeSubmission({ ...base, telemetry: { provider: 'openai' } }).telemetry, null);
});

function fileStore(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'receipts-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return R.createFileReceiptStore(path.join(dir, 'receipts.json'));
}

test('file store: concurrent inserts of one key create one receipt', async t => {
  const store = fileStore(t);
  const results = await Promise.all(Array.from({ length: 8 }, () => store.insert(R.newReceipt(R.normalizeSubmission(base)))));
  assert.equal(results.filter(item => item.created).length, 1);
  assert.equal(new Set(results.map(item => item.receipt.id)).size, 1);
  assert.equal((await store.list()).length, 1);
  assert.equal((await store.events(results[0].receipt.id)).length, 1);
});

test('file store: a lease keeps a receipt to one checker, and a stale lease cannot write', async t => {
  const store = fileStore(t);
  const { receipt } = await store.insert(R.newReceipt(R.normalizeSubmission(base)));
  const [first, second] = await Promise.all([store.claimDue({ limit: 5 }), store.claimDue({ limit: 5 })]);
  assert.equal(first.length + second.length, 1);
  const claimed = first[0] || second[0];
  const patch = { verification_status: 'verified', verification_reason: 'ok', observed_evidence: {}, checks: [], verify_attempts: 1,
    next_verify_at: new Date().toISOString(), last_verified_at: new Date().toISOString() };
  assert.equal(await store.complete(receipt.id, 'not-the-lease', patch), null);
  assert.equal((await store.complete(receipt.id, claimed.lease_token, patch)).verification_status, 'verified');
  assert.deepEqual(await store.summary(), { pending: 0, verified: 1, failed: 0, unverified: 0 });
  // An expired lease is reclaimable after a restart.
  const again = await store.recheck(receipt.id);
  assert.equal(again.verification_status, 'pending');
  await store.claimDue({ leaseMs: 1 });
  await new Promise(resolve => setTimeout(resolve, 5));
  assert.equal((await store.claimDue({})).length, 1);
  assert.deepEqual((await store.events(receipt.id)).map(item => item.to_status), ['pending', 'verified', 'pending']);
});

test('file store: retention prunes only settled receipts', async t => {
  const store = fileStore(t);
  await store.insert(R.newReceipt(R.normalizeSubmission(base)));
  assert.equal(await store.prune(new Date(Date.now() + 1000)), 0, 'pending work is never pruned');
});

function goal(overrides) {
  return { id: 'goal-1', orchestration_status: 'completed', orchestration_attempts: 2, orchestration_result: '', ...overrides };
}

test('a Penny completion without structured evidence becomes an unverifiable goal report', () => {
  const submission = submissionFromGoal(goal({ orchestration_result: 'All done, trust me.' }), { isNewsGoal, newsSpec: specFor });
  assert.equal(submission.workflow, 'goal-report');
  assert.equal(submission.idempotency_key, 'goal:goal-1:attempt:2');
});

test('a structured receipt in Penny\'s result is used, with the goal fixing its key', () => {
  const result = 'Fixed it.\n```json\n{"workflow":"github-pull-request","repository":"classical91/agent-office","agent":"claude-code","idempotency_key":"spoofed","evidence":{"pull_request":7,"commit_sha":"abc1234"}}\n```';
  assert.equal(structuredReceipt(result).workflow, 'github-pull-request');
  const submission = submissionFromGoal(goal({ orchestration_result: result }), { isNewsGoal, newsSpec: specFor });
  assert.equal(submission.workflow, 'github-pull-request');
  assert.equal(submission.idempotency_key, 'goal:goal-1:attempt:2');
  assert.equal(submission.goal_id, 'goal-1');
  assert.equal(submission.evidence.pull_request, 7);
  // An invalid structured receipt falls back to a plain report.
  const bad = submissionFromGoal(goal({ orchestration_result: '{"workflow":"github-pull-request","repository":"nope/nope"}' }), { isNewsGoal, newsSpec: specFor });
  assert.equal(bad.workflow, 'goal-report');
});

test('a news goal expects the batch its request named, whatever the agent reports', () => {
  const requestId = '00000000-0000-4000-8000-000000000009';
  const clientBatchId = `dashboard-top10-2026-11-16-ondemand-${requestId.replace(/-/g, '')}`;
  const content = contentFor(requestId, { clientBatchId, requestedAt: '2026-11-16T10:00:00.000Z', windowHours: 24, instructions: '' });
  const submission = submissionFromGoal(goal({ id: `goal-news-${requestId}`, content, orchestration_attempts: 1,
    orchestration_result: JSON.stringify({ attempt: 1, clientBatchId: 'dashboard-top10-other', farmclaw: { agentId: 'commentfarm', executionId: 'run-9' },
      batchId: `fnb_${'2'.repeat(8)}-2222-4222-8222-${'2'.repeat(12)}`, revision: 1, payloadHash: `sha256:${'a'.repeat(64)}` }) }), { isNewsGoal, newsSpec: specFor });
  assert.equal(submission.workflow, 'farmbot-news-batch');
  assert.equal(submission.expected.client_batch_id, clientBatchId);
  assert.equal(submission.evidence.client_batch_id, 'dashboard-top10-other');
  assert.equal(submission.run_id, 'run-9');
  assert.equal(R.normalizeSubmission(submission, { source: 'goal' }).requirements.client_batch_id, clientBatchId);
});
