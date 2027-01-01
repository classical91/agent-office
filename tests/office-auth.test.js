'use strict';

// Guards on the Office credential itself.
//
// Two things are checked here: that guessing the passphrase gets expensive, and
// that the config-file reader is behind the same session as everything else.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const REPO_ROOT = path.resolve(__dirname, '..');
const DIST = path.join(REPO_ROOT, 'agent-office-deploy', 'dist');
const SERVER_PATH = path.join(DIST, 'server.js');

const PASSPHRASE = 'office-auth-test-passphrase';

async function startServer(options = {}) {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-login-test-'));

  const buildEnv = port => {
    const environment = {
      ...process.env,
      PORT: String(port),
      PUBLIC_APP_URL: `http://127.0.0.1:${port}`,
      APP_TIMEZONE: 'UTC',
      APP_SETTINGS_FILE: path.join(scratch, 'settings.json'),
      CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar-events.json'),
      AGENTS_FILE: path.join(scratch, 'agents.json'),
      MEMORIES_FILE: path.join(scratch, 'memories.json'),
      DROPS_FILE: path.join(scratch, 'drops.json'),
      PROJECTS_FILE: path.join(scratch, 'projects.json'),
    };
    [
      'DATABASE_URL',
      'GOOGLE_REFRESH_TOKEN',
      'GOOGLE_CLIENT_ID',
      'GOOGLE_CLIENT_SECRET',
      'DROPS_PASSPHRASE',
      'DROPS_PASSPHRASE_HASH',
      'NODE_ENV',
      'RAILWAY_ENVIRONMENT',
      'RAILWAY_ENVIRONMENT_NAME',
      'RAILWAY_PROJECT_ID',
      'RAILWAY_SERVICE_ID',
      'SESSION_SECRET',
    ].forEach(key => {
      delete environment[key];
    });
    // These tests tell callers apart by X-Forwarded-For, so they say they sit
    // behind a proxy that sets it; tests/client-ip.test.js covers the default.
    environment.CLIENT_IP_HEADER = 'x-forwarded-for';
    Object.assign(environment, options.env || {});
    return environment;
  };

  const server = await startTestServer({ serverPath: SERVER_PATH, cwd: DIST, buildEnv });
  return { ...server, scratch };
}

// Each caller gets its own X-Forwarded-For so one test's lockout cannot decide
// another's result - the throttle is keyed on the client address.
function login(origin, passphrase, from = '203.0.113.1') {
  return fetch(`${origin}/api/session`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': from },
    body: JSON.stringify({ passphrase }),
  });
}

// -- Brute-force throttle -----------------------------------------

test('the login stops answering guesses after five wrong passphrases', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const from = '203.0.113.10';
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    const response = await login(server.origin, `wrong-${attempt}`, from);
    assert.equal(response.status, 401, `guess ${attempt} should still be answered normally`);
  }

  const throttled = await login(server.origin, 'wrong-6', from);
  assert.equal(throttled.status, 429, 'the sixth guess should be refused outright');
  const payload = await throttled.json();
  // The lockout must not tell an attacker anything the 401 did not.
  assert.doesNotMatch(payload.error, new RegExp(PASSPHRASE));
});

test('a locked-out caller cannot get in with the right passphrase either', async t => {
  // Otherwise the throttle would only be a speed bump: an attacker who lands on
  // the passphrase mid-lockout should still be turned away.
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const from = '203.0.113.11';
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    await login(server.origin, `wrong-${attempt}`, from);
  }

  const correct = await login(server.origin, PASSPHRASE, from);
  assert.equal(correct.status, 429);
  assert.equal(correct.headers.get('set-cookie'), null, 'no session may be issued while locked out');
});

test('one address being locked out does not lock out the owner', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  for (let attempt = 1; attempt <= 6; attempt += 1) {
    await login(server.origin, `wrong-${attempt}`, '203.0.113.20');
  }

  const owner = await login(server.origin, PASSPHRASE, '203.0.113.21');
  assert.equal(owner.status, 200, 'a different address should be unaffected');
});

test('a successful login clears the failure count', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const from = '203.0.113.30';
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    await login(server.origin, `wrong-${attempt}`, from);
  }
  assert.equal((await login(server.origin, PASSPHRASE, from)).status, 200);

  // Four fresh failures would trip the limit if the earlier four still counted.
  for (let attempt = 1; attempt <= 4; attempt += 1) {
    const response = await login(server.origin, `wrong-again-${attempt}`, from);
    assert.equal(response.status, 401, 'the counter should have restarted');
  }
});

test('website pages redirect to the general login until authenticated', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const locked = await fetch(`${server.origin}/mission-board.html?view=ios`, { redirect: 'manual' });
  assert.equal(locked.status, 302);
  assert.match(locked.headers.get('location'), /^\/login\.html\?next=/);

  const loginPage = await fetch(`${server.origin}/login.html`);
  assert.equal(loginPage.status, 200);
  assert.match(await loginPage.text(), /Agent Office Login/);

  const session = await login(server.origin, PASSPHRASE, '203.0.113.35');
  const cookie = session.headers.get('set-cookie').split(';')[0];
  const unlocked = await fetch(`${server.origin}/mission-board.html?view=ios`, {
    headers: { Cookie: cookie },
    redirect: 'manual',
  });
  assert.equal(unlocked.status, 200);
});

// -- Config files --------------------------------------------------

test('config files are not readable without a session', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  for (const target of ['/api/config-files', '/api/config-files/oss', '/api/config-files/oss/SOUL.md']) {
    const response = await fetch(`${server.origin}${target}`);
    assert.equal(response.status, 401, `${target} should require an unlocked session`);
  }
});

test('config files stay readable once unlocked', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const session = await login(server.origin, PASSPHRASE, '203.0.113.40');
  const cookie = session.headers.get('set-cookie').split(';')[0];

  const response = await fetch(`${server.origin}/api/config-files`, { headers: { Cookie: cookie } });
  assert.equal(response.status, 200);
  assert.ok(Array.isArray((await response.json()).agents));
});

test('config files are sealed on a deployed host with no passphrase', async t => {
  const server = await startServer({ env: { RAILWAY_SERVICE_ID: 'svc-test' } });
  t.after(() => server.child.kill());

  const response = await fetch(`${server.origin}/api/config-files`);
  assert.equal(response.status, 503);
});

// -- The readable session hint -------------------------------------
//
// The real session cookie is HttpOnly, so a page cannot read it and used to
// lock itself and raise the login panel on every load, unlocking again only
// once /api/session answered — a login screen flashing at someone who was
// already logged in. The hint cookie is what the page reads instead. It has to
// be readable to be worth anything, so what matters here is that it carries no
// token and that it never outlives the session it stands for.

function setCookies(response) {
  return typeof response.headers.getSetCookie === 'function'
    ? response.headers.getSetCookie()
    : [response.headers.get('set-cookie')].filter(Boolean);
}

function findCookie(response, name) {
  return setCookies(response).find(cookie => cookie.startsWith(`${name}=`)) || null;
}

function cookieValue(cookie) {
  return cookie.slice(cookie.indexOf('=') + 1).split(';')[0];
}

test('logging in sets a readable hint beside the HttpOnly session cookie', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const session = await login(server.origin, PASSPHRASE, '203.0.113.50');
  assert.equal(session.status, 200);

  const real = findCookie(session, 'agent_office_session');
  const hint = findCookie(session, 'agent_office_signed_in');
  assert.ok(real, 'the session cookie should still be set');
  assert.ok(hint, 'the hint cookie should be set alongside it');

  assert.match(real, /HttpOnly/, 'the token must stay out of reach of scripts');
  assert.doesNotMatch(hint, /HttpOnly/, 'the hint is only useful if the page can read it');

  // A flag, not a credential: there is nothing in it to stand in for the token.
  assert.equal(cookieValue(hint), '1');
  assert.match(hint, /SameSite=Strict/);
  assert.match(hint, /Path=\//);
});

test('Railway deployment markers make both session cookies Secure', async t => {
  const server = await startServer({
    env: {
      DROPS_PASSPHRASE: PASSPHRASE,
      RAILWAY_SERVICE_ID: 'svc-cookie-test',
      SESSION_SECRET: 'office-auth-session-secret-at-least-32-characters',
    },
  });
  t.after(() => server.child.kill());

  const response = await login(server.origin, PASSPHRASE, '203.0.113.52');
  assert.equal(response.status, 200);
  const real = findCookie(response, 'agent_office_session');
  const hint = findCookie(response, 'agent_office_signed_in');
  assert.match(real, /(?:^|; )Secure(?:;|$)/);
  assert.match(hint, /(?:^|; )Secure(?:;|$)/);
});

test('a session issued by one process works in another process', async t => {
  const env = {
    DROPS_PASSPHRASE: PASSPHRASE,
    SESSION_SECRET: 'shared-office-session-secret-at-least-32-characters',
  };
  const first = await startServer({ env });
  const second = await startServer({ env });
  t.after(() => first.child.kill());
  t.after(() => second.child.kill());

  const loginResponse = await login(first.origin, PASSPHRASE, '203.0.113.53');
  const cookie = findCookie(loginResponse, 'agent_office_session').split(';')[0];
  const response = await fetch(`${second.origin}/api/config-files`, {
    headers: { Cookie: cookie },
  });
  assert.equal(response.status, 200, 'signed sessions must not depend on one process memory map');
});

test('a deployed host refuses session auth without a dedicated signing secret', async t => {
  const server = await startServer({
    env: { DROPS_PASSPHRASE: PASSPHRASE, RAILWAY_SERVICE_ID: 'svc-no-session-secret' },
  });
  t.after(() => server.child.kill());

  const response = await login(server.origin, PASSPHRASE, '203.0.113.54');
  assert.equal(response.status, 503);
  assert.match((await response.json()).error, /SESSION_SECRET/);
});

test('the hint alone unlocks nothing', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const response = await fetch(`${server.origin}/api/config-files`, {
    headers: { Cookie: 'agent_office_signed_in=1' },
  });
  assert.equal(response.status, 401, 'the hint is not a credential');

  const page = await fetch(`${server.origin}/mission-board.html`, {
    headers: { Cookie: 'agent_office_signed_in=1' },
    redirect: 'manual',
  });
  assert.equal(page.status, 302, 'and it does not open a page either');
});

test('logging out takes the hint back with the session', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const session = await login(server.origin, PASSPHRASE, '203.0.113.51');
  const cookie = cookieValue(findCookie(session, 'agent_office_session'));

  const out = await fetch(`${server.origin}/api/session`, {
    method: 'DELETE',
    headers: { Cookie: `agent_office_session=${cookie}; agent_office_signed_in=1` },
  });
  assert.equal(out.status, 200);

  const hint = findCookie(out, 'agent_office_signed_in');
  assert.ok(hint, 'the hint should be cleared, not left behind');
  assert.equal(cookieValue(hint), '');
  assert.match(hint, /Max-Age=0/);
});

test('a hint left over without a valid signed session is cleared on the next check', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const stale = await fetch(`${server.origin}/api/session`, {
    headers: { Cookie: 'agent_office_signed_in=1' },
  });
  assert.equal(stale.status, 200);
  assert.equal((await stale.json()).authenticated, false);

  const hint = findCookie(stale, 'agent_office_signed_in');
  assert.ok(hint, 'the stale hint should be taken back');
  assert.equal(cookieValue(hint), '');
});

test('a check with no cookies at all sets nothing', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const response = await fetch(`${server.origin}/api/session`);
  assert.equal(response.status, 200);
  assert.deepEqual(setCookies(response), [], 'nothing to clear, nothing to send');
});

test('an expired session answering an API call takes the hint back', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const response = await fetch(`${server.origin}/api/drops`, {
    headers: { Cookie: 'agent_office_session=not-a-real-token; agent_office_signed_in=1' },
  });
  assert.equal(response.status, 401);

  const hint = findCookie(response, 'agent_office_signed_in');
  assert.ok(hint, 'a 401 should stop the page believing it is logged in');
  assert.equal(cookieValue(hint), '');
});

// -- Running without a passphrase ----------------------------------
//
// The policy is already written down: a deployed host with no passphrase is a
// misconfiguration and every route holding personal data answers 503, while an
// undeployed developer machine may run without one. requireOfficeAuth applied
// it; requireDropsAuth answered 503 either way, and the page locked itself
// behind a login whose password did not exist — so a dev box could not read its
// own notes, and could not get past the panel to try.

test('a dev machine with no passphrase can read its own data', async t => {
  const server = await startServer();
  t.after(() => server.child.kill());

  const drops = await fetch(`${server.origin}/api/drops`);
  assert.equal(drops.status, 200, 'the drops routes should not demand a passphrase that cannot exist');
  assert.ok(Array.isArray(await drops.json()));

  const config = await fetch(`${server.origin}/api/config-files`);
  assert.equal(config.status, 200, 'and neither should the config-file reader');
});

test('a dev machine with no passphrase serves its pages ungated', async t => {
  const server = await startServer();
  t.after(() => server.child.kill());

  const page = await fetch(`${server.origin}/mission-board.html`, { redirect: 'manual' });
  assert.equal(page.status, 200, 'there is no login to redirect to');

  const session = await fetch(`${server.origin}/api/session`);
  const state = await session.json();
  assert.equal(state.configured, false);
  assert.equal(state.gated, false, 'the page is told there is no gate to paint');

  // And told it in a cookie too, so the next load knows before it asks.
  const hint = findCookie(session, 'agent_office_signed_in');
  assert.ok(hint, 'the no-gate hint should be set');
  assert.equal(cookieValue(hint), 'open');
});

test('a deployed host with no passphrase stays shut, not open', async t => {
  // The dangerous reading of "no passphrase" is "no gate". On a deployed host
  // it means the opposite: someone forgot to set it, and the answer is 503.
  const server = await startServer({ env: { RAILWAY_SERVICE_ID: 'svc-test' } });
  t.after(() => server.child.kill());

  assert.equal((await fetch(`${server.origin}/api/drops`)).status, 503);
  assert.equal((await fetch(`${server.origin}/api/config-files`)).status, 503);

  const session = await fetch(`${server.origin}/api/session`);
  const state = await session.json();
  assert.equal(state.configured, false);
  assert.equal(state.gated, true, 'a misconfigured deployment is not an open house');
  assert.equal(findCookie(session, 'agent_office_signed_in'), null, 'and it is never told otherwise');
});

test('a no-gate hint opens nothing once a passphrase is set', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const cookie = { Cookie: 'agent_office_signed_in=open' };

  assert.equal((await fetch(`${server.origin}/api/drops`, { headers: cookie })).status, 401);
  const page = await fetch(`${server.origin}/mission-board.html`, { headers: cookie, redirect: 'manual' });
  assert.equal(page.status, 302, 'a forged hint is not a session');

  // And the stale hint is taken back, so the page stops painting itself open.
  const session = await fetch(`${server.origin}/api/session`, { headers: cookie });
  const state = await session.json();
  assert.equal(state.gated, true);
  const hint = findCookie(session, 'agent_office_signed_in');
  assert.ok(hint, 'the leftover no-gate hint should be cleared');
  assert.equal(cookieValue(hint), '');
});

test('a configured host still reports itself gated', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const state = await (await fetch(`${server.origin}/api/session`)).json();
  assert.deepEqual(
    { authenticated: state.authenticated, configured: state.configured, gated: state.gated },
    { authenticated: false, configured: true, gated: true }
  );
});

test('the login page sends you on when there is no password to type', async t => {
  const server = await startServer();
  t.after(() => server.child.kill());

  const page = await (await fetch(`${server.origin}/login.html`)).text();
  assert.match(
    page,
    /state\.authenticated \|\| state\.gated === false/,
    'the login page should step aside on an instance with no passphrase'
  );
});

test('a hint that disagrees with a live session is put back in step', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const session = await login(server.origin, PASSPHRASE, '203.0.113.60');
  const token = cookieValue(findCookie(session, 'agent_office_session'));

  // A no-gate hint left over from before the passphrase was set, carried in
  // alongside a session that is perfectly good.
  const checked = await fetch(`${server.origin}/api/session`, {
    headers: { Cookie: `agent_office_session=${token}; agent_office_signed_in=open` },
  });
  assert.equal((await checked.json()).authenticated, true);

  const hint = findCookie(checked, 'agent_office_signed_in');
  assert.ok(hint, 'the stale hint should be corrected, not left to paint the next load');
  assert.equal(cookieValue(hint), '1');
});

// -- Session tokens cannot be forged -------------------------------
//
// A session is a signed, self-contained token: nothing on the server records
// it, so the signature is the only thing standing between a cookie someone
// typed and the owner's data. These pin that down from the outside.

const crypto = require('node:crypto');

// The key a development instance signs with when no SESSION_SECRET is set.
// The passphrase hash stands in for the secret, and is in the key a second time
// so that changing the passphrase ends old sessions on every deployment.
// Rebuilt here only to prove what a token needs: the right key, and a future
// expiry. Anything less is refused.
function devSigningKey(passphrase) {
  const passphraseHash = crypto.createHash('sha256').update(passphrase, 'utf8').digest('hex');
  return crypto.createHash('sha256').update(`agent-office-session:${passphraseHash}:${passphraseHash}`, 'utf8').digest();
}

function signToken(key, claims) {
  const payload = Buffer.from(JSON.stringify(claims), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', key).update(payload, 'utf8').digest('base64url');
  return `${payload}.${signature}`;
}

function readWith(origin, token) {
  return fetch(`${origin}/api/config-files`, { headers: { Cookie: `agent_office_session=${token}` } });
}

test('a correctly signed, unexpired token is the one thing that opens the office', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());
  const key = devSigningKey(PASSPHRASE);

  const valid = signToken(key, { expiresAt: Date.now() + 60_000, nonce: 'a' });
  assert.equal((await readWith(server.origin, valid)).status, 200, 'the reference token must work, or the rest proves nothing');

  const expired = signToken(key, { expiresAt: Date.now() - 1000, nonce: 'b' });
  assert.equal((await readWith(server.origin, expired)).status, 401, 'an expired token is refused even with a good signature');

  const wrongKey = signToken(crypto.randomBytes(32), { expiresAt: Date.now() + 60_000, nonce: 'c' });
  assert.equal((await readWith(server.origin, wrongKey)).status, 401, 'a token signed with any other key is refused');

  const noExpiry = signToken(key, { nonce: 'd' });
  assert.equal((await readWith(server.origin, noExpiry)).status, 401, 'a token without an expiry never lives forever');
});

test('editing a real session token invalidates it', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const session = await login(server.origin, PASSPHRASE, '203.0.113.60');
  const token = cookieValue(findCookie(session, 'agent_office_session'));
  assert.equal((await readWith(server.origin, token)).status, 200);

  const [payload, signature] = token.split('.');
  // Push the expiry out a year and keep the original signature.
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
  const extended = Buffer.from(JSON.stringify({ ...claims, expiresAt: claims.expiresAt + 365 * 86_400_000 }), 'utf8')
    .toString('base64url');
  assert.equal((await readWith(server.origin, `${extended}.${signature}`)).status, 401, 'a rewritten payload must fail its signature');

  const flipped = signature.slice(0, -2) + (signature.at(-2) === 'A' ? 'B' : 'A') + signature.at(-1);
  assert.equal((await readWith(server.origin, `${payload}.${flipped}`)).status, 401, 'a changed signature must fail');
  assert.equal((await readWith(server.origin, payload)).status, 401, 'a payload with no signature must fail');
  assert.equal((await readWith(server.origin, `${token}.extra`)).status, 401, 'extra segments must fail');
});

test('a malformed cookie is refused, not turned into a server error', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  const response = await fetch(`${server.origin}/api/config-files`, {
    headers: { Cookie: 'agent_office_session=%E0%A4%A; other=%' },
  });
  assert.equal(response.status, 401);
  const check = await fetch(`${server.origin}/api/session`, { headers: { Cookie: 'agent_office_session=%E0%A4%A' } });
  assert.equal(check.status, 200);
  assert.equal((await check.json()).authenticated, false);
});

test('a token from an instance with a different SESSION_SECRET is refused', async t => {
  const first = await startServer({
    env: { DROPS_PASSPHRASE: PASSPHRASE, SESSION_SECRET: 'first-office-session-secret-at-least-32-characters' },
  });
  const rotated = await startServer({
    env: { DROPS_PASSPHRASE: PASSPHRASE, SESSION_SECRET: 'rotated-office-session-secret-at-least-32-chars' },
  });
  t.after(() => first.child.kill());
  t.after(() => rotated.child.kill());

  // This is the revocation lever: rotating SESSION_SECRET ends every session
  // that was ever issued, including one copied out of a browser.
  const session = await login(first.origin, PASSPHRASE, '203.0.113.61');
  const token = cookieValue(findCookie(session, 'agent_office_session'));
  assert.equal((await readWith(first.origin, token)).status, 200);
  assert.equal((await readWith(rotated.origin, token)).status, 401);
});

test('the logout response expires the session cookie itself, not only the hint', async t => {
  const server = await startServer({
    env: {
      DROPS_PASSPHRASE: PASSPHRASE,
      RAILWAY_SERVICE_ID: 'svc-logout-test',
      SESSION_SECRET: 'office-auth-session-secret-at-least-32-characters',
    },
  });
  t.after(() => server.child.kill());

  const session = await login(server.origin, PASSPHRASE, '203.0.113.62');
  const token = cookieValue(findCookie(session, 'agent_office_session'));
  const out = await fetch(`${server.origin}/api/session`, {
    method: 'DELETE',
    headers: { Cookie: `agent_office_session=${token}` },
  });
  const cleared = findCookie(out, 'agent_office_session');
  assert.ok(cleared, 'logout must send the session cookie back');
  assert.equal(cookieValue(cleared), '');
  assert.match(cleared, /Max-Age=0/);
  // Same attributes as when it was set, or a browser keeps the original.
  assert.match(cleared, /Path=\//);
  assert.match(cleared, /HttpOnly/);
  assert.match(cleared, /SameSite=Strict/);
  assert.match(cleared, /(?:^|; )Secure(?:;|$)/);
});

test('guesses sent all at once are still counted', async t => {
  const server = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE } });
  t.after(() => server.child.kill());

  // Every request is open before any has been answered, so each one gets past
  // the check made when it arrived.
  const body = JSON.stringify({ passphrase: 'wrong' });
  const sockets = await Promise.all(Array.from({ length: 30 }, () => new Promise((resolve, reject) => {
    const socket = net.connect(server.port, '127.0.0.1', () => {
      socket.write('POST /api/session HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\n'
        + `X-Forwarded-For: 203.0.113.90\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n${body.slice(0, 4)}`);
      resolve(socket);
    });
    socket.on('error', reject);
  })));
  await new Promise(resolve => setTimeout(resolve, 200));
  const statuses = await Promise.all(sockets.map(socket => new Promise(resolve => {
    let received = '';
    socket.on('data', chunk => { received += chunk; });
    socket.on('close', () => resolve(Number(received.split(' ')[1])));
    socket.write(body.slice(4));
  })));

  const judged = statuses.filter(status => status === 401).length;
  assert.ok(judged > 0 && judged <= 10, `${judged} of 30 guesses were judged`);
  assert.equal(statuses.filter(status => status === 429).length, 30 - judged);
});

test('changing the passphrase ends the sessions opened with the old one', async t => {
  const SESSION_SECRET = 'a-session-secret-that-stays-the-same-throughout';
  const before = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE, SESSION_SECRET } });
  t.after(() => before.child.kill());
  const session = await login(before.origin, PASSPHRASE, '203.0.113.91');
  const token = cookieValue(findCookie(session, 'agent_office_session'));

  const same = await startServer({ env: { DROPS_PASSPHRASE: PASSPHRASE, SESSION_SECRET } });
  t.after(() => same.child.kill());
  assert.equal((await readWith(same.origin, token)).status, 200, 'a restart keeps everyone signed in');

  const changed = await startServer({ env: { DROPS_PASSPHRASE: 'a-new-passphrase', SESSION_SECRET } });
  t.after(() => changed.child.kill());
  assert.equal((await readWith(changed.origin, token)).status, 401);
});
