'use strict';

// Where the file-storage fallback keeps its data.
//
// With no DATABASE_URL the server writes drops, memories, settings (encrypted
// Google Calendar secrets) and visitor IPs to JSON files. Those used to land in
// dist/, which is the web root. They live in agent-office-deploy/data/ now, and
// a build from before that change has its files moved there on first start.
//
// Each test boots a copy of dist/ in a scratch directory, so the real checkout
// is never written to and the default paths (no *_FILE variables) are used.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const DIST = path.join(__dirname, '..', 'agent-office-deploy', 'dist');

function makeCopy() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-data-dir-'));
  const dist = path.join(root, 'dist');
  fs.cpSync(DIST, dist, {
    recursive: true,
    filter: source => !/[\\/](node_modules|data)([\\/]|$)|\.json$/.test(path.relative(DIST, source))
      || path.basename(source) === 'package.json',
  });
  return { root, dist, data: path.join(root, 'data') };
}

async function boot(copy, extraEnv = {}) {
  const buildEnv = port => {
    const environment = { ...process.env, PORT: String(port), APP_TIMEZONE: 'UTC', ...extraEnv };
    for (const key of Object.keys(environment)) {
      if (/_FILE$/.test(key) && !(key in extraEnv)) delete environment[key];
    }
    ['DATABASE_URL', 'DATA_DIR', 'DROPS_PASSPHRASE', 'DROPS_PASSPHRASE_HASH', 'NODE_ENV',
      'RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET']
      .filter(key => !(key in extraEnv))
      .forEach(key => { delete environment[key]; });
    return environment;
  };
  return startTestServer({ serverPath: path.join(copy.dist, 'server.js'), cwd: copy.dist, buildEnv });
}

async function addDrop(server, content) {
  const response = await fetch(`${server.origin}/api/drops`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ title: content, content, subject: 'test', priority: 'normal' }),
  });
  assert.equal(response.status, 201, await response.text());
}

test('file storage writes outside the web root by default', async () => {
  const copy = makeCopy();
  const server = await boot(copy);
  try {
    await addDrop(server, 'kept out of dist');
    assert.ok(fs.existsSync(path.join(copy.data, 'drops.json')), 'drops.json should be in data/');
    assert.ok(!fs.existsSync(path.join(copy.dist, 'drops.json')), 'drops.json should not be in dist/');
    assert.match(fs.readFileSync(path.join(copy.data, 'drops.json'), 'utf8'), /kept out of dist/);
  } finally {
    server.child.kill();
    fs.rmSync(copy.root, { recursive: true, force: true });
  }
});

test('DATA_DIR moves the data elsewhere', async () => {
  const copy = makeCopy();
  const elsewhere = path.join(copy.root, 'elsewhere');
  const server = await boot(copy, { DATA_DIR: elsewhere });
  try {
    await addDrop(server, 'in DATA_DIR');
    assert.ok(fs.existsSync(path.join(elsewhere, 'drops.json')));
    assert.ok(!fs.existsSync(path.join(copy.data, 'drops.json')));
  } finally {
    server.child.kill();
    fs.rmSync(copy.root, { recursive: true, force: true });
  }
});

test('data left in dist/ by an older build is moved out and still read', async () => {
  const copy = makeCopy();
  // Let the server write a real drops.json, then put it where an old build would have.
  const first = await boot(copy);
  try {
    await addDrop(first, 'written by an older build');
  } finally {
    first.child.kill();
  }
  await new Promise(resolve => first.child.once('exit', resolve));
  fs.renameSync(path.join(copy.data, 'drops.json'), path.join(copy.dist, 'drops.json'));
  fs.writeFileSync(path.join(copy.dist, '.app-settings.json'), '{}');

  const second = await boot(copy);
  try {
    assert.ok(!fs.existsSync(path.join(copy.dist, 'drops.json')), 'old drops.json should have left dist/');
    assert.ok(!fs.existsSync(path.join(copy.dist, '.app-settings.json')), 'old settings should have left dist/');
    assert.ok(fs.existsSync(path.join(copy.data, '.app-settings.json')));
    const drops = await (await fetch(`${second.origin}/api/drops`)).json();
    assert.ok(
      JSON.stringify(drops).includes('written by an older build'),
      'the moved drop should still be listed'
    );
  } finally {
    second.child.kill();
    fs.rmSync(copy.root, { recursive: true, force: true });
  }
});
