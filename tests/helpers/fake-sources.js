'use strict';

// Stand-ins for GitHub's REST API and FarmBot's news-batch read API, on
// loopback, for the verification tests. Each records every request it gets,
// so a test can assert that verification only ever read.

const http = require('node:http');
const crypto = require('node:crypto');
const { once } = require('node:events');

function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonicalJson(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
const payloadHash = value => `sha256:${crypto.createHash('sha256').update(canonicalJson(value), 'utf8').digest('hex')}`;

async function listen(handler) {
  const requests = [];
  const server = http.createServer((req, res) => {
    requests.push({ method: req.method, url: req.url, authorization: req.headers.authorization || '' });
    const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
    handler(req, send);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, requests, close: () => new Promise(resolve => server.close(resolve)) };
}

// state.pulls[`owner/repo#n`] = { head_sha, state, merged, commits: [...] }
// state.checks[sha] = [{ name, status, conclusion }]
// state.down = true makes every answer a 503.
async function fakeGithub(state = { pulls: {}, checks: {}, down: false }) {
  const source = await listen((req, send) => {
    if (state.down) return send(503, { message: 'unavailable' });
    if (req.headers.authorization !== `Bearer ${state.token || 'github-read-token'}`) return send(401, { message: 'Bad credentials' });
    const url = new URL(req.url, 'http://x');
    let match = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/pulls\/(\d+)(\/commits)?$/);
    if (match) {
      const pull = state.pulls[`${match[1]}#${match[2]}`];
      if (!pull) return send(404, { message: 'Not Found' });
      if (match[3]) return send(200, (pull.commits || [pull.head_sha]).map(sha => ({ sha })));
      return send(200, { number: Number(match[2]), state: pull.state || 'open', merged: Boolean(pull.merged), merged_at: pull.merged ? '2026-12-01T00:00:00Z' : null,
        html_url: `https://github.com/${match[1]}/pull/${match[2]}`, head: { sha: pull.head_sha, ref: 'feature' },
        base: { ref: 'main', repo: { full_name: pull.base_repository || match[1] } } });
    }
    match = url.pathname.match(/^\/repos\/([^/]+\/[^/]+)\/commits\/([0-9a-f]+)\/(check-runs|status)$/);
    if (match) {
      const runs = (state.checks[match[2]] || []).map((run, index) => ({ id: index + 1, html_url: `https://github.com/${match[1]}/runs/${index + 1}`, ...run }));
      return match[3] === 'check-runs' ? send(200, { total_count: runs.length, check_runs: runs }) : send(200, { state: 'success', statuses: [] });
    }
    return send(404, { message: 'Not Found' });
  });
  return { ...source, state };
}

// state.batches[batchId] = payload-bearing batch.
async function fakeFarmbot(token, state = { batches: {} }) {
  const source = await listen((req, send) => {
    if (req.headers.authorization !== `Bearer ${token}`) return send(401, { error: 'Login required' });
    if (req.method !== 'GET') return send(403, { error: 'Read-only credential cannot change batches' });
    const url = new URL(req.url, 'http://x');
    let batch = null;
    if (url.pathname === '/news/v1/batches/lookup') batch = Object.values(state.batches).find(b => b.clientBatchId === url.searchParams.get('clientBatchId'));
    else if (url.pathname.startsWith('/news/v1/batches/')) batch = state.batches[decodeURIComponent(url.pathname.slice('/news/v1/batches/'.length))];
    if (!batch) return send(404, { error: 'Batch not found' });
    return send(200, batch);
  });
  return { ...source, state };
}

function newsBatch({ batchId, clientBatchId, revision = 1, payload = { batchId: clientBatchId, items: [{ title: 'Story' }] } }) {
  return { batchId, clientBatchId, sourceAgent: 'farmclaw', revision, payloadHash: payloadHash(payload), schemaVersion: 1,
    validatorVersion: 'farmclaw-news/3', status: 'validated', payload, persisted: true, validated: true, approval: null };
}

module.exports = { fakeGithub, fakeFarmbot, newsBatch, payloadHash };
