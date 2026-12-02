'use strict';

// The repositories, workflows and evidence that workflow verification knows
// about. Server-side only.
//
// This is an allowlist, not a discovery mechanism: a receipt naming a
// repository or workflow that is not listed here is refused at intake, so a
// report cannot point verification at an arbitrary repository or host.
// Adding a repository is one entry in REPOSITORIES; adding a kind of evidence
// is one entry in WORKFLOWS plus, if it is checkable, an adapter in
// verification-adapters/.
//
// A workflow with `adapter: null` is known but cannot yet be checked
// independently. Receipts for it are kept and shown as unverified, never as
// verified on the agent's word.

const WORKFLOWS = {
  'github-pull-request': {
    label: 'Pull request',
    adapter: 'github',
    requires: { pull_request: true, checks: true, merged: false },
    evidence: ['pull_request'],
    description: 'A pull request exists in the registered repository, contains the reported commit, and the CI checks on its head commit passed. Merge is not required.',
  },
  'github-merge': {
    label: 'Merged change',
    adapter: 'github',
    requires: { pull_request: true, checks: true, merged: true },
    evidence: ['pull_request'],
    description: 'As a pull request, and it was merged.',
  },
  'farmbot-news-batch': {
    label: 'News batch',
    adapter: 'farmbot',
    requires: {},
    evidence: ['batch_id|client_batch_id', 'revision', 'payload_hash'],
    description: 'FarmBot read-back returns the reported batch, revision and payload hash, and the payload re-hashes to that hash.',
  },
  'goal-report': {
    label: 'Goal report',
    adapter: null,
    requires: {},
    evidence: [],
    description: 'A Mission Control goal Penny reported complete without structured evidence. Kept for the record; never verified on the report alone.',
  },
  // Known, not yet checkable. Listed so receipts for them are accepted and
  // shown as unverified rather than refused.
  deployment: { label: 'Deployment', adapter: null, requires: {}, evidence: ['deployment_id', 'commit_sha'], planned: true,
    description: 'Planned: an authorized deployment record at the reported revision and a smoke test.' },
  'paper-trade': { label: 'Paper trade', adapter: null, requires: {}, evidence: ['trade_id'], planned: true,
    description: 'Planned: an authoritative TraderClaw journal entry matching the trade ID.' },
  'newsroom-refresh': { label: 'Newsroom refresh', adapter: null, requires: {}, evidence: ['batch_id'], planned: true,
    description: 'Planned: a stored Market Dashboard newsroom batch with sources and creation time.' },
  'video-render': { label: 'Video rendering', adapter: null, requires: {}, evidence: ['artifact_id'], planned: true,
    description: 'Planned: a render artifact and its validation result.' },
  'youtube-publish': { label: 'YouTube publishing', adapter: null, requires: {}, evidence: ['video_id'], planned: true,
    description: 'Planned: the video ID with the expected visibility.' },
};

const GITHUB = ['github-pull-request', 'github-merge'];

const REPOSITORIES = [
  {
    id: 'agent-office', repository: 'classical91/agent-office', label: 'Agent Office',
    agents: ['oss', 'claude-code', 'codex'], workflows: [...GITHUB, 'deployment'],
    // The job name in .github/workflows/ci.yml.
    required_checks: ['test'], depends_on: ['farm-bot'],
  },
  {
    id: 'farm-bot', repository: 'classical91/farm-bot', label: 'FarmBot',
    agents: ['commentfarm', 'claude-code', 'codex'], workflows: ['farmbot-news-batch', ...GITHUB, 'deployment'],
    required_checks: ['Frontend (lint, typecheck, test, build)', 'FarmBot API (typecheck, build, checks)'], depends_on: [],
    service: { adapter: 'farmbot', url_env: 'FARMBOT_NEWS_API_URL', token_env: 'FARMBOT_NEWS_READER_TOKEN' },
  },
  {
    id: 'market-dashboard', repository: 'classical91/market-dashboard', label: 'Market Dashboard',
    agents: ['newsreporter', 'claude-code', 'codex'], workflows: [...GITHUB, 'newsroom-refresh', 'deployment'],
    required_checks: [], depends_on: ['farm-bot', 'agent-office'],
  },
  {
    id: 'traderclaw', repository: 'classical91/traderclaw', label: 'TraderClaw',
    agents: ['traderclaw', 'claude-code', 'codex'], workflows: [...GITHUB, 'paper-trade'],
    required_checks: [], depends_on: ['agent-office'],
  },
  {
    id: 'youtube-claw', repository: 'classical91/youtube-claw', label: 'YouTube Claw',
    agents: ['youtubeclaw', 'claude-code', 'codex'], workflows: [...GITHUB, 'video-render', 'youtube-publish'],
    required_checks: [], depends_on: [],
  },
  {
    id: 'main-hub', repository: 'classical91/main-hub', label: 'Main Hub',
    agents: ['claude-code', 'codex'], workflows: [...GITHUB, 'deployment'],
    required_checks: [], depends_on: ['agent-office'],
  },
];

function findRepository(name) {
  const key = String(name || '').trim().toLowerCase();
  return REPOSITORIES.find(entry => entry.repository.toLowerCase() === key || entry.id === key) || null;
}

function findWorkflow(id) {
  return Object.prototype.hasOwnProperty.call(WORKFLOWS, id) ? { id, ...WORKFLOWS[id] } : null;
}

// What the browser may see: no environment variable names or hosts.
function publicRegistry() {
  return {
    repositories: REPOSITORIES.map(entry => ({
      id: entry.id, repository: entry.repository, label: entry.label, agents: entry.agents,
      workflows: entry.workflows, depends_on: entry.depends_on, required_checks: entry.required_checks,
    })),
    workflows: Object.entries(WORKFLOWS).map(([id, workflow]) => ({
      id, label: workflow.label, checkable: Boolean(workflow.adapter), planned: Boolean(workflow.planned),
      evidence: workflow.evidence, description: workflow.description,
    })),
  };
}

module.exports = { WORKFLOWS, REPOSITORIES, findRepository, findWorkflow, publicRegistry };
