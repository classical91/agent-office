'use strict';

// Only fixed public directories. Each list has an independent cache and retry window.
const feeds = {
  github: () => {
    const date = new Date(Date.now()-30*86400000).toISOString().slice(0,10);
    return 'https://api.github.com/search/repositories?q=' + encodeURIComponent('created:>='+date+' archived:false fork:false') + '&sort=stars&order=desc&per_page=12';
  },
  models: () => 'https://huggingface.co/api/models?sort=downloads&direction=-1&limit=12',
  spaces: () => 'https://huggingface.co/api/spaces?sort=likes&direction=-1&limit=12'
};

function normalize(kind, data) {
  const github = kind === 'github';
  const entries = github ? data.items : data;
  const base = github ? 'https://github.com/' : 'https://huggingface.co/' + (kind === 'spaces' ? 'spaces/' : '');
  const items = [];
  for (const row of entries) {
    const name = github ? row.full_name : row.id;
    if (typeof name !== 'string' || !/^[\w-][\w.-]*(?:\/[\w-][\w.-]*)?$/.test(name)) continue;
    const score = row[github ? 'stargazers_count' : kind === 'spaces' ? 'likes' : 'downloads'];
    if (!Number.isSafeInteger(score) || score < 0) continue;
    const info = github ? row.description || row.language : row.pipeline_tag || row.cardData?.short_description || row.sdk || row.library_name;
    items.push({name, score, url:base+name, info: String(info || '').slice(0,220)});
    if (items.length === 12) break;
  }
  if (!items.length) throw new Error('Empty directory');
  return items;
}

function createRankings(request = fetch) {
  const cache = new Map();
  return async function rankings(kind) {
    if (!Object.hasOwn(feeds,kind)) return null;
    const old = cache.get(kind);
    if (old?.pending) return old.pending;
    if (old?.expires > Date.now()) return old.result;
    const entry = {};
    cache.set(kind,entry);
    entry.pending = Promise.resolve().then(async () => {
      try {
        const res = await request(feeds[kind](), {
          signal:AbortSignal.timeout(8500), redirect:'error',
          headers:{'User-Agent':'AgentOffice-TopPicks/1.0',Accept:'application/json'}
        });
        if (!res.ok) throw new Error('Upstream unavailable');
        const items = normalize(kind,await res.json());
        entry.result = {items, updated:new Date().toISOString(), stale:false};
        entry.expires = Date.now()+3600000;
      } catch {
        entry.result = old?.result?.items.length ? {...old.result, stale:true} : {items:[], stale:true};
        entry.expires = Date.now()+120000;
      } finally { entry.pending = null; }
      return entry.result;
    });
    return entry.pending;
  };
}

module.exports = {createRankings};
