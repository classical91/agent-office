// Latest Skills & Plugins on Platform Watch.
// Reads /api/skills-plugins (built by createReleaseFeed in intel-radar-watch.js)
// and filters it in the browser: by name, platform, category and release type.

const ENDPOINT = "/api/skills-plugins";
const PAGE_SIZE = 12;

const els = {
  status: document.querySelector("#release-status-pill"),
  lastRefresh: document.querySelector("#release-last-refresh"),
  search: document.querySelector("#release-search"),
  platform: document.querySelector("#release-platform"),
  category: document.querySelector("#release-category"),
  type: document.querySelector("#release-type"),
  skills: document.querySelector("#release-skills"),
  plugins: document.querySelector("#release-plugins"),
  skillsCount: document.querySelector("#release-skills-count"),
  pluginsCount: document.querySelector("#release-plugins-count"),
  sources: document.querySelector("#release-sources"),
  refresh: document.querySelector("#refresh-watch-button")
};

let items = [];
const expanded = { skill: false, plugin: false };

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// Only http(s) links from the feed become clickable.
function safeUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

function link(className, text, href) {
  const url = safeUrl(href);
  if (!url) return null;
  const anchor = el("a", className, text);
  anchor.href = url;
  anchor.target = "_blank";
  anchor.rel = "noreferrer";
  return anchor;
}

function formatDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.valueOf())) return "Date unavailable";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", year: "numeric" }).format(date);
}

function formatDateTime(value) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.valueOf())) return "Never";
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(date);
}

function fillSelect(select, values, allLabel) {
  const current = select.value;
  select.replaceChildren(new Option(allLabel, ""));
  for (const value of values) select.append(new Option(value, value));
  select.value = values.includes(current) ? current : "";
}

function uniqueSorted(values) {
  return Array.from(new Set(values.filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

function matches(item) {
  const query = els.search.value.trim().toLowerCase();
  if (query && !`${item.title} ${item.name}`.toLowerCase().includes(query)) return false;
  if (els.platform.value && item.platform !== els.platform.value) return false;
  if (els.category.value && item.category !== els.category.value) return false;
  if (els.type.value && item.releaseType !== els.type.value) return false;
  return true;
}

function renderCard(item) {
  const card = el("article", "release-card");
  card.dataset.kind = item.kind;
  card.dataset.platform = item.platform;

  const head = el("div", "release-card-head");
  const title = link("release-card-title", item.title, item.sourceUrl) || el("strong", "release-card-title", item.title);
  const isNew = item.releaseType === "new";
  head.append(title, el("span", `ao-badge release-badge release-badge--${isNew ? "new" : "update"}`, isNew ? "New" : "Updated"));

  const kindLabel = item.kind === "skill" ? "Skill" : "Plugin";
  const meta = el("p", "release-card-meta", [item.platform, kindLabel, item.category].filter(Boolean).join(" · "));
  card.append(head, meta);

  if (item.summary) card.append(el("p", "release-card-summary", item.summary));

  const facts = el("p", "release-card-facts");
  const time = el("time", null, formatDate(item.releasedAt));
  time.dateTime = item.releasedAt || "";
  facts.append(time, document.createTextNode(` · ${item.version ? (/^rev /.test(item.version) ? item.version : `v${item.version.replace(/^v/i, "")}`) : "Version not listed"} · ${item.pricing || "Pricing not listed"}`));
  card.append(facts);

  const links = el("div", "release-card-links");
  for (const anchor of [link("release-link", "Source", item.sourceUrl), link("release-link", "Documentation", item.docsUrl)]) {
    if (anchor) links.append(anchor);
  }
  if (item.install) {
    const install = el("details", "release-install");
    install.append(el("summary", null, "Installation"), el("code", null, item.install));
    links.append(install);
  }
  card.append(links);
  return card;
}

function renderList(kind, container, counter) {
  const list = items.filter((item) => item.kind === kind && matches(item));
  counter.textContent = String(list.length);
  container.replaceChildren();
  container.setAttribute("aria-busy", "false");

  if (!list.length) {
    container.append(el("p", "empty-note", items.length ? "Nothing matches these filters." : "No recent releases loaded."));
    return;
  }

  const visible = expanded[kind] ? list : list.slice(0, PAGE_SIZE);
  for (const item of visible) container.append(renderCard(item));

  if (list.length > PAGE_SIZE) {
    const more = el("button", "ao-btn release-more", expanded[kind] ? "Show fewer" : `Show all ${list.length}`);
    more.type = "button";
    more.addEventListener("click", () => {
      expanded[kind] = !expanded[kind];
      renderLists();
    });
    container.append(more);
  }
}

function renderLists() {
  renderList("skill", els.skills, els.skillsCount);
  renderList("plugin", els.plugins, els.pluginsCount);
}

function renderSources(sources) {
  els.sources.replaceChildren();
  for (const source of sources) {
    const row = el("li", "release-source");
    const name = link("release-source-name", `${source.platform} — ${source.name}`, source.homepage) ||
      el("span", "release-source-name", `${source.platform} — ${source.name}`);
    let state;
    if (source.status === "ok") state = `Live · ${source.itemCount} recent`;
    else if (source.status === "link-only") state = "No public feed · link only";
    else state = `Issue · last success ${formatDateTime(source.lastSuccessAt)}`;
    row.append(name, el("span", `ao-badge ao-badge--${source.status === "ok" ? "success" : "warn"}`, state));
    const detail = source.status === "error" ? source.error : source.note;
    if (detail) row.append(el("p", "signal-note", detail));
    els.sources.append(row);
  }
}

function render(payload) {
  items = Array.isArray(payload.items) ? payload.items : [];
  const sources = Array.isArray(payload.sources) ? payload.sources : [];
  const feeds = sources.filter((source) => source.status !== "link-only");
  const live = feeds.filter((source) => source.status === "ok").length;

  els.status.textContent = `${live}/${feeds.length} sources live`;
  els.status.className = `ao-badge ao-badge--${live === feeds.length ? "success" : "warn"}`;
  els.lastRefresh.textContent = formatDateTime(payload.lastSuccessfulRefresh);

  fillSelect(els.platform, uniqueSorted(sources.map((source) => source.platform)), "All platforms");
  fillSelect(els.category, uniqueSorted(items.map((item) => item.category)), "All categories");
  renderSources(sources);
  renderLists();
}

function renderLoading() {
  els.status.textContent = "Loading";
  els.status.className = "ao-badge";
  for (const container of [els.skills, els.plugins]) {
    container.setAttribute("aria-busy", "true");
    container.replaceChildren(el("div", "shimmer-block"), el("div", "shimmer-block"));
  }
}

function renderError(error) {
  items = [];
  els.status.textContent = "Feed unavailable";
  els.status.className = "ao-badge ao-badge--warn";
  els.lastRefresh.textContent = "Unavailable";
  for (const [container, counter] of [[els.skills, els.skillsCount], [els.plugins, els.pluginsCount]]) {
    counter.textContent = "0";
    container.setAttribute("aria-busy", "false");
    container.replaceChildren(el("p", "empty-note", error instanceof Error ? error.message : "The feed could not be loaded."));
  }
}

async function load({ force = false } = {}) {
  renderLoading();
  try {
    const url = force ? `${ENDPOINT}?refresh=1&t=${Date.now()}` : ENDPOINT;
    const response = await fetch(url, { cache: "no-store" });
    if (!response.ok) throw new Error(`Skills & plugins request failed with status ${response.status}.`);
    render(await response.json());
  } catch (error) {
    renderError(error);
  }
}

for (const control of [els.platform, els.category, els.type]) {
  control.addEventListener("change", renderLists);
}
els.search.addEventListener("input", renderLists);
els.refresh?.addEventListener("click", () => load({ force: true }));

load();
