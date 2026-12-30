'use strict';

// The gap the rest of the suite cannot reach.
//
// Every other test here talks to the server over HTTP: it can tell you that
// /api/drops returns the right JSON and that shared.css comes back as CSS. None
// of them can tell you whether the page built out of those answers actually
// works — whether a script threw on load, whether a stylesheet the markup needs
// was never requested, whether clicking a folder opens it. That is most of this
// app: ~3.5k lines of app-shared.js and a page script apiece, none of it
// executed by `npm test` until now.
//
// These are smoke tests, not a UI spec. They ask two questions of every page —
// did anything throw, and did every asset the page asked this server for come
// back — and then walk the Dropbox, which is the most stateful screen in the
// app. A failure here means the page is broken, not that it looks different.
//
// Requires a Chromium. CI installs one (see .github/workflows/ci.yml); a
// checkout without one skips these rather than failing, unless CI=true, where a
// missing browser is a broken pipeline and says so.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test, before, after } = require('node:test');

const { startTestServer } = require('./helpers/test-server.js');

const REPO_ROOT = path.resolve(__dirname, '..');
const DIST = path.join(REPO_ROOT, 'agent-office-deploy', 'dist');
const SERVER_PATH = path.join(DIST, 'server.js');

// The Office is behind a password whenever one is configured, and these tests
// want the locked path exercised rather than skipped.
const PASSPHRASE = 'smoke-passphrase';
const SMOKE_GATEWAY_TOKEN = 'ui-smoke-gateway-token';

// Two subjects and an iOS drop: enough for a folder wall, a folder with more
// than one note in it, and the Fix Queue lane that is deliberately not foldered.
const SEED_DROPS = [
  ['drop-1', 'Evening Rollup 2026-08-10', 'Evening Rollup', '', '2026-08-10T21:33:45.000Z'],
  ['drop-2', 'Evening Rollup 2026-08-09', 'Evening Rollup', '', '2026-08-09T21:32:54.000Z'],
  ['drop-3', 'Shadow Bots', 'Githubs', '', '2026-05-04T17:49:41.000Z'],
  ['drop-4', 'Renew the domain', 'Reminder', 'iOS', '2026-08-11T08:00:00.000Z'],
].map(([id, title, subject, project, stamp]) => ({
  id, title, subject, category: subject, project,
  tags: [], status: 'idea', priority: 'normal', done: false, remind_at: '',
  content: `Body of ${title}.`, date: stamp, updated_at: stamp,
}));

let chromium = null;
try {
  ({ chromium } = require('playwright-core'));
} catch { /* reported as a skip below, where a test can carry the message */ }

let server = null;
let browser = null;
let scratch = null;
let skipReason = null;

function startServer() {
  scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-ui-smoke-'));
  fs.writeFileSync(path.join(scratch, 'drops.json'), JSON.stringify(SEED_DROPS), 'utf8');

  const buildEnv = port => {
    const environment = {
      ...process.env,
      PORT: String(port),
      APP_TIMEZONE: 'UTC',
      DROPS_PASSPHRASE: PASSPHRASE,
      APP_SETTINGS_FILE: path.join(scratch, 'settings.json'),
      CALENDAR_EVENTS_FILE: path.join(scratch, 'calendar-events.json'),
      AGENTS_FILE: path.join(scratch, 'agents.json'),
      MEMORIES_FILE: path.join(scratch, 'memories.json'),
      DROPS_FILE: path.join(scratch, 'drops.json'),
      PROJECTS_FILE: path.join(scratch, 'projects.json'),
      STREAKS_FILE: path.join(scratch, 'streaks.json'),
      STREAK_DAYS_FILE: path.join(scratch, 'streak-days.json'),
      VISITS_FILE: path.join(scratch, 'visits.json'),
      EXECUTION_RECEIPTS_FILE: path.join(scratch, 'execution-receipts.json'),
      // Verification in shadow mode with no read credentials: receipts are
      // recorded and shown, and nothing is fetched from GitHub or FarmBot.
      WORKFLOW_VERIFICATION: 'shadow',
      GATEWAY_TOKEN: SMOKE_GATEWAY_TOKEN,
    };
    ['DATABASE_URL', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GITHUB_VERIFY_TOKEN', 'FARMBOT_NEWS_API_URL', 'FARMBOT_NEWS_READER_TOKEN']
      .forEach(key => { delete environment[key]; });
    return environment;
  };

  return startTestServer({ serverPath: SERVER_PATH, cwd: DIST, buildEnv });
}

before(async () => {
  if (!chromium) {
    skipReason = 'playwright-core is not installed (run `npm install`)';
  } else {
    try {
      browser = await chromium.launch({
        // An escape hatch for a machine whose Chromium came from somewhere
        // other than `playwright install` — a distro package, a sandbox image.
        executablePath: process.env.SMOKE_CHROMIUM_PATH || undefined,
      });
    } catch (error) {
      skipReason = `no Chromium available: ${error.message.split('\n')[0]}`;
    }
  }

  // On a laptop a missing browser is a setup detail. In CI it means the install
  // step regressed and every one of these tests would quietly stop running.
  if (skipReason && process.env.CI) throw new Error(`UI smoke tests cannot run in CI: ${skipReason}`);
  if (skipReason) return;

  server = await startServer();
});

after(async () => {
  await browser?.close();
  server?.child.kill();
  if (scratch) fs.rmSync(scratch, { recursive: true, force: true });
});

// Every page is opened in a fresh context so one page's localStorage — a theme,
// a folder layout, a pin — cannot decide how the next one renders.
async function openPage(t, { authenticated = true, watchGate = false } = {}) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });

  // A flash is a state a page passes through, not one it ends in: by the time a
  // test can look, the login panel that was up for a moment is hidden again. So
  // when a test cares, every moment the gate was closed is recorded from the
  // first script the page runs.
  if (watchGate) {
    await context.addInitScript(() => {
      window.__gateClosed = [];
      const look = () => {
        const root = document.documentElement;
        const modal = document.getElementById('ao-login-modal');
        if (modal && !modal.hidden && !window.__gateClosed.includes('panel')) window.__gateClosed.push('panel');
        if (root && root.classList.contains('ao-site-locked') && !window.__gateClosed.includes('locked')) {
          window.__gateClosed.push('locked');
        }
      };
      // document, not documentElement: this runs before the page has one.
      new MutationObserver(look).observe(document, {
        attributes: true,
        attributeFilter: ['hidden', 'class'],
        childList: true,
        subtree: true,
      });
    });
  }

  // Nothing leaves the machine. These tests are about this app, not about
  // whether Google's font CDN is up — and shared.css opens with an @import of
  // it, which sits on the render path of every page: with the CDN unreachable,
  // DOMContentLoaded took 12.8s per page and the suite took four minutes.
  // Blocking outbound requests makes the run hermetic, fast, and the same on a
  // CI box with no egress as on a laptop.
  await context.route('**/*', route => {
    const sameOrigin = new URL(route.request().url()).origin === server.origin;
    return sameOrigin ? route.continue() : route.abort();
  });

  if (authenticated) {
    const response = await context.request.post(`${server.origin}/api/session`, {
      data: { passphrase: PASSPHRASE },
    });
    assert.equal(response.status(), 200, 'the smoke-test session could not log in');
  }

  const page = await context.newPage();
  t.after(() => context.close());

  const problems = [];
  page.on('pageerror', error => problems.push(`uncaught ${error.message}`));
  page.on('requestfailed', request => {
    // Outbound requests are aborted above on purpose; only this server's own
    // assets failing is news.
    if (new URL(request.url()).origin !== server.origin) return;
    // A reload cancels whatever poll was in flight, which the browser reports
    // as an abort. That is the test navigating, not the page breaking.
    const reason = request.failure()?.errorText || '';
    if (reason.includes('ERR_ABORTED')) return;
    problems.push(`request failed: ${request.url()} (${reason})`);
  });
  page.on('response', response => {
    if (new URL(response.url()).origin !== server.origin) return;
    // 401 is this app saying "locked", not a page saying "broken": every page
    // polls /api/gateway/status, and /api/drops answers the same way until the
    // login has been through. tests/gateway-status.test.js pins that as the
    // designed answer. Everything else — a 404 for an asset the markup asked
    // for, a 500 from a handler — is a real failure.
    if (response.status() === 401) return;
    if (response.status() >= 400) problems.push(`${response.status()} for ${response.url()}`);
  });

  return { page, problems };
}

// Panes are switched by hiding them, not by emptying them: a table that has
// been drawn once stays in the DOM behind the folder wall. What matters to
// anyone using the page is whether it is on screen, so that is what is asked.
async function onScreen(page, selector) {
  const el = page.locator(selector).first();
  return await el.count() ? el.isVisible() : false;
}

// One login for the whole Office: pages that need it raise #ao-login-modal and
// wait on it. It opens by itself when a page asks for something gated, so this
// gives it a moment to appear before deciding there is nothing to unlock.
async function logIn(page) {
  if (new URL(page.url()).pathname === '/login.html') {
    await page.fill('#password', PASSPHRASE);
    await page.click('#submit');
    await page.waitForURL(url => url.pathname !== '/login.html');
    return true;
  }
  const modal = page.locator('#ao-login-modal:not([hidden])');
  await modal.waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
  if (!await modal.count()) return false;
  await page.fill('#ao-login-password', PASSPHRASE);
  await page.click('#ao-login-submit');
  await page.waitForSelector('#ao-login-modal', { state: 'hidden' });
  return true;
}

function pageNames() {
  return fs.readdirSync(DIST).filter(name => name.endsWith('.html')).sort();
}

async function mockIntelFeeds(page) {
  const sources = ['YouTube', 'Apple', 'OpenClaw', 'Claude Code', 'OpenAI'].map((name, index) => ({
    id: String(index), name, description: 'Official platform updates',
    homepage: 'https://example.com/', status: 'ok',
    items: [{ title: `${name} update`, url: 'https://example.com/update', publishedAt: '2026-11-15T10:00:00Z' }],
  }));
  await page.route('**/api/watch*', route => route.fulfill({
    json: { generatedAt: '2026-11-15T10:00:00Z', sources },
  }));
}

test('Platform Watch sidebar navigation and all Settings themes work on desktop and mobile', async t => {
  if (skipReason) return t.skip(skipReason);
  for (const width of [1440, 390]) {
    const { page, problems } = await openPage(t);
    await page.setViewportSize({ width, height: 900 });
    await mockIntelFeeds(page);
    await page.goto(`${server.origin}/ai-landscape.html`);
    if (width < 768) await page.click('.mobile-nav-toggle');
    const intelLink = page.locator('.nav-item[href="/platform-watch.html"]');
    assert.equal(await intelLink.innerText(), 'Platform Watch');
    assert.equal(await intelLink.evaluate(el => el.previousElementSibling.getAttribute('href')), '/tools.html');
    assert.equal(await page.locator('.nav-item[href="/ai.html"]').evaluate(el => el.previousElementSibling.getAttribute('href')), '/mission-board.html',
      'AI Portal sits in the main Navigate section, after Dropbox');
    const portal = page.locator('.nav-item[href$="/intelligence-portal.html"]');
    assert.equal(await portal.evaluate(el => el.previousElementSibling.getAttribute('href')), '/ai.html');
    assert.equal(await portal.getAttribute('target'), '_blank');
    const navigate = page.locator('.nav-section').filter({ has: page.locator('.nav-heading', { hasText: /^Navigate$/ }) });
    const topRows = await navigate.locator('.nav-items-wrap > .nav-item > .nav-item-label').allTextContents();
    assert.deepEqual(topRows, ['Dropbox', 'AI Portal', 'Intelligence Portal', 'Market Command', 'Main Hub', 'Apps & Sites']);
    await intelLink.click();
    await page.waitForURL('**/platform-watch.html');
    assert.equal(await page.locator('#view-platform-watch').isVisible(), true);
    assert.equal(await page.locator('.nav-item.active').getAttribute('href'), '/platform-watch.html');
    await page.waitForFunction(() => document.querySelector('#watch-status-pill').textContent === 'Watchlist: 5/5 live');
    assert.equal(await page.locator('.source-card').count(), 5);
    if (width < 768) assert.equal(await page.locator('.nav.mobile-open').count(), 0);

    // The old bookmark must end on the watch page, never Calendar.
    await page.goto(`${server.origin}/intel-radar.html`);
    await page.waitForURL('**/platform-watch.html');
    assert.equal(await page.locator('.ao-page-title').innerText(), 'Platform Watch');
    assert.equal(await page.locator('#calendar-app').count(), 0);
    if (width < 768) await page.click('.mobile-nav-toggle');
    // Dropdowns start closed: open Planning Tools, then Calendar's own, whose
    // row follows its link only once it is open.
    await page.locator('[data-nav-sub="planning"] > .nav-item-label').click();
    await page.locator('[data-nav-sub="calendar"] > .nav-sub-chevron').click();
    await page.locator('.nav-panel .nav-item[href="/calendar-v3.html"]').click();
    await page.waitForURL('**/calendar-v3.html');
    assert.equal(await page.locator('#view-calendar-v3').isVisible(), true);
    assert.equal(await page.locator('#intel-search-form').count(), 0);

    const surfaces = new Set();
    for (const [theme, accent] of Object.entries({ Dark: '#6366f1', Midnight: '#10b981', Ocean: '#38bdf8', Crimson: '#ef4444', Forest: '#22c55e', Amber: '#f59e0b' })) {
      await page.goto(`${server.origin}/settings.html`);
      await page.locator('summary.settings-section-heading').filter({ hasText: /^Theme$/ }).click();
      await page.getByRole('button', { name: new RegExp(`^${theme}`) }).click();
      await page.goto(`${server.origin}/platform-watch.html`);
      const styles = await page.evaluate(() => ({
        accent: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(),
        panel: getComputedStyle(document.querySelector('.intel-hero')).backgroundColor,
        button: getComputedStyle(document.querySelector('.intel-search-actions .ao-btn--primary')).backgroundColor,
        overflow: document.documentElement.scrollWidth > innerWidth,
      }));
      assert.equal(styles.accent, accent, `${theme} at ${width}px`);
      assert.equal(styles.overflow, false, `${theme} overflows at ${width}px`);
      surfaces.add(styles.panel);
      assert.notEqual(styles.button, 'rgba(0, 0, 0, 0)');
    }
    assert.equal(surfaces.size, 6, 'card surfaces should follow all six themes');
    assert.deepEqual(problems, []);
  }
});

test('the old bookmark keeps Platform Watch as its destination through login', async t => {
  if (skipReason) return t.skip(skipReason);
  const { page, problems } = await openPage(t, { authenticated: false });
  await mockIntelFeeds(page);
  await page.goto(`${server.origin}/intel-radar.html?from=bookmark`);
  await page.waitForURL('**/login.html?*');
  assert.equal(new URL(page.url()).searchParams.get('next'), '/platform-watch.html?from=bookmark');
  await logIn(page);
  await page.waitForURL('**/platform-watch.html?from=bookmark');
  assert.equal(await page.locator('#view-platform-watch').isVisible(), true);
  assert.equal(await page.locator('#calendar-app').count(), 0);
  assert.deepEqual(problems, []);
});

test('Platform Watch search routes encode queries, keep recent searches, and launch presets', async t => {
  if (skipReason) return t.skip(skipReason);
  const { page, problems } = await openPage(t);
  await mockIntelFeeds(page);
  await page.addInitScript(() => {
    window.searchTabs = [];
    window.open = (url, target, features) => { window.searchTabs.push({ url, target, features }); return null; };
  });
  await page.goto(`${server.origin}/platform-watch.html`);
  const query = 'iOS widgets & OpenClaw #tips';
  await page.fill('#intel-query', `  ${query}  `);
  await page.click('[data-search-target="youtube"]');
  await page.click('[data-search-target="x"]');
  await page.locator('#intel-query').press('Enter');
  const tabs = await page.evaluate(() => window.searchTabs);
  assert.equal(tabs.length, 5, 'YouTube, X, and the three-tab research pack');
  assert.equal(tabs[0].url, `https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`);
  assert.equal(tabs[1].url, `https://x.com/search?q=${encodeURIComponent(query)}&src=typed_query`);
  assert.ok(tabs.every(tab => tab.target === '_blank' && tab.features.includes('noopener')));
  assert.equal(await page.locator('#history-list .history-row').count(), 1, 'recent queries are deduplicated');
  assert.equal(await page.locator('#history-count-pill').innerText(), 'Searches: 1');
  await page.reload();
  assert.equal(await page.locator('#history-list strong').innerText(), query);
  for (const title of ['Latest iOS widgets', 'OpenClaw tricks', 'Top iOS shortcuts']) {
    const preset = page.locator('.preset-card').filter({ has: page.getByText(title, { exact: true }) });
    await preset.getByRole('button', { name: 'YouTube', exact: true }).click();
    assert.match((await page.evaluate(() => window.searchTabs.at(-1).url)), /^https:\/\/www.youtube.com\/results\?search_query=/);
  }
  let refreshes = 0;
  await page.route('**/api/watch?*', route => {
    refreshes++;
    assert.equal(new URL(route.request().url()).searchParams.get('refresh'), '1');
    return route.fulfill({ status: 503, json: { error: 'Unavailable' } });
  });
  await page.click('#refresh-watch-button');
  await page.waitForFunction(() => !document.querySelector('#refresh-watch-button').disabled);
  assert.equal(refreshes, 1);
  assert.equal(await page.locator('#watch-status-pill').innerText(), 'Watchlist: source issue');
  // The mocked refresh failure is expected; all assets and scripts must still load.
  assert.deepEqual(problems.filter(problem => !problem.startsWith('503 for ')), []);
});

// A page that throws on load looks fine in a curl and is blank in a browser.
// A same-origin 404 is the half-deployed build tests/static-assets.test.js
// guards the server side of: this is the other half, asked from the page.
test('every page loads without throwing or losing an asset', async t => {
  if (skipReason) return t.skip(skipReason);

  for (const name of pageNames()) {
    const { page, problems } = await openPage(t);
    await page.goto(`${server.origin}/${name}`, { waitUntil: 'domcontentloaded' });
    // Long enough for the deferred work every page kicks off on load — the
    // clock, the roster fetch, the visit ping — to have failed if it is going to.
    await page.waitForTimeout(600);
    assert.deepEqual(problems, [], `${name} did not come up clean`);
  }
});

test('the Dropbox opens on folders, not on every note', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  const names = await page.locator('.drop-folder-name').allTextContents();
  assert.deepEqual(names, ['All Notes', 'Evening Rollup', 'Githubs']);
  // The iOS drop belongs to Fix Queue and must not turn up as a folder here.
  assert.ok(!names.includes('Reminder'), 'the Fix Queue lane leaked into the folder wall');
  assert.equal(await onScreen(page, '.dropbox-table'), false, 'notes were listed before a folder was opened');

  await page.locator('.drop-folder', { hasText: 'Evening Rollup' }).click();
  await page.waitForSelector('.dropbox-table');
  assert.equal(await page.locator('.dropbox-table tbody tr').count(), 2);
  assert.equal(await page.locator('.drop-folder-crumb').textContent(), 'Evening Rollup');

  // Title and Updated only: project and tags were taken off this list on
  // purpose, and a stray column here means they came back.
  assert.deepEqual(await page.locator('.dropbox-table th').allTextContents(), ['Title', 'Updated']);

  await page.click('#drop-folder-back');
  await page.waitForSelector('.drop-folder');
  assert.equal(await onScreen(page, '.dropbox-table'), false, 'the note list survived the trip back to the wall');
  assert.deepEqual(problems, []);
});

// Search is the one way past the wall, so it has to reach into folders the
// search box itself is not standing in.
test('a search crosses folders, and clearing it puts the wall back', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  await page.fill('#drop-search', 'shadow');
  await page.waitForSelector('.dropbox-table');
  assert.equal(await page.locator('.dropbox-table tbody tr').count(), 1);
  assert.match(await page.locator('.dropbox-table tbody tr').first().textContent(), /Shadow Bots/);
  // Across folders the subject earns its column back.
  assert.deepEqual(await page.locator('.dropbox-table th').allTextContents(), ['Title', 'Subject', 'Updated']);

  await page.fill('#drop-search', '');
  await page.waitForSelector('.drop-folder');
  assert.equal(await onScreen(page, '.dropbox-table'), false, 'clearing the search left the results on screen');
  assert.deepEqual(problems, []);
});

test('a pinned folder goes to the front and stays there', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  // Githubs sorts last of the two; pinning it should move it ahead of Evening
  // Rollup but still behind All Notes, which is not a folder anyone filed into.
  await page.locator('.drop-folder', { hasText: 'Githubs' }).locator('.drop-folder-pin').click();
  await page.waitForTimeout(150);
  assert.deepEqual(
    await page.locator('.drop-folder-name').allTextContents(),
    ['All Notes', 'Githubs', 'Evening Rollup']
  );
  assert.equal(await page.locator('.drop-folder.is-pinned .drop-folder-name').textContent(), 'Githubs');
  // The star must pin the folder, not open it.
  assert.equal(await onScreen(page, '.dropbox-table'), false);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');
  assert.deepEqual(
    await page.locator('.drop-folder-name').allTextContents(),
    ['All Notes', 'Githubs', 'Evening Rollup'],
    'the pin did not survive a reload'
  );
  assert.deepEqual(problems, []);
});

test('the folder wall can be laid out as a list, and remembers', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  await page.click('#dropbox-folders-list');
  await page.waitForSelector('.drop-folder-row');
  assert.equal(await page.locator('.drop-folder').count(), 0, 'tiles and rows were on screen together');
  assert.deepEqual(
    await page.locator('.drop-folder-row-label').allTextContents(),
    ['All Notes', 'Evening Rollup', 'Githubs']
  );

  await page.reload({ waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder-row');
  assert.deepEqual(problems, []);
});

// Writing is the path that goes all the way through: form, POST, reload, list.
test('a note saved into an open folder lands in that folder', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  await page.locator('.drop-folder', { hasText: 'Githubs' }).click();
  await page.waitForSelector('.dropbox-table');
  await page.click('#new-drop-btn');
  await page.waitForSelector('#dropbox-quick-capture:not(.is-collapsed)');
  // The open folder is the subject, so the form should already say so.
  assert.equal(await page.inputValue('#drop-subject'), 'Githubs');

  await page.fill('#drop-title', 'Smoke test note');
  await page.fill('#drop-content', 'Written by tests/ui-smoke.test.js');
  await page.click('#save-drop-btn');
  await page.waitForSelector('.dropbox-table tbody tr:nth-child(2)');

  assert.equal(await page.locator('.drop-folder-crumb').textContent(), 'Githubs');
  assert.equal(await page.locator('.dropbox-table tbody tr').count(), 2);
  assert.match(await page.locator('.dropbox-table').textContent(), /Smoke test note/);
  assert.deepEqual(problems, []);
});

// Every gated page has to carry the login markup, not just the pages someone
// remembered. Memory is the one that once shipped without it: the old
// showPassphraseModal() dereferenced a null and the page could never be
// unlocked at all. One login now serves the Office, and this walks it end to
// end on a page that is not the Dropbox.
test('a gated page can actually be logged into', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t, { authenticated: false });
  await page.goto(`${server.origin}/memory.html`, { waitUntil: 'domcontentloaded' });
  assert.equal(await logIn(page), true, 'the memory page never asked for a login');

  assert.doesNotMatch(
    await page.locator('#mem-list').textContent(),
    /Unlock the dropbox first/,
    'the page still thinks it is locked after logging in'
  );
  assert.deepEqual(problems, [], 'the memory page did not survive being logged into');
});

// Fix Queue is the same page with a different job: one project's lane, listed
// straight away, with no wall in front of it.
// The main page carries a Fix Queue tile in its summary strip, counting the
// open iOS-lane items and leading to the lane. It runs before the lane test
// below adds a second one.
test('the main dashboard counts the Fix Queue and links to it', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/`, { waitUntil: 'domcontentloaded' });
  await logIn(page);

  const tile = page.locator('#ops-summary a.ops-metric[href="/mission-board.html?view=ios"]');
  await tile.waitFor();
  await page.waitForFunction(() => {
    const value = document.querySelector('#ops-summary a[href="/mission-board.html?view=ios"] .ops-metric-value');
    return value && /^\d+$/.test(value.textContent.trim());
  });
  assert.match(await tile.locator('.ops-metric-label').textContent(), /Fix Queue/);
  assert.equal((await tile.locator('.ops-metric-value').textContent()).trim(), '1');
  assert.deepEqual(problems, []);
});

test('the Fix Queue lane skips the folder wall', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html?view=ios`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.dropbox-table');

  assert.equal(await page.title(), 'Fix Queue - Agent Office');
  assert.equal(await page.locator('#new-drop-btn').textContent(), 'New Reminder');
  assert.equal(await onScreen(page, '#dropbox-reminder-capture'), false, 'the reminder form duplicated the button');
  await page.click('#new-drop-btn');
  assert.equal(await onScreen(page, '#dropbox-reminder-capture'), true, 'New Reminder did not open the form');
  await page.fill('#reminder-content', 'A note reminder without a time');
  await page.click('#save-reminder-btn');
  await page.waitForSelector('.dropbox-table tbody tr:nth-child(2)');
  assert.match(await page.locator('.dropbox-table').textContent(), /A note reminder without a time/);
  assert.equal(await page.locator('.drop-folder').count(), 0, 'Fix Queue grew a folder wall');
  assert.deepEqual(await page.locator('.dropbox-table th').allTextContents(), ['Title', 'Reminder', 'Updated']);
  assert.equal(await page.locator('.dropbox-table tbody tr').count(), 2);
  assert.match(await page.locator('.dropbox-table').textContent(), /Renew the domain/);
  // The seeded drop is from an earlier month and goes red; the one just saved stays plain.
  const updatedClass = title => page.locator('.dropbox-table tr', { hasText: title }).locator('td.col-updated').getAttribute('class');
  assert.match(await updatedClass('Renew the domain'), /past-month/);
  assert.doesNotMatch(await updatedClass('A note reminder without a time'), /over-3-weeks|past-month/);
  assert.equal(await onScreen(page, '#dropbox-table-wrap .drop-age-legend'), true, 'the colour legend is missing');
  // A phone hides the Updated column, so the coloured date shows under the title.
  await page.setViewportSize({ width: 390, height: 844 });
  const titleDate = page.locator('.dropbox-table tr', { hasText: 'Renew the domain' }).locator('.title-date');
  assert.equal(await titleDate.isVisible(), true, 'the date is missing under the title on a phone');
  assert.match(await titleDate.getAttribute('class'), /past-month/);
  assert.equal(await titleDate.evaluate(el => getComputedStyle(el).fontWeight), '700');
  assert.deepEqual(problems, []);
});

// A note is a page of its own: the list steps aside, and Back brings it and the
// folder you were in back together.
test('opening a note takes the screen, and Back returns to its folder', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  await page.locator('.drop-folder', { hasText: 'Evening Rollup' }).click();
  await page.waitForSelector('.dropbox-table');
  await page.locator('.dropbox-table tbody tr').first().click();
  await page.waitForSelector('#note-view-section');

  assert.match(await page.locator('.drop-detail-title').textContent(), /Evening Rollup 2026-08-10/);
  assert.match(await page.locator('.drop-detail-content').textContent(), /Body of Evening Rollup 2026-08-10/);
  assert.ok(!await page.locator('.dropbox-table').isVisible(), 'the list stayed on screen behind the note');

  await page.click('#mission-detail-back');
  await page.waitForSelector('.dropbox-table');
  assert.equal(await page.locator('.drop-folder-crumb').textContent(), 'Evening Rollup');

  // The card carries its own Go back button, beside Actions, that does the same.
  await page.locator('.dropbox-table tbody tr').first().click();
  await page.waitForSelector('#note-view-section');
  await page.locator('.mission-actions-footer').getByRole('button', { name: 'Go back', exact: true }).click();
  await page.waitForSelector('.dropbox-table');
  assert.equal(await page.locator('#note-view-section').count(), 0, 'Go back left the task open');
  assert.deepEqual(problems, []);
});

// ─── FOCUS MODE AND THE SIDEBAR ──────────────────────────────────────────────
//
// The Calendar used to hide the topbar and the sidebar with a stylesheet of its
// own, which is why it was the one page in the app you could not navigate away
// from without the browser's Back button. Focus Mode is a shared state now, and
// these tests are what stop it drifting back into a second, page-private idea
// of what "focus" means: the Calendar opens in it, the rail gets you out of it
// and into the sidebar, and no other page opens in it by accident.

test('the Calendar opens in Focus Mode with the chrome gone', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t);
  await page.goto(`${server.origin}/calendar-v3.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ao-focus-rail');

  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('ao-focus')));
  assert.ok(!await page.locator('.topbar').isVisible(), 'the topbar is hidden in focus');
  assert.ok(!await page.locator('.nav').isVisible(), 'the sidebar is hidden in focus');
  assert.ok(await page.locator('#focus-rail-menu').isVisible(), 'the way back to the sidebar is on screen');
});

test('the focus rail opens the one sidebar the app has, and closes it again', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t);
  await page.goto(`${server.origin}/calendar-v3.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ao-focus-rail');

  await page.click('#focus-rail-menu');
  await page.waitForSelector('.nav.mobile-open');
  assert.ok(await page.locator('.nav').isVisible(), 'the drawer is the sidebar, not a second menu');
  assert.ok(await page.locator('.nav .nav-item', { hasText: 'Dropbox' }).first().isVisible());

  // The scrim is the same one the phone drawer uses.
  await page.click('#mobile-overlay');
  await page.waitForSelector('.nav.mobile-open', { state: 'detached' });
});

test('leaving Focus Mode gives the Calendar the ordinary layout back, and it sticks', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t);
  await page.goto(`${server.origin}/calendar-v3.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ao-focus-rail');

  await page.click('#focus-rail-exit');
  await page.waitForSelector('html:not(.ao-focus)');
  assert.ok(await page.locator('.topbar').isVisible(), 'the topbar is back');
  assert.ok(await page.locator('.nav').isVisible(), 'the sidebar is a column again, not a drawer');
  assert.ok(await page.locator('#calendar-app').isVisible(), 'the calendar is still there');

  // The choice is the user's, and it outlives the page's default.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.topbar', { state: 'visible' });
  assert.ok(!await page.evaluate(() => document.documentElement.classList.contains('ao-focus')));
});

test('focus is remembered per page, so the Calendar does not drag the rest of the app in', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t);
  await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#planning-list');
  assert.ok(!await page.evaluate(() => document.documentElement.classList.contains('ao-focus')));
  assert.ok(await page.locator('.nav').isVisible(), 'an ordinary page keeps its sidebar');

  // The Calendar is still the page that opens focused.
  await page.goto(`${server.origin}/calendar-v3.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.ao-focus-rail');
  assert.ok(await page.evaluate(() => document.documentElement.classList.contains('ao-focus')));
});

test('the shortcut rail pins and removes pages across navigation and reloads', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/settings.html`);
  const rail = page.locator('.nav-rail-items');
  const customize = page.getByRole('button', { name: 'Customize shortcuts' });
  const dialog = page.getByRole('dialog', { name: 'Pin pages to the sidebar' });
  await customize.click();
  assert.ok(await dialog.getByRole('checkbox', { name: 'Dropbox', exact: true }).isChecked());
  await dialog.getByRole('checkbox', { name: 'AI Portal', exact: true }).uncheck();
  await dialog.getByRole('checkbox', { name: 'Memory', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Fix Queue', exact: true }).check();
  await dialog.getByRole('checkbox', { name: 'Audit Log', exact: true }).check();
  await dialog.getByRole('button', { name: 'Done' }).click();
  await dialog.waitFor({ state: 'hidden' });

  assert.equal(await rail.getByRole('link', { name: 'AI tools' }).count(), 0);
  assert.equal(await rail.getByRole('link', { name: 'Audit Log' }).getAttribute('href'), '/audits.html');
  await rail.getByRole('link', { name: 'Memory', exact: true }).click();
  await page.waitForURL('**/memory.html');
  assert.equal(await rail.getByRole('link', { name: 'Memory', exact: true }).getAttribute('aria-current'), 'page');
  await page.locator('#nav-collapse-btn').click();
  await page.setViewportSize({ width: 1280, height: 500 });
  assert.ok(await customize.isVisible());
  assert.ok(await rail.evaluate(el => el.scrollHeight > el.clientHeight));

  const fixQueue = rail.getByRole('link', { name: 'Fix Queue', exact: true });
  await fixQueue.click();
  await page.waitForURL(url => url.searchParams.get('view') === 'ios');
  await page.reload();
  assert.equal(await fixQueue.getAttribute('aria-current'), 'page');
  assert.equal(await rail.getByRole('link', { name: 'Dropbox', exact: true }).getAttribute('aria-current'), null);
  await customize.click();
  await dialog.getByRole('checkbox', { name: 'Fix Queue', exact: true }).uncheck();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.reload();
  await customize.waitFor();
  assert.equal(await fixQueue.count(), 0);
  assert.deepEqual(problems, []);
});

test('Planning Tools groups its pages and Calendar contains Planning Mode', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t);
  await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.nav');

  const planning = page.locator('.nav-group').filter({ has: page.locator(':scope > [data-nav-sub="planning"]') });
  const rows = await planning.locator(':scope > .nav-sub > .nav-item > .nav-item-label, :scope > .nav-sub > .nav-group > .nav-item > .nav-item-label').allTextContents();
  assert.deepEqual(rows, ['Fix Queue', 'Countdowns', 'Calendar', 'Mission Control', 'Streaks']);

  const calendar = planning.locator('.nav-group').filter({ has: page.locator(':scope > [data-nav-sub="calendar"]') });
  assert.equal(await calendar.locator(':scope > .nav-item-parent').getAttribute('href'), '/calendar-v3.html');
  assert.deepEqual(await calendar.locator(':scope > .nav-sub .nav-item-label').allTextContents(), ['Planning Mode']);
  assert.equal(await calendar.locator(':scope > .nav-sub .nav-item').getAttribute('href'), '/planning.html');
  assert.equal(await page.locator('.nav-items-wrap > .nav-item[href="/mission-board.html"]').count(), 1,
    'Dropbox remains outside Planning Tools');
});

test('sidebar dropdowns are closed again after a refresh', async t => {
  if (skipReason) return t.skip(skipReason);

  for (const width of [1440, 390]) {
    const { page, problems } = await openPage(t);
    await page.setViewportSize({ width, height: 900 });
    // Planning Mode sits two dropdowns deep, so this page is inside both.
    await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
    const openCount = () => page.locator('.nav-item-parent:not(.collapsed)').count();
    const planningMode = page.locator('.nav-sub .nav-item[href="/planning.html"]');
    assert.equal(await openCount(), 0);
    assert.equal(await planningMode.isVisible(), false);

    // On a phone the drawer has to stay up while its dropdowns are opened.
    if (width < 768) await page.click('.mobile-nav-toggle');
    await page.locator('[data-nav-sub="planning"] > .nav-item-label').click();
    await page.locator('[data-nav-sub="calendar"] > .nav-sub-chevron').click();
    await planningMode.click({ trial: true });
    assert.equal(await openCount(), 2);
    // Once open, neither list is held to a height that clips its rows.
    await page.waitForFunction(() => ['planning', 'calendar'].every(name =>
      getComputedStyle(document.querySelector(`[data-nav-sub="${name}"] + .nav-sub`)).maxHeight === 'none'), null, { timeout: 5000 });

    await page.reload({ waitUntil: 'domcontentloaded' });
    assert.equal(await openCount(), 0);
    assert.equal(await planningMode.isVisible(), false);
    assert.deepEqual(problems, []);
  }
});

test('a planning item can be added, ticked, done and removed from the page', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('#planning-new-title');

  await page.fill('#planning-new-title', 'Workout 3 times');
  await page.click('#planning-add-button');
  const item = page.locator('.planning-item', { hasText: 'Workout 3 times' });
  await item.waitFor();
  assert.ok(await item.locator('.planning-check').isChecked(), 'a new item is asking to be scheduled');

  // Unticking parks it: still on the list, out of the week, not finished.
  await item.locator('.planning-check').uncheck();
  await page.waitForSelector('.planning-group:nth-child(2) .planning-item');
  assert.ok(!await page.locator('.planning-item', { hasText: 'Workout 3 times' }).locator('.planning-check').isChecked());
  assert.equal(await page.locator('.planning-chip--done').count(), 0, 'unticking is not completing');

  // Done is the other state, and it is a different control.
  await page.locator('.planning-item', { hasText: 'Workout 3 times' }).getByText('Done', { exact: true }).click();
  await page.waitForSelector('.planning-chip--done');

  page.once('dialog', dialog => dialog.accept());
  await page.locator('.planning-item', { hasText: 'Workout 3 times' }).getByText('Remove', { exact: true }).click();
  await page.waitForSelector('.planning-item', { state: 'detached' });
  assert.deepEqual(problems, []);
});

test('planning library activities persist, avoid duplicates and can be removed and added again', async t => {
  if (skipReason) return t.skip(skipReason);
  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForFunction(() => !document.getElementById('planning-add-button').disabled);
  assert.equal(await page.locator('.planning-library-option').count(), 39);
  assert.equal(await page.locator('.planning-library-group').count(), 4);

  const title = 'Gratitude journaling';
  const add = () => page.getByRole('button', { name: `Add ${title} to my list`, exact: true });
  const remove = () => page.getByRole('button', { name: `Remove ${title} from my list`, exact: true });
  const item = page.locator('.planning-item', { hasText: title });
  assert.equal(await item.count(), 0, 'suggestions are optional, not automatically saved');

  // Two immediate invocations must not race into two persisted copies.
  await page.evaluate(() => Promise.all([
    AOPlanning.toggleLibraryActivity(0, 2), AOPlanning.toggleLibraryActivity(0, 2),
  ]));
  await remove().waitFor();
  assert.equal(await item.count(), 1);
  assert.equal(await item.locator('.planning-check').isChecked(), false);
  assert.match(await item.textContent(), /Suggested frequency: Daily/);
  assert.match(await item.textContent(), /10 min/);
  assert.match(await item.textContent(), /Morning/);

  await page.reload({ waitUntil: 'domcontentloaded' });
  await remove().waitFor();
  assert.equal(await item.count(), 1, 'the server keeps the chosen activity');
  assert.equal(await item.locator('.planning-check').isChecked(), false);

  // Removing can be cancelled, and either list or library can remove it.
  page.once('dialog', dialog => dialog.dismiss());
  await remove().click();
  assert.equal(await item.count(), 1);
  page.once('dialog', dialog => dialog.accept());
  await item.getByRole('button', { name: 'Remove', exact: true }).click();
  await item.waitFor({ state: 'detached' });
  await add().click();
  await item.waitFor();
  page.once('dialog', dialog => dialog.accept());
  await remove().click();
  await item.waitFor({ state: 'detached' });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => !document.getElementById('planning-add-button').disabled);
  assert.equal(await item.count(), 0, 'removal persists too');
  assert.equal(await add().count(), 1, 'the suggestion remains available');
  assert.deepEqual(problems, []);
});

// One password opens the whole Office, and every page used to check it the
// same way: lock itself, raise the login panel, then unlock once /api/session
// answered. The answer is quick but not instant, and what that looked like
// from a chair was the login screen flashing on every page you opened while
// already logged in. The session cookie is HttpOnly and cannot be read here,
// so the server sets a tokenless one beside it that can be — which is how the
// page knows which side of the gate to paint before it paints anything.
test('a page opened with a session never flashes the login screen', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t, { watchGate: true });
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });

  // Long enough for /api/session to have answered and, before this fix, for the
  // panel to have been up and taken down again.
  await page.waitForTimeout(600);

  assert.equal(
    await page.locator('#ao-login-trigger').textContent(),
    'Logged in',
    'the page should have settled on being logged in'
  );
  assert.deepEqual(
    await page.evaluate(() => window.__gateClosed),
    [],
    'the login gate should never have closed over a page this session could open'
  );
  assert.deepEqual(problems, []);
});

// The other direction matters just as much: the guess the cookie allows must
// never be the one that opens the Office. Without a session the page still
// locks and asks, and the server turns the page away before that anyway.
test('a page opened without a session is still gated', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t, { authenticated: false, watchGate: true });
  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);

  const landedOnLogin = new URL(page.url()).pathname === '/login.html';
  const closed = await page.evaluate(() => window.__gateClosed || []);
  assert.ok(
    landedOnLogin || closed.includes('panel'),
    'a visitor with no session should meet a login, not the Office'
  );
});

// The Office may run without a passphrase on an undeployed machine — that is
// the documented policy, and the calendar honoured it. The page did not: it
// locked itself and raised a login panel whose password did not exist, and
// whose submit answered 503, so a dev box was sealed behind a door with no key.
// Nothing here is gated, so nothing should be painted as if it were.
test('a machine with no passphrase is not locked behind a login it cannot pass', async t => {
  if (skipReason) return t.skip(skipReason);

  // Its own server: the shared one above is deliberately passphrase-protected.
  const open = fs.mkdtempSync(path.join(os.tmpdir(), 'agent-office-ungated-'));
  t.after(() => fs.rmSync(open, { recursive: true, force: true }));
  const ungated = await startTestServer({
    serverPath: SERVER_PATH,
    cwd: DIST,
    buildEnv: port => {
      const environment = {
        ...process.env,
        PORT: String(port),
        APP_TIMEZONE: 'UTC',
        APP_SETTINGS_FILE: path.join(open, 'settings.json'),
        CALENDAR_EVENTS_FILE: path.join(open, 'calendar-events.json'),
        AGENTS_FILE: path.join(open, 'agents.json'),
        MEMORIES_FILE: path.join(open, 'memories.json'),
        DROPS_FILE: path.join(open, 'drops.json'),
        PROJECTS_FILE: path.join(open, 'projects.json'),
      };
      // No passphrase, and nothing that makes this look like a deployment.
      [
        'DROPS_PASSPHRASE', 'DROPS_PASSPHRASE_HASH', 'DATABASE_URL',
        'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'NODE_ENV',
        'RAILWAY_ENVIRONMENT', 'RAILWAY_ENVIRONMENT_NAME',
        'RAILWAY_PROJECT_ID', 'RAILWAY_SERVICE_ID',
      ].forEach(key => { delete environment[key]; });
      return environment;
    },
  });
  t.after(() => ungated.child.kill());

  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  t.after(() => context.close());
  await context.route('**/*', route => {
    const sameOrigin = new URL(route.request().url()).origin === ungated.origin;
    return sameOrigin ? route.continue() : route.abort();
  });
  const page = await context.newPage();

  await page.goto(`${ungated.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);

  assert.equal(new URL(page.url()).pathname, '/mission-board.html', 'no login to be sent to');
  assert.equal(
    await page.locator('#ao-login-modal:not([hidden])').count(),
    0,
    'the page raised a login panel on an instance with no password'
  );
  assert.equal(
    await page.evaluate(() => document.documentElement.classList.contains('ao-site-locked')),
    false,
    'and locked a site that has no gate'
  );
  // Nothing to log into, so nothing offering it.
  assert.equal(await page.locator('#ao-login-trigger').isVisible(), false);

  // The real proof it is usable: the page's own data loaded.
  await page.waitForSelector('#drop-wall, #drop-list, .drop-card, .folder-card', { timeout: 5000 })
    .catch(() => {});
  assert.equal(
    await page.evaluate(() => document.body.innerText.includes('Unlock the dropbox first')),
    false,
    'the page still thinks it is locked'
  );
});

// The work schedule is step 1, and the panel has to work with the photo reader
// switched off: the test server has no ANTHROPIC_API_KEY, which is the state
// every deployment is in until someone sets one.
test('a work schedule can be entered by hand and comes back with its days off', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('#planning-work');

  // Nothing saved yet, and the panel says what that means for the week.
  assert.match(await page.locator('#planning-work').textContent(), /No work schedule yet/);
  assert.match(
    await page.locator('#planning-work').textContent(),
    /Photo reading is off/,
    'with no key the page offers the manual path instead of a dead button',
  );

  await page.locator('#planning-work').getByText('Add it by hand', { exact: true }).click();
  await page.waitForSelector('.work-shift');

  await page.locator('.work-shift input[type="time"]').first().fill('12:30');
  await page.locator('.work-shift input[type="time"]').nth(1).fill('21:00');
  for (const day of ['Tue', 'Wed', 'Thu', 'Fri', 'Sat']) {
    await page.locator('.work-shift .planning-day', { hasText: day }).click();
  }

  await page.locator('#planning-work').getByText('Save schedule', { exact: true }).click();
  await page.waitForSelector('.work-row');

  const panel = await page.locator('#planning-work').textContent();
  assert.match(panel, /Tue Wed Thu Fri Sat/);
  assert.match(panel, /12:30/);
  assert.match(panel, /Off: Mon Sun/, 'the days off are what is left over');
  assert.match(panel, /42\.5h a week/);

  // And it is a record, not a form that forgot.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.work-row');
  assert.match(await page.locator('#planning-work').textContent(), /Tue Wed Thu Fri Sat/);
  assert.deepEqual(problems, []);
});

// Step 1's whole point: what a photo produces is a draft, and the draft is
// corrected before it is a schedule. The reading itself is a model call, so
// the draft is applied directly here - what is under test is everything that
// happens to it afterwards.
test('a schedule read from a photo is shown for correction, not saved', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/planning.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('#planning-work');

  // These tests share one server, and the test above saves a schedule. What is
  // under test here is that *reading* does not save, so start from nothing
  // rather than from whatever ran first.
  await page.evaluate(async () => {
    await fetch('/api/planning/work-schedule', { method: 'DELETE', credentials: 'same-origin' });
  });

  await page.evaluate(() => window.AOPlanning.applyWorkDraft({
    notes: 'Saturday’s end time was faint — it may be 21:00 or 23:00.',
    shifts: [
      { id: 'd1', label: 'Work', days: [2, 3, 4, 5], start: '12:30', end: '21:00' },
      { id: 'd2', label: 'Close', days: [6], start: '14:00', end: '23:00' },
    ],
  }));
  await page.waitForSelector('.work-notice');

  // The doubt the reader had is on screen, next to the rows it is about.
  assert.match(await page.locator('.work-notice').textContent(), /check it before you plan on it/);
  assert.match(await page.locator('.work-notice').textContent(), /Saturday/);
  assert.equal(await page.locator('.work-shift').count(), 2);

  // Nothing has been stored: a photo on its own is not a work schedule.
  const beforeSave = await page.evaluate(async () => {
    const response = await fetch('/api/planning/work-schedule', { credentials: 'same-origin' });
    return (await response.json()).schedule;
  });
  assert.equal(beforeSave, null, 'reading a photo must not save anything');

  // Correct the row the reader flagged, then save.
  await page.locator('.work-shift').nth(1).locator('input[type="time"]').nth(1).fill('21:00');
  await page.locator('#planning-work').getByText('Save schedule', { exact: true }).click();
  await page.waitForSelector('.work-row');

  const saved = await page.evaluate(async () => {
    const response = await fetch('/api/planning/work-schedule', { credentials: 'same-origin' });
    return (await response.json()).schedule;
  });
  assert.equal(saved.shifts.length, 2);
  assert.equal(saved.shifts[1].end, '21:00', 'the correction is what got stored, not the reading');
  assert.deepEqual(problems, []);
});

// Workflow verification shows what was reported beside what could be
// checked, and a report with nothing to check reads as unverified, never as
// done. Re-check is the only action, and it only reads again.
test('Mission Control shows execution receipts with their verification state and evidence', async t => {
  if (skipReason) return t.skip(skipReason);

  const submit = body => fetch(`${server.origin}/api/verification/receipts`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Gateway-Token': SMOKE_GATEWAY_TOKEN }, body: JSON.stringify(body),
  });
  assert.equal((await submit({ idempotency_key: 'smoke-report', workflow: 'goal-report', agent: 'oss' })).status, 201);
  assert.equal((await submit({ idempotency_key: 'smoke-pr', workflow: 'github-pull-request', repository: 'classical91/agent-office',
    agent: 'codex', evidence: { pull_request: 42 }, telemetry: { provider: 'openai', input_tokens: 1200, output_tokens: 300 } })).status, 201);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/?panel=mission-control`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#mc-verify-list .mc-result');
  // Both settle as unverified: one has no evidence, the other no GitHub credential.
  // The check runs just after intake, so the first paint may still say pending.
  const settled = () => page.waitForFunction(async () => {
    if (document.querySelectorAll('#mc-verify-list [data-verification="unverified"]').length === 2) return true;
    await window.AOMissionControl.refresh();
    return false;
  }, null, { timeout: 10000, polling: 250 });
  await settled();

  const section = page.locator('#mc-verify');
  assert.match(await section.textContent(), /Shadow mode/);
  assert.match(await section.textContent(), /GitHub read access: not configured/);
  assert.match(await section.locator('[data-mc-verify-filter="unverified"]').textContent(), /Unverified \(2\)/);
  const report = section.locator('.mc-result', { hasText: 'Goal report' });
  assert.match(await report.textContent(), /Reported: Completed/);
  assert.match(await report.textContent(), /Verification: Unverified/);
  assert.match(await report.textContent(), /without structured evidence/);
  const pr = section.locator('.mc-result', { hasText: 'Pull request' });
  assert.match(await pr.textContent(), /GITHUB_VERIFY_TOKEN/);
  assert.equal(await pr.locator('a[href="https://github.com/classical91/agent-office/pull/42"]').count(), 1, 'evidence links to the authoritative record');
  await pr.locator('summary').click();
  assert.match(await pr.locator('.mc-details').textContent(), /1200 in \/ 300 out tokens · cost unknown \(openai\)/);
  assert.match(await report.locator('.mc-details').textContent(), /Unknown \(no provider telemetry\)/, 'missing cost is unknown, not zero');

  await page.click('[data-mc-verify-filter="verified"]');
  assert.match(await page.locator('#mc-verify-list').textContent(), /No receipts with this status/);
  await page.click('[data-mc-verify-filter="all"]');
  await pr.locator('summary').click();
  await pr.locator('[data-mc-recheck]').click();
  await settled();
  assert.deepEqual(problems, []);
});

// Mission Control is workflow-first: an inventory is previewed before it is
// saved, the controls say they only touch the dashboard, and the wide panel
// still fits a phone.
test('Mission Control imports an inventory through a preview and shows it as workflows', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  await page.goto(`${server.origin}/?panel=mission-control`, { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('.mc-grid');
  assert.equal(await page.locator('.mc-subtitle').textContent(), 'Your scheduled workflows and latest results.');
  assert.deepEqual(await page.locator('.mc-section-head h3').allTextContents(), ['Upcoming', 'Needs attention', 'Latest results', 'Workflow verification', 'All workflows']);
  assert.match(await page.locator('.mc-sources').textContent(), /cannot read ChatGPT tasks directly/);

  await page.evaluate(() => { document.querySelector('#mc-manage').open = true; });
  await page.selectOption('#mc-import-provider', 'openclaw');
  await page.fill('#mc-import-text', '- Morning brief: `0 7 * * 1-5` id: morning-brief\n- Old digest (disabled): `0 9 * * 1` id: old-digest');
  await page.click('#mc-import-form button[type="submit"]');
  await page.waitForSelector('.mc-preview');
  assert.match(await page.locator('.mc-preview strong').first().textContent(), /2 workflows recognised/);
  await page.click('[data-mc-action="import-confirm"]');
  await page.waitForSelector('[data-mc-toggle]');

  assert.equal(await page.locator('#mc-all-list .mc-workflow').count(), 1, 'the default filter shows enabled workflows');
  await page.click('[data-mc-filter="state"][data-value="all"]');
  assert.equal(await page.locator('#mc-all-list .mc-workflow').count(), 2, 'the disabled job is kept');

  await page.locator('[data-mc-toggle]').first().click();
  const body = page.locator('.mc-workflow-body').first();
  assert.match(await body.textContent(), /0 7 \* \* 1-5/);
  assert.match(await body.textContent(), /change Agent Office's record only/);
  assert.equal(await body.locator('.mc-run-form').isVisible(), false, 'the result form waits to be asked for');
  assert.match(await page.locator('.mc-attention').textContent(), /Nothing confirmed as failing/);

  await page.setViewportSize({ width: 390, height: 844 });
  const overflow = await page.evaluate(() => {
    const panel = document.querySelector('.control-center-panel');
    return panel.scrollWidth - panel.clientWidth;
  });
  assert.equal(overflow, 0, 'Mission Control scrolls sideways on a phone');
  const [upcomingTop, sourcesTop] = await page.evaluate(() =>
    ['.mc-upcoming', '.mc-sources'].map(sel => document.querySelector(sel).getBoundingClientRect().top));
  assert.ok(upcomingTop < sourcesTop, 'on a phone the workflows come before the source status');
  assert.deepEqual(problems, []);
});

// Pausing a source on the Workouts & meals bar takes its previews off the
// Calendar too, and the pause chips are there with the previews switched off.
test('pausing workouts or meals hides their previews, and needs no previews on', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page } = await openPage(t);
  const day = new Date();
  day.setDate(day.getDate() + 1);
  const at = hour => new Date(day.getFullYear(), day.getMonth(), day.getDate(), hour, 0).toISOString();
  const item = (id, source, hour, title) => ({
    id, source, title, label: source === 'meal' ? 'Night' : 'Workout', emoji: '•', at: at(hour),
    lines: [], href: 'https://example.invalid/', appLabel: 'Test', color: '#22c55e',
  });
  let paused = { workout: false, meals: false };
  await page.route('**/api/calendar/wellness?*', route => route.fulfill({
    json: {
      items: [item('workout:t', 'workout', 17, 'Strength'), item('meal:t:night', 'meal', 18, 'Pasta')],
      sources: { workout: { state: 'ok' }, meals: { state: 'ok' } },
      googleSync: { auto: true, intervalMs: 900000, paused, last: null },
    },
  }));
  // Real countdowns (subscription renewals and the like) can land on the
  // same day and push the previews behind "+N more" in the month cell, so
  // the test keeps that day to itself.
  await page.route('**/api/calendar/countdowns?*', route => route.fulfill({ json: { items: [], upcoming: [] } }));
  await page.route('**/api/calendar/wellness/sync/pause', async route => {
    paused = { ...paused, ...route.request().postDataJSON() };
    await route.fulfill({ json: { paused } });
  });
  // The previews start switched off.
  await page.addInitScript(() => localStorage.setItem('ao-calendar-wellness', 'off'));
  await page.goto(`${server.origin}/calendar-v3.html`, { waitUntil: 'domcontentloaded' });

  const pauseWorkouts = page.getByRole('button', { name: /Pause workouts/ });
  await pauseWorkouts.waitFor();
  assert.equal(await page.locator('[data-wellness-id]').count(), 0, 'no previews while the layer is off');

  await page.click('.calendar-wellness-toggle');
  await page.locator('[data-wellness-id="workout:t"]').first().waitFor();
  assert.ok(await page.locator('[data-wellness-id="meal:t:night"]').count() > 0);

  await page.getByRole('button', { name: /Pause workouts/ }).click();
  await page.getByRole('button', { name: /Resume workouts/ }).waitFor();
  assert.deepEqual(paused, { workout: true, meals: false });
  assert.equal(await page.locator('[data-wellness-id="workout:t"]').count(), 0, 'paused workouts are not previewed');
  assert.ok(await page.locator('[data-wellness-id="meal:t:night"]').count() > 0, 'meals still are');
});

// The folder actions send exactly the notes in the open folder. The calls are
// answered here rather than by the server, so the seeded notes the other tests
// rely on are still there afterwards; tests/drops-folders-api.test.js covers
// what the server does with them.
test('a folder can be emptied or deleted from inside it', async t => {
  if (skipReason) return t.skip(skipReason);

  const { page, problems } = await openPage(t);
  const sent = [];
  await page.route('**/api/drops/bulk-*', route => {
    sent.push({ path: new URL(route.request().url()).pathname, body: route.request().postDataJSON() });
    return route.fulfill({ json: { ok: true } });
  });
  const dialogs = [];
  page.on('dialog', dialog => { dialogs.push(dialog.message()); dialog.accept(); });

  await page.goto(`${server.origin}/mission-board.html`, { waitUntil: 'domcontentloaded' });
  await logIn(page);
  await page.waitForSelector('.drop-folder');

  // All Notes is every folder at once, so it offers neither action.
  await page.locator('.drop-folder', { hasText: 'All Notes' }).click();
  await page.waitForSelector('.dropbox-table');
  assert.equal(await page.locator('#drop-folder-empty, #drop-folder-delete').count(), 0);
  await page.click('#drop-folder-back');

  await page.locator('.drop-folder', { hasText: 'Evening Rollup' }).click();
  await page.click('#drop-folder-empty');
  await page.waitForSelector('.drop-folder');
  assert.match(dialogs[0], /Delete all 2 notes in "Evening Rollup"/);

  await page.locator('.drop-folder', { hasText: 'Githubs' }).click();
  await page.click('#drop-folder-delete');
  await page.waitForSelector('.drop-folder');
  assert.match(dialogs[1], /moved to General/);

  assert.equal(sent.length, 2);
  assert.deepEqual(sent[0], { path: '/api/drops/bulk-delete', body: { ids: ['drop-1', 'drop-2'] } });
  // An earlier test files a note into Githubs, so drop-3 need not be alone.
  assert.equal(sent[1].path, '/api/drops/bulk-move');
  assert.equal(sent[1].body.subject, 'General');
  assert.ok(sent[1].body.ids.includes('drop-3'));
  assert.ok(!sent[1].body.ids.some(id => ['drop-1', 'drop-2', 'drop-4'].includes(id)), 'a note from another folder was sent');
  assert.deepEqual(problems, []);
});

test('Research Radar saves a source set and keeps search history separate', async t => {
  if (skipReason) return t.skip(skipReason);
  const { page, problems } = await openPage(t);
  await page.addInitScript(() => {
    window.searchTabs = [];
    window.open = url => { window.searchTabs.push(url); return null; };
  });
  await page.goto(server.origin + '/research-radar.html');
  await page.locator('.rr-preset').filter({ hasText: 'iPhone shortcuts personal automation' }).click();
  assert.equal(await page.locator('#rr-preview a').count(), 3);
  const query = 'Shortcuts & widgets #iOS';
  await page.fill('#rr-query', query);
  await page.click('#rr-save');
  await page.click('#rr-open');
  const urls = await page.evaluate(() => window.searchTabs);
  assert.equal(urls.length, 3);
  assert.ok(urls.every(url => url.includes(encodeURIComponent(query))));
  await page.reload();
  await page.click('#rr-saved .rr-item');
  assert.equal(await page.inputValue('#rr-query'), query);
  assert.equal(await page.locator('#rr-sources [aria-pressed=true]').count(), 3);
  await page.click('#rr-clear');
  assert.equal(await page.locator('#rr-history .rr-item').count(), 0);
  assert.equal(await page.locator('#rr-saved .rr-item').count(), 1);
  await page.setViewportSize({ width: 375, height: 812 });
  assert.ok(await page.locator('.rr').evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  assert.deepEqual(problems, []);
});
