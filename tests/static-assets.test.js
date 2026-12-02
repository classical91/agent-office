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
  const end = page.indexOf('<span>Platform Update Feeds</span>');
  assert.ok(start > -1 && start < end);
  const section = page.slice(start, end);
  assert.match(section, /https:\/\/github\.com\/settings\/personal-access-tokens/);
  assert.match(section, />GitHub Access Tokens</);
  assert.match(section, /https:\/\/railway\.com\/workspace\/tokens/);
  assert.match(section, />Railway Tokens</);
  assert.match(section, /http:\/\/127\.0\.0\.1:18789\/settings\/secrets/);
  assert.match(section, />OpenClaw Secrets</);
  assert.doesNotMatch(page, /Tokens &amp; Credentials/);
  assert.equal((section.match(/class="dev-link-card"/g) || []).length, 9);
  assert.match(section, /https:\/\/chart-img\.com\//);
  assert.match(section, /https:\/\/console\.x\.ai\/team\/9a1fb5df-4e2d-4777-8403-a883dc1e3478\/api-keys/);
  assert.match(section, /https:\/\/platform\.openai\.com\/api-keys/);
  assert.match(section, /https:\/\/railway\.com\/account\/tokens/);
  assert.match(section, /https:\/\/platform\.claude\.com\/settings\/keys/);
  assert.match(section, /https:\/\/cloud\.google\.com\/apis\?hl=en/);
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

test('Dev Links ends with a Service Status dropdown that has its own link', () => {
  const page = fs.readFileSync(path.join(DIST, 'dev.html'), 'utf8');
  const start = page.indexOf('<section class="dev-link-section" id="service-status">');
  assert.ok(start > -1);
  // It is the last section on the page.
  assert.equal(page.indexOf('<section class="dev-link-section"', start + 1), -1);
  const section = page.slice(start, page.indexOf('</section>', start));
  assert.match(section, /<details class="dev-update-group" id="status-pages">\s*<summary>Status Pages<\/summary>/);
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
