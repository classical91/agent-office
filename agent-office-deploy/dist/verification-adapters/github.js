'use strict';

// Reads GitHub's own record of a reported change: the pull request, its
// commits, and the checks on its head commit. Read-only by construction
// (see http.js); use a fine-grained token with read access to pull requests,
// checks, commit statuses and contents, and nothing else.

const { getJson, SourceError } = require('./http.js');

const DEFAULT_API = 'https://api.github.com';

function configFrom(env) {
  const base = String(env.GITHUB_API_URL || DEFAULT_API).replace(/\/+$/, '');
  const token = String(env.GITHUB_VERIFY_TOKEN || '').trim();
  let host = '';
  try { host = new URL(base).host; } catch {}
  return { base, token, host };
}

function createGithubAdapter({ env = process.env, deployed = true, fetchImpl = fetch } = {}) {
  const config = configFrom(env);
  const read = path => getJson(`${config.base}${path}`, {
    headers: {
      Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28',
      Authorization: `Bearer ${config.token}`, 'User-Agent': 'agent-office-verifier',
    },
    allowedHosts: [config.host], deployed, fetchImpl,
  });

  return {
    name: 'github',
    configured: () => Boolean(config.token && config.host),
    // Never throws for an expected condition: returns what was seen, or why
    // nothing could be seen.
    async observe(receipt) {
      if (!config.token) return { outcome: 'not_configured', reason: 'GitHub read token (GITHUB_VERIFY_TOKEN) is not configured.' };
      const repo = receipt.repository;
      const number = receipt.reported_evidence.pull_request;
      try {
        const pull = await read(`/repos/${repo}/pulls/${number}`);
        if (pull.status === 404) {
          return { outcome: 'unavailable', transient: false, reason: `Pull request #${number} is not visible in ${repo} with the configured read token.` };
        }
        const p = pull.data || {};
        if (typeof p.number !== 'number' || !p.head || typeof p.head.sha !== 'string' || !p.base || !p.base.repo) {
          throw new SourceError('GitHub returned an unexpected pull request shape.');
        }
        const observation = {
          pull: {
            number: p.number, state: String(p.state || ''), merged: p.merged === true, merged_at: p.merged_at || null,
            head_sha: p.head.sha.toLowerCase(), head_ref: String(p.head.ref || ''), base_ref: String(p.base.ref || ''),
            base_repository: String(p.base.repo.full_name || ''), html_url: String(p.html_url || ''),
            merge_commit_sha: p.merged ? String(p.merge_commit_sha || '') : '',
          },
          commits: null, check_runs: [], statuses: [],
        };
        if (receipt.reported_evidence.commit_sha) {
          const commits = await read(`/repos/${repo}/pulls/${number}/commits?per_page=100`);
          observation.commits = Array.isArray(commits.data) ? commits.data.map(item => String(item && item.sha || '').toLowerCase()).filter(Boolean) : [];
        }
        const sha = observation.pull.head_sha;
        const runs = await read(`/repos/${repo}/commits/${sha}/check-runs?per_page=100`);
        const list = runs.data && Array.isArray(runs.data.check_runs) ? runs.data.check_runs : [];
        observation.check_runs = list.map(run => ({
          id: Number(run.id) || 0, name: String(run.name || ''), status: String(run.status || ''),
          conclusion: run.conclusion == null ? null : String(run.conclusion), html_url: String(run.html_url || ''),
        }));
        if ((receipt.requirements.required_checks || []).length) {
          const status = await read(`/repos/${repo}/commits/${sha}/status`);
          const statuses = status.data && Array.isArray(status.data.statuses) ? status.data.statuses : [];
          observation.statuses = statuses.map(item => ({ context: String(item.context || ''), state: String(item.state || ''), target_url: String(item.target_url || '') }));
        }
        return { outcome: 'observed', data: observation };
      } catch (error) {
        if (error instanceof SourceError) return { outcome: 'unavailable', transient: error.transient, reason: `GitHub: ${error.message}` };
        throw error;
      }
    },
  };
}

module.exports = { createGithubAdapter };
