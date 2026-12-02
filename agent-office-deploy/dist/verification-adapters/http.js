'use strict';

// The only way a verification adapter reaches the network.
//
// It can send GET and nothing else: there is no method parameter, so an
// adapter cannot publish, trade, deploy, approve or merge, whatever a receipt
// says. Hosts must be on the adapter's allowlist and reached over HTTPS
// (plain HTTP only to a loopback address outside a deployment, for tests),
// redirects are refused, every request has a timeout and a size cap, and an
// error never carries a response body back, since bodies can echo secrets.

const MAX_BYTES = 2 * 1024 * 1024;
const DEFAULT_TIMEOUT_MS = 10000;
const LOOPBACK = new Set(['127.0.0.1', 'localhost', '[::1]']);

class SourceError extends Error {
  // transient: worth retrying later (timeout, 429, 5xx). Otherwise the answer
  // will not change by asking again (bad credential, malformed response).
  constructor(message, { transient = false, status = 0 } = {}) {
    super(message); this.transient = transient; this.status = status;
  }
}

function checkUrl(url, { allowedHosts, deployed }) {
  let parsed;
  try { parsed = new URL(url); } catch { throw new SourceError('Source URL is invalid.'); }
  if (parsed.username || parsed.password) throw new SourceError('Source URL must not carry credentials.');
  if (!allowedHosts.includes(parsed.host)) throw new SourceError(`Host ${parsed.host} is not on the verification allowlist.`);
  const loopback = LOOPBACK.has(parsed.hostname);
  if (parsed.protocol !== 'https:' && !(parsed.protocol === 'http:' && loopback && !deployed)) {
    throw new SourceError('Verification sources must use HTTPS.');
  }
  return parsed;
}

async function getJson(url, { headers = {}, allowedHosts = [], deployed = true, timeoutMs = DEFAULT_TIMEOUT_MS, fetchImpl = fetch } = {}) {
  const target = checkUrl(url, { allowedHosts, deployed });
  let response;
  try {
    response = await fetchImpl(target.toString(), {
      method: 'GET', headers, redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    const timeout = error && (error.name === 'TimeoutError' || error.name === 'AbortError');
    throw new SourceError(timeout ? 'Source timed out.' : 'Source could not be reached.', { transient: true });
  }
  if (response.status === 404) {
    await response.body?.cancel().catch(() => {});
    return { status: 404, data: null };
  }
  if (!response.ok) {
    await response.body?.cancel().catch(() => {});
    const transient = response.status === 429 || response.status >= 500;
    const label = response.status === 401 || response.status === 403 ? 'Source refused the read credential' : 'Source answered';
    throw new SourceError(`${label} (HTTP ${response.status}).`, { transient, status: response.status });
  }
  const length = Number(response.headers.get('content-length') || 0);
  if (length > MAX_BYTES) throw new SourceError('Source response is too large.');
  const raw = await response.text();
  if (Buffer.byteLength(raw) > MAX_BYTES) throw new SourceError('Source response is too large.');
  try { return { status: response.status, data: JSON.parse(raw) }; } catch {
    throw new SourceError('Source returned a response that is not JSON.');
  }
}

module.exports = { getJson, SourceError, checkUrl };
