'use strict';

// Reads a news batch back from FarmBot's own store, with FarmBot's dedicated
// read-only credential (NEWS_BATCH_READER_TOKEN on FarmBot, set here as
// FARMBOT_NEWS_READER_TOKEN). FarmBot refuses that token on every write,
// approval and schedule route, so this adapter cannot change a batch even if
// http.js allowed it to.

const { getJson, SourceError } = require('./http.js');

function configFrom(env) {
  const base = String(env.FARMBOT_NEWS_API_URL || '').trim().replace(/\/+$/, '');
  const token = String(env.FARMBOT_NEWS_READER_TOKEN || '').trim();
  let host = '';
  try { host = base ? new URL(base).host : ''; } catch {}
  return { base, token, host };
}

function createFarmbotAdapter({ env = process.env, deployed = true, fetchImpl = fetch } = {}) {
  const config = configFrom(env);
  return {
    name: 'farmbot',
    configured: () => Boolean(config.host && config.token.length >= 32),
    async observe(receipt) {
      if (!config.host) return { outcome: 'not_configured', reason: 'FarmBot read-back URL (FARMBOT_NEWS_API_URL) is not configured.' };
      if (config.token.length < 32) return { outcome: 'not_configured', reason: 'FarmBot reader token (FARMBOT_NEWS_READER_TOKEN, 32+ characters) is not configured.' };
      const evidence = receipt.reported_evidence;
      const path = evidence.batch_id
        ? `/news/v1/batches/${encodeURIComponent(evidence.batch_id)}`
        : `/news/v1/batches/lookup?clientBatchId=${encodeURIComponent(evidence.client_batch_id || receipt.requirements.client_batch_id)}`;
      try {
        const result = await getJson(`${config.base}${path}`, {
          headers: { Authorization: `Bearer ${config.token}`, Accept: 'application/json' },
          allowedHosts: [config.host], deployed, fetchImpl,
        });
        if (result.status === 404) return { outcome: 'observed', data: { found: false } };
        const b = result.data || {};
        if (typeof b.batchId !== 'string' || !Number.isInteger(b.revision) || typeof b.payloadHash !== 'string' || !b.payload || typeof b.payload !== 'object') {
          throw new SourceError('FarmBot returned an unexpected batch shape.');
        }
        return {
          outcome: 'observed',
          data: {
            found: true, batch_id: b.batchId, client_batch_id: String(b.clientBatchId || ''), source_agent: String(b.sourceAgent || ''),
            revision: b.revision, payload_hash: b.payloadHash, status: String(b.status || ''),
            persisted: b.persisted === true, validated: b.validated === true,
            item_count: Array.isArray(b.payload.items) ? b.payload.items.length : null,
            // Kept only long enough to re-hash; not stored.
            payload: b.payload,
          },
        };
      } catch (error) {
        if (error instanceof SourceError) return { outcome: 'unavailable', transient: error.transient, reason: `FarmBot: ${error.message}` };
        throw error;
      }
    },
  };
}

module.exports = { createFarmbotAdapter };
