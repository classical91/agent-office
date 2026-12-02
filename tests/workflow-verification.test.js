'use strict';

// The verification rules, without a server: what counts as verified, what is
// a contradiction, and what is merely unknown.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const V = require('../agent-office-deploy/dist/workflow-verification.js');
const R = require('../agent-office-deploy/dist/execution-receipts.js');
const { checkUrl, getJson } = require('../agent-office-deploy/dist/verification-adapters/http.js');

const DIST = path.resolve(__dirname, '..', 'agent-office-deploy', 'dist');
const SHA = 'a'.repeat(40);

function receipt(overrides = {}) {
  const submission = R.normalizeSubmission({
    idempotency_key: 'k-1', workflow: 'github-pull-request', repository: 'classical91/market-dashboard',
    agent: 'codex', evidence: { pull_request: 12 }, ...overrides,
  });
  return R.newReceipt(submission);
}

function pr(overrides = {}) {
  return {
    pull: { number: 12, state: 'open', merged: false, merged_at: null, head_sha: SHA, head_ref: 'fix', base_ref: 'main',
      base_repository: 'classical91/market-dashboard', html_url: 'https://github.com/classical91/market-dashboard/pull/12', ...overrides.pull },
    commits: overrides.commits || [SHA],
    check_runs: overrides.check_runs || [{ id: 1, name: 'build', status: 'completed', conclusion: 'success', html_url: '' }],
    statuses: overrides.statuses || [],
  };
}

const stub = observation => ({ configured: () => true, observe: async () => observation });

test('a pull request with passing CI in the right repository is verified', () => {
  const result = V.evaluateGithub(receipt(), pr());
  assert.equal(result.status, 'verified');
  assert.ok(result.checks.every(item => item.state === 'pass'));
});

test('evidence from another repository or a commit outside the PR fails', () => {
  assert.equal(V.evaluateGithub(receipt(), pr({ pull: { base_repository: 'someone/else' } })).status, 'failed');
  const outside = V.evaluateGithub(receipt({ evidence: { pull_request: 12, commit_sha: 'b'.repeat(40) } }), pr());
  assert.equal(outside.status, 'failed');
  assert.match(outside.reason, /not in pull request/);
  assert.equal(V.evaluateGithub(receipt({ evidence: { pull_request: 12, commit_sha: SHA.slice(0, 7) } }), pr()).status, 'verified');
});

test('failed, cancelled or still-running CI never verifies', () => {
  const failing = V.evaluateGithub(receipt(), pr({ check_runs: [{ id: 1, name: 'build', status: 'completed', conclusion: 'failure' }] }));
  assert.equal(failing.status, 'failed');
  const cancelled = V.evaluateGithub(receipt(), pr({ check_runs: [{ id: 1, name: 'build', status: 'completed', conclusion: 'cancelled' }] }));
  assert.equal(cancelled.status, 'failed');
  assert.equal(V.evaluateGithub(receipt(), pr({ check_runs: [{ id: 1, name: 'build', status: 'in_progress', conclusion: null }] })).status, 'pending');
});

test('no CI, or only skipped checks, is unverified rather than verified', () => {
  assert.equal(V.evaluateGithub(receipt(), pr({ check_runs: [] })).status, 'unverified');
  assert.equal(V.evaluateGithub(receipt(), pr({ check_runs: [{ id: 1, name: 'build', status: 'completed', conclusion: 'skipped' }] })).status, 'unverified');
});

test('a skipped or missing required check cannot produce a verified build', () => {
  // agent-office requires the "test" job.
  const office = overrides => receipt({ repository: 'classical91/agent-office', ...overrides });
  const pull = { base_repository: 'classical91/agent-office' };
  const skipped = V.evaluateGithub(office(), pr({ pull, check_runs: [
    { id: 1, name: 'test', status: 'completed', conclusion: 'skipped' },
    { id: 2, name: 'lint', status: 'completed', conclusion: 'success' }] }));
  assert.equal(skipped.status, 'failed');
  assert.match(skipped.reason, /"test" did not pass \(skipped\)/);
  assert.equal(V.evaluateGithub(office(), pr({ pull, check_runs: [{ id: 2, name: 'lint', status: 'completed', conclusion: 'success' }] })).status, 'pending');
  // A re-run supersedes the earlier failure of the same check.
  assert.equal(V.evaluateGithub(office(), pr({ pull, check_runs: [
    { id: 1, name: 'test', status: 'completed', conclusion: 'failure' },
    { id: 5, name: 'test', status: 'completed', conclusion: 'success' }] })).status, 'verified');
});

test('scope: a PR task need not be merged, a merge task must be', () => {
  assert.equal(V.evaluateGithub(receipt(), pr()).status, 'verified');
  const merge = receipt({ workflow: 'github-merge' });
  assert.equal(V.evaluateGithub(merge, pr()).status, 'pending');
  assert.equal(V.evaluateGithub(merge, pr({ pull: { merged: true, state: 'closed' } })).status, 'verified');
  assert.equal(V.evaluateGithub(merge, pr({ pull: { state: 'closed' } })).status, 'failed');
  assert.equal(V.evaluateGithub(receipt(), pr({ pull: { state: 'closed' } })).status, 'failed');
});

function farmbotReceipt(overrides = {}) {
  return R.newReceipt(R.normalizeSubmission({
    idempotency_key: 'news-1', workflow: 'farmbot-news-batch', repository: 'classical91/farm-bot', agent: 'commentfarm',
    evidence: { batch_id: `fnb_${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}`, revision: 2, payload_hash: R.sha256({ items: [1] }) },
    expected: { client_batch_id: 'dashboard-top10-x' }, ...overrides,
  }));
}

function batch(overrides = {}) {
  const payload = overrides.payload || { items: [1] };
  return { found: true, batch_id: `fnb_${'1'.repeat(8)}-1111-4111-8111-${'1'.repeat(12)}`, client_batch_id: 'dashboard-top10-x',
    revision: 2, payload_hash: R.sha256(payload), status: 'validated', persisted: true, validated: true, payload, ...overrides };
}

test('FarmBot read-back that matches and re-hashes is verified', () => {
  assert.equal(V.evaluateFarmbot(farmbotReceipt(), batch()).status, 'verified');
});

test('FarmBot contradictions fail: missing, wrong request, revision, hash or tampered payload', () => {
  assert.equal(V.evaluateFarmbot(farmbotReceipt(), { found: false }).status, 'failed');
  assert.equal(V.evaluateFarmbot(farmbotReceipt(), batch({ client_batch_id: 'dashboard-top10-other' })).status, 'failed');
  assert.equal(V.evaluateFarmbot(farmbotReceipt(), batch({ revision: 3 })).status, 'failed');
  assert.equal(V.evaluateFarmbot(farmbotReceipt({ evidence: { batch_id: batch().batch_id, revision: 2, payload_hash: `sha256:${'0'.repeat(64)}` } }), batch()).status, 'failed');
  const tampered = batch({ payload: { items: [2] }, payload_hash: R.sha256({ items: [1] }) });
  const result = V.evaluateFarmbot(farmbotReceipt(), tampered);
  assert.equal(result.status, 'failed');
  assert.match(result.reason, /re-hash/);
});

test('verifyOnce: no evidence, no adapter or no credential is unverified, never verified', async () => {
  const none = await V.verifyOnce(receipt({ evidence: {} }), { adapters: { github: stub({ outcome: 'observed', data: pr() }) } });
  assert.equal(none.verification_status, 'unverified');
  assert.match(none.verification_reason, /without pull_request evidence/);
  const report = await V.verifyOnce(R.newReceipt(R.normalizeSubmission({ idempotency_key: 'goal-x', workflow: 'goal-report' })), { adapters: {} });
  assert.equal(report.verification_status, 'unverified');
  const planned = await V.verifyOnce(receipt({ workflow: 'deployment', evidence: { deployment_id: 'd1' } }), { adapters: {} });
  assert.equal(planned.verification_status, 'unverified');
  const unconfigured = await V.verifyOnce(receipt(), { adapters: { github: stub({ outcome: 'not_configured', reason: 'no token' }) } });
  assert.equal(unconfigured.verification_status, 'unverified');
});

test('verifyOnce: an unavailable source retries with backoff, then gives up as unverified', async () => {
  const down = { github: stub({ outcome: 'unavailable', transient: true, reason: 'GitHub: Source timed out.' }) };
  const now = new Date('2026-12-01T00:00:00Z');
  const first = await V.verifyOnce(receipt(), { adapters: down, now });
  assert.equal(first.verification_status, 'pending');
  assert.equal(Date.parse(first.next_verify_at) - now.getTime(), 60000);
  const later = await V.verifyOnce({ ...receipt(), verify_attempts: 3 }, { adapters: down, now });
  assert.equal(Date.parse(later.next_verify_at) - now.getTime(), 8 * 60000);
  const last = await V.verifyOnce({ ...receipt(), verify_attempts: V.MAX_ATTEMPTS - 1 }, { adapters: down, now });
  assert.equal(last.verification_status, 'unverified');
  assert.match(last.verification_reason, /Gave up/);
  assert.equal(V.retryDelay(30), 60 * 60 * 1000, 'backoff is capped at an hour');
  const permanent = await V.verifyOnce(receipt(), { adapters: { github: stub({ outcome: 'unavailable', transient: false, reason: 'refused' }) } });
  assert.equal(permanent.verification_status, 'unverified', 'a refused credential is not a failed task');
});

test('stored reasons never carry credentials', () => {
  const text = V.redact('GitHub said Bearer ghp_abcdefghijklmnopqrstuvwxyz0123 and token=s3cr3t github_pat_11ABCDEFGHIJKLMNOPQRSTUV_xyz');
  assert.doesNotMatch(text, /ghp_|s3cr3t|github_pat_/);
  assert.match(V.redact(`batch fnb_${'1'.repeat(36)}`), /fnb_1/, 'IDs are evidence, not secrets');
});

test('adapters can only GET allowlisted HTTPS hosts', async () => {
  assert.throws(() => checkUrl('https://evil.example/x', { allowedHosts: ['api.github.com'], deployed: true }), /allowlist/);
  assert.throws(() => checkUrl('http://api.github.com/x', { allowedHosts: ['api.github.com'], deployed: true }), /HTTPS/);
  assert.throws(() => checkUrl('http://127.0.0.1:9/x', { allowedHosts: ['127.0.0.1:9'], deployed: true }), /HTTPS/);
  assert.doesNotThrow(() => checkUrl('http://127.0.0.1:9/x', { allowedHosts: ['127.0.0.1:9'], deployed: false }));
  const seen = [];
  const fetchImpl = async (url, options) => { seen.push(options); return new Response('{"ok":true}', { status: 200 }); };
  await getJson('https://api.github.com/x', { allowedHosts: ['api.github.com'], fetchImpl });
  assert.equal(seen[0].method, 'GET');
  assert.equal(seen[0].redirect, 'error');
  // Nothing in the adapters can choose another method.
  for (const file of fs.readdirSync(path.join(DIST, 'verification-adapters'))) {
    const source = fs.readFileSync(path.join(DIST, 'verification-adapters', file), 'utf8');
    assert.doesNotMatch(source, /method:\s*'(POST|PUT|PATCH|DELETE)'/i, file);
    assert.doesNotMatch(source, /\bmethod:\s*[a-z]/i, `${file} must not take the method from a variable`);
  }
});
