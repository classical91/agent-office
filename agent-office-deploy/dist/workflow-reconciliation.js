'use strict';

// Workflow verification as a service inside the existing server: receipt
// intake, receipts derived from Penny's goal completions, the bounded sweep
// that runs pending checks, and the HTTP routes. Server-side only.
//
// It is an observer. Nothing here changes a goal, re-runs an agent, retries a
// publish, trade or deployment, or tells Penny anything: in V1 ("shadow")
// verification records and displays its findings and Penny keeps every
// decision about retrying, escalating or asking Jason. There is no timer of
// its own: checks run when a receipt arrives, when the desktop relay's
// heartbeat lands (every 30 seconds while it is running), once at boot, and
// when Jason asks for a re-check. Pending work lives in the database, so a
// restart resumes it.

const receipts = require('./execution-receipts.js');
const verification = require('./workflow-verification.js');
const registry = require('./repository-registry.js');
const { createGithubAdapter } = require('./verification-adapters/github.js');
const { createFarmbotAdapter } = require('./verification-adapters/farmbot.js');

const MODES = ['off', 'shadow'];
const SWEEP_LIMIT = 5;
const LEASE_MS = 2 * 60 * 1000;
const PRUNE_EVERY_MS = 6 * 60 * 60 * 1000;

function modeFrom(env) {
  const value = String(env.WORKFLOW_VERIFICATION || 'off').trim().toLowerCase();
  return MODES.includes(value) ? value : 'off';
}

function lenientEvidence(raw) {
  const evidence = {};
  for (const [key, value] of Object.entries(raw || {})) {
    try { Object.assign(evidence, receipts.cleanEvidence({ [key]: value })); } catch { /* a malformed field is simply not evidence */ }
  }
  return evidence;
}

// A structured receipt inside Penny's free-text result: the whole result as
// JSON with a `workflow` (or a `verification_receipt` object), or a fenced
// ```json block holding one.
function structuredReceipt(result) {
  const candidates = [String(result || '').trim()];
  for (const match of String(result || '').matchAll(/```json\s*([\s\S]*?)```/g)) candidates.push(match[1].trim());
  for (const candidate of candidates) {
    let parsed;
    try { parsed = JSON.parse(candidate); } catch { continue; }
    if (parsed && typeof parsed === 'object' && parsed.verification_receipt && typeof parsed.verification_receipt === 'object') return parsed.verification_receipt;
    if (parsed && typeof parsed === 'object' && typeof parsed.workflow === 'string') return parsed;
  }
  return null;
}

// What Penny's completion report amounts to as a receipt. The key is the
// goal and its claim attempt, so a relay retrying the same report never makes
// a second receipt.
function submissionFromGoal(goal, { isNewsGoal, newsSpec }) {
  const attempt = Math.max(1, Number(goal.orchestration_attempts) || 1);
  const base = { idempotency_key: `goal:${goal.id}:attempt:${attempt}`, goal_id: goal.id, attempt, reported_status: 'completed' };
  if (isNewsGoal(goal.id)) {
    let result = {};
    try { result = JSON.parse(goal.orchestration_result) || {}; } catch {}
    const spec = newsSpec(goal) || {};
    const farmclaw = result.farmclaw && typeof result.farmclaw === 'object' ? result.farmclaw : {};
    return {
      ...base, workflow: 'farmbot-news-batch', repository: 'classical91/farm-bot', agent: 'commentfarm',
      run_id: typeof farmclaw.executionId === 'string' ? farmclaw.executionId.slice(0, 200) : '',
      evidence: lenientEvidence({ batch_id: result.batchId, client_batch_id: result.clientBatchId, revision: result.revision,
        payload_hash: result.payloadHash, execution_id: farmclaw.executionId }),
      expected: spec.clientBatchId ? { client_batch_id: spec.clientBatchId } : {},
    };
  }
  const structured = structuredReceipt(goal.orchestration_result);
  if (structured) {
    const candidate = { agent: 'oss', ...structured, ...base, evidence: lenientEvidence(structured.evidence) };
    try { receipts.normalizeSubmission(candidate, { source: 'goal' }); return candidate; } catch { /* fall through to a plain report */ }
  }
  return { ...base, workflow: 'goal-report', agent: 'oss', evidence: {} };
}

function createVerificationService({ store, env = process.env, deployed = true, adapters = null, log = console, isNewsGoal = () => false, newsSpec = () => ({}) }) {
  const mode = modeFrom(env);
  const retryBaseMs = Math.max(1000, Number(env.VERIFICATION_RETRY_BASE_MS) || verification.BASE_RETRY_MS);
  const maxAttempts = Math.min(50, Math.max(1, Number(env.VERIFICATION_MAX_ATTEMPTS) || verification.MAX_ATTEMPTS));
  const retentionDays = Math.max(7, Number(env.VERIFICATION_RETENTION_DAYS) || 180);
  const sources = adapters || {
    github: createGithubAdapter({ env, deployed }),
    farmbot: createFarmbotAdapter({ env, deployed }),
  };
  let sweeping = null;
  let rerun = false;
  let lastPrune = 0;

  async function submit(raw, source) {
    const submission = receipts.normalizeSubmission(raw, { source });
    const { created, receipt } = await store.insert(receipts.newReceipt(submission));
    if (!created && receipt.submission_hash !== receipts.submissionHash(submission)) {
      throw new receipts.ReceiptError(409, 'This idempotency_key already has a receipt with different content.');
    }
    if (created) kick();
    return { created, receipt };
  }

  async function sweepOnce() {
    const now = new Date();
    if (Date.now() - lastPrune > PRUNE_EVERY_MS) {
      lastPrune = Date.now();
      const removed = await store.prune(new Date(now.getTime() - retentionDays * 86400000));
      if (removed) log.log(`Workflow verification: pruned ${removed} receipt(s) older than ${retentionDays} days.`);
    }
    const due = await store.claimDue({ now, limit: SWEEP_LIMIT, leaseMs: LEASE_MS });
    for (const receipt of due) {
      let patch;
      try {
        patch = await verification.verifyOnce(receipt, { adapters: sources, now: new Date(), maxAttempts, retryBaseMs });
      } catch (error) {
        // A bug or an unexpected shape: record it as unverifiable rather than
        // leaving the lease to expire and retrying forever.
        log.error(`Workflow verification of ${receipt.id} failed unexpectedly: ${error.message}`);
        patch = { verification_status: 'unverified', verification_reason: 'The verifier hit an unexpected error; re-check after it is fixed.',
          observed_evidence: receipt.observed_evidence || {}, checks: [], verify_attempts: (receipt.verify_attempts || 0) + 1,
          next_verify_at: new Date().toISOString(), last_verified_at: new Date().toISOString() };
      }
      await store.complete(receipt.id, receipt.lease_token, patch);
    }
    return due.length;
  }

  // Single-flight: overlapping heartbeats join the running sweep and ask for
  // one more pass instead of starting their own.
  function sweep() {
    if (mode === 'off') return Promise.resolve(0);
    if (sweeping) { rerun = true; return sweeping; }
    sweeping = (async () => {
      let total = 0;
      do {
        rerun = false;
        total += await sweepOnce();
      } while (rerun);
      return total;
    })().catch(error => { log.error(`Workflow verification sweep failed: ${error.message}`); return 0; })
      .finally(() => { sweeping = null; });
    return sweeping;
  }

  function kick() { if (mode !== 'off') setImmediate(() => { sweep(); }); }

  async function recordGoalCompletion(goal) {
    if (mode === 'off' || !goal || goal.orchestration_status !== 'completed') return null;
    try {
      return (await submit(submissionFromGoal(goal, { isNewsGoal, newsSpec }), 'goal')).receipt;
    } catch (error) {
      // Never let the observer break Penny's write-back.
      log.error(`Workflow verification could not record goal ${goal.id}: ${error.message}`);
      return null;
    }
  }

  function present(receipt) {
    const workflow = registry.findWorkflow(receipt.workflow);
    return { ...receipts.toClient(receipt), workflow_label: workflow ? workflow.label : receipt.workflow, links: verification.evidenceLinks(receipt) };
  }

  async function overview({ goalId = '' } = {}) {
    const payload = {
      mode, generated_at: new Date().toISOString(),
      adapters: Object.fromEntries(Object.entries(sources).map(([name, adapter]) => [name, { configured: adapter.configured() }])),
      registry: registry.publicRegistry(),
    };
    if (mode === 'off') return { ...payload, summary: null, receipts: [] };
    const [summary, list] = await Promise.all([store.summary(), store.list({ limit: 100, goalId })]);
    return { ...payload, summary, receipts: list.map(present) };
  }

  return {
    mode, submit, sweep, kick, recordGoalCompletion, overview,
    async detail(id) {
      const receipt = await store.get(id);
      return receipt ? { ...present(receipt), events: await store.events(id) } : null;
    },
    async recheck(id) {
      const receipt = await store.recheck(id);
      if (receipt) kick();
      return receipt ? present(receipt) : null;
    },
  };
}

async function handleVerificationApi({ req, res, pathname, searchParams, service, requireDropsAuth, requireGatewayToken, readJsonBody, sendJson }) {
  if (pathname !== '/api/verification' && !pathname.startsWith('/api/verification/')) return false;
  res.setHeader('Cache-Control', 'no-store');
  const segments = pathname.slice('/api/verification'.length).split('/').filter(Boolean).map(decodeURIComponent);

  // Jason reads; the relay submits. Neither can set a verification result.
  if (req.method === 'GET' && !segments.length) {
    if (!requireDropsAuth(res, req)) return true;
    sendJson(res, 200, await service.overview({ goalId: String(searchParams.get('goal_id') || '').slice(0, 200) }));
    return true;
  }
  if (req.method === 'POST' && segments.length === 1 && segments[0] === 'receipts') {
    if (!requireGatewayToken(res, req)) return true;
    if (service.mode === 'off') { sendJson(res, 503, { error: 'Workflow verification is off. Set WORKFLOW_VERIFICATION=shadow to accept receipts.' }); return true; }
    try {
      const { created, receipt } = await service.submit(await readJsonBody(req, 32 * 1024), 'relay');
      sendJson(res, created ? 201 : 200, { duplicate: !created, receipt: receipts.toClient(receipt) });
    } catch (error) {
      if (!(error instanceof receipts.ReceiptError)) throw error;
      sendJson(res, error.statusCode, { error: error.message });
    }
    return true;
  }
  if (segments[0] === 'receipts' && segments.length === 2 && req.method === 'GET') {
    if (!requireDropsAuth(res, req)) return true;
    const detail = service.mode === 'off' ? null : await service.detail(segments[1]);
    sendJson(res, detail ? 200 : 404, detail || { error: 'Receipt not found.' });
    return true;
  }
  // Re-running the read-only check is the one action offered; it cannot
  // repeat the work being checked.
  if (segments[0] === 'receipts' && segments.length === 3 && segments[2] === 'recheck' && req.method === 'POST') {
    if (!requireDropsAuth(res, req)) return true;
    if (service.mode === 'off') { sendJson(res, 503, { error: 'Workflow verification is off.' }); return true; }
    const receipt = await service.recheck(segments[1]);
    sendJson(res, receipt ? 200 : 404, receipt || { error: 'Receipt not found.' });
    return true;
  }
  sendJson(res, 405, { error: 'Method not allowed.' });
  return true;
}

module.exports = { createVerificationService, handleVerificationApi, submissionFromGoal, structuredReceipt, modeFrom };
