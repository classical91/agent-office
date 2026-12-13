'use strict';

// The AI Models page (ai-landscape.html) renders its whole catalog from the
// data in ai-landscape.js. These tests render it with a stub DOM and check the
// things a data edit can quietly break.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const DIST = path.join(__dirname, '..', 'agent-office-deploy', 'dist');
const SOURCE = fs.readFileSync(path.join(DIST, 'ai-landscape.js'), 'utf8');

function renderPage() {
  const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const document = {
    readyState: 'complete',
    getElementById: id => (id === 'ai-landscape-root' ? root : null),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const context = { window: {}, document, console };
  vm.runInNewContext(SOURCE, context, { timeout: 2000 });
  context.window.AILandscape.render();
  return root.innerHTML;
}

test('every catalog entry is rendered, so none sits in a group the page does not list', () => {
  const html = renderPage();
  const entries = (SOURCE.match(/^\s+group: "/gm) || []).length;
  const cards = (html.match(/<article class="ai-card/g) || []).length;
  assert.ok(entries > 0);
  assert.equal(cards, entries);
});

test('the Skills & Plugins group lists the skill and plugin catalogs', () => {
  const html = renderPage();
  assert.match(html, /<h2 class="ai-cat-title">Skills &amp; Plugins<\/h2>/);
  for (const name of ['Claude Code Skills', 'Claude Code Plugins', 'Codex skills', 'Gemini CLI extensions', 'ClawHub']) {
    assert.ok(html.includes(`data-ai-card="${name}"`), `no card for ${name}`);
  }
  assert.ok(html.includes('data-category="Skills &amp; Plugins"'), 'no filter pill for Skills & Plugins');
});

test('the header says when the models last changed, as a UTC timestamp', () => {
  const html = renderPage();
  const match = html.match(/<p class="ai-updated">Models last changed <time datetime="([^"]+)">([^<]+)<\/time><\/p>/);
  assert.ok(match, 'no models-last-changed line');
  const [, iso, shown] = match;
  assert.match(iso, /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/);
  const t = new Date(iso);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const pad = n => String(n).padStart(2, '0');
  assert.equal(shown, `${t.getUTCDate()} ${months[t.getUTCMonth()]} ${t.getUTCFullYear()}, ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())} UTC`);
  assert.doesNotMatch(html, /Models and agents change frequently|Changes often/);
});

test('the models-last-changed stamp matches the catalog data (run npm run stamp:ai)', () => {
  // The timestamp moves only when the ais array changes; editing a model
  // without restamping leaves a stale time on the page, so it fails here.
  const { fingerprint, readStamp } = require('../scripts/stamp-ai-catalog.js');
  assert.equal(readStamp(SOURCE).hash, fingerprint(SOURCE),
    'the AI Models catalog changed but its timestamp did not; run: npm run stamp:ai');
});

test('the stamp ignores code outside the catalog data', () => {
  const { fingerprint } = require('../scripts/stamp-ai-catalog.js');
  const edited = SOURCE.replace('const VIEW_KEY', '// a comment\n  const VIEW_KEY');
  assert.equal(fingerprint(edited), fingerprint(SOURCE));
  const modelEdit = SOURCE.replace('GPT-6.2 Astra', 'GPT-6.3 Astra');
  assert.notEqual(fingerprint(modelEdit), fingerprint(SOURCE));
});

test('an open card shows its update links once, not twice', () => {
  // Cards render closed; the always-visible links row is the only copy.
  const html = renderPage();
  const cards = (html.match(/<article class="ai-card/g) || []).length;
  const cardsWithLinks = (SOURCE.match(/^\s+updateLinks: \[/gm) || []).length;
  const rows = (html.match(/<div class="ai-update-links"/g) || []).length;
  assert.ok(cardsWithLinks <= cards);
  assert.equal(rows, cardsWithLinks);
});

test('the recommendation matrix does not recommend a retired product', () => {
  const html = renderPage();
  const matrix = html.slice(html.indexOf('<table class="ai-matrix">'), html.indexOf('</table>'));
  assert.ok(matrix.length > 0);
  assert.doesNotMatch(matrix, /Sora/);
});

test('chart dots that share a cost and burn tier are spread apart', () => {
  const html = renderPage();
  const positions = [...html.matchAll(/class="ai-dot[^"]*"[^>]*style="left:([\d.-]+)%; bottom:([\d.-]+)%;"/g)].map(m => `${m[1]}|${m[2]}`);
  assert.ok(positions.length > 10);
  assert.equal(new Set(positions).size, positions.length);
});

test('the list view shows one row per model and keeps the category filter', () => {
  const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const document = {
    readyState: 'complete',
    getElementById: id => (id === 'ai-landscape-root' ? root : null),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const localStorage = { getItem: key => (key === 'ao-ai-landscape-view' ? 'list' : null), setItem() {} };
  const context = { window: {}, document, console, localStorage };
  vm.runInNewContext(SOURCE, context, { timeout: 2000 });
  context.window.AILandscape.render();
  const html = root.innerHTML;
  assert.match(html, /data-view="list"[^>]*aria-pressed="true"/);
  assert.doesNotMatch(html, /<article class="ai-card/);
  // Platform groups start collapsed: no model rows until one is opened.
  assert.equal((html.match(/<tr data-list-row=/g) || []).length, 0);
  assert.match(html, /data-toggle-platform="ChatGPT" aria-expanded="false"/);
});

test('the list view groups models under one header per platform', () => {
  const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const document = {
    readyState: 'complete',
    getElementById: id => (id === 'ai-landscape-root' ? root : null),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const localStorage = { getItem: key => (key === 'ao-ai-landscape-view' ? 'list' : null), setItem() {} };
  const context = { window: {}, document, console, localStorage };
  vm.runInNewContext(SOURCE, context, { timeout: 2000 });
  context.window.AILandscape.render();
  const html = root.innerHTML;
  const groups = (html.match(/<tbody class="ai-list-group/g) || []).length;
  const platforms = (SOURCE.match(/^\s+group: "/gm) || []).length;
  assert.equal(groups, platforms);
  const chatgpt = html.slice(html.indexOf('data-list-group="ChatGPT"'));
  const head = chatgpt.slice(0, chatgpt.indexOf('</tbody>'));
  assert.match(head, /6 models/);
  // A search opens the groups it matches, listing each model once.
  let toggle;
  const searchRoot = { innerHTML: '', querySelector: sel => (sel === '#ai-search' ? { addEventListener: (_, fn) => { toggle = fn; } } : null), querySelectorAll: () => [] };
  const doc2 = { ...document, getElementById: id => (id === 'ai-landscape-root' ? searchRoot : null) };
  const ctx2 = { window: {}, document: doc2, console, localStorage };
  vm.runInNewContext(SOURCE, ctx2, { timeout: 2000 });
  ctx2.window.AILandscape.render();
  toggle({ target: { value: 'GPT-6.2' } });
  assert.ok(searchRoot.innerHTML.includes('data-list-row="GPT-6.2 Astra"'));
});

test('the list view groups models under one header per platform', () => {
  const root = { innerHTML: '', querySelector: () => null, querySelectorAll: () => [] };
  const document = {
    readyState: 'complete',
    getElementById: id => (id === 'ai-landscape-root' ? root : null),
    querySelectorAll: () => [],
    addEventListener() {},
  };
  const localStorage = { getItem: key => (key === 'ao-ai-landscape-view' ? 'list' : null), setItem() {} };
  const context = { window: {}, document, console, localStorage };
  vm.runInNewContext(SOURCE, context, { timeout: 2000 });
  context.window.AILandscape.render();
  const html = root.innerHTML;
  const groups = (html.match(/<tbody class="ai-list-group/g) || []).length;
  const platforms = (SOURCE.match(/^\s+group: "/gm) || []).length;
  assert.equal(groups, platforms);
  const chatgpt = html.slice(html.indexOf('data-list-group="ChatGPT"'));
  const block = chatgpt.slice(0, chatgpt.indexOf('</tbody>'));
  assert.ok(block.includes('data-list-row="GPT-6.2 Astra"'));
  assert.ok(!block.includes('data-list-row="Claude Fable 5.2"'));
});
