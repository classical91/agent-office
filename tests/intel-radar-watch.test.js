'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { createWatchlist } = require('../agent-office-deploy/dist/intel-radar-watch.js');

function feeds({ failApple = false, emptyOpenAI = false } = {}) {
  const requests = [];
  const fetchImpl = async (url, options) => {
    requests.push(url);
    assert.ok(options.signal, 'remote requests need a timeout');
    if (failApple && url.includes('apple.com')) throw new Error('Apple temporarily unavailable');
    let body;
    if (url === 'https://blog.youtube/sitemap.xml') {
      body = '<sitemapindex><sitemap><loc>https://blog.youtube/en-us/sitemap.xml</loc></sitemap></sitemapindex>';
    } else if (url.endsWith('/en-us/sitemap.xml')) {
      body = '<urlset><url><loc>https://blog.youtube/news-and-events/update/</loc><lastmod>2026-11-15</lastmod></url></urlset>';
    } else if (url.includes('blog.youtube')) {
      body = '<html><meta property="og:title" content="YouTube update"><meta name="description" content="Creator news"></html>';
    } else if (url.includes('openai.com')) {
      body = emptyOpenAI ? '<rss/>' : '<rss><channel><item><title><![CDATA[OpenAI &amp; news]]></title><link>https://openai.com/news/update</link><pubDate>Sun, 15 Nov 2026 10:00:00 GMT</pubDate><description><![CDATA[<p>A new release</p>]]></description></item></channel></rss>';
    } else {
      body = '<feed>' + Array.from({ length: 4 }, (_, i) => `<entry><title>Release ${i}</title><link href="https://example.com/releases/${i}"/><updated>2026-11-15T10:00:00Z</updated><content>&lt;p&gt;Release notes&lt;/p&gt;</content></entry>`).join('') + '</feed>';
    }
    return new Response(body);
  };
  return { requests, fetchImpl };
}

test('the five official feeds produce dated, readable items with a three-item limit', async () => {
  const mock = feeds();
  const watch = createWatchlist(mock);
  const payload = await watch.getWatchPayload();
  assert.deepEqual(payload.sources.map(s => s.name), ['YouTube', 'Apple', 'OpenClaw', 'Claude Code', 'OpenAI']);
  assert.ok(payload.sources.every(s => s.status === 'ok' && s.items.length > 0 && s.items.length <= 3));
  assert.equal(payload.sources[0].items[0].title, 'YouTube update');
  assert.equal(payload.sources[1].items[0].summary, 'Release notes');
  assert.equal(payload.sources[4].items[0].title, 'OpenAI & news');
  assert.equal(payload.sources[4].items[0].summary, 'A new release');
  assert.equal(payload.sources[4].items[0].publishedAt, '2026-11-15T10:00:00.000Z');
});

test('requests share an in-flight refresh and cached data; force refresh fetches again', async () => {
  const mock = feeds();
  const watch = createWatchlist(mock);
  const [first, concurrent] = await Promise.all([watch.getWatchPayload(), watch.getWatchPayload(true)]);
  const fetched = mock.requests.length;
  assert.equal(first, concurrent);
  assert.equal(await watch.getWatchPayload(), first);
  assert.equal(mock.requests.length, fetched);
  const refreshed = await watch.getWatchPayload(true);
  assert.notEqual(refreshed, first);
  assert.equal(mock.requests.length, fetched * 2);
});

test('unavailable or empty feeds are reported per source while healthy feeds stay live', async () => {
  const watch = createWatchlist(feeds({ failApple: true, emptyOpenAI: true }));
  const payload = await watch.getWatchPayload();
  assert.equal(payload.sources[0].status, 'ok');
  assert.equal(payload.sources[1].status, 'error');
  assert.match(payload.sources[1].error, /temporarily unavailable/);
  assert.deepEqual(payload.sources[1].items, []);
  assert.equal(payload.sources[2].status, 'ok');
  assert.equal(payload.sources[3].status, 'ok');
  assert.equal(payload.sources[4].status, 'error');
  assert.match(payload.sources[4].error, /No recent items/);
});

// ---------------------------------------------------------------------------
// Latest Skills & Plugins feed
// ---------------------------------------------------------------------------

const { createReleaseFeed, RELEASE_SOURCES, parsePatchFiles, parseFrontmatter } =
  require('../agent-office-deploy/dist/intel-radar-watch.js');

const NOW = Date.parse('2026-11-30T12:00:00Z');

function commitFeed(repo, commits) {
  return '<feed>' + commits.map(([sha, date, title]) =>
    `<entry><id>tag:github.com,2008:Grit::Commit/${sha}</id>` +
    `<link type="text/html" rel="alternate" href="https://github.com/${repo}/commit/${sha}"/>` +
    `<title>${title}</title><updated>${date}</updated></entry>`).join('') + '</feed>';
}

function patch(files) {
  return 'From abc Mon Sep 17 00:00:00 2001\nSubject: [PATCH] change\n\n' + files.map(([path, mode]) =>
    `diff --git a/${path} b/${path}\n` + (mode ? `${mode} file mode 100644\n` : '') +
    `index 111..222 100644\n--- a/${path}\n+++ b/${path}\n@@ -1 +1 @@\n-old\n+new\n`).join('');
}

const marketplace = plugins => JSON.stringify({ name: 'claude-plugins-official', renames: { 'old-db': 'new-db' }, plugins });

function releaseMock({ failClawHub = false, failMcpVersions = false } = {}) {
  const requests = [];
  const responses = {
    // Claude Code marketplace: three commits, newest first.
    'https://github.com/anthropics/claude-plugins-official/commits/main/.claude-plugin/marketplace.json.atom':
      commitFeed('anthropics/claude-plugins-official', [
        ['c3c3c3c', '2026-11-29T10:00:00Z', 'Add shiny'], ['c2c2c2c', '2026-11-28T10:00:00Z', 'Bump lint; rename db'], ['c1c1c1c', '2026-11-27T10:00:00Z', 'Baseline']
      ]),
    'https://raw.githubusercontent.com/anthropics/claude-plugins-official/c3c3c3c/.claude-plugin/marketplace.json': marketplace([
      { name: 'lint', description: 'Lint code', category: 'development', version: '2.0.0', source: './plugins/lint' },
      { name: 'new-db', description: 'Database tools', category: 'database', source: { source: 'url', url: 'https://github.com/acme/db.git', sha: 'abcdef1234' }, homepage: 'https://acme.dev/db' },
      { name: 'shiny', description: 'A shiny new plugin', category: 'design', source: './plugins/shiny' }
    ]),
    'https://raw.githubusercontent.com/anthropics/claude-plugins-official/c2c2c2c/.claude-plugin/marketplace.json': marketplace([
      { name: 'lint', description: 'Lint code', category: 'development', version: '2.0.0', source: './plugins/lint' },
      { name: 'new-db', description: 'Database tools', category: 'database', source: { source: 'url', url: 'https://github.com/acme/db.git', sha: 'abcdef1234' }, homepage: 'https://acme.dev/db' },
      { name: 'gone', description: 'Removed later', source: './plugins/gone' }
    ]),
    'https://raw.githubusercontent.com/anthropics/claude-plugins-official/c1c1c1c/.claude-plugin/marketplace.json': marketplace([
      { name: 'lint', description: 'Lint code', category: 'development', version: '1.0.0', source: './plugins/lint' },
      { name: 'old-db', description: 'Database tools', category: 'database', source: { source: 'url', url: 'https://github.com/acme/db.git', sha: 'abcdef1234' } }
    ]),

    // Anthropic Skills: one commit adds a skill, one updates another and touches a deleted one.
    'https://github.com/anthropics/skills/commits/main/skills.atom': commitFeed('anthropics/skills', [
      ['5e25e25', '2026-11-26T09:00:00Z', 'Add charts skill'], ['5e15e15', '2026-11-20T09:00:00Z', 'Update pdf skill']
    ]),
    'https://github.com/anthropics/skills/commit/5e25e25.patch': patch([['skills/charts/SKILL.md', 'new'], ['skills/charts/scripts/plot.py', 'new'], ['README.md']]),
    'https://github.com/anthropics/skills/commit/5e15e15.patch': patch([['skills/pdf/SKILL.md'], ['skills/retired/SKILL.md', 'deleted']]),
    'https://raw.githubusercontent.com/anthropics/skills/main/.claude-plugin/marketplace.json':
      JSON.stringify({ plugins: [{ name: 'document-skills', skills: ['./skills/pdf'] }] }),
    'https://raw.githubusercontent.com/anthropics/skills/main/skills/charts/SKILL.md':
      '---\nname: charts\ndescription: >\n  Draw charts\n  from data.\n---\n# Charts',
    'https://raw.githubusercontent.com/anthropics/skills/main/skills/pdf/SKILL.md':
      '---\nname: pdf\ndescription: "Work with PDF files."\n---\n',

    // OpenAI Skills (Codex): curated + system folders.
    'https://github.com/openai/skills/commits/main/skills.atom': commitFeed('openai/skills', [
      ['0a10a10', '2026-11-10T09:00:00Z', 'Add define-goal']
    ]),
    'https://github.com/openai/skills/commit/0a10a10.patch': patch([['skills/.curated/define-goal/SKILL.md', 'new'], ['skills/.system/skill-installer/SKILL.md']]),
    'https://raw.githubusercontent.com/openai/skills/main/skills/.curated/define-goal/SKILL.md': '---\nname: define-goal\ndescription: Define a goal.\n---\n',
    'https://raw.githubusercontent.com/openai/skills/main/skills/.system/skill-installer/SKILL.md': '---\nname: skill-installer\ndescription: Install skills.\n---\n',

    // Codex plugins: plugin.json carries version, display name and category.
    'https://github.com/openai/plugins/commits/main/plugins.atom': commitFeed('openai/plugins', [
      ['fa1fa1f', '2026-11-25T09:00:00Z', 'Update figma']
    ]),
    'https://github.com/openai/plugins/commit/fa1fa1f.patch': patch([['plugins/figma/skills/a/SKILL.md']]),
    'https://raw.githubusercontent.com/openai/plugins/main/plugins/figma/.codex-plugin/plugin.json': JSON.stringify({
      name: 'figma', version: '2.0.20', description: 'Figma workflows',
      interface: { displayName: 'Figma', shortDescription: 'Design to code', category: 'Creativity' }
    }),

    // ClawHub public API.
    'https://clawhub.ai/api/v1/skills?sort=updated&limit=40': JSON.stringify({ items: [
      { ownerHandle: 'steipete', slug: 'gifgrep', displayName: 'GifGrep', summary: 'Search GIFs', topics: ['media'],
        createdAt: Date.parse('2026-11-29T08:00:00Z'), updatedAt: Date.parse('2026-11-29T09:00:00Z'), latestVersion: { version: '1.0.0' } },
      { ownerHandle: 'acme', slug: 'notes', displayName: 'Notes', summary: 'Take notes',
        createdAt: '2026-10-01T00:00:00Z', updatedAt: '2026-11-21T00:00:00Z', latestVersion: { version: '1.4.0' } }
    ], nextCursor: null }),

    // MCP Registry: a brand-new server and an updated one (plus an inactive one).
    'https://registry.modelcontextprotocol.io/v0/servers?version=latest&limit=100': JSON.stringify({ servers: [
      { server: { name: 'io.github.acme/fresh', title: 'Fresh', description: 'Brand new', version: '1.0.0', websiteUrl: 'https://fresh.dev',
        packages: [{ registryType: 'npm', identifier: '@acme/fresh', version: '1.0.0' }] },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', publishedAt: '2026-11-30T08:00:00Z' } } },
      { server: { name: 'io.github.acme/old', description: 'Updated', version: '3.1.0', remotes: [{ type: 'streamable-http', url: 'https://old.dev/mcp' }] },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'active', publishedAt: '2026-11-29T20:00:00Z' } } },
      { server: { name: 'io.github.acme/dead', description: 'Deprecated', version: '1.0.0' },
        _meta: { 'io.modelcontextprotocol.registry/official': { status: 'deprecated', publishedAt: '2026-11-30T09:00:00Z' } } }
    ] }),
    'https://registry.modelcontextprotocol.io/v0/servers/io.github.acme%2Ffresh/versions': JSON.stringify({ servers: [{}] }),
    'https://registry.modelcontextprotocol.io/v0/servers/io.github.acme%2Fold/versions': JSON.stringify({ servers: [{}, {}, {}] })
  };

  const fetchImpl = async (url, options) => {
    requests.push(url);
    assert.ok(options.signal, 'remote requests need a timeout');
    if (failClawHub && url.includes('clawhub.ai')) throw new Error('ClawHub temporarily unavailable');
    if (failMcpVersions && url.endsWith('/versions')) throw new Error('versions down');
    // The registry query carries a moving updated_since; match without it.
    const key = url.replace(/&updated_since=[^&]*$/, '');
    if (key in responses) return new Response(responses[key]);
    return new Response('Not Found', { status: 404 });
  };
  return { requests, fetchImpl };
}

function byName(payload, name) {
  return payload.items.find(item => item.name === name);
}

test('patch headers and SKILL.md frontmatter parse into files and fields', () => {
  assert.deepEqual(parsePatchFiles(patch([['skills/a/SKILL.md', 'new'], ['skills/b/x.py', 'deleted'], ['README.md']])), [
    { path: 'skills/a/SKILL.md', added: true, deleted: false },
    { path: 'skills/b/x.py', added: false, deleted: true },
    { path: 'README.md', added: false, deleted: false }
  ]);
  assert.deepEqual(parseFrontmatter('---\nname: x\ndescription: |\n  line one\n  line two\nlicense: MIT\n---\nbody'),
    { name: 'x', description: 'line one line two', license: 'MIT' });
  assert.deepEqual(parseFrontmatter('no frontmatter'), {});
});

test('the monitored sources are the validated official ones, ChatGPT as a link only', () => {
  assert.deepEqual(RELEASE_SOURCES.map(s => [s.platform, s.kind, s.strategy]), [
    ['Claude Code', 'plugin', 'github-manifest'],
    ['Claude Skills', 'skill', 'github-tree'],
    ['Codex', 'skill', 'github-tree'],
    ['Codex', 'plugin', 'github-tree'],
    ['OpenClaw', 'skill', 'clawhub'],
    ['ChatGPT', 'plugin', 'link-only'],
    ['MCP', 'plugin', 'mcp-registry']
  ]);
  for (const source of RELEASE_SOURCES) assert.match(source.homepage, /^https:\/\//);
});

test('every source yields dated skills and plugins, newest first, labelled new or updated', async () => {
  const feed = createReleaseFeed({ ...releaseMock(), now: () => NOW });
  const payload = await feed.getPayload();

  assert.equal(payload.generatedAt, new Date(NOW).toISOString());
  assert.equal(payload.lastSuccessfulRefresh, payload.generatedAt);
  assert.deepEqual(payload.sources.map(s => s.status), ['ok', 'ok', 'ok', 'ok', 'ok', 'link-only', 'ok']);
  const dates = payload.items.map(item => Date.parse(item.releasedAt));
  assert.deepEqual(dates, [...dates].sort((a, b) => b - a), 'sorted by newest release');
  for (const item of payload.items) {
    assert.ok(['skill', 'plugin'].includes(item.kind));
    assert.ok(['new', 'update'].includes(item.releaseType));
    assert.match(item.sourceUrl, /^https:\/\//);
    assert.match(item.docsUrl, /^https:\/\//);
    assert.ok(item.install);
  }

  // Claude Code marketplace diff: added, bumped, renamed, and removed plugins.
  assert.equal(byName(payload, 'shiny').releaseType, 'new');
  assert.equal(byName(payload, 'shiny').releasedAt, '2026-11-29T10:00:00.000Z');
  assert.equal(byName(payload, 'shiny').sourceUrl, 'https://github.com/anthropics/claude-plugins-official/commit/c3c3c3c');
  assert.equal(byName(payload, 'shiny').install, '/plugin install shiny@claude-plugins-official');
  assert.equal(byName(payload, 'lint').releaseType, 'update');
  assert.equal(byName(payload, 'lint').version, '2.0.0');
  assert.equal(byName(payload, 'new-db').releaseType, 'update', 'a rename is an update, not a new plugin');
  assert.equal(byName(payload, 'new-db').docsUrl, 'https://acme.dev/db');
  assert.equal(byName(payload, 'new-db').version, 'rev abcdef1');
  assert.equal(byName(payload, 'gone'), undefined, 'plugins no longer listed are dropped');

  // Skill folders: new file mode on SKILL.md marks a new skill; deleted skills drop out.
  const charts = byName(payload, 'charts');
  assert.deepEqual([charts.platform, charts.kind, charts.releaseType, charts.summary], ['Claude Skills', 'skill', 'new', 'Draw charts from data.']);
  assert.equal(byName(payload, 'pdf').releaseType, 'update');
  assert.match(byName(payload, 'pdf').install, /document-skills@anthropic-agent-skills/);
  assert.equal(byName(payload, 'retired'), undefined);
  assert.equal(byName(payload, 'define-goal').install, '$skill-installer define-goal');
  assert.equal(byName(payload, 'define-goal').category, 'Curated');
  assert.match(byName(payload, 'skill-installer').install, /Bundled with Codex/);

  // Codex plugin manifest.
  const figma = byName(payload, 'figma');
  assert.deepEqual([figma.title, figma.version, figma.category, figma.summary], ['Figma', '2.0.20', 'Creativity', 'Design to code']);

  // ClawHub: created and updated the same day is new; long-lived and republished is an update.
  assert.equal(byName(payload, 'steipete/gifgrep').releaseType, 'new');
  assert.equal(byName(payload, 'steipete/gifgrep').sourceUrl, 'https://clawhub.ai/steipete/skills/gifgrep');
  assert.equal(byName(payload, 'acme/notes').releaseType, 'update');
  assert.equal(byName(payload, 'acme/notes').install, 'clawhub install @acme/notes');

  // MCP Registry: version history decides new vs updated; inactive servers are skipped.
  assert.equal(byName(payload, 'io.github.acme/fresh').releaseType, 'new');
  assert.equal(byName(payload, 'io.github.acme/fresh').install, 'npx -y @acme/fresh@1.0.0');
  assert.equal(byName(payload, 'io.github.acme/old').releaseType, 'update');
  assert.match(byName(payload, 'io.github.acme/old').install, /https:\/\/old\.dev\/mcp/);
  assert.equal(byName(payload, 'io.github.acme/dead'), undefined);

  // No duplicates.
  const keys = payload.items.map(item => `${item.platform}|${item.kind}|${item.name}`);
  assert.equal(new Set(keys).size, keys.length);
});

test('a failing source reports its error and keeps its last good releases', async () => {
  let fail = false;
  const base = releaseMock();
  const fetchImpl = (url, options) => fail && url.includes('clawhub.ai')
    ? Promise.reject(new Error('ClawHub temporarily unavailable')) : base.fetchImpl(url, options);
  let clock = NOW;
  const feed = createReleaseFeed({ fetchImpl, now: () => clock, minForceIntervalMs: 0 });
  const first = await feed.getPayload();
  fail = true;
  clock += 60 * 60 * 1000;
  const second = await feed.getPayload(true);
  const clawhub = second.sources.find(s => s.id === 'clawhub');
  assert.equal(clawhub.status, 'error');
  assert.match(clawhub.error, /temporarily unavailable/);
  assert.equal(clawhub.lastSuccessAt, first.generatedAt);
  assert.ok(byName(second, 'steipete/gifgrep'), 'stale items stay visible');
  assert.equal(second.lastSuccessfulRefresh, second.generatedAt, 'other sources still refreshed');

  const cold = await createReleaseFeed({ ...releaseMock({ failClawHub: true }), now: () => NOW }).getPayload();
  const coldClawhub = cold.sources.find(s => s.id === 'clawhub');
  assert.deepEqual([coldClawhub.status, coldClawhub.lastSuccessAt, coldClawhub.itemCount], ['error', null, 0]);
});

test('unknown MCP version history is reported as an update, never as new', async () => {
  const payload = await createReleaseFeed({ ...releaseMock({ failMcpVersions: true }), now: () => NOW }).getPayload();
  assert.equal(byName(payload, 'io.github.acme/fresh').releaseType, 'update');
});

test('the feed is cached for a day; forced refreshes are throttled', async () => {
  const mock = releaseMock();
  let clock = NOW;
  const feed = createReleaseFeed({ ...mock, now: () => clock });
  const first = await feed.getPayload();
  const fetched = mock.requests.length;

  clock += 60 * 1000;
  assert.equal(await feed.getPayload(true), first, 'a forced refresh a minute later reuses the last pull');
  clock += 10 * 60 * 1000;
  assert.equal(await feed.getPayload(), first, 'cached within the day');
  assert.equal(mock.requests.length, fetched);

  const forced = await feed.getPayload(true);
  assert.notEqual(forced, first, 'a forced refresh after the throttle window pulls again');
  assert.equal(mock.requests.length, fetched * 2);

  clock += 25 * 60 * 60 * 1000;
  assert.notEqual(await feed.getPayload(), forced, 'the daily cache expires');
});
