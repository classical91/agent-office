'use strict';

// Response hardening found by the site audit: security headers on every
// response, static files that can be revalidated and arrive compressed, a bad
// request for a malformed URL instead of a 500, and project links that cannot
// carry a javascript: address into Project Rooms.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const test = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const DIST = path.join(path.resolve(__dirname, '..'), 'agent-office-deploy', 'dist');
const SERVER_PATH = path.join(DIST, 'server.js');

async function startServer() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-hardening-'));
  const buildEnv = port => {
    const environment = {
      ...process.env,
      PORT: String(port),
      APP_TIMEZONE: 'UTC',
      APP_SETTINGS_FILE: path.join(scratch, 'settings.json'),
      CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar-events.json'),
      AGENTS_FILE: path.join(scratch, 'agents.json'),
      MEMORIES_FILE: path.join(scratch, 'memories.json'),
      DROPS_FILE: path.join(scratch, 'drops.json'),
      PROJECTS_FILE: path.join(scratch, 'projects.json'),
      STREAKS_FILE: path.join(scratch, 'streaks.json'),
      STREAK_DAYS_FILE: path.join(scratch, 'streak-days.json'),
      VISITS_FILE: path.join(scratch, 'visits.json'),
    };
    [
      'DATABASE_URL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'DROPS_PASSPHRASE', 'DROPS_PASSPHRASE_HASH',
      'NODE_ENV', 'RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID',
    ].forEach(key => { delete environment[key]; });
    return environment;
  };
  const server = await startTestServer({ serverPath: SERVER_PATH, cwd: DIST, buildEnv });
  return { ...server, scratch };
}

function stop(server) {
  server.child.kill();
  fs.rmSync(server.scratch, { recursive: true, force: true });
}

test('pages, assets and API answers all carry the security headers', async () => {
  const server = await startServer();
  try {
    for (const url of ['/login.html', '/app-shared.js', '/api/session']) {
      const response = await fetch(`${server.origin}${url}`);
      await response.arrayBuffer();
      assert.equal(response.headers.get('x-content-type-options'), 'nosniff', url);
      assert.equal(response.headers.get('x-frame-options'), 'DENY', url);
      assert.match(response.headers.get('content-security-policy') || '', /frame-ancestors 'none'/, url);
      assert.equal(response.headers.get('referrer-policy'), 'strict-origin-when-cross-origin', url);
      // Not a deployment, so no HSTS.
      assert.equal(response.headers.get('strict-transport-security'), null, url);
    }
  } finally {
    stop(server);
  }
});

test('a static file can be revalidated with its ETag instead of downloaded again', async () => {
  const server = await startServer();
  try {
    const first = await fetch(`${server.origin}/app-shared.js`);
    const body = Buffer.from(await first.arrayBuffer());
    assert.equal(first.status, 200);
    assert.deepEqual(body, fs.readFileSync(path.join(DIST, 'app-shared.js')));
    const etag = first.headers.get('etag');
    assert.ok(etag, 'an ETag is sent');

    const again = await fetch(`${server.origin}/app-shared.js`, { headers: { 'If-None-Match': etag } });
    assert.equal(again.status, 304);
    assert.equal((await again.arrayBuffer()).byteLength, 0);

    const stale = await fetch(`${server.origin}/app-shared.js`, { headers: { 'If-None-Match': 'W/"something-else"' } });
    assert.equal(stale.status, 200);
    await stale.arrayBuffer();
  } finally {
    stop(server);
  }
});

test('text assets are gzipped for a browser that accepts it, images are not', async () => {
  const server = await startServer();
  try {
    const http = require('node:http');
    const get = (url, headers) => new Promise((resolve, reject) => {
      http.get(`${server.origin}${url}`, { headers }, res => {
        const chunks = [];
        res.on('data', chunk => chunks.push(chunk));
        res.on('end', () => resolve({ res, body: Buffer.concat(chunks) }));
      }).on('error', reject);
    });

    const script = await get('/app-shared.js', { 'Accept-Encoding': 'gzip' });
    assert.equal(script.res.headers['content-encoding'], 'gzip');
    assert.equal(script.res.headers.vary, 'Accept-Encoding');
    assert.deepEqual(zlib.gunzipSync(script.body), fs.readFileSync(path.join(DIST, 'app-shared.js')));

    const plain = await get('/app-shared.js', {});
    assert.equal(plain.res.headers['content-encoding'], undefined);

    const image = await get('/assets/character-demo/penny.png', { 'Accept-Encoding': 'gzip' });
    assert.equal(image.res.statusCode, 200);
    assert.equal(image.res.headers['content-encoding'], undefined);
  } finally {
    stop(server);
  }
});

test('a malformed escape in the path is a 400, not a 500', async () => {
  const server = await startServer();
  try {
    const response = await fetch(`${server.origin}/%E0%A4%A`);
    await response.arrayBuffer();
    assert.equal(response.status, 400);
  } finally {
    stop(server);
  }
});

test('project links refuse any scheme but http(s)', async () => {
  const server = await startServer();
  try {
    const create = body => fetch(`${server.origin}/api/projects`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Linked', ...body }),
    });
    for (const bad of ['javascript:alert(1)', 'JavaScript:alert(1)', 'data:text/html,<b>x</b>', 'vbscript:x']) {
      for (const key of ['github_repo', 'railway_url']) {
        const response = await create({ [key]: bad });
        assert.equal(response.status, 400, `${key}=${bad}`);
        await response.arrayBuffer();
      }
    }
    for (const good of ['https://github.com/a/b', 'http://localhost:3000', 'github.com/a/b', 'localhost:3000']) {
      const response = await create({ github_repo: good });
      assert.equal(response.status, 201, good);
      await response.arrayBuffer();
    }
  } finally {
    stop(server);
  }
});

test('Project Rooms only makes a link of an http(s) address', () => {
  const source = fs.readFileSync(path.join(DIST, 'project-rooms.js'), 'utf8');
  assert.match(source, /function projectLink\(url, label\)/);
  assert.match(source, /if \(!\/\^https\?:\\\/\\\/\/i\.test\(url\)\) return escHTML\(url\);/);
  assert.doesNotMatch(source, /href="\$\{escAttr\(project\.(github_repo|railway_url)\)\}"/);
});

// -- Requests no browser sends -------------------------------------

// Written to the socket as is: fetch() would tidy the address up first.
function rawRequest(port, chunks) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(port, '127.0.0.1', async () => {
      for (const chunk of chunks) {
        socket.write(chunk);
        await new Promise(done => setTimeout(done, 50));
      }
    });
    let received = '';
    socket.setEncoding('utf8');
    socket.on('data', data => { received += data; });
    socket.on('close', () => resolve(received));
    socket.on('error', reject);
  });
}

test('a request address that is not a URL gets a 400 and leaves the server running', async () => {
  const server = await startServer();
  try {
    const answer = await rawRequest(server.port, ['GET // HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n']);
    assert.match(answer, /^HTTP\/1\.1 400 /);
    assert.equal((await fetch(`${server.origin}/healthz`)).status, 200);

    const badEscape = await rawRequest(server.port, ['GET /api/calendar/events/%E0%A4%A/execution HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n']);
    assert.match(badEscape, /^HTTP\/1\.1 400 /);
    assert.equal((await fetch(`${server.origin}/healthz`)).status, 200);
  } finally {
    stop(server);
  }
});

test('a character split across two packets arrives whole', async () => {
  const server = await startServer();
  try {
    const body = Buffer.from(JSON.stringify({ goal: 'Café 🎯 review', priority: 'normal' }), 'utf8');
    const cut = body.indexOf(Buffer.from('🎯')) + 2;
    const answer = await rawRequest(server.port, [
      `POST /api/orchestration/goals HTTP/1.1\r\nHost: localhost\r\nContent-Type: application/json\r\nContent-Length: ${body.length}\r\nConnection: close\r\n\r\n`,
      body.subarray(0, cut),
      body.subarray(cut),
    ]);
    assert.match(answer, /^HTTP\/1\.1 201 /);
    assert.match(answer, /Café 🎯 review/);
  } finally {
    stop(server);
  }
});
