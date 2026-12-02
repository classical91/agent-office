'use strict';

// The verification rules. Deterministic and side-effect free: given a receipt
// and what an adapter observed, decide one of
//
//   verified    every required piece of evidence was independently confirmed
//   failed      the authoritative source contradicts the report
//   pending     not decidable yet (CI still running, source briefly down)
//   unverified  cannot be decided: no evidence, no adapter, no credential,
//               or the source stayed unavailable
//
// Three rules run through all of it:
//   - Missing evidence is never success. A completion report with nothing to
//     check is unverified.
//   - Missing access is never failure. An unreachable source or an absent
//     credential is unverified (or pending while retrying), not failed.
//   - Only the task's own scope is required. A pull-request task does not have
//     to be merged; a merge task does.

const { canonicalJson, sha256 } = require('./execution-receipts.js');
const registry = require('./repository-registry.js');

const PASSING = new Set(['success']);
const FAILING = new Set(['failure', 'cancelled', 'timed_out', 'action_required', 'startup_failure', 'stale']);

const BASE_RETRY_MS = 60 * 1000;
const MAX_RETRY_MS = 60 * 60 * 1000;
const MAX_ATTEMPTS = 10;

function retryDelay(attempts, baseMs = BASE_RETRY_MS) {
  return Math.min(baseMs * 2 ** Math.max(0, attempts - 1), MAX_RETRY_MS);
}

// Stored text never carries a credential, even one a source echoed.
function redact(value) {
  return String(value == null ? '' : value)
    .replace(/\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})\b/g, '[redacted]')
    .replace(/\bBearer\s+[^\s"']+/gi, 'Bearer [redacted]')
    .replace(/\b(token|key|secret|password|apikey)=([^\s&"']+)/gi, '$1=[redacted]')
    .slice(0, 500);
}

const check = (name, state, detail) => ({ name, state, detail: redact(detail) });

function overall(checks, passReason) {
  const failed = checks.find(item => item.state === 'fail');
  if (failed) return { status: 'failed', reason: failed.detail };
  const pending = checks.find(item => item.state === 'pending');
  if (pending) return { status: 'pending', reason: pending.detail };
  const unknown = checks.find(item => item.state === 'unknown');
  if (unknown) return { status: 'unverified', reason: unknown.detail };
  return { status: 'verified', reason: passReason };
}

// -- GitHub ------------------------------------------------------------------

function latestByName(runs) {
  const byName = new Map();
  for (const run of runs) {
    const previous = byName.get(run.name);
    if (!previous || run.id > previous.id) byName.set(run.name, run);
  }
  return byName;
}

function ciChecks(observation, required) {
  const runs = latestByName(observation.check_runs || []);
  const statuses = new Map((observation.statuses || []).map(item => [item.context, item]));
  const checks = [];
  if (required.length) {
    for (const name of required) {
      const run = runs.get(name);
      const status = statuses.get(name);
      if (run) {
        if (run.status !== 'completed') checks.push(check(`CI: ${name}`, 'pending', `Required check "${name}" is still ${run.status || 'running'}.`));
        else if (PASSING.has(run.conclusion)) checks.push(check(`CI: ${name}`, 'pass', `Required check "${name}" passed.`));
        else checks.push(check(`CI: ${name}`, 'fail', `Required check "${name}" did not pass (${run.conclusion || 'no conclusion'}).`));
      } else if (status) {
        if (status.state === 'success') checks.push(check(`CI: ${name}`, 'pass', `Required status "${name}" passed.`));
        else if (status.state === 'pending') checks.push(check(`CI: ${name}`, 'pending', `Required status "${name}" is pending.`));
        else checks.push(check(`CI: ${name}`, 'fail', `Required status "${name}" did not pass (${status.state}).`));
      } else {
        checks.push(check(`CI: ${name}`, 'pending', `Required check "${name}" has not reported on the head commit.`));
      }
    }
    return checks;
  }
  // No required list for this repository: every check on the head commit must
  // pass, a skipped one counts for nothing, and at least one must have passed.
  const all = [...runs.values()];
  if (!all.length) return [check('CI', 'unknown', 'No CI checks reported on the head commit, so the build cannot be verified.')];
  const failing = all.find(run => run.status === 'completed' && FAILING.has(run.conclusion));
  if (failing) return [check('CI', 'fail', `Check "${failing.name}" did not pass (${failing.conclusion}).`)];
  const running = all.find(run => run.status !== 'completed');
  if (running) return [check('CI', 'pending', `Check "${running.name}" is still ${running.status || 'running'}.`)];
  if (!all.some(run => PASSING.has(run.conclusion))) return [check('CI', 'unknown', 'No check on the head commit passed; skipped or neutral checks do not verify a build.')];
  return [check('CI', 'pass', `${all.filter(run => PASSING.has(run.conclusion)).length} check(s) passed on the head commit.`)];
}

function evaluateGithub(receipt, observation) {
  const evidence = receipt.reported_evidence;
  const requires = receipt.requirements || {};
  const pull = observation.pull;
  const checks = [];
  const label = `#${pull.number}`;

  if (pull.base_repository.toLowerCase() !== receipt.repository.toLowerCase()) {
    checks.push(check('Repository', 'fail', `Pull request ${label} belongs to ${pull.base_repository}, not ${receipt.repository}.`));
    return { ...overall(checks), checks };
  }
  checks.push(check('Repository', 'pass', `Pull request ${label} is in ${receipt.repository}.`));

  if (evidence.commit_sha) {
    const contained = (observation.commits || []).some(sha => sha.startsWith(evidence.commit_sha));
    checks.push(contained
      ? check('Commit', 'pass', `Commit ${evidence.commit_sha.slice(0, 12)} is in pull request ${label}.`)
      : check('Commit', 'fail', `Reported commit ${evidence.commit_sha.slice(0, 12)} is not in pull request ${label}.`));
  }

  if (requires.merged) {
    if (pull.merged) checks.push(check('Merge', 'pass', `Pull request ${label} was merged.`));
    else if (pull.state === 'open') checks.push(check('Merge', 'pending', `Pull request ${label} is open and not merged yet.`));
    else checks.push(check('Merge', 'fail', `Pull request ${label} was closed without merging.`));
  } else if (pull.state !== 'open' && !pull.merged) {
    checks.push(check('Pull request', 'fail', `Pull request ${label} was closed without merging.`));
  } else {
    checks.push(check('Pull request', 'pass', `Pull request ${label} is ${pull.merged ? 'merged' : 'open'}.`));
  }

  if (requires.checks) checks.push(...ciChecks(observation, requires.required_checks || []));

  const passReason = `Pull request ${label}${requires.merged ? ' merged' : ''} with passing CI on ${pull.head_sha.slice(0, 12)}.`;
  return { ...overall(checks, passReason), checks };
}

function githubObserved(observation) {
  const pull = observation.pull;
  return {
    pull_request: pull.number, state: pull.state, merged: pull.merged, merged_at: pull.merged_at,
    head_sha: pull.head_sha, head_ref: pull.head_ref, base_ref: pull.base_ref, base_repository: pull.base_repository,
    html_url: pull.html_url, merge_commit_sha: pull.merge_commit_sha || '',
    check_runs: (observation.check_runs || []).slice(0, 50).map(run => ({ name: run.name, status: run.status, conclusion: run.conclusion, html_url: run.html_url })),
  };
}

// -- FarmBot -----------------------------------------------------------------

function evaluateFarmbot(receipt, observation) {
  const evidence = receipt.reported_evidence;
  const expected = receipt.requirements || {};
  const checks = [];
  if (!observation.found) {
    checks.push(check('Batch', 'fail', `FarmBot has no batch ${evidence.batch_id || evidence.client_batch_id || expected.client_batch_id}.`));
    return { ...overall(checks), checks };
  }
  checks.push(check('Batch', 'pass', `FarmBot returned batch ${observation.batch_id}.`));
  if (evidence.batch_id && observation.batch_id !== evidence.batch_id) {
    checks.push(check('Batch ID', 'fail', `FarmBot returned ${observation.batch_id}, not the reported ${evidence.batch_id}.`));
  }
  if (expected.client_batch_id) {
    checks.push(observation.client_batch_id === expected.client_batch_id
      ? check('Request', 'pass', 'The batch belongs to the requested clientBatchId.')
      : check('Request', 'fail', `The batch belongs to ${observation.client_batch_id}, not the requested ${expected.client_batch_id}.`));
  }
  if (evidence.client_batch_id && evidence.client_batch_id !== observation.client_batch_id) {
    checks.push(check('Reported request', 'fail', `Agent reported clientBatchId ${evidence.client_batch_id}; FarmBot has ${observation.client_batch_id}.`));
  }
  checks.push(evidence.revision === observation.revision
    ? check('Revision', 'pass', `Revision ${observation.revision} matches.`)
    : check('Revision', 'fail', `FarmBot's current revision is ${observation.revision}; the agent reported ${evidence.revision}.`));
  checks.push(evidence.payload_hash === observation.payload_hash
    ? check('Payload hash', 'pass', 'Reported payload hash matches FarmBot.')
    : check('Payload hash', 'fail', 'Reported payload hash does not match FarmBot.'));
  // Independent of both the agent and FarmBot's own label: hash the payload.
  checks.push(sha256(observation.payload) === observation.payload_hash
    ? check('Integrity', 'pass', 'The stored payload re-hashes to its recorded hash.')
    : check('Integrity', 'fail', 'The stored payload does not re-hash to its recorded hash.'));
  checks.push(observation.persisted && observation.validated
    ? check('Stored', 'pass', `Persisted and validated (status ${observation.status}).`)
    : check('Stored', 'fail', 'FarmBot does not report the batch as persisted and validated.'));
  return { ...overall(checks, `FarmBot read-back matches revision ${observation.revision} and its payload hash.`), checks };
}

function farmbotObserved(observation) {
  if (!observation.found) return { found: false };
  const { payload, ...rest } = observation;
  return { ...rest, recomputed_hash: sha256(payload) };
}

// -- one check ----------------------------------------------------------------

const EVALUATORS = {
  github: { evaluate: evaluateGithub, observed: githubObserved },
  farmbot: { evaluate: evaluateFarmbot, observed: farmbotObserved },
};

function missingEvidence(receipt, workflow) {
  const evidence = receipt.reported_evidence || {};
  const expected = receipt.requirements || {};
  return workflow.evidence.filter(spec => !spec.split('|').some(field =>
    evidence[field] !== undefined || (field === 'client_batch_id' && expected.client_batch_id)));
}

// Runs one read-only check and returns the patch to store. `attempt` is the
// number of this check (1 for the first).
async function verifyOnce(receipt, { adapters, now = new Date(), maxAttempts = MAX_ATTEMPTS, retryBaseMs = BASE_RETRY_MS } = {}) {
  const attempt = (Number(receipt.verify_attempts) || 0) + 1;
  const done = (status, reason, extra = {}) => ({
    verification_status: status, verification_reason: redact(reason), observed_evidence: extra.observed || receipt.observed_evidence || {},
    checks: extra.checks || [], verify_attempts: attempt, last_verified_at: now.toISOString(),
    next_verify_at: status === 'pending' ? new Date(now.getTime() + retryDelay(attempt, retryBaseMs)).toISOString() : now.toISOString(),
  });
  const retryOrGiveUp = (reason, extra) => (attempt >= maxAttempts
    ? done('unverified', `${reason} Gave up after ${attempt} checks.`, extra)
    : done('pending', reason, extra));

  const workflow = registry.findWorkflow(receipt.workflow);
  if (!workflow) return done('unverified', `Workflow ${receipt.workflow} is no longer in the registry.`);
  if (!workflow.adapter) {
    return done('unverified', workflow.id === 'goal-report'
      ? 'Penny reported completion without structured evidence, so nothing could be checked independently.'
      : `${workflow.label} cannot be checked independently yet; the agent's report is recorded but not verified.`);
  }
  const missing = missingEvidence(receipt, workflow);
  if (missing.length) return done('unverified', `Completion reported without ${missing.join(', ').replace(/\|/g, ' or ')} evidence.`);
  const adapter = adapters[workflow.adapter];
  if (!adapter) return done('unverified', `The ${workflow.adapter} verification adapter is not available.`);

  const observation = await adapter.observe(receipt);
  if (observation.outcome === 'not_configured') return done('unverified', observation.reason);
  if (observation.outcome === 'unavailable') {
    return observation.transient ? retryOrGiveUp(observation.reason) : done('unverified', observation.reason);
  }
  const evaluator = EVALUATORS[workflow.adapter];
  const result = evaluator.evaluate(receipt, observation.data);
  const extra = { observed: evaluator.observed(observation.data), checks: result.checks };
  if (result.status === 'pending') return retryOrGiveUp(result.reason, extra);
  return done(result.status, result.reason, extra);
}

// Links to the authoritative record, for the dashboard.
function evidenceLinks(receipt) {
  const links = [];
  const observed = receipt.observed_evidence || {};
  const evidence = receipt.reported_evidence || {};
  if (receipt.repository && evidence.pull_request) {
    links.push({ label: `PR #${evidence.pull_request}`, url: observed.html_url || `https://github.com/${receipt.repository}/pull/${evidence.pull_request}` });
  }
  if (receipt.repository && (observed.head_sha || evidence.commit_sha)) {
    const sha = evidence.commit_sha || observed.head_sha;
    links.push({ label: `Commit ${sha.slice(0, 7)}`, url: `https://github.com/${receipt.repository}/commit/${sha}` });
  }
  for (const run of (observed.check_runs || []).slice(0, 5)) {
    if (/^https:\/\/github\.com\//.test(run.html_url || '')) links.push({ label: `Check: ${run.name}`, url: run.html_url });
  }
  return links;
}

module.exports = {
  MAX_ATTEMPTS, BASE_RETRY_MS, retryDelay, redact, evaluateGithub, evaluateFarmbot, verifyOnce, evidenceLinks, canonicalJson,
};
