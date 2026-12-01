'use strict';

// Feed parsing shared by the platform watchlist and the skills & plugins feed.
function normalizeWhitespace(value = "") {
  return value.replace(/\s+/g, " ").trim();
}

function shorten(value = "", maxLength = 220) {
  const normalized = normalizeWhitespace(value);

  if (normalized.length <= maxLength) {
    return normalized;
  }

  const truncated = normalized.slice(0, maxLength);
  const boundary = truncated.lastIndexOf(" ");
  return `${truncated.slice(0, boundary > 60 ? boundary : maxLength).trimEnd()}...`;
}

function decodeEntities(value = "") {
  const namedEntities = {
    amp: "&",
    apos: "'",
    gt: ">",
    lt: "<",
    nbsp: " ",
    quot: '"'
  };

  return value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, decimal) => String.fromCodePoint(Number.parseInt(decimal, 10)))
    .replace(/&([a-z]+);/gi, (match, name) => namedEntities[name.toLowerCase()] ?? match);
}

function stripTags(value = "") {
  return normalizeWhitespace(decodeEntities(value).replace(/<[^>]+>/g, " "));
}

function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function cleanValue(value = "") {
  return normalizeWhitespace(decodeEntities(value));
}

function extractTag(block, tagName) {
  const match = block.match(new RegExp(`<${tagName}\\b[^>]*>([\\s\\S]*?)</${tagName}>`, "i"));
  return match ? match[1] : "";
}

function extractMetaContent(html, attributeName, attributeValue) {
  const escapedValue = escapeRegex(attributeValue);
  const patterns = [
    new RegExp(`<meta[^>]*${attributeName}=["']${escapedValue}["'][^>]*content=["']([^"']*)["'][^>]*>`, "i"),
    new RegExp(`<meta[^>]*content=["']([^"']*)["'][^>]*${attributeName}=["']${escapedValue}["'][^>]*>`, "i")
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);

    if (match) {
      return match[1];
    }
  }

  return "";
}

function extractLinkHref(block) {
  const match = block.match(/<link\b[^>]*href="([^"]+)"[^>]*\/?>/i);
  return match ? cleanValue(match[1]) : "";
}

function extractCategory(block) {
  const termMatch = block.match(/<category\b[^>]*term="([^"]+)"/i);

  if (termMatch) {
    return cleanValue(termMatch[1]);
  }

  return cleanValue(extractTag(block, "category"));
}

function toIsoDate(value) {
  const cleaned = cleanValue(value);

  if (!cleaned) {
    return null;
  }

  const date = new Date(cleaned);
  return Number.isNaN(date.valueOf()) ? null : date.toISOString();
}

function parseRssFeed(xml, limit = 3) {
  return Array.from(xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi))
    .map((match) => match[1])
    .map((block) => ({
      category: extractCategory(block),
      publishedAt: toIsoDate(extractTag(block, "pubDate")),
      summary: shorten(stripTags(extractTag(block, "description") || extractTag(block, "content"))),
      title: cleanValue(extractTag(block, "title")),
      url: cleanValue(extractTag(block, "link"))
    }))
    .filter((item) => item.title && item.url)
    .slice(0, limit);
}

function parseAtomFeed(xml, limit = 3) {
  return Array.from(xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi))
    .map((match) => match[1])
    .map((block) => ({
      category: extractCategory(block),
      publishedAt: toIsoDate(extractTag(block, "updated") || extractTag(block, "published")),
      summary: shorten(stripTags(extractTag(block, "content") || extractTag(block, "summary"))),
      title: cleanValue(extractTag(block, "title")),
      url: extractLinkHref(block)
    }))
    .filter((item) => item.title && item.url)
    .slice(0, limit);
}


// Official public feeds copied from Cyber Security. No dependency on its host.
// Each Office server owns its cache; failed sources do not hide healthy ones.
function createWatchlist({ fetchImpl = globalThis.fetch, timeoutMs = 6000 } = {}) {
  const WATCH_CACHE_TTL_MS = 1000 * 60 * 15;
  const REMOTE_HEADERS = {
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,text/xml;q=0.8,*/*;q=0.7",
    "user-agent":
      "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/136.0.0.0 Safari/537.36"
  };

  const watchCache = {
    expiresAt: 0,
    payload: null,
    pending: null
  };

  const WATCH_SOURCES = [
    {
      id: "youtube",
      name: "YouTube",
      description: "Official YouTube Blog entries discovered through the public sitemap.",
      format: "youtube-sitemap",
      homepage: "https://blog.youtube/"
    },
    {
      id: "apple",
      name: "Apple",
      description: "Apple Newsroom pulled from the official RSS feed.",
      feedUrl: "https://www.apple.com/newsroom/rss-feed.rss",
      format: "atom",
      homepage: "https://www.apple.com/newsroom/"
    },
    {
      id: "openclaw",
      name: "OpenClaw",
      description: "Latest project release notes from the official GitHub releases feed.",
      feedUrl: "https://github.com/openclaw/openclaw/releases.atom",
      format: "atom",
      homepage: "https://github.com/openclaw/openclaw/releases"
    },
    {
      id: "claude-code",
      name: "Claude Code",
      description: "Anthropic release notes from the public GitHub releases feed.",
      feedUrl: "https://github.com/anthropics/claude-code/releases.atom",
      format: "atom",
      homepage: "https://github.com/anthropics/claude-code/releases"
    },
    {
      id: "openai",
      name: "OpenAI",
      description: "OpenAI News from the official RSS feed.",
      feedUrl: "https://openai.com/news/rss.xml",
      format: "rss",
      homepage: "https://openai.com/news/"
    }
  ];

  function humanizeSlug(url) {
    const slug = new URL(url).pathname.split("/").filter(Boolean).at(-1) ?? "Latest update";
    return slug
      .replace(/[-_]+/g, " ")
      .replace(/\b\w/g, (character) => character.toUpperCase());
  }

  function mapYouTubeCategory(url) {
    const segment = new URL(url).pathname.split("/").filter(Boolean)[0] ?? "";
    const categories = {
      "creator-and-artist-stories": "Creators",
      "culture-and-trends": "Culture",
      "inside-youtube": "Inside YouTube",
      madeonyoutube: "Made On YouTube",
      "news-and-events": "News"
    };

    return categories[segment] ?? "YouTube";
  }

  function parseYouTubeSitemap(xml) {
    return Array.from(xml.matchAll(/<url>([\s\S]*?)<\/url>/gi))
      .map((match) => match[1])
      .map((block) => ({
        publishedAt: cleanValue(extractTag(block, "lastmod")),
        url: cleanValue(extractTag(block, "loc"))
      }))
      .filter((entry) =>
        /^https:\/\/blog\.youtube\/(?:news-and-events|creator-and-artist-stories|culture-and-trends|inside-youtube|madeonyoutube)\/[^/]+\/?$/i.test(
          entry.url
        )
      )
      .sort((left, right) => Date.parse(right.publishedAt) - Date.parse(left.publishedAt));
  }

  async function fetchText(url) {
    const response = await fetchImpl(url, { headers: REMOTE_HEADERS, signal: AbortSignal.timeout(timeoutMs) });

    if (!response.ok) {
      throw new Error(`Unable to fetch ${url} (${response.status})`);
    }

    return response.text();
  }

  async function fetchYouTubeItems() {
    const sitemapIndex = await fetchText("https://blog.youtube/sitemap.xml");
    const sitemapCandidates = Array.from(sitemapIndex.matchAll(/<loc>([^<]+)<\/loc>/gi)).map((match) => cleanValue(match[1]));
    const sitemapUrl = sitemapCandidates.find((candidate) => /\/en-us\/sitemap\.xml$/i.test(candidate)) ?? sitemapCandidates[0];

    if (!sitemapUrl) {
      return [];
    }

    const sitemap = await fetchText(sitemapUrl);
    const entries = parseYouTubeSitemap(sitemap).slice(0, 3);

    return Promise.all(
      entries.map(async (entry) => {
        try {
          const html = await fetchText(entry.url);
          const title =
            cleanValue(extractMetaContent(html, "property", "og:title")) ||
            cleanValue(extractMetaContent(html, "name", "twitter:title")) ||
            cleanValue(extractTag(html, "title")) ||
            humanizeSlug(entry.url);

          const summary =
            cleanValue(extractMetaContent(html, "name", "description")) ||
            cleanValue(extractMetaContent(html, "property", "og:description")) ||
            "Open the official blog entry for the full YouTube update.";

          const publishedAt =
            toIsoDate(extractMetaContent(html, "property", "article:published_time")) || toIsoDate(entry.publishedAt);

          return {
            category: mapYouTubeCategory(entry.url),
            publishedAt,
            summary: shorten(summary),
            title: title.replace(/\s*\|\s*(blog\.youtube|YouTube).*$/i, ""),
            url: entry.url
          };
        } catch {
          return {
            category: mapYouTubeCategory(entry.url),
            publishedAt: toIsoDate(entry.publishedAt),
            summary: "Open the official blog entry for the full YouTube update.",
            title: humanizeSlug(entry.url),
            url: entry.url
          };
        }
      })
    );
  }

  async function fetchWatchSource(source) {
    if (source.format === "rss") {
      return parseRssFeed(await fetchText(source.feedUrl));
    }

    if (source.format === "atom") {
      return parseAtomFeed(await fetchText(source.feedUrl));
    }

    if (source.format === "youtube-sitemap") {
      return fetchYouTubeItems();
    }

    return [];
  }

  async function buildWatchPayload() {
    const generatedAt = new Date().toISOString();
    const sources = await Promise.all(
      WATCH_SOURCES.map(async (source) => {
        try {
          const items = await fetchWatchSource(source);
          if (!items.length) throw new Error("No recent items returned by this source.");
          return {
            ...source,
            fetchedAt: new Date().toISOString(),
            items,
            status: "ok"
          };
        } catch (error) {
          return {
            ...source,
            error: error instanceof Error ? error.message : "Unknown source error.",
            fetchedAt: new Date().toISOString(),
            items: [],
            status: "error"
          };
        }
      })
    );

    return {
      generatedAt,
      sources
    };
  }

  async function getWatchPayload(forceRefresh = false) {
    if (!forceRefresh && watchCache.payload && watchCache.expiresAt > Date.now()) {
      return watchCache.payload;
    }

    if (watchCache.pending) {
      return watchCache.pending;
    }

    watchCache.pending = buildWatchPayload()
      .then((payload) => {
        watchCache.payload = payload;
        watchCache.expiresAt = Date.now() + WATCH_CACHE_TTL_MS;
        return payload;
      })
      .finally(() => {
        watchCache.pending = null;
      });

    return watchCache.pending;
  }


  return { getWatchPayload };
}

// ---------------------------------------------------------------------------
// Latest Skills & Plugins
//
// One read-only feed of skills and plugins that were released or updated on
// the platforms below, refreshed once a day. Every item links back to the
// official source. Sources were checked before being added:
//   - GitHub repositories expose a path-scoped commits Atom feed and plain
//     .patch files on github.com, plus raw files on raw.githubusercontent.com,
//     so no API token or rate-limited REST call is needed.
//   - ClawHub documents a public, unauthenticated /api/v1/skills listing.
//   - The MCP Registry has a public /v0/servers API with publish dates.
//   - ChatGPT's app directory has no public machine-readable feed, so it is
//     listed as a link only rather than scraped.
// ---------------------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

const RELEASE_SOURCES = [
  {
    id: "claude-code-plugins",
    platform: "Claude Code",
    kind: "plugin",
    name: "Official plugin marketplace",
    strategy: "github-manifest",
    repo: "anthropics/claude-plugins-official",
    branch: "main",
    path: ".claude-plugin/marketplace.json",
    homepage: "https://github.com/anthropics/claude-plugins-official",
    pricing: "Free to install",
    install: (name) => `/plugin install ${name}@claude-plugins-official`
  },
  {
    id: "anthropic-skills",
    platform: "Claude Skills",
    kind: "skill",
    name: "Anthropic Skills",
    strategy: "github-tree",
    repo: "anthropics/skills",
    branch: "main",
    path: "skills",
    itemPattern: /^(skills\/([^/.][^/]*))\//,
    marker: "SKILL.md",
    bundlesPath: ".claude-plugin/marketplace.json",
    homepage: "https://github.com/anthropics/skills",
    pricing: "Free",
    install: (name, bundle) =>
      bundle
        ? `/plugin marketplace add anthropics/skills, then /plugin install ${bundle}@anthropic-agent-skills`
        : "/plugin marketplace add anthropics/skills"
  },
  {
    id: "openai-skills",
    platform: "Codex",
    kind: "skill",
    name: "OpenAI Skills",
    strategy: "github-tree",
    repo: "openai/skills",
    branch: "main",
    path: "skills",
    itemPattern: /^(skills\/(?:\.curated|\.system|\.experimental)\/([^/]+))\//,
    marker: "SKILL.md",
    homepage: "https://github.com/openai/skills",
    note: "OpenAI marks this repository as deprecated in favour of openai/plugins.",
    pricing: "Free",
    install: (name, _bundle, dir) => {
      if (dir.includes("/.system/")) return "Bundled with Codex; no install needed.";
      if (dir.includes("/.experimental/")) return `$skill-installer install the ${name} skill from the .experimental folder`;
      return `$skill-installer ${name}`;
    }
  },
  {
    id: "codex-plugins",
    platform: "Codex",
    kind: "plugin",
    name: "Codex official plugins",
    strategy: "github-tree",
    repo: "openai/plugins",
    branch: "main",
    path: "plugins",
    itemPattern: /^(plugins\/([^/.][^/]*))\//,
    marker: ".codex-plugin/plugin.json",
    homepage: "https://github.com/openai/plugins",
    pricing: "Free to install",
    install: (name) => `Install "${name}" from the Codex official plugin directory in Codex.`
  },
  {
    id: "clawhub",
    platform: "OpenClaw",
    kind: "skill",
    name: "ClawHub",
    strategy: "clawhub",
    apiUrl: "https://clawhub.ai/api/v1/skills?sort=updated&limit=40",
    homepage: "https://clawhub.ai/",
    pricing: "Free"
  },
  {
    id: "chatgpt-apps",
    platform: "ChatGPT",
    kind: "plugin",
    name: "ChatGPT app directory",
    strategy: "link-only",
    homepage: "https://chatgpt.com/apps",
    note: "OpenAI does not publish a machine-readable feed of this directory. Open it to browse."
  },
  {
    id: "mcp-registry",
    platform: "MCP",
    kind: "plugin",
    name: "MCP Registry",
    strategy: "mcp-registry",
    apiBase: "https://registry.modelcontextprotocol.io/v0",
    homepage: "https://registry.modelcontextprotocol.io/",
    pricing: "Pricing not listed"
  }
];

function parseCommitFeed(xml, limit = 8) {
  return Array.from(xml.matchAll(/<entry\b[^>]*>([\s\S]*?)<\/entry>/gi))
    .map((match) => match[1])
    .map((block) => {
      const id = cleanValue(extractTag(block, "id"));
      const sha = (id.match(/Commit\/([0-9a-f]{7,40})/i) || [])[1] || "";
      return {
        sha,
        title: cleanValue(extractTag(block, "title")),
        date: toIsoDate(extractTag(block, "updated")),
        url: extractLinkHref(block)
      };
    })
    .filter((commit) => commit.sha && commit.date)
    .slice(0, limit);
}

// Files a commit touched, from its plain-text patch. Only the headers matter:
// which path changed and whether git created or deleted it.
function parsePatchFiles(patch) {
  const files = [];
  const blocks = patch.split(/^diff --git /m).slice(1);
  for (const block of blocks) {
    const header = block.split(/^@@/m)[0];
    const first = header.split("\n")[0];
    const match = first.match(/^a\/(\S+) b\/(\S+)/);
    if (!match) continue;
    files.push({
      path: match[2],
      added: /^new file mode/m.test(header),
      deleted: /^deleted file mode/m.test(header)
    });
  }
  return files;
}

// The handful of top-level SKILL.md frontmatter keys this feed shows.
function parseFrontmatter(text) {
  const match = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
  if (!match) return {};
  const result = {};
  const lines = match[1].split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index].match(/^([A-Za-z][\w-]*):\s*(.*)$/);
    if (!line) continue;
    let value = line[2].trim();
    if (/^[|>][+-]?$/.test(value)) {
      const block = [];
      while (index + 1 < lines.length && (/^\s+\S/.test(lines[index + 1]) || !lines[index + 1].trim())) {
        block.push(lines[index + 1].trim());
        index += 1;
      }
      value = block.join(" ");
    }
    result[line[1]] = value.replace(/^(["'])([\s\S]*)\1$/, "$2");
  }
  return result;
}

function toTimestamp(value) {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? value * 1000 : value;
  }
  const parsed = Date.parse(value);
  return Number.isNaN(parsed) ? null : parsed;
}

function toIso(value) {
  const timestamp = toTimestamp(value);
  return timestamp ? new Date(timestamp).toISOString() : null;
}

function releaseKey(item) {
  return `${item.platform}|${item.kind}|${item.name}`.toLowerCase();
}

// Newest first; one entry per platform, kind and name. A "new" label wins over
// "update" so an item added and then tweaked inside the window still reads new.
function dedupeReleases(items) {
  const byKey = new Map();
  for (const item of items) {
    const key = releaseKey(item);
    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...item });
      continue;
    }
    const newer = Date.parse(item.releasedAt) > Date.parse(existing.releasedAt) ? item : existing;
    byKey.set(key, {
      ...newer,
      releaseType: existing.releaseType === "new" || item.releaseType === "new" ? "new" : "update"
    });
  }
  return sortReleases(Array.from(byKey.values()));
}

function sortReleases(items) {
  return items.sort((left, right) => (Date.parse(right.releasedAt) || 0) - (Date.parse(left.releasedAt) || 0));
}

function createReleaseFeed({
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
  ttlMs = DAY_MS,
  minForceIntervalMs = 5 * 60 * 1000,
  maxCommits = 8,
  maxItemsPerSource = 12,
  sources = RELEASE_SOURCES,
  now = () => Date.now()
} = {}) {
  const headers = {
    accept: "application/json, application/atom+xml, text/plain;q=0.9, */*;q=0.5",
    "user-agent": "AgentOffice-PlatformWatch/1.0"
  };
  const cache = { payload: null, expiresAt: 0, builtAt: 0, pending: null };
  const lastGood = new Map();

  async function fetchResponse(url) {
    const response = await fetchImpl(url, { headers, signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) {
      const error = new Error(`Unable to fetch ${url} (${response.status})`);
      error.status = response.status;
      throw error;
    }
    return response;
  }
  const fetchText = async (url) => (await fetchResponse(url)).text();
  const fetchJson = async (url) => (await fetchResponse(url)).json();

  const rawUrl = (source, ref, filePath) =>
    `https://raw.githubusercontent.com/${source.repo}/${ref}/${filePath}`;

  async function fetchCommits(source) {
    const feedUrl = `https://github.com/${source.repo}/commits/${source.branch}/${source.path}.atom`;
    const commits = parseCommitFeed(await fetchText(feedUrl), maxCommits + 1);
    if (!commits.length) throw new Error("The commit feed returned no entries.");
    return commits;
  }

  // Claude Code's marketplace is a single JSON file. Diffing it commit by
  // commit says exactly which plugins were added or changed, and when.
  async function collectManifest(source) {
    const commits = await fetchCommits(source);
    const snapshots = await Promise.all(
      commits.map(async (commit) => {
        try {
          return JSON.parse(await fetchText(rawUrl(source, commit.sha, source.path)));
        } catch {
          return null;
        }
      })
    );
    const current = snapshots[0];
    if (!current || !Array.isArray(current.plugins)) throw new Error("The marketplace file could not be read.");
    const currentByName = new Map(current.plugins.map((plugin) => [plugin.name, plugin]));
    const changes = [];

    for (let index = 0; index < commits.length - 1; index += 1) {
      const after = snapshots[index];
      const before = snapshots[index + 1];
      if (!after?.plugins || !before?.plugins) continue;
      const beforeByName = new Map(before.plugins.map((plugin) => [plugin.name, plugin]));
      const renames = after.renames || {};
      for (const plugin of after.plugins) {
        const previous = beforeByName.get(plugin.name);
        let releaseType = null;
        if (!previous) {
          const renamedFrom = Object.keys(renames).find((old) => renames[old] === plugin.name && beforeByName.has(old));
          releaseType = renamedFrom ? "update" : "new";
        } else if (JSON.stringify(previous) !== JSON.stringify(plugin)) {
          releaseType = "update";
        }
        if (releaseType) changes.push({ name: plugin.name, releaseType, commit: commits[index] });
      }
    }

    return changes
      .filter((change) => currentByName.has(change.name))
      .map((change) => {
        const plugin = currentByName.get(change.name);
        const sourceInfo = typeof plugin.source === "object" && plugin.source ? plugin.source : {};
        const repoUrl = sourceInfo.url ? sourceInfo.url.replace(/\.git$/, "") : "";
        const version = plugin.version || (sourceInfo.ref && sourceInfo.ref !== "main" ? sourceInfo.ref : "") ||
          (sourceInfo.sha ? `rev ${sourceInfo.sha.slice(0, 7)}` : "");
        return {
          kind: source.kind,
          platform: source.platform,
          sourceId: source.id,
          name: plugin.name,
          title: plugin.displayName || plugin.name,
          summary: shorten(plugin.description || ""),
          category: plugin.category || "",
          releaseType: change.releaseType,
          releasedAt: change.commit.date,
          version,
          pricing: source.pricing,
          sourceUrl: change.commit.url || source.homepage,
          docsUrl: plugin.homepage || repoUrl || `${source.homepage}/tree/${source.branch}/${String(plugin.source || "").replace(/^\.\//, "")}`,
          install: source.install(plugin.name)
        };
      });
  }

  // Skills and Codex plugins are folders. A commit's patch says which folders
  // it touched and whether it created the folder's manifest (a new release).
  async function collectTree(source) {
    const commits = (await fetchCommits(source)).slice(0, maxCommits);
    const patches = await Promise.all(
      commits.map(async (commit) => {
        try {
          return parsePatchFiles(await fetchText(`https://github.com/${source.repo}/commit/${commit.sha}.patch`));
        } catch {
          return [];
        }
      })
    );

    const touched = new Map();
    commits.forEach((commit, index) => {
      for (const file of patches[index]) {
        const match = file.path.match(source.itemPattern);
        if (!match) continue;
        const [, dir, name] = match;
        const entry = touched.get(dir) || { dir, name, commit, added: false };
        if (file.added && file.path === `${dir}/${source.marker}`) entry.added = true;
        touched.set(dir, entry);
      }
    });

    let bundles = null;
    if (source.bundlesPath) {
      try {
        const manifest = JSON.parse(await fetchText(rawUrl(source, source.branch, source.bundlesPath)));
        bundles = new Map();
        for (const plugin of manifest.plugins || []) {
          for (const skillPath of plugin.skills || []) bundles.set(skillPath.replace(/^\.\//, ""), plugin.name);
        }
      } catch {
        bundles = null;
      }
    }

    const candidates = Array.from(touched.values()).slice(0, maxItemsPerSource);
    const items = await Promise.all(
      candidates.map(async (entry) => {
        let text;
        try {
          text = await fetchText(rawUrl(source, source.branch, `${entry.dir}/${source.marker}`));
        } catch (error) {
          // A missing manifest means the item was removed; drop it.
          if (error.status === 404) return null;
          text = "";
        }
        const meta = source.marker.endsWith(".json") ? safeJson(text) : parseFrontmatter(text);
        const iface = meta.interface || {};
        const name = meta.name || entry.name;
        return {
          kind: source.kind,
          platform: source.platform,
          sourceId: source.id,
          name,
          title: iface.displayName || meta.title || name,
          summary: shorten(iface.shortDescription || meta.description || entry.commit.title || ""),
          category: iface.category || meta.category || categoryFromDir(entry.dir),
          releaseType: entry.added ? "new" : "update",
          releasedAt: entry.commit.date,
          version: meta.version || (meta.metadata && meta.metadata.version) || `rev ${entry.commit.sha.slice(0, 7)}`,
          pricing: source.pricing,
          sourceUrl: entry.commit.url || source.homepage,
          docsUrl: `https://github.com/${source.repo}/tree/${source.branch}/${entry.dir}`,
          install: source.install(name, bundles?.get(entry.dir), entry.dir)
        };
      })
    );
    return items.filter(Boolean);
  }

  async function collectClawHub(source) {
    const payload = await fetchJson(source.apiUrl);
    const rows = Array.isArray(payload.items) ? payload.items : [];
    return rows
      .filter((row) => row && row.slug)
      .map((row) => {
        const createdAt = toTimestamp(row.createdAt);
        const updatedAt = toTimestamp(row.updatedAt) || toTimestamp(row.latestVersion?.createdAt) || createdAt;
        const owner = row.ownerHandle || row.owner?.handle || "";
        const topics = [].concat(row.categories || [], row.topics || [], row.tags || []).filter((tag) => typeof tag === "string");
        return {
          kind: source.kind,
          platform: source.platform,
          sourceId: source.id,
          name: owner ? `${owner}/${row.slug}` : row.slug,
          title: row.displayName || row.slug,
          summary: shorten(row.summary || row.latestVersion?.changelog || ""),
          category: topics[0] || "",
          releaseType: createdAt && updatedAt && updatedAt - createdAt > DAY_MS ? "update" : "new",
          releasedAt: toIso(updatedAt),
          version: row.latestVersion?.version || "",
          pricing: source.pricing,
          sourceUrl: owner ? `https://clawhub.ai/${owner}/skills/${row.slug}` : source.homepage,
          docsUrl: owner ? `https://clawhub.ai/${owner}/skills/${row.slug}` : source.homepage,
          install: owner ? `clawhub install @${owner}/${row.slug}` : `clawhub install ${row.slug}`
        };
      })
      .filter((item) => item.releasedAt);
  }

  async function collectMcpRegistry(source) {
    const since = new Date(now() - 3 * DAY_MS).toISOString();
    const payload = await fetchJson(
      `${source.apiBase}/servers?version=latest&limit=100&updated_since=${encodeURIComponent(since)}`
    );
    const latest = new Map();
    for (const row of payload.servers || []) {
      const server = row.server || {};
      const official = row._meta?.["io.modelcontextprotocol.registry/official"] || {};
      if (!server.name || (official.status && official.status !== "active")) continue;
      const releasedAt = toIso(official.publishedAt || official.updatedAt);
      if (!releasedAt) continue;
      const known = latest.get(server.name);
      if (!known || Date.parse(releasedAt) > Date.parse(known.releasedAt)) latest.set(server.name, { server, releasedAt });
    }

    const newest = sortReleases(Array.from(latest.values()).map((entry) => ({ ...entry }))).slice(0, maxItemsPerSource);
    return Promise.all(
      newest.map(async ({ server, releasedAt }) => {
        let releaseType = "update";
        try {
          const versions = await fetchJson(`${source.apiBase}/servers/${encodeURIComponent(server.name)}/versions`);
          if (Array.isArray(versions.servers) && versions.servers.length === 1) releaseType = "new";
        } catch { /* Unknown history reads as an update rather than a claim of novelty. */ }
        return {
          kind: source.kind,
          platform: source.platform,
          sourceId: source.id,
          name: server.name,
          title: server.title || server.name,
          summary: shorten(server.description || ""),
          category: "MCP server",
          releaseType,
          releasedAt,
          version: server.version || "",
          pricing: source.pricing,
          sourceUrl: `${source.apiBase}/servers/${encodeURIComponent(server.name)}/versions`,
          docsUrl: server.websiteUrl || server.repository?.url || source.homepage,
          install: mcpInstall(server)
        };
      })
    );
  }

  const COLLECTORS = {
    "github-manifest": collectManifest,
    "github-tree": collectTree,
    clawhub: collectClawHub,
    "mcp-registry": collectMcpRegistry
  };

  async function buildPayload() {
    const generatedAt = new Date(now()).toISOString();
    const results = await Promise.all(
      sources.map(async (source) => {
        const meta = {
          id: source.id, platform: source.platform, kind: source.kind, name: source.name,
          homepage: source.homepage, note: source.note || null
        };
        if (source.strategy === "link-only") return { ...meta, status: "link-only", items: [] };
        try {
          const items = dedupeReleases(await COLLECTORS[source.strategy](source)).slice(0, maxItemsPerSource);
          if (!items.length) throw new Error("No recent releases returned by this source.");
          lastGood.set(source.id, { items, at: generatedAt });
          return { ...meta, status: "ok", lastSuccessAt: generatedAt, items };
        } catch (error) {
          // Keep the last good items so a bad day does not empty the feed.
          const previous = lastGood.get(source.id);
          return {
            ...meta,
            status: "error",
            error: error instanceof Error ? error.message : "Unknown source error.",
            lastSuccessAt: previous?.at || null,
            items: previous?.items || []
          };
        }
      })
    );

    const anyOk = results.some((source) => source.status === "ok");
    const items = dedupeReleases(results.flatMap((source) => source.items));
    return {
      generatedAt,
      lastSuccessfulRefresh: anyOk ? generatedAt : cache.payload?.lastSuccessfulRefresh || null,
      sources: results.map(({ items: sourceItems, ...source }) => ({ ...source, itemCount: sourceItems.length })),
      items
    };
  }

  async function getPayload(forceRefresh = false) {
    const fresh = cache.payload && cache.expiresAt > now();
    // A forced refresh within a few minutes of the last one reuses it, so a
    // repeated click cannot fan out dozens of requests to every source.
    const recentlyBuilt = cache.payload && now() - cache.builtAt < minForceIntervalMs;
    if (fresh && (!forceRefresh || recentlyBuilt)) return cache.payload;
    if (cache.pending) return cache.pending;
    cache.pending = buildPayload()
      .then((payload) => {
        cache.payload = payload;
        cache.builtAt = now();
        cache.expiresAt = now() + ttlMs;
        return payload;
      })
      .finally(() => {
        cache.pending = null;
      });
    return cache.pending;
  }

  // Refreshes once a day on its own, so the feed is current before anyone asks.
  function startDailyRefresh({ initialDelayMs = 60 * 1000 } = {}) {
    const run = () => getPayload(true).catch((error) => console.error(`Skills & plugins refresh failed: ${error.message}`));
    setTimeout(run, initialDelayMs).unref();
    return setInterval(run, ttlMs).unref();
  }

  return { getPayload, startDailyRefresh };
}

function safeJson(text) {
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function categoryFromDir(dir) {
  const group = dir.match(/\/\.(curated|system|experimental)\//);
  return group ? group[1][0].toUpperCase() + group[1].slice(1) : "";
}

function mcpInstall(server) {
  const pkg = (server.packages || [])[0];
  if (pkg?.identifier) {
    const version = pkg.version ? `@${pkg.version}` : "";
    if (pkg.registryType === "npm") return `npx -y ${pkg.identifier}${version}`;
    if (pkg.registryType === "pypi") return `uvx ${pkg.identifier}${pkg.version ? `==${pkg.version}` : ""}`;
    if (pkg.registryType === "oci") return `docker run -i --rm ${pkg.identifier}`;
    return `${pkg.registryType || "package"}: ${pkg.identifier}${version}`;
  }
  const remote = (server.remotes || [])[0];
  if (remote?.url) return `Remote MCP (${remote.type || "http"}): ${remote.url}`;
  return "See the server's documentation.";
}

module.exports = { createWatchlist, createReleaseFeed, RELEASE_SOURCES, parsePatchFiles, parseFrontmatter };
