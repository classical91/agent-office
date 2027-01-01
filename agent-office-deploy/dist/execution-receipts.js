'use strict';

// Execution receipts: what an agent reported, kept apart from what was
// independently observed. Server-side only.
//
// A receipt has three separate states, never collapsed into one:
//   reported_status      what the agent said (V1 accepts only "completed")
//   verification_status  what an independent read-only check found:
//                        pending | verified | failed | unverified
//   delivery_status      whether the result reached Jason, as reported
//
// Intake is idempotent on `idempotency_key`, enforced by a unique constraint
// in PostgreSQL: a retry of the same submission returns the existing receipt,
// and the same key with different content is a conflict, not an overwrite.
// Every status change is appended to an event log that is never rewritten.

const crypto = require('crypto');
const fs = require('fs/promises');
const registry = require('./repository-registry.js');

const SCHEMA_VERSION = 1;
const STATES = ['pending', 'verified', 'failed', 'unverified'];
const DELIVERY_STATES = ['delivered', 'failed', 'pending', 'not_applicable', 'unknown'];
const MAX_LIST = 200;

class ReceiptError extends Error {
  constructor(statusCode, message) { super(message); this.statusCode = statusCode; }
}

function text(value, max) {
  return String(value == null ? '' : value).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

// The same canonical form FarmBot hashes its payloads with: keys sorted at
// every depth, so two equal objects always hash the same.
function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map(key => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sha256(value) {
  return `sha256:${crypto.createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;
}

// Evidence fields, each with its own validator. Anything else is dropped, so
// a report cannot smuggle a URL, a host or a credential into stored evidence.
const EVIDENCE_FIELDS = {
  pull_request: value => (Number.isInteger(value) && value > 0 && value < 1e8 ? value : undefined),
  commit_sha: value => (typeof value === 'string' && /^[0-9a-f]{7,40}$/i.test(value) ? value.toLowerCase() : undefined),
  branch: value => (typeof value === 'string' && /^[\w./-]{1,200}$/.test(value) ? value : undefined),
  batch_id: value => (typeof value === 'string' && /^fnb_[a-f0-9-]{36}$/.test(value) ? value : undefined),
  client_batch_id: value => (typeof value === 'string' && /^[A-Za-z0-9._:-]{1,120}$/.test(value) ? value : undefined),
  revision: value => (Number.isInteger(value) && value > 0 && value < 1e6 ? value : undefined),
  payload_hash: value => (typeof value === 'string' && /^sha256:[a-f0-9]{64}$/.test(value) ? value : undefined),
  execution_id: value => (typeof value === 'string' && /^[\w:.@/-]{1,200}$/.test(value) ? value : undefined),
  deployment_id: value => (typeof value === 'string' && /^[\w:.-]{1,200}$/.test(value) ? value : undefined),
  test_run_id: value => (typeof value === 'string' && /^[\w:.-]{1,200}$/.test(value) ? value : undefined),
  trade_id: value => (typeof value === 'string' && /^[\w:.-]{1,200}$/.test(value) ? value : undefined),
  artifact_id: value => (typeof value === 'string' && /^[\w:.-]{1,200}$/.test(value) ? value : undefined),
  video_id: value => (typeof value === 'string' && /^[\w-]{6,40}$/.test(value) ? value : undefined),
};

function cleanEvidence(raw) {
  const evidence = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return evidence;
  for (const [key, check] of Object.entries(EVIDENCE_FIELDS)) {
    if (raw[key] === undefined || raw[key] === null || raw[key] === '') continue;
    const value = check(raw[key]);
    if (value === undefined) throw new ReceiptError(422, `Evidence field ${key} is malformed.`);
    evidence[key] = value;
  }
  return evidence;
}

// Costs are recorded only as reported by provider telemetry. Absent means
// unknown, and is shown as unknown, never as zero.
function cleanTelemetry(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const number = value => (typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null);
  const telemetry = {
    provider: text(raw.provider, 60),
    input_tokens: number(raw.input_tokens),
    output_tokens: number(raw.output_tokens),
    cost_usd: number(raw.cost_usd),
  };
  return telemetry.provider && (telemetry.input_tokens !== null || telemetry.output_tokens !== null || telemetry.cost_usd !== null)
    ? telemetry : null;
}

// A submission as the relay or a goal sends it, checked against the registry.
// Returns the fields that identify the receipt; the hash of exactly these is
// what decides whether a repeat of the key is the same submission.
function normalizeSubmission(raw, { source = 'relay' } = {}) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new ReceiptError(400, 'A receipt must be a JSON object.');
  if (raw.schema_version !== undefined && raw.schema_version !== SCHEMA_VERSION) {
    throw new ReceiptError(422, `Only receipt schema_version ${SCHEMA_VERSION} is supported.`);
  }
  const key = text(raw.idempotency_key, 200);
  if (!/^[\w:.@/-]{3,200}$/.test(key)) throw new ReceiptError(422, 'idempotency_key is required (3-200 characters: letters, digits, : . @ / - _).');
  const workflow = registry.findWorkflow(text(raw.workflow, 60));
  if (!workflow) throw new ReceiptError(422, 'Unknown workflow. It must be listed in the repository registry.');
  const repositoryName = text(raw.repository, 140);
  const repository = repositoryName ? registry.findRepository(repositoryName) : null;
  if (repositoryName && !repository) throw new ReceiptError(422, 'Unknown repository. It must be listed in the repository registry.');
  if (workflow.id !== 'goal-report' && !repository) throw new ReceiptError(422, 'repository is required for this workflow.');
  if (repository && !repository.workflows.includes(workflow.id)) {
    throw new ReceiptError(422, `${repository.repository} is not registered for the ${workflow.id} workflow.`);
  }
  const reported = text(raw.reported_status || 'completed', 24).toLowerCase();
  if (reported !== 'completed') throw new ReceiptError(422, 'Only completion reports are verified; reported_status must be "completed".');
  const delivery = text(raw.delivery_status || 'unknown', 24).toLowerCase();
  if (!DELIVERY_STATES.includes(delivery)) throw new ReceiptError(422, `delivery_status must be one of ${DELIVERY_STATES.join(', ')}.`);
  const attempt = raw.attempt === undefined ? 1 : raw.attempt;
  if (!Number.isInteger(attempt) || attempt < 1 || attempt > 1000) throw new ReceiptError(422, 'attempt must be a positive integer.');
  // Scope comes from the workflow, narrowed only by facts the task fixed in
  // advance (for a news goal, the batch ID the request named).
  const expected = raw.expected && typeof raw.expected === 'object' ? raw.expected : {};
  const requirements = { ...workflow.requires };
  if (expected.client_batch_id !== undefined) {
    requirements.client_batch_id = EVIDENCE_FIELDS.client_batch_id(expected.client_batch_id);
    if (!requirements.client_batch_id) throw new ReceiptError(422, 'expected.client_batch_id is malformed.');
  }
  if (repository) requirements.required_checks = repository.required_checks.slice();
  return {
    schema_version: SCHEMA_VERSION,
    idempotency_key: key,
    run_id: text(raw.run_id, 200),
    goal_id: text(raw.goal_id, 200),
    workflow: workflow.id,
    agent: text(raw.agent, 80).toLowerCase(),
    repository: repository ? repository.repository : '',
    source: source === 'goal' ? 'goal' : 'relay',
    reported_status: reported,
    reported_evidence: cleanEvidence(raw.evidence),
    requirements,
    delivery_status: delivery,
    attempt,
    telemetry: cleanTelemetry(raw.telemetry),
  };
}

function submissionHash(submission) {
  const { source, ...identity } = submission;
  return sha256(identity);
}

function newReceipt(submission, { now = new Date() } = {}) {
  const at = now.toISOString();
  return {
    id: `rcpt-${crypto.randomUUID()}`,
    ...submission,
    submission_hash: submissionHash(submission),
    verification_status: 'pending',
    verification_reason: 'Waiting for an independent check.',
    observed_evidence: {},
    checks: [],
    verify_attempts: 0,
    next_verify_at: at,
    last_verified_at: null,
    lease_token: null,
    lease_until: null,
    created_at: at,
    updated_at: at,
  };
}

// What leaves the server. The lease is internal bookkeeping.
function toClient(receipt) {
  if (!receipt) return null;
  const { lease_token, lease_until, ...rest } = receipt;
  return rest;
}

// -- file storage (development only; production requires PostgreSQL) --------

function createFileReceiptStore(file) {
  let queue = Promise.resolve();
  // One operation at a time: read, change and write the whole file.
  const exclusive = fn => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => {});
    return run;
  };
  async function load() {
    try {
      const parsed = JSON.parse(await fs.readFile(file, 'utf8'));
      return { receipts: Array.isArray(parsed.receipts) ? parsed.receipts : [], events: Array.isArray(parsed.events) ? parsed.events : [] };
    } catch (error) {
      if (error.code === 'ENOENT') return { receipts: [], events: [] };
      throw error;
    }
  }
  async function save(data) {
    const temp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(temp, JSON.stringify(data, null, 2), 'utf8');
    await fs.rename(temp, file);
  }
  const event = (data, receipt, from, reason, actor) => data.events.push({
    id: data.events.length + 1, receipt_id: receipt.id, at: new Date().toISOString(),
    from_status: from, to_status: receipt.verification_status, reason, actor,
  });

  return {
    kind: 'file',
    insert(receipt) {
      return exclusive(async () => {
        const data = await load();
        const existing = data.receipts.find(item => item.idempotency_key === receipt.idempotency_key);
        if (existing) return { created: false, receipt: existing };
        data.receipts.push(receipt);
        event(data, receipt, '', receipt.verification_reason, receipt.source);
        await save(data);
        return { created: true, receipt };
      });
    },
    async get(id) {
      return (await load()).receipts.find(item => item.id === id) || null;
    },
    async list({ limit = 100, goalId = '' } = {}) {
      return (await load()).receipts
        .filter(item => !goalId || item.goal_id === goalId)
        .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
        .slice(0, Math.min(limit, MAX_LIST));
    },
    async summary() {
      const counts = Object.fromEntries(STATES.map(state => [state, 0]));
      for (const item of (await load()).receipts) counts[item.verification_status] = (counts[item.verification_status] || 0) + 1;
      return counts;
    },
    async events(id) {
      return (await load()).events.filter(item => item.receipt_id === id);
    },
    claimDue({ now = new Date(), limit = 5, leaseMs = 120000 } = {}) {
      return exclusive(async () => {
        const data = await load();
        const due = data.receipts
          .filter(item => item.verification_status === 'pending' && Date.parse(item.next_verify_at) <= now.getTime() &&
            (!item.lease_until || Date.parse(item.lease_until) < now.getTime()))
          .sort((a, b) => String(a.next_verify_at).localeCompare(String(b.next_verify_at)))
          .slice(0, limit);
        for (const item of due) {
          item.lease_token = crypto.randomUUID();
          item.lease_until = new Date(now.getTime() + leaseMs).toISOString();
        }
        if (due.length) await save(data);
        return due.map(item => ({ ...item }));
      });
    },
    // Writes the outcome only if this caller still holds the lease, so a
    // check that outlived its lease cannot overwrite a newer one.
    complete(id, leaseToken, patch, actor = 'verifier') {
      return exclusive(async () => {
        const data = await load();
        const receipt = data.receipts.find(item => item.id === id && item.lease_token === leaseToken);
        if (!receipt) return null;
        const from = receipt.verification_status;
        Object.assign(receipt, patch, { lease_token: null, lease_until: null, updated_at: new Date().toISOString() });
        if (from !== receipt.verification_status || patch.verification_reason !== undefined) event(data, receipt, from, receipt.verification_reason, actor);
        await save(data);
        return receipt;
      });
    },
    recheck(id, actor = 'owner') {
      return exclusive(async () => {
        const data = await load();
        const receipt = data.receipts.find(item => item.id === id);
        if (!receipt) return null;
        const from = receipt.verification_status;
        Object.assign(receipt, {
          verification_status: 'pending', verification_reason: 'Re-check requested.', verify_attempts: 0,
          next_verify_at: new Date().toISOString(), lease_token: null, lease_until: null, updated_at: new Date().toISOString(),
        });
        event(data, receipt, from, receipt.verification_reason, actor);
        await save(data);
        return receipt;
      });
    },
    prune(before) {
      return exclusive(async () => {
        const data = await load();
        const removed = new Set(data.receipts
          .filter(item => item.verification_status !== 'pending' && Date.parse(item.updated_at) < before.getTime())
          .map(item => item.id));
        if (!removed.size) return 0;
        data.receipts = data.receipts.filter(item => !removed.has(item.id));
        data.events = data.events.filter(item => !removed.has(item.receipt_id));
        await save(data);
        return removed.size;
      });
    },
  };
}

// -- PostgreSQL ---------------------------------------------------------------

const COLUMNS = `id, idempotency_key, schema_version, run_id, goal_id, workflow, agent, repository, source,
  reported_status, reported_evidence, requirements, delivery_status, attempt, telemetry, submission_hash,
  verification_status, verification_reason, observed_evidence, checks, verify_attempts,
  next_verify_at, last_verified_at, lease_token, lease_until, created_at, updated_at`;

function fromRow(row) {
  if (!row) return null;
  const iso = value => (value instanceof Date ? value.toISOString() : value || null);
  return {
    ...row,
    next_verify_at: iso(row.next_verify_at), last_verified_at: iso(row.last_verified_at),
    lease_until: iso(row.lease_until), created_at: iso(row.created_at), updated_at: iso(row.updated_at),
  };
}

async function createPgReceiptStore(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS execution_receipts (
      id TEXT PRIMARY KEY,
      idempotency_key TEXT NOT NULL,
      schema_version INTEGER NOT NULL,
      run_id TEXT NOT NULL DEFAULT '',
      goal_id TEXT NOT NULL DEFAULT '',
      workflow VARCHAR(60) NOT NULL,
      agent VARCHAR(80) NOT NULL DEFAULT '',
      repository VARCHAR(140) NOT NULL DEFAULT '',
      source VARCHAR(16) NOT NULL,
      reported_status VARCHAR(24) NOT NULL,
      reported_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
      requirements JSONB NOT NULL DEFAULT '{}'::jsonb,
      delivery_status VARCHAR(24) NOT NULL DEFAULT 'unknown',
      attempt INTEGER NOT NULL DEFAULT 1,
      telemetry JSONB,
      submission_hash TEXT NOT NULL,
      verification_status VARCHAR(16) NOT NULL DEFAULT 'pending'
        CHECK (verification_status IN ('pending', 'verified', 'failed', 'unverified')),
      verification_reason TEXT NOT NULL DEFAULT '',
      observed_evidence JSONB NOT NULL DEFAULT '{}'::jsonb,
      checks JSONB NOT NULL DEFAULT '[]'::jsonb,
      verify_attempts INTEGER NOT NULL DEFAULT 0,
      next_verify_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_verified_at TIMESTAMPTZ,
      lease_token TEXT,
      lease_until TIMESTAMPTZ,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // The idempotency guarantee lives here, not in application code: two
  // concurrent submissions of one key cannot both insert.
  await pool.query('CREATE UNIQUE INDEX IF NOT EXISTS execution_receipts_key_idx ON execution_receipts (idempotency_key)');
  await pool.query(`CREATE INDEX IF NOT EXISTS execution_receipts_due_idx ON execution_receipts (next_verify_at)
    WHERE verification_status = 'pending'`);
  await pool.query('CREATE INDEX IF NOT EXISTS execution_receipts_goal_idx ON execution_receipts (goal_id) WHERE goal_id <> \'\'');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS execution_receipt_events (
      id BIGSERIAL PRIMARY KEY,
      receipt_id TEXT NOT NULL REFERENCES execution_receipts(id) ON DELETE CASCADE,
      at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      from_status VARCHAR(16) NOT NULL DEFAULT '',
      to_status VARCHAR(16) NOT NULL,
      reason TEXT NOT NULL DEFAULT '',
      actor VARCHAR(40) NOT NULL DEFAULT ''
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS execution_receipt_events_receipt_idx ON execution_receipt_events (receipt_id, id)');

  async function transaction(fn) {
    const client = await pool.connect();
    // A connection that cannot roll back is closed, not returned to the pool.
    let broken = null;
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK').catch(rollbackError => { broken = rollbackError; });
      throw error;
    } finally {
      client.release(broken);
    }
  }
  const logEvent = (client, id, from, to, reason, actor) => client.query(
    `INSERT INTO execution_receipt_events (receipt_id, from_status, to_status, reason, actor)
     VALUES ($1, $2::varchar, $3::varchar, $4, $5::varchar)`,
    [id, from, to, reason, actor]
  );

  return {
    kind: 'postgres',
    insert(receipt) {
      return transaction(async client => {
        const inserted = await client.query(`
          INSERT INTO execution_receipts (id, idempotency_key, schema_version, run_id, goal_id, workflow, agent, repository,
            source, reported_status, reported_evidence, requirements, delivery_status, attempt, telemetry, submission_hash,
            verification_status, verification_reason, next_verify_at, created_at, updated_at)
          VALUES ($1, $2, $3::integer, $4, $5, $6::varchar, $7::varchar, $8::varchar, $9::varchar, $10::varchar,
            $11::jsonb, $12::jsonb, $13::varchar, $14::integer, $15::jsonb, $16, $17::varchar, $18, $19::timestamptz,
            $20::timestamptz, $20::timestamptz)
          ON CONFLICT (idempotency_key) DO NOTHING
          RETURNING ${COLUMNS}
        `, [receipt.id, receipt.idempotency_key, receipt.schema_version, receipt.run_id, receipt.goal_id, receipt.workflow,
          receipt.agent, receipt.repository, receipt.source, receipt.reported_status, JSON.stringify(receipt.reported_evidence),
          JSON.stringify(receipt.requirements), receipt.delivery_status, receipt.attempt,
          receipt.telemetry ? JSON.stringify(receipt.telemetry) : null, receipt.submission_hash,
          receipt.verification_status, receipt.verification_reason, receipt.next_verify_at, receipt.created_at]);
        if (inserted.rows[0]) {
          await logEvent(client, receipt.id, '', receipt.verification_status, receipt.verification_reason, receipt.source);
          return { created: true, receipt: fromRow(inserted.rows[0]) };
        }
        const existing = await client.query(`SELECT ${COLUMNS} FROM execution_receipts WHERE idempotency_key = $1`, [receipt.idempotency_key]);
        return { created: false, receipt: fromRow(existing.rows[0]) };
      });
    },
    async get(id) {
      const result = await pool.query(`SELECT ${COLUMNS} FROM execution_receipts WHERE id = $1`, [id]);
      return fromRow(result.rows[0]);
    },
    async list({ limit = 100, goalId = '' } = {}) {
      const result = await pool.query(`
        SELECT ${COLUMNS} FROM execution_receipts
        WHERE ($1::text = '' OR goal_id = $1::text)
        ORDER BY created_at DESC, id DESC LIMIT $2::integer
      `, [goalId, Math.min(limit, MAX_LIST)]);
      return result.rows.map(fromRow);
    },
    async summary() {
      const result = await pool.query('SELECT verification_status, COUNT(*)::integer AS count FROM execution_receipts GROUP BY verification_status');
      const counts = Object.fromEntries(STATES.map(state => [state, 0]));
      for (const row of result.rows) counts[row.verification_status] = row.count;
      return counts;
    },
    async events(id) {
      const result = await pool.query(`SELECT id::integer AS id, receipt_id, at, from_status, to_status, reason, actor
        FROM execution_receipt_events WHERE receipt_id = $1 ORDER BY id`, [id]);
      return result.rows.map(row => ({ ...row, at: row.at instanceof Date ? row.at.toISOString() : row.at }));
    },
    // SKIP LOCKED: two sweeps (two heartbeats, two instances) never take the
    // same receipt, and an expired lease lets a restarted server resume it.
    async claimDue({ now = new Date(), limit = 5, leaseMs = 120000 } = {}) {
      const result = await pool.query(`
        UPDATE execution_receipts
        SET lease_token = md5(random()::text || clock_timestamp()::text || id),
            lease_until = $1::timestamptz + ($3::integer * INTERVAL '1 millisecond')
        WHERE id IN (
          SELECT id FROM execution_receipts
          WHERE verification_status = 'pending' AND next_verify_at <= $1::timestamptz
            AND (lease_until IS NULL OR lease_until < $1::timestamptz)
          ORDER BY next_verify_at
          FOR UPDATE SKIP LOCKED
          LIMIT $2::integer
        )
        RETURNING ${COLUMNS}
      `, [now.toISOString(), limit, leaseMs]);
      return result.rows.map(fromRow);
    },
    complete(id, leaseToken, patch, actor = 'verifier') {
      return transaction(async client => {
        const before = await client.query('SELECT verification_status FROM execution_receipts WHERE id = $1 AND lease_token = $2 FOR UPDATE', [id, leaseToken]);
        if (!before.rows[0]) return null;
        const result = await client.query(`
          UPDATE execution_receipts
          SET verification_status = $3::varchar, verification_reason = $4, observed_evidence = $5::jsonb, checks = $6::jsonb,
              verify_attempts = $7::integer, next_verify_at = $8::timestamptz, last_verified_at = $9::timestamptz,
              lease_token = NULL, lease_until = NULL, updated_at = NOW()
          WHERE id = $1 AND lease_token = $2
          RETURNING ${COLUMNS}
        `, [id, leaseToken, patch.verification_status, patch.verification_reason, JSON.stringify(patch.observed_evidence || {}),
          JSON.stringify(patch.checks || []), patch.verify_attempts, patch.next_verify_at, patch.last_verified_at]);
        const from = before.rows[0].verification_status;
        if (from !== patch.verification_status || patch.verification_reason !== undefined) {
          await logEvent(client, id, from, patch.verification_status, patch.verification_reason, actor);
        }
        return fromRow(result.rows[0]);
      });
    },
    recheck(id, actor = 'owner') {
      return transaction(async client => {
        const before = await client.query('SELECT verification_status FROM execution_receipts WHERE id = $1 FOR UPDATE', [id]);
        if (!before.rows[0]) return null;
        const result = await client.query(`
          UPDATE execution_receipts
          SET verification_status = 'pending', verification_reason = 'Re-check requested.', verify_attempts = 0,
              next_verify_at = NOW(), lease_token = NULL, lease_until = NULL, updated_at = NOW()
          WHERE id = $1 RETURNING ${COLUMNS}
        `, [id]);
        await logEvent(client, id, before.rows[0].verification_status, 'pending', 'Re-check requested.', actor);
        return fromRow(result.rows[0]);
      });
    },
    async prune(before) {
      const result = await pool.query(`DELETE FROM execution_receipts
        WHERE verification_status <> 'pending' AND updated_at < $1::timestamptz`, [before.toISOString()]);
      return result.rowCount;
    },
  };
}

module.exports = {
  SCHEMA_VERSION, STATES, DELIVERY_STATES, ReceiptError,
  canonicalJson, sha256, cleanEvidence, normalizeSubmission, submissionHash, newReceipt, toClient,
  createFileReceiptStore, createPgReceiptStore,
};
