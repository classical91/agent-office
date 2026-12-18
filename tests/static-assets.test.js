'use strict';

// Serving static files.
//
// The server used to answer every miss with index.html at status 200 — assets
// included. That turned a half-deployed build into a silent one: the browser
// asked for resets.css, was handed a page, applied none of it, and the screen
// looked like an older version of the app rather than a broken one. These tests
// hold the line between a page, which falls back to the shell so a deep link
// still lands somewhere, and an asset, which is either there or a 404.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const REPO_ROOT = path.resolve(__dirname, '..');
const DIST = path.join(REPO_ROOT, 'agent-office-deploy', 'dist');
const SERVER_PATH = path.join(DIST, 'server.js');

async function startServer() {
  const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-static-'));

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
    ['DATABASE_URL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET'].forEach(key => { delete environment[key]; });
    return environment;
  };

  const server = await startTestServer({ serverPath: SERVER_PATH, cwd: DIST, buildEnv });
  return { ...server, scratch };
}

function stop(server) {
  server.child.kill();
  fs.rmSync(server.scratch, { recursive: true, force: true });
}

test('a missing stylesheet or script is a 404, not a page', async () => {
  const server = await startServer();
  try {
    for (const missing of ['/resets-typo.css', '/app-shared-typo.js', '/data-that-is-gone.json']) {
      const response = await fetch(`${server.origin}${missing}`);
      assert.equal(response.status, 404, `${missing} should not be answered with a page`);
      assert.doesNotMatch(
        await response.text(),
        /<!DOCTYPE html>/i,
        `${missing} should not be answered with the app shell`
      );
    }
  } finally {
    stop(server);
  }
});

test('an asset that is there comes back with its own content type', async () => {
  const server = await startServer();
  try {
    const css = await fetch(`${server.origin}/resets.css`);
    assert.equal(css.status, 200);
    assert.equal(css.headers.get('content-type'), 'text/css; charset=utf-8');

    const js = await fetch(`${server.origin}/resets.js`);
    assert.equal(js.status, 200);
    assert.equal(js.headers.get('content-type'), 'text/javascript; charset=utf-8');
    assert.match(await js.text(), /window\.AOResets/);
  } finally {
    stop(server);
  }
});

// Pages keep the old behaviour: the shell is a better answer than an error page
// for a URL that is meant to be a view.
test('a page URL still falls back to the app shell', async () => {
  const server = await startServer();
  try {
    for (const route of ['/not-a-real-page.html', '/some-deep-link']) {
      const response = await fetch(`${server.origin}${route}`);
      assert.equal(response.status, 200);
      assert.match(await response.text(), /<!DOCTYPE html>/i);
    }
  } finally {
    stop(server);
  }
});

// The ?v= query on a shared script is the only thing standing between a
// browser and a stale copy of it. Two pages asking for two different versions
// of the same file is two cache entries, and one of them is always the old one.
test('every page asks for the same version of app-shared.js', () => {
  const versions = new Map();
  fs.readdirSync(DIST)
    .filter(name => name.endsWith('.html'))
    .forEach(name => {
      const match = fs.readFileSync(path.join(DIST, name), 'utf8').match(/app-shared\.js\?v=([^"]+)/);
      if (match) versions.set(name, match[1]);
    });

  assert.ok(versions.size > 0, 'no page loads app-shared.js — this test is looking at the wrong thing');
  assert.equal(
    new Set(versions.values()).size,
    1,
    `pages disagree about the app-shared.js version: ${JSON.stringify(Object.fromEntries(versions), null, 2)}`
  );
});

test('a real page is served as itself', async () => {
  const server = await startServer();
  try {
    const response = await fetch(`${server.origin}/countdowns.html`);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('content-type'), 'text/html; charset=utf-8');
    assert.match(await response.text(), /id="reset-cards"/);
  } finally {
    stop(server);
  }
});

// dist/ is the web root and also the server's own directory: its modules live
// there, and with no DATABASE_URL the file-storage fallback writes drops.json,
// .app-settings.json (encrypted Google Calendar secrets) and the rest there by
// default. Those must never be downloadable; only page assets are.
test('data files, dotfiles and server modules under dist/ are not served', async () => {
  const MARKER = 'static-assets-test-secret-7f3a';
  const planted = [];
  for (const name of ['drops.json', '.app-settings.json', 'memories.json']) {
    const file = path.join(DIST, name);
    if (fs.existsSync(file)) continue;
    fs.writeFileSync(file, JSON.stringify({ secret: MARKER }));
    planted.push(file);
  }

  const server = await startServer();
  try {
    for (const route of [
      '/drops.json',
      '/.app-settings.json',
      '/%2eapp-settings.json',
      '/memories.json',
      '/server.js',
      '/news-batch-integration.js',
      '/audits-summary.js',
      '/static-files.js',
      '/calendar-google-sync.js',
      '/package.json',
      '/config-files/README.md',
    ]) {
      const response = await fetch(`${server.origin}${route}`);
      const body = await response.text();
      assert.equal(response.status, 404, `${route} answered ${response.status}`);
      assert.doesNotMatch(body, new RegExp(MARKER), `${route} leaked a data file`);
      assert.doesNotMatch(body, /require\(/, `${route} leaked server source`);
    }

    // No extension reads as a page URL, so it gets the app shell — never the file.
    const gitignore = await (await fetch(`${server.origin}/.gitignore`)).text();
    assert.doesNotMatch(gitignore, /node_modules\//);

    const expectations = [
      ['/', 'text/html; charset=utf-8'],
      ['/index.html', 'text/html; charset=utf-8'],
      ['/countdowns.html', 'text/html; charset=utf-8'],
      ['/shared.css', 'text/css; charset=utf-8'],
      ['/app-shared.js', 'text/javascript; charset=utf-8'],
      ['/happy-hour.js', 'text/javascript; charset=utf-8'],
      ['/workflow-dashboard.js', 'text/javascript; charset=utf-8'],
      ['/src/intelRadar.js', 'text/javascript; charset=utf-8'],
      ['/visit-tracker.js', 'text/javascript; charset=utf-8'],
      ['/assets/character-demo/penny.png', 'image/png'],
    ];
    for (const [route, type] of expectations) {
      const response = await fetch(`${server.origin}${route}`);
      assert.equal(response.status, 200, `${route} answered ${response.status}`);
      assert.equal(response.headers.get('content-type'), type, route);
    }
  } finally {
    stop(server);
    planted.forEach(file => fs.rmSync(file, { force: true }));
  }
});

// Every module server.js loads is either server-only (refused) or one a page
// also loads (served). A new server module that is neither fails here, so it is
// classified before it ships instead of quietly becoming downloadable.
test('every module the server requires is classified, and no page script is refused', () => {
  const { isServableStaticPath, SERVER_ONLY_MODULES } = require(path.join(DIST, 'static-files.js'));

  const browserScripts = new Set();
  const scanned = fs.readdirSync(DIST).filter(name => /\.(html|js)$/.test(name) && !SERVER_ONLY_MODULES.has(name));
  for (const name of scanned) {
    const text = fs.readFileSync(path.join(DIST, name), 'utf8');
    for (const match of text.matchAll(/src=\\?["']([^"'?#:\\]+\.js)/g)) {
      browserScripts.add(path.posix.normalize(match[1].replace(/^\/+/, '')));
    }
  }
  assert.ok(browserScripts.has('app-shared.js'), 'found no page scripts — this test is looking at the wrong thing');
  for (const script of browserScripts) {
    if (!fs.existsSync(path.join(DIST, script))) continue;
    assert.ok(isServableStaticPath(script), `${script} is loaded by a page but refused by static-files.js`);
  }

  const required = new Set();
  const stack = ['server.js'];
  while (stack.length) {
    const name = stack.pop();
    if (required.has(name)) continue;
    required.add(name);
    const text = fs.readFileSync(path.join(DIST, name), 'utf8');
    for (const match of text.matchAll(/require\(\s*['"](\.{1,2}\/[^'"]+)['"]\s*\)/g)) {
      let target = path.posix.normalize(path.posix.join(path.posix.dirname(name), match[1]));
      if (!target.endsWith('.js')) target += '.js';
      if (!target.startsWith('..') && fs.existsSync(path.join(DIST, target))) stack.push(target);
    }
  }
  for (const name of required) {
    if (browserScripts.has(name)) continue;
    assert.ok(
      !isServableStaticPath(name),
      `${name} is required by server.js, loaded by no page, and still served — add it to SERVER_ONLY_MODULES in static-files.js`
    );
  }
});

test('the old Intel URL redirects to Platform Watch and Calendar serves its own page', async () => {
  const server = await startServer();
  try {
    const old = await fetch(`${server.origin}/intel-radar.html?from=bookmark`, { redirect: 'manual' });
    assert.equal(old.status, 308);
    assert.equal(old.headers.get('location'), '/platform-watch.html?from=bookmark');
    assert.equal(old.headers.get('cache-control'), 'no-store');

    const watch = await fetch(`${server.origin}/platform-watch.html`);
    assert.equal(watch.status, 200);
    assert.equal(watch.headers.get('cache-control'), 'no-store');
    const watchPage = await watch.text();
    assert.match(watchPage, /<title>Platform Watch - Agent Office<\/title>/);
    assert.match(watchPage, /id="view-platform-watch"/);
    assert.doesNotMatch(watchPage, /id="calendar-app"|src="calendar-view/);

    const calendar = await fetch(`${server.origin}/calendar-v3.html`);
    assert.equal(calendar.status, 200);
    const calendarPage = await calendar.text();
    assert.match(calendarPage, /id="view-calendar-v3"/);
    assert.match(calendarPage, /id="calendar-app"/);
    assert.doesNotMatch(calendarPage, /id="intel-search-form"/);
  } finally {
    stop(server);
  }
});

test('the pages that came over from Main Hub are served, with their data', async () => {
  const server = await startServer();
  try {
    for (const route of ['/ai.html', '/apps.html', '/audits.html', '/audits-data.js', '/hub-pages.css']) {
      const response = await fetch(`${server.origin}${route}`);
      assert.equal(response.status, 200, `${route} answered ${response.status}`);
    }
  } finally {
    stop(server);
  }
});

test('the old resets page points to Countdowns', async () => {
  const server = await startServer();
  try {
    const response = await fetch(`${server.origin}/resets.html`, { redirect: 'manual' });
    assert.equal(response.status, 200);
    assert.match(await response.text(), /window\.location\.replace\('\/countdowns\.html'\)/);
  } finally {
    stop(server);
  }
});

test('Dev Links includes the Dropbox Developer Console', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.match(page, /https:\/\/www\.dropbox\.com\/developers\/apps/);
  assert.match(page, />Dropbox Developer Console</);
});

test('Dev Links Platform Consoles includes the requested consoles', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.match(page, />Platform Consoles</);
  assert.doesNotMatch(page, />AI Developers</);
  const start = page.indexOf('<span>Platform Consoles</span>');
  const section = page.slice(start, page.indexOf('</section>', start));
  assert.match(section, /https:\/\/console\.x\.ai\/team\/9a1fb5df-4e2d-4777-8403-a883dc1e3478"/);
  assert.match(section, />xAI Team Console</);
  assert.match(page, /https:\/\/console\.x\.ai\//);
  assert.match(page, />Grok Console</);
  assert.match(page, /https:\/\/console\.x\.com\//);
  assert.match(page, />X Developers</);
  assert.match(page, /https:\/\/console\.cloud\.google\.com\//);
  assert.match(page, />Google Cloud Console</);
});

test('Dev Links API/Token Services includes credentials and API key pages', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  const start = page.indexOf('<span>API/Token Services</span>');
  const end = page.indexOf('<span>AI Services</span>');
  assert.ok(start > -1 && start < end);
  const section = page.slice(start, end);
  assert.match(section, /https:\/\/github\.com\/settings\/personal-access-tokens/);
  assert.match(section, />GitHub Access Tokens</);
  assert.match(section, /https:\/\/railway\.com\/workspace\/tokens/);
  assert.match(section, />Railway Tokens</);
  assert.match(section, /http:\/\/127\.0\.0\.1:18789\/settings\/secrets/);
  assert.match(section, />OpenClaw Secrets</);
  assert.doesNotMatch(page, /Tokens &amp; Credentials/);
  assert.equal((section.match(/class="dev-link-card"/g) || []).length, 10);
  assert.match(section, /https:\/\/chart-img\.com\//);
  assert.match(section, /href="https:\/\/kie\.ai\/api-key"/);
  assert.match(section, />Kie\.ai API Keys</);
  assert.match(section, /https:\/\/console\.x\.ai\/team\/9a1fb5df-4e2d-4777-8403-a883dc1e3478\/api-keys/);
  assert.match(section, /https:\/\/platform\.openai\.com\/api-keys/);
  assert.match(section, /https:\/\/railway\.com\/account\/tokens/);
  assert.match(section, /https:\/\/platform\.claude\.com\/settings\/keys/);
  assert.match(section, /https:\/\/cloud\.google\.com\/apis\?hl=en/);
  assert.ok(section.indexOf('>Claude API Keys<') < section.indexOf('>GitHub Access Tokens<'));
  assert.doesNotMatch(section, /<small>/);
});

test('Dev Links AI Services lists AI assistants and tools after API/Token Services', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  const start = page.indexOf('<span>AI Services</span>');
  const end = page.indexOf('<span>Platform Update Feeds</span>');
  assert.ok(page.indexOf('<span>API/Token Services</span>') < start);
  assert.ok(start > -1 && start < end);
  const section = page.slice(start, end);
  assert.equal((section.match(/class="dev-link-card"/g) || []).length, 10);
  for (const url of [
    'https://gemini.google.com/',
    'https://grok.com/',
    'https://www.perplexity.ai/',
    'https://openrouter.ai/openrouter/free',
    'https://elevenlabs.io/',
    'https://www.jasper.ai/',
    'https://rytr.me/',
    'https://www.wordtune.com/',
    'https://www.chaingpt.org/',
    'https://leena.ai/',
  ]) {
    assert.ok(section.includes(`href="${url}"`), url);
  }
  assert.doesNotMatch(page, /wormgpt/i);
});

test('Dev Links places usage dashboards above platform update feeds', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.ok(page.indexOf('Usage &amp; Billing') < page.indexOf('Platform Update Feeds'));
  assert.match(page, /claude\.ai\/new#settings\/usage/);
  assert.match(page, /railway\.com\/workspace\/usage/);
});

test('Dev Links Usage & Billing keeps only its five plan and platform links', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  const start = page.indexOf('<span>Usage &amp; Billing</span>');
  const end = page.indexOf('<span>AI Update</span>');
  assert.ok(start > -1 && start < end);
  const section = page.slice(start, end);
  assert.equal((section.match(/class="dev-link-card"/g) || []).length, 5);
  assert.doesNotMatch(section, /<details/);
  assert.match(section, />Claude Usage</);
  assert.match(section, />Codex Cloud Usage</);
  assert.match(section, /https:\/\/chatgpt\.com\/codex\/cloud\/settings\/analytics#usage/);
  assert.match(section, />Railway Usage</);
  assert.match(section, />X API Usage</);
  assert.match(section, /https:\/\/console\.x\.com\/accounts\/2085041362089508864/);
  assert.match(section, />Google Cloud Billing</);
  assert.match(section, /https:\/\/console\.cloud\.google\.com\/billing\/01D142-6D7BFD-63FB61/);
});

test('Dev Links has no separate API Usage section, only the Usage & Billing links', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.doesNotMatch(page, /<span>API Usage<\/span>/);
  assert.equal((page.match(/Usage<\/strong>/g) || []).length, 4);
});

test('Dev Links #ai-usage opens the Usage & Billing section', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.match(page, /<section class="dev-link-section" id="ai-usage">\s*<div class="dev-section-heading">\s*<span>Usage &amp; Billing<\/span>/);
  assert.match(page, /function openFromHash\(\)/);
  assert.match(page, /addEventListener\('hashchange', openFromHash\)/);
});

test('Dev Links drops Local Shortcuts and offers a section filter and list view', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.doesNotMatch(page, /Local Shortcuts/);
  assert.doesNotMatch(page, /localhost:5678|localhost:8080/);
  assert.match(page, /<select id="dev-section-filter"/);
  assert.match(page, /data-dev-view="grid"/);
  assert.match(page, /data-dev-view="list"/);
  const css = fs.readFileSync(path.join(DIST, 'shared.css'), 'utf8');
  assert.match(css, /\.dev-page\.is-list-view \.dev-link-card/);
});

test('Dev Links ends with a Service Status section whose links sit directly under its own dropdown', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  const start = page.indexOf('<section class="dev-link-section" id="service-status">');
  assert.ok(start > -1);
  // It is the last section on the page.
  assert.equal(page.indexOf('<section class="dev-link-section"', start + 1), -1);
  const section = page.slice(start, page.indexOf('</section>', start));
  // One dropdown only: the section header. No nested Status Pages group.
  assert.doesNotMatch(section, /dev-update-group|Status Pages/);
  assert.equal((section.match(/class="dev-link-card"/g) || []).length, 4);
  for (const host of ['status.openai.com', 'status.claude.com', 'status.cloud.google.com', 'status.railway.com']) {
    assert.ok(section.includes(`href="https://${host}"`), host);
  }
});

test('Sidebar has its own Usage & Billing link that opens the Dev Links section', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  assert.match(page, /<a class="nav-item" href="\/dev\.html#ai-usage"[^>]*><span class="nav-item-label">Usage &amp; Billing<\/span><\/a>/);
  const shared = fs.readFileSync(path.join(DIST, 'app-shared.js'), 'utf8');
  assert.match(shared, /target\.path === '\/dev\.html'\) return \(target\.hash === '#ai-usage'\)/);
  assert.match(shared, /addEventListener\('hashchange', markActiveNav\)/);
});
