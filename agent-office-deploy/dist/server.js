const http = require('http');
const { handleNewsBatchIntegration, isNewsGoal, specFor: newsSpecFor } = require('./news-batch-integration.js');
const executionReceipts = require('./execution-receipts.js');
const { createVerificationService, handleVerificationApi } = require('./workflow-reconciliation.js');
const { handleAuditsSummaryIntegration } = require('./audits-summary.js');
const https = require('https');
const fs = require('fs/promises');
const path = require('path');
const crypto = require('crypto');
const net = require('net');
const zlib = require('zlib');
const agentMeta = require('./calendar-agent-meta.js');
const scheduling = require('./calendar-scheduling.js');
const googleSync = require('./calendar-google-sync.js');
const reminderTime = require('./reminder-time.js');
const countdowns = require('./countdowns.js');
const calendarCountdowns = require('./calendar-countdowns.js');
const calendarWellness = require('./calendar-wellness.js');
const wellnessSync = require('./calendar-wellness-sync.js');
const resetTimers = require('./reset-timers.js');
const monthBill = require('./month-bill.js');
const planning = require('./planning.js');
const planningWeek = require('./planning-week.js');
const workSchedule = require('./work-schedule.js');
const workScheduleReader = require('./work-schedule-reader.js');
const sharebotNewsroom = require('./sharebot-newsroom.js');
const happyHour = require('./happy-hour.js');
const workflowDashboard = require('./workflow-dashboard.js');
const { isServableStaticPath } = require('./static-files.js');
const topPicks = require('./top-picks-feed.js').createRankings();
const intelRadarWatch = require('./intel-radar-watch.js').createWatchlist();
const releaseFeed = require('./intel-radar-watch.js').createReleaseFeed();

process.env.TZ = process.env.APP_TIMEZONE || 'America/Vancouver';

const PORT = process.env.PORT || 3000;
// Where the file-storage fallback (no DATABASE_URL) keeps its data. dist/ is the
// web root, so these files used to sit beside the pages they must never be
// served with; static-files.js refuses them now, and they live one level up,
// outside the web root, unless DATA_DIR says otherwise. A *_FILE variable still
// names one file directly, resolved against dist/ as it always was.
const DATA_DIR = path.resolve(__dirname, process.env.DATA_DIR || '../data');
const LEGACY_DATA_FILES = [];
function dataFile(envName, fileName) {
  if (process.env[envName]) return path.resolve(__dirname, process.env[envName]);
  const file = path.join(DATA_DIR, fileName);
  LEGACY_DATA_FILES.push({ from: path.join(__dirname, fileName), to: file });
  return file;
}
const DROPS_FILE = dataFile('DROPS_FILE', 'drops.json');
const MEMORIES_FILE = dataFile('MEMORIES_FILE', 'memories.json');
const PROJECTS_FILE = dataFile('PROJECTS_FILE', 'projects.json');
const AGENTS_FILE = dataFile('AGENTS_FILE', 'agents.json');
const CALENDAR_EVENTS_FILE = dataFile('CALENDAR_EVENTS_FILE', 'calendar-events.json');
const CALENDAR_DISABLED_RECURRING_FILE = dataFile('CALENDAR_DISABLED_RECURRING_FILE', 'calendar-disabled-recurring.json');
const CALENDAR_RECURRING_OVERRIDES_FILE = dataFile('CALENDAR_RECURRING_OVERRIDES_FILE', 'calendar-recurring-overrides.json');
const APP_SETTINGS_FILE = dataFile('APP_SETTINGS_FILE', '.app-settings.json');
const STREAKS_FILE = dataFile('STREAKS_FILE', 'streaks.json');
const STREAK_DAYS_FILE = dataFile('STREAK_DAYS_FILE', 'streak-days.json');
const COUNTDOWNS_FILE = dataFile('COUNTDOWNS_FILE', 'countdowns.json');
const VISITS_FILE = dataFile('VISITS_FILE', 'visits.json');
const EXECUTION_RECEIPTS_FILE = dataFile('EXECUTION_RECEIPTS_FILE', 'execution-receipts.json');
moveLegacyDataFiles();

// Data written by a build from before DATA_DIR existed is still in dist/. Move
// it, once, so an upgrade keeps its drops and settings instead of starting
// empty. A file already at the new path wins: it is the newer of the two.
function moveLegacyDataFiles() {
  const fsSync = require('fs');
  // DATA_DIR need not exist yet on a fresh checkout. Created here, once, rather
  // than on every write, so a *_FILE pointed at a missing directory still fails
  // loudly instead of quietly making one.
  if (LEGACY_DATA_FILES.length) {
    try {
      fsSync.mkdirSync(DATA_DIR, { recursive: true });
    } catch (error) {
      console.error(`Could not create the data directory ${DATA_DIR}: ${error.message}`);
    }
  }
  for (const { from, to } of LEGACY_DATA_FILES) {
    if (from === to || !fsSync.existsSync(from) || fsSync.existsSync(to)) continue;
    try {
      fsSync.renameSync(from, to);
      console.log(`Moved ${path.basename(from)} out of the web root to ${to}`);
    } catch (error) {
      console.error(`Could not move ${from} to ${to}: ${error.message}`);
    }
  }
}
const MAX_BODY_BYTES = 50 * 1024;
// What the OpenClaw relay and the journal sync send is a whole inventory in one
// body: a cron list, every agent's memories, a 40,000-character goal result.
// Those routes check their token before reading, so they get more room.
const MAX_MACHINE_BODY_BYTES = 1024 * 1024;
// A photographed rota is the one body that is not a few fields of JSON. Base64
// carries about a third more than the bytes it encodes, so this is the 5MB the
// reader accepts plus that overhead and the envelope around it.
const MAX_PHOTO_BODY_BYTES = 8 * 1024 * 1024;
const JOURNAL_TOKEN = String(process.env.JOURNAL_TOKEN || '').trim();
const JOURNAL_TOKEN_MIN_LENGTH = 24;
const TRADERCLAW_JOURNAL_KEY = 'traderclaw-journal-v1';
const DAY_MS = 24 * 60 * 60 * 1000;
const SESSION_COOKIE = 'agent_office_session';
// The session cookie is HttpOnly, so a page cannot tell whether it is logged in
// without asking the server - and while it asked, every load painted the login
// panel and then took it back. This second cookie is the answer to that: it
// carries no token, only the fact that a session exists, and it is deliberately
// readable so the gate can be painted right on the first try. It is always set
// and cleared alongside the real one, so it can never outlive it by itself.
const SESSION_HINT_COOKIE = 'agent_office_signed_in';
// The hint has three answers, matching the three the server can give: a session
// exists, no session exists, and this instance has no gate at all. That last one
// is an undeployed machine running without a passphrase, where painting a login
// the page can never satisfy is just a flash of the wrong screen.
const SESSION_HINT_SIGNED_IN = '1';
const SESSION_HINT_NO_GATE = 'open';
const SESSION_TTL_MS = 1000 * 60 * 60 * 12;
const ALLOWED_PRIORITIES = new Set(['normal', 'high', 'urgent']);
const ALLOWED_STATUSES = new Set(['inbox', 'idea', 'researching', 'coding', 'reviewing', 'ready_to_deploy', 'done', 'archived']);
const LEGACY_STATUS_MAP = new Map([
  ['ready', 'ready_to_deploy'],
  ['building', 'coding'],
]);
const ALLOWED_AGENT_STATUSES = new Set(['idle', 'running', 'blocked', 'failed', 'needs_input', 'offline']);
// `reference` is a goal moved out of Penny's queue into Mission Control's
// inventory archive: kept, readable and restorable, never claimable.
const ORCHESTRATION_STATES = new Set(['queued', 'running', 'needs_approval', 'completed', 'failed', 'reference']);
const ALLOWED_APP_SETTING_KEYS = new Set(['ao-gateway-local', 'ao-gateway-lan']);
const DEFAULT_AGENTS = [
  { id: 'codex', name: 'Codex', role: 'Coding Agent', model: 'GPT-5', status: 'idle', source: 'Codex', notes: 'Repo work, reviews, implementation, and local verification.' },
  { id: 'claude-code', name: 'Claude Code', role: 'Coding Agent', model: 'Claude Sonnet', status: 'idle', source: 'CLI', notes: 'Parallel coding and refactor support.' },
  { id: 'openclaw', name: 'OpenClaw', role: 'Agent Harness', model: 'Mixed', status: 'idle', source: 'OpenClaw', notes: 'Routes low-cost and specialized agent runs.' },
  { id: 'reaper', name: 'Reaper', role: 'Farm Bot', model: 'GPT-4o-mini', status: 'idle', source: 'OpenClaw', notes: 'Legacy CommentFarm discover, posting, and engagement cycles.' },
  { id: 'traderclaw', name: 'TraderClaw', role: 'Trading Bot', model: 'Claude Sonnet', status: 'running', source: 'Railway', notes: 'BTC, market dashboard, and trading analysis.' },
  { id: 'webclaw', name: 'WebClaw', role: 'Web Developer', model: 'GPT-5.4', status: 'idle', source: 'Railway', notes: 'Demo sites, client landing pages, and pitch assets.' },
  { id: 'studioclaw', name: 'Studio Director', role: 'Studio Routing Lead', model: 'GPT-5.5', status: 'idle', source: 'OpenClaw', notes: 'Routes and reviews studio work under Penny, using YouTube Claw, CommentFarm, Nightwave Audio, ShareBot67, and WebClaw; public output stays approval-gated.' },
  { id: 'nightwaveaudio', name: 'Nightwave Audio', role: 'Audio Specialist', model: 'GPT-5.5', status: 'idle', source: 'OpenClaw', notes: 'Nightwave music-maker app, prompts, track concepts, sound-bed workflow, sonic direction, and audio job reporting.' },
  { id: 'youtubeclaw', name: 'YouTube Claw', role: 'YouTube Packaging Specialist', model: 'GPT-5.5', status: 'idle', source: 'OpenClaw', notes: 'Turns video ideas and assets into titles, thumbnail direction, descriptions, tags, chapters, scripts, and publishing prep.' },
  { id: 'commentfarm', name: 'CommentFarm', role: 'Engagement Specialist', model: 'GPT-5.5', status: 'idle', source: 'OpenClaw', notes: 'Drafts concise, platform-aware comments, replies, hooks, and review queues for studio workflows.' },
  { id: 'newsreporter', name: 'ShareBot67', role: 'News and Trend Specialist', model: 'GPT-5.5', status: 'idle', source: 'OpenClaw', notes: 'Telegram-named news specialist for market/news topics, sourced briefs, trend picks, content angles, and reporter-page workflow improvements.' },
  { id: 'routercoder', name: 'RouterCoder', role: 'OpenRouter Coding Specialist', model: 'OpenRouter Code Models', status: 'idle', source: 'OpenClaw', notes: 'Second coding lane for scoped implementation, debugging, tests, repo inspection, and small refactors with explicit model fallbacks and Penny review.' },
  { id: 'researcher', name: 'Researcher', role: 'Research Agent', model: 'GPT-5', status: 'idle', source: 'Manual', notes: 'Briefs, scans, and source gathering.' },
  { id: 'guardian', name: 'Guardian', role: 'Security Agent', model: 'Claude Sonnet', status: 'idle', source: 'Manual', notes: 'Security checklist, deployment risk, and auth review.' },
  { id: 'farmbot', name: 'FarmBot', role: 'Outreach Agent', model: 'Qwen', status: 'idle', source: 'OpenClaw', notes: 'Scheduled farm sessions and engagement automation.' },
  { id: 'rankforge', name: 'RankForge', role: 'SEO Agent', model: 'Claude Sonnet', status: 'idle', source: 'Railway', notes: 'SEO scans, local search, and content positioning.' },
  { id: 'world-monitor', name: 'World Monitor', role: 'Monitoring Agent', model: 'GPT-5', status: 'idle', source: 'Railway', notes: 'World events and geopolitical watch loops.' },
];
const ALLOWED_ORIGIN = process.env.APP_ORIGIN || process.env.PUBLIC_APP_URL || '';
const PASSPHRASE_HASH = resolvePassphraseHash();
// Workouts and meals for the Calendar are read from their own apps; the reader
// keeps each answer for a minute so switching views does not re-ask them.
const wellnessReader = calendarWellness.createWellnessReader();
const IS_DEPLOYED = isDeployedEnvironment();
const SESSION_SECRET = String(process.env.SESSION_SECRET || '').trim();
const SESSION_SECRET_MIN_LENGTH = 32;
// Nothing is hardcoded here any more: the calendar reflects Google only.
const RECURRING_CALENDAR_EVENTS = [];
const KNOWN_RECURRING_SERIES = new Set(RECURRING_CALENDAR_EVENTS.map(item => item.seriesId));

const fileWriteQueues = new Map();
// 'postgres' or 'file': what createStorage ended up with, which is not always
// what DATABASE_URL asked for (a missing pg package or an unreachable database
// falls back to files outside production).
let storageKind = null;
const storageReady = createStorage();

// Workflow verification (WORKFLOW_VERIFICATION=off|shadow; off by default).
// An observer only: see workflow-reconciliation.js.
let verificationService = null;
function verificationFor(storage) {
  if (!verificationService) {
    verificationService = createVerificationService({
      store: storage.receipts, env: process.env, deployed: IS_DEPLOYED, isNewsGoal, newsSpec: newsSpecFor,
    });
  }
  return verificationService;
}

function resolvePassphraseHash() {
  const configuredHash = normalizeHash(process.env.DROPS_PASSPHRASE_HASH || '');
  if (configuredHash) return configuredHash;

  const configuredPassphrase = process.env.DROPS_PASSPHRASE || '';
  return configuredPassphrase ? sha256(configuredPassphrase) : '';
}

// "Is this a real deployment?" cannot rest on NODE_ENV alone: a host that never
// sets it would otherwise be treated as a developer laptop and allowed to serve
// personal data with no passphrase at all. Railway's own deployment markers are
// checked too, so forgetting NODE_ENV locks the app down instead of opening it.
//
// This is deliberately broader than the storage check in createStorage(): over-
// detecting a deployment costs a passphrase prompt, while under-detecting one
// serves the owner's calendar to anybody who asks. Real Railway sets all of
// these together, so the two never disagree in production.
function isDeployedEnvironment() {
  if (process.env.NODE_ENV === 'production') return true;
  return isRailwayEnvironment();
}

function normalizeHash(value) {
  return String(value || '').trim().toLowerCase();
}

function sha256(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest('hex');
}

function safeCompareHash(input, expectedHash) {
  const actual = Buffer.from(sha256(input), 'utf8');
  const expected = Buffer.from(expectedHash, 'utf8');
  return actual.length === expected.length && crypto.timingSafeEqual(actual, expected);
}

function sendJson(res, statusCode, payload, headers = {}) {
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(payload));
}

function serializeCookie(name, value, options = {}) {
  const parts = [`${name}=${value}`];

  if (options.maxAge !== undefined) parts.push(`Max-Age=${options.maxAge}`);
  if (options.path) parts.push(`Path=${options.path}`);
  if (options.httpOnly) parts.push('HttpOnly');
  if (options.sameSite) parts.push(`SameSite=${options.sameSite}`);
  if (options.secure) parts.push('Secure');

  return parts.join('; ');
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  return header.split(';').reduce((cookies, part) => {
    const [rawName, ...rawValue] = part.trim().split('=');
    if (!rawName) return cookies;
    // A malformed escape is somebody else's cookie, or a tampered one: skip it
    // rather than let decodeURIComponent turn every request into a 500.
    try {
      cookies[rawName] = decodeURIComponent(rawValue.join('='));
    } catch { /* ignored */ }
    return cookies;
  }, {});
}

function sessionSigningKey() {
  const material = SESSION_SECRET.length >= SESSION_SECRET_MIN_LENGTH
    ? SESSION_SECRET
    : (!IS_DEPLOYED ? PASSPHRASE_HASH : '');
  if (!material) return null;
  // The passphrase is part of the key, so changing it ends every session that
  // was opened with the old one.
  return crypto.createHash('sha256').update(`agent-office-session:${material}:${PASSPHRASE_HASH}`, 'utf8').digest();
}

function createSessionToken(expiresAt = Date.now() + SESSION_TTL_MS) {
  const key = sessionSigningKey();
  if (!key) {
    const error = new Error(`Session auth is not configured. Set SESSION_SECRET to at least ${SESSION_SECRET_MIN_LENGTH} characters.`);
    error.statusCode = 503;
    throw error;
  }
  const payload = Buffer.from(JSON.stringify({ expiresAt, nonce: crypto.randomBytes(16).toString('hex') }), 'utf8')
    .toString('base64url');
  const signature = crypto.createHmac('sha256', key).update(payload, 'utf8').digest('base64url');
  return `${payload}.${signature}`;
}

function verifySessionToken(token) {
  if (!PASSPHRASE_HASH || typeof token !== 'string') return null;
  const key = sessionSigningKey();
  if (!key) return null;
  const parts = token.split('.');
  if (parts.length !== 2 || !parts[0] || !parts[1]) return null;
  const expected = crypto.createHmac('sha256', key).update(parts[0], 'utf8').digest();
  let actual;
  try {
    actual = Buffer.from(parts[1], 'base64url');
  } catch {
    return null;
  }
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;
  try {
    const session = JSON.parse(Buffer.from(parts[0], 'base64url').toString('utf8'));
    if (!Number.isFinite(session.expiresAt) || session.expiresAt <= Date.now()) return null;
    return session;
  } catch {
    return null;
  }
}

function getSession(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const session = verifySessionToken(token);
  if (!session) return null;
  return { token, session };
}

// The passphrase is the one credential that opens the whole Office - notes,
// memories, projects, agents, the calendar - so an internet-facing login form
// cannot answer an unlimited number of guesses. The phone inbox already works
// this way; this is the same idea with a smaller budget, because there is only
// ever one person typing this one and a wrong passphrase is rare.
//
// The window is not extended by attempts made while already locked out: a
// script that keeps hammering serves out the same five minutes as one that
// stops, instead of holding itself in a lockout it can never leave.
const LOGIN_FAILURE_LIMIT = 5;
const LOGIN_FAILURE_WINDOW_MS = 5 * 60 * 1000;
const loginFailures = new Map();

function loginThrottled(key) {
  const entry = loginFailures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > LOGIN_FAILURE_WINDOW_MS) {
    loginFailures.delete(key);
    return false;
  }
  return entry.count >= LOGIN_FAILURE_LIMIT;
}

// Both failure maps are keyed by address, so finished windows are dropped once
// a map gets big instead of being kept for the life of the process.
const FAILURE_MAP_SWEEP_SIZE = 1000;

function sweepFailures(map, windowMs) {
  if (map.size < FAILURE_MAP_SWEEP_SIZE) return;
  const now = Date.now();
  for (const [key, entry] of map) {
    if (now - entry.first > windowMs) map.delete(key);
  }
}

function recordLoginFailure(key) {
  sweepFailures(loginFailures, LOGIN_FAILURE_WINDOW_MS);
  const entry = loginFailures.get(key);
  if (!entry || Date.now() - entry.first > LOGIN_FAILURE_WINDOW_MS) {
    loginFailures.set(key, { count: 1, first: Date.now() });
    return;
  }
  entry.count += 1;
}

// The session cookie and its readable hint always travel together, in one
// Set-Cookie pair, so the browser is never left believing in a session the
// server has already forgotten.
function setSessionCookies(res, token, maxAge) {
  const shared = {
    maxAge,
    path: '/',
    sameSite: 'Strict',
    secure: IS_DEPLOYED,
  };
  res.setHeader('Set-Cookie', [
    serializeCookie(SESSION_COOKIE, token, { ...shared, httpOnly: true }),
    // No HttpOnly here on purpose: this one exists to be read by the page. It
    // is a flag, not a credential - nothing is authorised by holding it.
    serializeCookie(SESSION_HINT_COOKIE, token ? SESSION_HINT_SIGNED_IN : '', shared),
  ]);
}

function clearSessionCookie(res) {
  setSessionCookies(res, '', 0);
}

// Says "there is no gate here" to the next page load, so a machine running
// without a passphrase does not paint a login panel for the length of a round
// trip before finding out there is nothing to log into. It stands for no
// session and authorises nothing: a configured instance ignores this value and
// clears it, and every route decides for itself either way.
function setOpenGateCookie(res) {
  res.setHeader(
    'Set-Cookie',
    serializeCookie(SESSION_HINT_COOKIE, SESSION_HINT_NO_GATE, {
      maxAge: Math.floor(SESSION_TTL_MS / 1000),
      path: '/',
      sameSite: 'Strict',
      secure: IS_DEPLOYED,
    })
  );
}

function issueSession(res) {
  const token = createSessionToken();
  setSessionCookies(res, token, Math.floor(SESSION_TTL_MS / 1000));
}

// fs.writeFile truncates the file before it writes, so a read that lands in
// between sees an empty or half-written file and JSON.parse throws. Write a
// sibling temp file and rename it over the target instead: rename is atomic on
// one filesystem, so a reader sees the old contents or the new, never neither.
async function writeFileAtomic(filePath, data, options) {
  const tempPath = `${filePath}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  try {
    await fs.writeFile(tempPath, data, options);
    await fs.rename(tempPath, filePath);
  } catch (error) {
    await fs.unlink(tempPath).catch(() => undefined);
    throw error;
  }
}

function queueFileWrite(filePath, task) {
  const previous = fileWriteQueues.get(filePath) || Promise.resolve();
  const operation = previous.catch(() => undefined).then(task);
  const tail = operation.catch(() => undefined);
  fileWriteQueues.set(filePath, tail);
  return operation.finally(() => {
    if (fileWriteQueues.get(filePath) === tail) fileWriteQueues.delete(filePath);
  });
}

async function readJsonBody(req, maxBytes = MAX_BODY_BYTES) {
  const body = await readRawBody(req, maxBytes);
  if (!body) return {};
  try {
    return JSON.parse(body);
  } catch (error) {
    error.statusCode = 400;
    error.message = 'Invalid JSON';
    throw error;
  }
}

async function readRawBody(req, maxBytes = MAX_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    // Joined as bytes and decoded once: a character can straddle two chunks, and
    // decoding each chunk on its own turns it into replacement characters.
    const chunks = [];
    let size = 0;
    let settled = false;

    const fail = (statusCode, message) => {
      if (settled) return;
      settled = true;
      const error = new Error(message);
      error.statusCode = statusCode;
      reject(error);
    };

    req.on('data', chunk => {
      if (settled) return;
      size += chunk.length;
      if (size > maxBytes) {
        fail(413, 'Request body too large');
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks).toString('utf8'));
    });

    req.on('error', error => {
      if (settled) return;
      settled = true;
      reject(error);
    });
  });
}

function normalizeTag(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, '-')
    .slice(0, 40);
}

function normalizeTags(input) {
  const raw = Array.isArray(input)
    ? input
    : typeof input === 'string'
      ? input.split(',')
      : [];
  const tags = [];
  const seen = new Set();
  for (const item of raw) {
    const tag = normalizeTag(item);
    if (!tag || seen.has(tag)) continue;
    seen.add(tag);
    tags.push(tag);
    if (tags.length >= 30) break;
  }
  return tags;
}

function normalizeStatus(value, fallback = 'idea') {
  const raw = String(value || '').trim().toLowerCase();
  const mapped = LEGACY_STATUS_MAP.get(raw) || raw || fallback;
  return ALLOWED_STATUSES.has(mapped) ? mapped : fallback;
}

function normalizeIdPart(value) {
  return String(value || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

function cleanText(value, max = 500) {
  return typeof value === 'string' ? value.trim().slice(0, max) : '';
}

function normalizeHttpUrl(value) {
  const candidate = cleanText(value, 2000);
  if (!candidate) return '';
  try {
    const parsed = new URL(candidate);
    return ['http:', 'https:'].includes(parsed.protocol) ? parsed.toString() : '';
  } catch {
    return '';
  }
}

function deriveDropTitle(input) {
  const title = typeof input.title === 'string' ? input.title.trim() : '';
  if (title) return title.slice(0, 200);
  const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
  if (subject) return subject.slice(0, 200);
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  if (!content) return 'Untitled drop';
  const firstLine = content.split('\n').find(Boolean) || content;
  return firstLine.slice(0, 120);
}

const MAX_DROP_TITLE = 200;

// Two notes called "Telegram Chats with Agents Commands" are two rows you
// cannot tell apart in a list. Every drop that goes in gets a title nothing
// else is using, by counting up: "… (2)", "… (3)".
//
// This is a single-user app, so the read-then-write is not guarded: two drops
// created in the same instant could still collide, and the loser keeps the
// duplicate.
async function uniqueDropTitle(storage, title) {
  const base = String(title || '').trim() || 'Untitled drop';
  const drops = await storage.listDrops();
  const taken = new Set(drops.map(drop => String(drop.title || '').trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;

  for (let n = 2; n <= 500; n += 1) {
    const suffix = ` (${n})`;
    const candidate = base.slice(0, MAX_DROP_TITLE - suffix.length) + suffix;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  // 500 notes of the same name is not a naming problem any more.
  return base.slice(0, MAX_DROP_TITLE - 14) + ` (${Date.now() % 100000})`;
}

function extractDropLinks(content) {
  const text = typeof content === 'string' ? content : '';
  const matches = text.match(/\[\[(.*?)\]\]/g) || [];
  return matches
    .map(match => match.replace(/^\[\[/, '').replace(/\]\]$/, '').trim())
    .filter(Boolean)
    .slice(0, 50);
}

function validateDropInput(input) {
  const subject = typeof input.subject === 'string' ? input.subject.trim() : '';
  const category = typeof input.category === 'string' ? input.category.trim() : subject;
  const project = typeof input.project === 'string' ? input.project.trim() : '';
  const agent = typeof input.agent === 'string' ? input.agent.trim() : '';
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  const priority = typeof input.priority === 'string' ? input.priority.trim().toLowerCase() : '';
  const status = normalizeStatus(input.status, 'idea');
  const title = deriveDropTitle(input);
  const tags = normalizeTags(input.tags);

  if (!content || content.length > 10000) {
    return { ok: false, error: 'Content is required and must be 10,000 characters or fewer.' };
  }

  if (category && category.length > 100) {
    return { ok: false, error: 'Category/subject must be 100 characters or fewer.' };
  }

  if (project.length > 100) {
    return { ok: false, error: 'Project must be 100 characters or fewer.' };
  }

  if (agent.length > 100) {
    return { ok: false, error: 'Agent must be 100 characters or fewer.' };
  }

  if (!title || title.length > 200) {
    return { ok: false, error: 'Title is required and must be 200 characters or fewer.' };
  }

  if (!ALLOWED_PRIORITIES.has(priority)) {
    return { ok: false, error: 'Priority must be one of normal, high, or urgent.' };
  }

  if (!ALLOWED_STATUSES.has(status)) {
    return { ok: false, error: 'Status must be one of inbox, idea, researching, coding, reviewing, ready_to_deploy, done, or archived.' };
  }

  // `remind`/`when` are the phone-friendly aliases; the form and the API both
  // send `remind_at`. All three take "tomorrow 9am" as happily as an ISO time.
  const reminder = reminderTime.parseReminderTime(
    input.remind_at !== undefined ? input.remind_at : input.remind !== undefined ? input.remind : input.when
  );
  if (!reminder.ok) return { ok: false, error: reminder.error };

  return {
    ok: true,
    value: {
      remind_at: reminder.at ? reminder.at.toISOString() : null,
      title,
      subject: category || subject || (project === 'iOS' ? '' : 'General'),
      category: category || subject || (project === 'iOS' ? '' : 'General'),
      project,
      agent,
      tags,
      status,
      links: extractDropLinks(content),
      content,
      priority,
    },
  };
}

function validateMemoryInput(input) {
  const agent = typeof input.agent === 'string' ? input.agent.trim() : '';
  const content = typeof input.content === 'string' ? input.content.trim() : '';

  if (!agent || agent.length > 50) {
    return { ok: false, error: 'Agent is required and must be 50 characters or fewer.' };
  }
  if (!content || content.length > 50000) {
    return { ok: false, error: 'Content is required and must be 50,000 characters or fewer.' };
  }
  return { ok: true, value: { agent, content } };
}

function validateMemoryPatchInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'PATCH body must be a JSON object.' };
  }
  const content = typeof input.content === 'string' ? input.content.trim() : '';
  if (!content || content.length > 50000) {
    return { ok: false, error: 'Content is required and must be 50,000 characters or fewer.' };
  }
  return { ok: true, value: { content } };
}

// ─── Streaks ─────────────────────────────────────────────────────────────────
// A streak is a habit you are keeping; a streak day is one date you kept it.
// Days are stored as plain YYYY-MM-DD keys in the server's timezone, never as
// timestamps: "did I run today" is a question about a calendar day, and a
// timestamp would move the answer across a timezone boundary.

const STREAK_DAY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isDayKey(value) {
  if (typeof value !== 'string' || !STREAK_DAY_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function todayKey() {
  return dateKeyForLocalDate(new Date());
}

function shiftDayKey(dayKey, days) {
  const [year, month, day] = dayKey.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  date.setDate(date.getDate() + days);
  return dateKeyForLocalDate(date);
}

function normalizeStreakType(value) {
  const slug = normalizeIdPart(value).slice(0, 32);
  return slug || 'habit';
}

function normalizeStreakColor(value) {
  const color = cleanText(value, 7).toLowerCase();
  return /^#[0-9a-f]{6}$/.test(color) ? color : '';
}

function validateStreakInput(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Body must be a JSON object.' };
  }

  const value = {};

  if (input.name !== undefined || !partial) {
    const name = cleanText(input.name, 120);
    if (!name) return { ok: false, error: 'A streak needs a name.' };
    value.name = name;
  }
  if (input.type !== undefined || !partial) value.type = normalizeStreakType(input.type);
  if (input.color !== undefined || !partial) value.color = normalizeStreakColor(input.color);
  if (input.notes !== undefined || !partial) value.notes = cleanText(input.notes, 500);
  if (input.archived !== undefined) value.archived = Boolean(input.archived);
  else if (!partial) value.archived = false;

  if (partial && Object.keys(value).length === 0) {
    return { ok: false, error: 'Nothing to update.' };
  }
  return { ok: true, value };
}

/**
 * Turn a streak's marked days into the numbers the page shows.
 *
 * The current run is allowed to end on yesterday as well as today: a day you
 * have not finished yet is not a day you have missed, so a streak only breaks
 * once a full day has gone by unmarked.
 */
function computeStreakStats(dayKeys, today = todayKey()) {
  const marked = new Set(dayKeys);
  const sorted = [...marked].sort();
  const stats = {
    total_days: sorted.length,
    current: 0,
    longest: 0,
    first_day: sorted[0] || '',
    last_day: sorted[sorted.length - 1] || '',
    marked_today: marked.has(today),
  };

  let run = 0;
  let previous = '';
  sorted.forEach(day => {
    run = previous && shiftDayKey(previous, 1) === day ? run + 1 : 1;
    previous = day;
    if (run > stats.longest) stats.longest = run;
  });

  let cursor = marked.has(today) ? today : (marked.has(shiftDayKey(today, -1)) ? shiftDayKey(today, -1) : '');
  while (cursor && marked.has(cursor)) {
    stats.current += 1;
    cursor = shiftDayKey(cursor, -1);
  }

  return stats;
}

function toClientStreak(row, dayKeys = []) {
  return {
    id: row.id,
    name: row.name,
    type: row.type || 'habit',
    color: row.color || '',
    notes: row.notes || '',
    archived: Boolean(row.archived),
    created_at: toIsoOrEmpty(row.created_at),
    updated_at: toIsoOrEmpty(row.updated_at),
    stats: computeStreakStats(dayKeys),
  };
}

// ─── Countdowns ──────────────────────────────────────────────────────────────
// The rule for how a countdown repeats is stored as `repeat_rule` in Postgres
// and handed to the client as `repeat`; the column name keeps clear of SQL's
// repeat() and the client name matches what the page and countdowns.js use.

function toClientCountdown(row) {
  return {
    id: row.id,
    title: row.title || '',
    target_at: toIsoOrEmpty(row.target_at),
    category: countdowns.categorySlug(row.category),
    repeat: countdowns.normalizeRepeat(row.repeat_rule !== undefined ? row.repeat_rule : row.repeat),
    next_action: row.next_action || '',
    notes: row.notes || '',
    pinned: Boolean(row.pinned),
    archived: Boolean(row.archived),
    created_at: toIsoOrEmpty(row.created_at),
    updated_at: toIsoOrEmpty(row.updated_at),
  };
}

function validatePatchInput(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'PATCH body must be a JSON object.' };
  }

  const patch = {};
  if (input.done !== undefined) {
    if (typeof input.done !== 'boolean') return { ok: false, error: 'Done must be a boolean.' };
    patch.done = input.done;
  }
  if (input.title !== undefined) {
    const title = cleanText(input.title, 200);
    if (!title) return { ok: false, error: 'Title cannot be empty.' };
    patch.title = title;
  }
  if (input.subject !== undefined || input.category !== undefined) {
    const subject = cleanText(input.subject !== undefined ? input.subject : input.category, 100);
    patch.subject = subject || 'General';
    patch.category = patch.subject;
  }
  if (input.project !== undefined) patch.project = cleanText(input.project, 100);
  if (input.agent !== undefined) patch.agent = cleanText(input.agent, 100);
  if (input.content !== undefined) {
    const content = cleanText(input.content, 10000);
    if (!content) return { ok: false, error: 'Content cannot be empty.' };
    patch.content = content;
    patch.links = extractDropLinks(content);
  }
  if (input.priority !== undefined) {
    const priority = cleanText(input.priority, 16).toLowerCase();
    if (!ALLOWED_PRIORITIES.has(priority)) return { ok: false, error: 'Priority must be one of normal, high, or urgent.' };
    patch.priority = priority;
  }
  if (input.status !== undefined) {
    const status = normalizeStatus(input.status, '');
    if (!status) return { ok: false, error: 'Status must be one of inbox, idea, researching, coding, reviewing, ready_to_deploy, done, or archived.' };
    patch.status = status;
    patch.done = status === 'done' || status === 'archived';
  }
  if (input.tags !== undefined) patch.tags = normalizeTags(input.tags);
  if (input.remind_at !== undefined || input.remind !== undefined) {
    const reminder = reminderTime.parseReminderTime(
      input.remind_at !== undefined ? input.remind_at : input.remind
    );
    if (!reminder.ok) return { ok: false, error: reminder.error };
    patch.remind_at = reminder.at ? reminder.at.toISOString() : null;
  }

  if (Object.keys(patch).length === 0) {
    return { ok: false, error: 'No supported fields were provided.' };
  }

  return { ok: true, value: patch };
}

const MAX_BULK_DROPS = 1000;

function validateBulkDropInput(input, needsSubject) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Body must be a JSON object.' };
  }
  if (!Array.isArray(input.ids) || !input.ids.length) return { ok: false, error: 'ids must be a non-empty array.' };
  if (input.ids.length > MAX_BULK_DROPS) return { ok: false, error: `At most ${MAX_BULK_DROPS} notes at a time.` };
  const ids = [...new Set(input.ids.map(id => (typeof id === 'string' ? id.trim() : '')))];
  if (ids.some(id => !id)) return { ok: false, error: 'Every id must be a non-empty string.' };
  if (!needsSubject) return { ok: true, ids };
  // Same rule as PATCH: a note always has a subject, and General is the default.
  const subject = cleanText(input.subject, 100) || 'General';
  return { ok: true, ids, subject };
}

function validateProjectInput(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Project body must be a JSON object.' };
  const name = cleanText(input.name, 120);
  if (!partial && !name) return { ok: false, error: 'Project name is required.' };
  const value = {};
  if (name) {
    value.name = name;
    value.slug = cleanText(input.slug, 120) || normalizeIdPart(name);
  }
  ['description', 'github_repo', 'railway_url', 'local_path', 'status', 'current_branch', 'last_commit', 'next_action'].forEach(key => {
    if (input[key] !== undefined) value[key] = cleanText(input[key], key === 'description' ? 2000 : 500);
  });
  // Project Rooms renders these two as links. A javascript: or data: address
  // there would run in the Office's origin on a click, so any scheme other
  // than http(s) is refused; a bare "github.com/..." is still kept as text.
  for (const [key, label] of [['github_repo', 'GitHub repo'], ['railway_url', 'Deploy URL']]) {
    if (value[key] && /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value[key]) && !/^https?:\/\//i.test(value[key])) {
      return { ok: false, error: `${label} must be an http:// or https:// address.` };
    }
  }
  if (!partial && !value.slug) value.slug = normalizeIdPart(name);
  return { ok: true, value };
}

function validateAgentInput(input, partial = false) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { ok: false, error: 'Agent body must be a JSON object.' };
  const name = cleanText(input.name, 100);
  if (!partial && !name) return { ok: false, error: 'Agent name is required.' };
  const value = {};
  if (name) {
    value.name = name;
    value.id = cleanText(input.id, 100) || normalizeIdPart(name);
  }
  ['role', 'model', 'current_task_id', 'current_project_id', 'source', 'notes'].forEach(key => {
    if (input[key] !== undefined) value[key] = cleanText(input[key], key === 'notes' ? 2000 : 500);
  });
  if (input.status !== undefined) {
    const status = cleanText(input.status, 30).toLowerCase();
    if (!ALLOWED_AGENT_STATUSES.has(status)) return { ok: false, error: 'Agent status must be idle, running, blocked, failed, needs_input, or offline.' };
    value.status = status;
  }
  if (input.cost_tokens_today !== undefined) value.cost_tokens_today = Number(input.cost_tokens_today) || 0;
  if (!partial && !value.status) value.status = 'idle';
  if (!partial && !value.id) value.id = normalizeIdPart(name);
  return { ok: true, value };
}

// Truthy when the request may proceed. The drops routes only ever test that, so
// the undeployed case below returns true rather than a session there is none of.
function requireDropsAuth(res, req) {
  if (!PASSPHRASE_HASH) {
    // The same policy requireOfficeAuth applies, which this did not: an
    // unconfigured passphrase is a misconfiguration on a deployed host and is
    // refused there, but an undeployed developer machine is allowed to run
    // without one. Answering 503 either way left a dev box unable to read its
    // own notes while the calendar sitting beside them worked fine.
    if (IS_DEPLOYED) {
      sendJson(res, 503, {
        error: 'Dropbox auth is not configured. Set DROPS_PASSPHRASE_HASH or DROPS_PASSPHRASE.',
      });
      return null;
    }
    return true;
  }

  if (!sessionSigningKey()) {
    sendJson(res, 503, {
      error: `Session auth is not configured. Set SESSION_SECRET to at least ${SESSION_SECRET_MIN_LENGTH} characters.`,
    });
    return null;
  }

  const activeSession = getSession(req);
  if (!activeSession) {
    // Take the hint cookie back on the way out. Left behind, it would have the
    // next page load paint itself unlocked and then lock again a moment later -
    // the flash this pair exists to stop, only in the other direction.
    clearSessionCookie(res);
    sendJson(res, 401, { error: 'Dropbox is locked.' });
    return null;
  }

  setSessionCookies(res, activeSession.token, Math.floor(SESSION_TTL_MS / 1000));

  return activeSession;
}

// Headers every response carries. Nothing here is meant to be framed, so no
// other site can load a signed-in page under a decoy and steer clicks onto it;
// a response is never sniffed into a type it was not sent as; and a link out
// of the Office does not carry its paths and query strings in the Referer.
// HSTS is only sent by a deployment - browsers ignore it over plain http, and a
// laptop has no business telling them to remember it.
function applySecurityHeaders(res) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'none'; base-uri 'self'; object-src 'none'");
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  if (IS_DEPLOYED) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
}

function applyCorsHeaders(req, res) {
  if (!ALLOWED_ORIGIN) return;
  if (req.headers.origin !== ALLOWED_ORIGIN) return;

  res.setHeader('Access-Control-Allow-Origin', ALLOWED_ORIGIN);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Vary', 'Origin');
}

// Postgres hands back a Date for TIMESTAMPTZ, the JSON file hands back a
// string, and a drop written before reminders existed has neither.
function toIsoOrEmpty(value) {
  if (!value) return '';
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toISOString();
}

function toClientDrop(row) {
  const content = row.content || '';
  const project = row.project || '';
  const subject = row.subject || row.category || (project === 'iOS' ? '' : 'General');
  const tags = Array.isArray(row.tags)
    ? row.tags
    : typeof row.tags === 'string'
      ? (() => { try { return JSON.parse(row.tags); } catch { return []; } })()
      : [];
  const links = Array.isArray(row.links)
    ? row.links
    : typeof row.links === 'string'
      ? (() => { try { return JSON.parse(row.links); } catch { return extractDropLinks(content); } })()
      : extractDropLinks(content);

  return {
    id: row.id,
    title: row.title || subject || deriveDropTitle({ content }),
    subject,
    category: row.category || subject,
    project,
    agent: row.agent || '',
    tags,
    status: normalizeStatus(row.status || (row.done ? 'archived' : 'idea'), 'idea'),
    links,
    content,
    priority: row.priority,
    done: Boolean(row.done),
    remind_at: toIsoOrEmpty(row.remind_at),
    date: row.date || row.created_at || new Date().toISOString(),
    updated_at: row.updated_at || row.date || row.created_at || new Date().toISOString(),
    orchestration_status: ORCHESTRATION_STATES.has(row.orchestration_status) ? row.orchestration_status : '',
    orchestration_result: row.orchestration_result || '',
    orchestration_error: row.orchestration_error || '',
    orchestration_session_key: row.orchestration_session_key || '',
    orchestration_claimed_at: toIsoOrEmpty(row.orchestration_claimed_at),
    orchestration_completed_at: toIsoOrEmpty(row.orchestration_completed_at),
    orchestration_attempts: Number(row.orchestration_attempts) || 0,
    orchestration_rank: Math.max(1, Number(row.orchestration_rank) || 1),
    orchestration_build_approved: Boolean(row.orchestration_build_approved),
    orchestration_approved_at: toIsoOrEmpty(row.orchestration_approved_at),
    orchestration_calendar_event_id: row.orchestration_calendar_event_id || '',
  };
}

// A goal is still Penny's to finish while it is in one of these states, which is
// what makes "this calendar block already has an execution" answerable without
// asking OpenClaw. A completed or failed goal releases the block for a retry.
const LIVE_ORCHESTRATION_STATES = ['queued', 'running', 'needs_approval'];

// A claim older than this is one the relay never came back from, so the goal is
// free to be claimed again - and free to be deleted, which is the difference
// between "Penny is working on this" and "Penny died holding this".
const STALE_CLAIM_MS = 20 * 60 * 1000;
// A claim that goes stale this many times is not handed out again. The cap is on
// re-claiming only: a goal that is queued was put there by a person (created,
// approved or restored) and is always claimable, however often it has run.
const MAX_CLAIM_ATTEMPTS = 3;
// When such a goal is given up on. Longer than the 30 minutes the relay allows a
// run by default, so a slow final attempt is not failed while it is working.
const ABANDONED_CLAIM_MS = 60 * 60 * 1000;
const ABANDONED_GOAL_ERROR = 'Penny claimed this goal several times and never reported back. Queue it again to retry.';

async function loadDropsFromFile() {
  try {
    const raw = await fs.readFile(DROPS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveDropsToFile(drops) {
  await queueFileWrite(DROPS_FILE, () =>
    writeFileAtomic(DROPS_FILE, JSON.stringify(drops, null, 2), 'utf8')
  );
}

async function loadMemoriesFromFile() {
  try {
    const raw = await fs.readFile(MEMORIES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveMemoriesToFile(memories) {
  await queueFileWrite(MEMORIES_FILE, () =>
    writeFileAtomic(MEMORIES_FILE, JSON.stringify(memories, null, 2), 'utf8')
  );
}

async function loadProjectsFromFile() {
  try {
    const raw = await fs.readFile(PROJECTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveProjectsToFile(projects) {
  await queueFileWrite(PROJECTS_FILE, () =>
    writeFileAtomic(PROJECTS_FILE, JSON.stringify(projects, null, 2), 'utf8')
  );
}

async function loadStreaksFromFile() {
  try {
    const raw = await fs.readFile(STREAKS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveStreaksToFile(streaks) {
  await queueFileWrite(STREAKS_FILE, () =>
    writeFileAtomic(STREAKS_FILE, JSON.stringify(streaks, null, 2), 'utf8')
  );
}

async function loadCountdownsFromFile() {
  try {
    const raw = await fs.readFile(COUNTDOWNS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveCountdownsToFile(rows) {
  await queueFileWrite(COUNTDOWNS_FILE, () =>
    writeFileAtomic(COUNTDOWNS_FILE, JSON.stringify(rows, null, 2), 'utf8')
  );
}

async function loadStreakDaysFromFile() {
  try {
    const raw = await fs.readFile(STREAK_DAYS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveStreakDaysToFile(days) {
  await queueFileWrite(STREAK_DAYS_FILE, () =>
    writeFileAtomic(STREAK_DAYS_FILE, JSON.stringify(days, null, 2), 'utf8')
  );
}

async function loadVisitsFromFile() {
  try {
    const raw = await fs.readFile(VISITS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveVisitsToFile(visits) {
  await queueFileWrite(VISITS_FILE, () =>
    writeFileAtomic(VISITS_FILE, JSON.stringify(visits, null, 2), 'utf8')
  );
}

async function loadAgentsFromFile() {
  try {
    const raw = await fs.readFile(AGENTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return DEFAULT_AGENTS.map(agent => ({ ...agent }));
    throw error;
  }
}

async function saveAgentsToFile(agents) {
  await queueFileWrite(AGENTS_FILE, () =>
    writeFileAtomic(AGENTS_FILE, JSON.stringify(agents, null, 2), 'utf8')
  );
}

async function loadAppSettingsFromFile() {
  try {
    const raw = await fs.readFile(APP_SETTINGS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (error) {
    if (error.code === 'ENOENT') return {};
    throw error;
  }
}

async function saveAppSettingsToFile(settings) {
  await queueFileWrite(APP_SETTINGS_FILE, () =>
    writeFileAtomic(APP_SETTINGS_FILE, JSON.stringify(settings, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    })
  );
}

function isValidRecurringSeriesId(seriesId) {
  return typeof seriesId === 'string' && /^[a-z0-9_]+$/i.test(seriesId);
}

function recurringEventId(dateStr, seriesId) {
  return `recur_${dateStr}_${seriesId}`;
}

function extractRecurringSeriesId(eventId) {
  const match = String(eventId || '').match(/^recur_\d{4}-\d{2}-\d{2}_(.+)$/);
  return match ? match[1] : null;
}

function padDatePart(value) {
  return String(value).padStart(2, '0');
}

function dateKeyForLocalDate(date) {
  return [
    date.getFullYear(),
    padDatePart(date.getMonth() + 1),
    padDatePart(date.getDate())
  ].join('-');
}

function buildRecurringEventForDate(baseDate, definition) {
  const day = new Date(baseDate);
  const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), definition.s[0], definition.s[1], 0, 0);
  const end = new Date(day.getFullYear(), day.getMonth(), day.getDate(), definition.e[0], definition.e[1], 0, 0);
  const dateStr = dateKeyForLocalDate(start);
  return {
    id: recurringEventId(dateStr, definition.seriesId),
    title: definition.title,
    start_time: start.toISOString(),
    end_time: end.toISOString(),
    notes: definition.notes,
    type: definition.type,
    done: false,
    recurring: definition.recurring,
    series_id: definition.seriesId,
  };
}

function applyRecurringOverride(definition, override) {
  if (!override) return Object.assign({}, definition);
  const merged = Object.assign({}, definition);
  if (override.title !== undefined && override.title !== null) merged.title = override.title;
  if (override.notes !== undefined && override.notes !== null) merged.notes = override.notes;
  if (override.type !== undefined && override.type !== null) merged.type = override.type;
  if (override.recurring !== undefined && override.recurring !== null) merged.recurring = override.recurring;
  if (override.start_hour !== undefined && override.start_hour !== null) {
    merged.s = [Number(override.start_hour), Number(override.start_min || 0)];
  }
  if (override.end_hour !== undefined && override.end_hour !== null) {
    merged.e = [Number(override.end_hour), Number(override.end_min || 0)];
  }
  return merged;
}

function mergeRecurringDefinitions(overrides) {
  const overrideMap = new Map(
    (overrides || [])
      .filter(item => isValidRecurringSeriesId(item.series_id || item.seriesId))
      .map(item => [item.series_id || item.seriesId, item])
  );
  return RECURRING_CALENDAR_EVENTS.map(definition =>
    applyRecurringOverride(definition, overrideMap.get(definition.seriesId))
  );
}

function buildRecurringEvents(disabledSeries, overrides) {
  const disabled = new Set((disabledSeries || []).filter(isValidRecurringSeriesId));
  const definitions = mergeRecurringDefinitions(overrides);
  const events = [];
  const now = new Date();
  for (let offset = 0; offset < 8; offset += 1) {
    const day = new Date(now);
    day.setDate(day.getDate() + offset);
    for (const definition of definitions) {
      if (disabled.has(definition.seriesId)) continue;
      events.push(buildRecurringEventForDate(day, definition));
    }
  }
  return events.sort((a, b) => new Date(a.start_time) - new Date(b.start_time));
}

function toClientCalendarEvent(row) {
  const startValue = row.start_time instanceof Date ? row.start_time.toISOString() : new Date(row.start_time).toISOString();
  const endValue = row.end_time instanceof Date ? row.end_time.toISOString() : new Date(row.end_time).toISOString();
  const seriesId = row.series_id || extractRecurringSeriesId(row.id);
  return {
    id: row.id,
    summary: row.title,
    description: row.notes || '',
    type: row.type || 'meeting',
    done: Boolean(row.done),
    recurring: row.recurring || (seriesId ? 'Daily' : null),
    seriesId: seriesId || null,
    start: { dateTime: startValue, timeZone: 'America/Vancouver' },
    end: { dateTime: endValue, timeZone: 'America/Vancouver' }
  };
}

async function loadCalendarEventsFromFile() {
  try {
    const raw = await fs.readFile(CALENDAR_EVENTS_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveCalendarEventsToFile(events) {
  await queueFileWrite(CALENDAR_EVENTS_FILE, () =>
    writeFileAtomic(CALENDAR_EVENTS_FILE, JSON.stringify(events, null, 2), 'utf8')
  );
}

async function loadDisabledRecurringSeriesFromFile() {
  try {
    const raw = await fs.readFile(CALENDAR_DISABLED_RECURRING_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidRecurringSeriesId) : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveDisabledRecurringSeriesToFile(seriesIds) {
  const uniqueSeries = Array.from(new Set((seriesIds || []).filter(isValidRecurringSeriesId))).sort();
  await queueFileWrite(CALENDAR_DISABLED_RECURRING_FILE, () =>
    writeFileAtomic(CALENDAR_DISABLED_RECURRING_FILE, JSON.stringify(uniqueSeries, null, 2), 'utf8')
  );
}

async function loadRecurringOverridesFromFile() {
  try {
    const raw = await fs.readFile(CALENDAR_RECURRING_OVERRIDES_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(item => isValidRecurringSeriesId(item.series_id || item.seriesId)) : [];
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }
}

async function saveRecurringOverridesToFile(overrides) {
  const normalized = (overrides || [])
    .filter(item => isValidRecurringSeriesId(item.series_id || item.seriesId))
    .map(item => Object.assign({}, item, { series_id: item.series_id || item.seriesId }));
  await queueFileWrite(CALENDAR_RECURRING_OVERRIDES_FILE, () =>
    writeFileAtomic(CALENDAR_RECURRING_OVERRIDES_FILE, JSON.stringify(normalized, null, 2), 'utf8')
  );
}

function buildRecurringOverridePatch(body) {
  const patch = {};
  if (typeof body.title === 'string' && body.title.trim()) patch.title = body.title.trim();
  if (body.notes !== undefined) patch.notes = typeof body.notes === 'string' ? body.notes : '';
  if (typeof body.type === 'string' && body.type.trim()) patch.type = body.type.trim();
  if (typeof body.recurring === 'string' && body.recurring.trim()) patch.recurring = body.recurring.trim();
  if (body.start && body.end) {
    const start = new Date(body.start);
    const end = new Date(body.end);
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime())) {
      patch.start_hour = start.getHours();
      patch.start_min = start.getMinutes();
      patch.end_hour = end.getHours();
      patch.end_min = end.getMinutes();
    }
  }
  return patch;
}

function createFileStorage() {
  const storage = {
    kind: 'file',
    // A JSON file has no connection to lose: once it is loaded it is ready.
    async checkHealth() {
      return true;
    },
    // Lets every queued write land before the process exits, so a shutdown in
    // the middle of a save does not leave a file half-written.
    async close() {
      await Promise.all([...fileWriteQueues.values()]);
    },
    async listDrops() {
      const drops = await loadDropsFromFile();
      return drops.map(toClientDrop);
    },
    async createDrop(drop, { idempotent = false } = {}) {
      const drops = await loadDropsFromFile();
      if (idempotent && drops.some(item => item.id === drop.id)) return null;
      drops.unshift(drop);
      await saveDropsToFile(drops);
      return toClientDrop(drop);
    },
    // Dispatching a calendar block is "create this goal unless this block
    // already has a live one". Doing the check and the insert in one call is
    // what stops a duplicate poll, a retry, or a restart launching the work
    // twice - the caller never gets to decide.
    async createCalendarExecutionGoal(goal) {
      const eventId = goal.orchestration_calendar_event_id;
      const drops = await loadDropsFromFile();
      const live = drops.find(drop =>
        drop.orchestration_calendar_event_id === eventId &&
        LIVE_ORCHESTRATION_STATES.includes(drop.orchestration_status)
      );
      if (live) return { created: false, goal: toClientDrop(live) };
      drops.unshift(goal);
      await saveDropsToFile(drops);
      return { created: true, goal: toClientDrop(goal) };
    },
    async findCalendarExecutionGoal(eventId) {
      const drops = await loadDropsFromFile();
      const matches = drops
        .filter(drop => drop.orchestration_calendar_event_id === eventId)
        .sort((a, b) => new Date(b.updated_at || b.date || 0) - new Date(a.updated_at || a.date || 0));
      const live = matches.find(drop => LIVE_ORCHESTRATION_STATES.includes(drop.orchestration_status));
      const goal = live || matches[0];
      return goal ? toClientDrop(goal) : null;
    },
    async cancelCalendarExecutionGoal(eventId) {
      const drops = await loadDropsFromFile();
      const goal = drops.find(drop =>
        drop.orchestration_calendar_event_id === eventId && drop.orchestration_status === 'queued'
      );
      if (!goal) return null;
      Object.assign(goal, {
        orchestration_status: 'failed',
        orchestration_error: 'Cancelled from the calendar before Penny claimed it.',
        orchestration_completed_at: new Date().toISOString(),
        status: 'reviewing',
        updated_at: new Date().toISOString(),
      });
      await saveDropsToFile(drops);
      return toClientDrop(goal);
    },
    async claimOrchestrationGoal() {
      const drops = await loadDropsFromFile();
      const goal = drops
        .filter(drop => {
          const stale = !isNewsGoal(drop.id) && drop.orchestration_status === 'running' &&
            Date.now() - new Date(drop.orchestration_claimed_at || 0).getTime() > STALE_CLAIM_MS;
          return drop.agent === 'oss' && drop.subject === 'Mission Control' &&
            drop.priority === 'urgent' &&
            (drop.orchestration_status === 'queued' ||
              (stale && (Number(drop.orchestration_attempts) || 0) < MAX_CLAIM_ATTEMPTS));
        })
        .sort((a, b) => (Number(b.orchestration_rank) || 3) - (Number(a.orchestration_rank) || 3) ||
          new Date(a.date || a.created_at) - new Date(b.date || b.created_at))[0];
      if (!goal) return null;
      goal.orchestration_status = 'running';
      goal.orchestration_claimed_at = new Date().toISOString();
      goal.orchestration_attempts = (Number(goal.orchestration_attempts) || 0) + 1;
      goal.updated_at = new Date().toISOString();
      await saveDropsToFile(drops);
      return toClientDrop(goal);
    },
    async failAbandonedGoals() {
      const drops = await loadDropsFromFile();
      const now = Date.now();
      const abandoned = drops.filter(drop => drop.agent === 'oss' && drop.subject === 'Mission Control'
        && drop.orchestration_status === 'running' && !isNewsGoal(drop.id)
        && (Number(drop.orchestration_attempts) || 0) >= MAX_CLAIM_ATTEMPTS
        && now - new Date(drop.orchestration_claimed_at || 0).getTime() > ABANDONED_CLAIM_MS);
      if (!abandoned.length) return [];
      const at = new Date(now).toISOString();
      abandoned.forEach(goal => Object.assign(goal, {
        orchestration_status: 'failed', status: 'reviewing', orchestration_error: ABANDONED_GOAL_ERROR,
        orchestration_completed_at: at, updated_at: at,
      }));
      await saveDropsToFile(drops);
      return abandoned.map(toClientDrop);
    },
    async updateOrchestrationGoal(id, patch, attempt = null) {
      const drops = await loadDropsFromFile();
      const goal = drops.find(drop => drop.id === id && drop.agent === 'oss' && drop.subject === 'Mission Control');
      if (!goal || (isNewsGoal(id) && (goal.orchestration_status !== 'running' || goal.orchestration_attempts !== attempt))) return null;
      Object.assign(goal, patch, { updated_at: new Date().toISOString() });
      if (patch.orchestration_status === 'completed') {
        goal.status = 'done';
        goal.done = true;
      } else if (patch.orchestration_status === 'failed') {
        goal.status = 'reviewing';
      }
      await saveDropsToFile(drops);
      return toClientDrop(goal);
    },
    async editMissionGoal(id, patch) {
      if (isNewsGoal(id)) return null;
      const drops = await loadDropsFromFile();
      const goal = drops.find(drop => drop.id === id && drop.agent === 'oss' && drop.subject === 'Mission Control');
      if (!goal || goal.orchestration_status === 'running' || goal.orchestration_status === 'completed') return null;
      Object.assign(goal, patch, { updated_at: new Date().toISOString() });
      await saveDropsToFile(drops);
      return toClientDrop(goal);
    },
    // Removing a goal is Jason's call at any state except one Penny is actually
    // working on: deleting a live claim would leave a running session reporting
    // back to a row that no longer exists. An abandoned claim is not live.
    async deleteMissionGoal(id) {
      if (isNewsGoal(id)) return { deleted: false, reason: 'integration' };
      const drops = await loadDropsFromFile();
      const goal = drops.find(drop => drop.id === id && drop.agent === 'oss' && drop.subject === 'Mission Control');
      if (!goal) return { deleted: false, reason: 'missing' };
      const claimIsLive = goal.orchestration_status === 'running' &&
        Date.now() - new Date(goal.orchestration_claimed_at || 0).getTime() <= STALE_CLAIM_MS;
      if (claimIsLive) return { deleted: false, reason: 'running' };
      await saveDropsToFile(drops.filter(drop => drop.id !== id));
      return { deleted: true, goal: toClientDrop(goal) };
    },
    // Moves a goal between Penny's queue and the inventory archive. Refused
    // while Penny holds a live claim on it, and only from the states named.
    async setMissionGoalState(id, { from, status, priority }) {
      if (isNewsGoal(id)) return null;
      const drops = await loadDropsFromFile();
      const goal = drops.find(drop => drop.id === id && drop.agent === 'oss' && drop.subject === 'Mission Control');
      if (!goal || !from.includes(goal.orchestration_status)) return null;
      const claimIsLive = goal.orchestration_status === 'running' &&
        Date.now() - new Date(goal.orchestration_claimed_at || 0).getTime() <= STALE_CLAIM_MS;
      if (claimIsLive) return null;
      Object.assign(goal, { orchestration_status: status, priority, updated_at: new Date().toISOString() });
      await saveDropsToFile(drops);
      return toClientDrop(goal);
    },
    async reorderMissionGoals(ids) {
      const drops = await loadDropsFromFile();
      ids.forEach((id, index) => {
        const goal = drops.find(drop => drop.id === id && drop.agent === 'oss' && drop.subject === 'Mission Control');
        if (goal && goal.orchestration_status !== 'completed') goal.orchestration_rank = ids.length - index;
      });
      await saveDropsToFile(drops);
      return true;
    },
    async approveOrchestrationGoal(id) {
      const drops = await loadDropsFromFile();
      const goal = drops.find(drop => drop.id === id && drop.orchestration_status === 'needs_approval');
      if (!goal) return null;
      Object.assign(goal, {
        orchestration_status: 'queued', orchestration_build_approved: true,
        orchestration_approved_at: new Date().toISOString(), updated_at: new Date().toISOString(),
      });
      await saveDropsToFile(drops);
      return toClientDrop(goal);
    },
    async deleteDrop(id) {
      if (isNewsGoal(id)) return false;
      const drops = await loadDropsFromFile();
      const nextDrops = drops.filter(drop => drop.id !== id);
      const deleted = nextDrops.length !== drops.length;
      if (deleted) await saveDropsToFile(nextDrops);
      return deleted;
    },
    // One read and one write for the whole batch: the file store is not guarded
    // against overlapping writes, so a folder is never emptied note by note.
    async deleteDrops(ids) {
      const doomed = new Set(ids.filter(id => !isNewsGoal(id)));
      const drops = await loadDropsFromFile();
      const nextDrops = drops.filter(drop => !doomed.has(drop.id));
      const deleted = drops.length - nextDrops.length;
      if (deleted) await saveDropsToFile(nextDrops);
      return deleted;
    },
    async moveDrops(ids, subject) {
      const moving = new Set(ids.filter(id => !isNewsGoal(id)));
      const drops = await loadDropsFromFile();
      const now = new Date().toISOString();
      let moved = 0;
      drops.forEach(drop => {
        if (!moving.has(drop.id)) return;
        drop.subject = subject;
        drop.category = subject;
        drop.updated_at = now;
        moved += 1;
      });
      if (moved) await saveDropsToFile(drops);
      return moved;
    },
    async updateDropDone(id, done) {
      if (isNewsGoal(id)) return null;
      const drops = await loadDropsFromFile();
      const drop = drops.find(item => item.id === id);
      if (!drop) return null;
      drop.done = done;
      drop.status = done ? 'archived' : (drop.status === 'archived' || drop.status === 'done' ? 'idea' : normalizeStatus(drop.status, 'idea'));
      drop.updated_at = new Date().toISOString();
      await saveDropsToFile(drops);
      return toClientDrop(drop);
    },
    async updateDrop(id, patch) {
      if (isNewsGoal(id)) return null;
      const drops = await loadDropsFromFile();
      const drop = drops.find(item => item.id === id);
      if (!drop) return null;
      Object.assign(drop, patch);
      if (patch.done !== undefined && patch.status === undefined) {
        drop.status = patch.done ? 'archived' : (drop.status === 'archived' || drop.status === 'done' ? 'idea' : normalizeStatus(drop.status, 'idea'));
      }
      drop.updated_at = new Date().toISOString();
      await saveDropsToFile(drops);
      return toClientDrop(drop);
    },
    async listProjects() {
      const projects = await loadProjectsFromFile();
      return projects.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
    },
    async createProject(project) {
      const projects = await loadProjectsFromFile();
      const now = new Date().toISOString();
      const row = { id: `proj-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`, created_at: now, updated_at: now, ...project };
      projects.unshift(row);
      await saveProjectsToFile(projects);
      return row;
    },
    async updateProject(id, patch) {
      const projects = await loadProjectsFromFile();
      const project = projects.find(item => item.id === id);
      if (!project) return null;
      Object.assign(project, patch, { updated_at: new Date().toISOString() });
      await saveProjectsToFile(projects);
      return project;
    },
    async deleteProject(id) {
      const projects = await loadProjectsFromFile();
      const next = projects.filter(item => item.id !== id);
      const deleted = next.length !== projects.length;
      if (deleted) await saveProjectsToFile(next);
      return deleted;
    },
    async getProjectOverview(id) {
      const projects = await loadProjectsFromFile();
      const project = projects.find(item => item.id === id || item.slug === id);
      if (!project) return null;
      const drops = (await loadDropsFromFile()).map(toClientDrop).filter(drop => drop.project === project.name || drop.project === project.slug);
      const memories = (await loadMemoriesFromFile()).filter(mem => String(mem.content || '').toLowerCase().includes(String(project.name || '').toLowerCase()));
      return { project, drops, memories, prompts: [], links: [project.github_repo, project.railway_url].filter(Boolean) };
    },
    async listAgents() {
      return loadAgentsFromFile();
    },
    async createAgent(agent) {
      const agents = await loadAgentsFromFile();
      const now = new Date().toISOString();
      const row = { created_at: now, updated_at: now, last_heartbeat: '', cost_tokens_today: 0, ...agent };
      agents.unshift(row);
      await saveAgentsToFile(agents);
      return row;
    },
    async updateAgent(id, patch) {
      const agents = await loadAgentsFromFile();
      const agent = agents.find(item => item.id === id);
      if (!agent) return null;
      Object.assign(agent, patch, { updated_at: new Date().toISOString() });
      await saveAgentsToFile(agents);
      return agent;
    },
    async heartbeatAgent(id) {
      return this.updateAgent(id, { last_heartbeat: new Date().toISOString(), status: 'running' });
    },
    async assignAgent(id, assignment) {
      return this.updateAgent(id, {
        current_task_id: cleanText(assignment.taskId || assignment.task_id, 200),
        current_project_id: cleanText(assignment.projectId || assignment.project_id, 200),
        status: cleanText(assignment.status, 30).toLowerCase() || 'running',
      });
    },
    async listMemories() {
      return loadMemoriesFromFile();
    },
    async createMemory(mem) {
      const memories = await loadMemoriesFromFile();
      memories.unshift(mem);
      await saveMemoriesToFile(memories);
      return mem;
    },
    async upsertMemory(mem) {
      const memories = await loadMemoriesFromFile();
      const existing = memories.find(item => item.id === mem.id);
      if (existing) Object.assign(existing, mem, { updated_at: new Date().toISOString() });
      else memories.unshift(mem);
      await saveMemoriesToFile(memories);
      return existing || mem;
    },
    async updateMemory(id, content) {
      const memories = await loadMemoriesFromFile();
      const mem = memories.find(m => m.id === id);
      if (!mem) return null;
      mem.content = content;
      mem.updated_at = new Date().toISOString();
      await saveMemoriesToFile(memories);
      return mem;
    },
    async deleteMemory(id) {
      const memories = await loadMemoriesFromFile();
      const next = memories.filter(m => m.id !== id);
      const deleted = next.length !== memories.length;
      if (deleted) await saveMemoriesToFile(next);
      return deleted;
    },
    async listStreaks() {
      const [streaks, days] = await Promise.all([loadStreaksFromFile(), loadStreakDaysFromFile()]);
      return streaks.map(streak =>
        toClientStreak(streak, days.filter(day => day.streak_id === streak.id).map(day => day.day))
      );
    },
    async createStreak(streak) {
      const streaks = await loadStreaksFromFile();
      streaks.push(streak);
      await saveStreaksToFile(streaks);
      return toClientStreak(streak);
    },
    async updateStreak(id, patch) {
      const streaks = await loadStreaksFromFile();
      const streak = streaks.find(item => item.id === id);
      if (!streak) return null;
      Object.assign(streak, patch, { updated_at: new Date().toISOString() });
      await saveStreaksToFile(streaks);
      const days = await loadStreakDaysFromFile();
      return toClientStreak(streak, days.filter(day => day.streak_id === id).map(day => day.day));
    },
    async deleteStreak(id) {
      const streaks = await loadStreaksFromFile();
      const next = streaks.filter(item => item.id !== id);
      const deleted = next.length !== streaks.length;
      if (!deleted) return false;
      await saveStreaksToFile(next);
      const days = await loadStreakDaysFromFile();
      await saveStreakDaysToFile(days.filter(day => day.streak_id !== id));
      return true;
    },
    async listStreakDays(range = {}) {
      const days = await loadStreakDaysFromFile();
      return days
        .filter(day => (!range.from || day.day >= range.from) && (!range.to || day.day <= range.to))
        .sort((a, b) => (a.day < b.day ? -1 : a.day > b.day ? 1 : 0));
    },
    async listCountdowns() {
      return (await loadCountdownsFromFile()).map(toClientCountdown);
    },
    async createCountdown(countdown) {
      const rows = await loadCountdownsFromFile();
      rows.push(countdown);
      await saveCountdownsToFile(rows);
      return toClientCountdown(countdown);
    },
    async updateCountdown(id, patch) {
      const rows = await loadCountdownsFromFile();
      const row = rows.find(item => item.id === id);
      if (!row) return null;
      Object.assign(row, patch, { updated_at: new Date().toISOString() });
      await saveCountdownsToFile(rows);
      return toClientCountdown(row);
    },
    async deleteCountdown(id) {
      const rows = await loadCountdownsFromFile();
      const next = rows.filter(item => item.id !== id);
      const deleted = next.length !== rows.length;
      if (deleted) await saveCountdownsToFile(next);
      return deleted;
    },
    async markStreakDay(streakId, day, note) {
      const streaks = await loadStreaksFromFile();
      if (!streaks.some(item => item.id === streakId)) return null;
      const days = await loadStreakDaysFromFile();
      const existing = days.find(item => item.streak_id === streakId && item.day === day);
      const row = existing || { streak_id: streakId, day, note: '', created_at: new Date().toISOString() };
      row.note = note;
      if (!existing) days.push(row);
      await saveStreakDaysToFile(days);
      return row;
    },
    async unmarkStreakDay(streakId, day) {
      const days = await loadStreakDaysFromFile();
      const next = days.filter(item => !(item.streak_id === streakId && item.day === day));
      const deleted = next.length !== days.length;
      if (deleted) await saveStreakDaysToFile(next);
      return deleted;
    },
    async getAppSetting(key) {
      const settings = await loadAppSettingsFromFile();
      return Object.prototype.hasOwnProperty.call(settings, key) ? settings[key] : null;
    },
    async setAppSetting(key, value) {
      const settings = await loadAppSettingsFromFile();
      settings[key] = String(value);
      await saveAppSettingsToFile(settings);
    },
    async deleteAppSetting(key) {
      const settings = await loadAppSettingsFromFile();
      const existed = Object.prototype.hasOwnProperty.call(settings, key);
      if (existed) {
        delete settings[key];
        await saveAppSettingsToFile(settings);
      }
      return existed;
    },
    async listCalendarEvents() {
      const [events, disabledRecurring, recurringOverrides] = await Promise.all([
        loadCalendarEventsFromFile(),
        loadDisabledRecurringSeriesFromFile(),
        loadRecurringOverridesFromFile()
      ]);
      return buildRecurringEvents(disabledRecurring, recurringOverrides)
        .concat(events)
        .sort((a, b) => new Date(a.start_time) - new Date(b.start_time))
        .map(toClientCalendarEvent);
    },
    async createCalendarEvent(ev) {
      const events = await loadCalendarEventsFromFile();
      const id = 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
      events.push({
        id,
        title: ev.title,
        start_time: new Date(ev.start).toISOString(),
        end_time: new Date(ev.end).toISOString(),
        notes: ev.notes || '',
        type: ev.type || 'meeting',
        done: false,
      });
      await saveCalendarEventsToFile(events);
      return id;
    },
    async deleteCalendarEvent(id) {
      const events = await loadCalendarEventsFromFile();
      const next = events.filter(event => event.id !== id);
      const deleted = next.length !== events.length;
      if (deleted) await saveCalendarEventsToFile(next);
      return deleted;
    },
    async deleteRecurringSeries(seriesId) {
      if (!KNOWN_RECURRING_SERIES.has(seriesId)) return false;
      const disabledRecurring = await loadDisabledRecurringSeriesFromFile();
      if (!disabledRecurring.includes(seriesId)) {
        disabledRecurring.push(seriesId);
        await saveDisabledRecurringSeriesToFile(disabledRecurring);
      }
      return true;
    },
    async patchRecurringSeries(seriesId, body) {
      if (!KNOWN_RECURRING_SERIES.has(seriesId)) return null;
      const patch = buildRecurringOverridePatch(body);
      const overrides = await loadRecurringOverridesFromFile();
      const existing = overrides.find(item => (item.series_id || item.seriesId) === seriesId) || { series_id: seriesId };
      const next = Object.assign({}, existing, patch, { series_id: seriesId });
      const remaining = overrides.filter(item => (item.series_id || item.seriesId) !== seriesId);
      remaining.push(next);
      await saveRecurringOverridesToFile(remaining);
      return next;
    },
    async patchCalendarEvent(id, body) {
      const events = await loadCalendarEventsFromFile();
      const event = events.find(item => item.id === id);
      if (!event) return null;
      if (body.done !== undefined) event.done = Boolean(body.done);
      if (body.title) event.title = body.title;
      if (body.notes !== undefined) event.notes = body.notes || '';
      if (body.start) event.start_time = new Date(body.start).toISOString();
      if (body.end) event.end_time = new Date(body.end).toISOString();
      if (body.type) event.type = body.type;
      await saveCalendarEventsToFile(events);
      return event;
    },
    async hasVisitor(visitorId) {
      const visits = await loadVisitsFromFile();
      return visits.some(visit => visit.visitor_id === visitorId);
    },
    async recordVisit(visit) {
      const visits = await loadVisitsFromFile();
      visits.unshift(visit);
      await saveVisitsToFile(visits.slice(0, VISIT_MAX_STORED_ROWS));
      return visit;
    },
    async touchVisit(visitorId, sessionId, seenAt) {
      const visits = await loadVisitsFromFile();
      // The newest row wins: a ping means "still on the page I last opened".
      const visit = visits.find(item => item.visitor_id === visitorId && item.session_id === sessionId);
      if (!visit) return null;
      visit.last_seen_at = seenAt;
      await saveVisitsToFile(visits);
      return visit;
    },
    async listVisits({ since, site, limit }) {
      const visits = await loadVisitsFromFile();
      return visits
        .filter(visit => (!since || new Date(visit.last_seen_at || visit.created_at) >= since)
          && (!site || visit.site === site))
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, limit);
    },
    async listVisitSites() {
      const visits = await loadVisitsFromFile();
      return [...new Set(visits.map(visit => visit.site).filter(Boolean))].sort();
    },
    async pruneVisits(before) {
      const visits = await loadVisitsFromFile();
      const next = visits
        .filter(visit => new Date(visit.created_at) >= before)
        .sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
        .slice(0, VISIT_MAX_STORED_ROWS);
      const removed = visits.length - next.length;
      if (removed) await saveVisitsToFile(next);
      return removed;
    },
    async clearVisits() {
      const visits = await loadVisitsFromFile();
      await saveVisitsToFile([]);
      return visits.length;
    },
  };
  for (const name of Object.keys(storage)) {
    if (!/Drop|Goal/.test(name)) continue;
    const operation = storage[name];
    storage[name] = (...args) => queueFileWrite(`${DROPS_FILE}.operations`, () => operation(...args));
  }
  storage.receipts = executionReceipts.createFileReceiptStore(EXECUTION_RECEIPTS_FILE);
  return storage;
}

function postgresHost(connectionString) {
  try {
    return new URL(connectionString).hostname.toLowerCase();
  } catch {
    return '';
  }
}

// Railway's own network. A connection to it never reaches the public internet,
// and its certificate is self-signed by design - there is no public CA that
// could vouch for it, so demanding one would only mean refusing to start.
function isRailwayInternalHost(host) {
  return host === 'railway.internal' || host.endsWith('.railway.internal');
}

function isLoopbackHost(host) {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

// Encryption without identity is only half of TLS: it stops a passive listener
// but not something that answers in the database's place. Verification is
// therefore the default, and every case that skips it is a named one.
async function resolvePostgresSsl(connectionString) {
  if (process.env.PGSSLMODE === 'disable') {
    return { ssl: false, sslDescription: 'off (PGSSLMODE=disable)' };
  }

  const host = postgresHost(connectionString);

  if (isRailwayInternalHost(host)) {
    return {
      ssl: { rejectUnauthorized: false },
      sslDescription: `encrypted, unverified (${host} is on Railway's private network)`,
    };
  }

  // A local database over loopback, as before: no TLS to negotiate, and most
  // local installs are not listening for it.
  if (isLoopbackHost(host)) {
    return { ssl: undefined, sslDescription: `off (${host} is loopback)` };
  }

  const caPath = process.env.PGSSLROOTCERT || '';
  if (caPath) {
    return {
      ssl: { ca: await fs.readFile(caPath, 'utf8'), rejectUnauthorized: true },
      sslDescription: `verified against ${caPath}`,
    };
  }

  if (process.env.PGSSL_ALLOW_SELF_SIGNED === 'true') {
    return {
      ssl: { rejectUnauthorized: false },
      sslDescription: 'encrypted, UNVERIFIED (PGSSL_ALLOW_SELF_SIGNED=true)',
    };
  }

  return { ssl: { rejectUnauthorized: true }, sslDescription: 'verified' };
}

// -- DATABASE HEALTH ---------------------------------------------
//
// pg's Pool is an EventEmitter, and an idle client whose connection dies (a
// database restart, a dropped TCP link) is reported as an 'error' event on it.
// With no listener that event is thrown, and the whole process goes down with
// it. The listener here keeps the process up and records that the database
// was lost; the pool replaces the dead client on its own, and the next health
// probe that succeeds is what says it has come back.

const POSTGRES_CONNECT_TIMEOUT_MS = (() => {
  const configured = Number.parseInt(process.env.POSTGRES_CONNECT_TIMEOUT_MS || '', 10);
  return Number.isFinite(configured) && configured >= 1000 ? Math.min(configured, 60000) : 10000;
})();
// The connect timeout covers getting a connection, not waiting on one: a
// database that accepts a query and never answers held the request forever.
const POSTGRES_QUERY_TIMEOUT_MS = (() => {
  const configured = Number.parseInt(process.env.POSTGRES_QUERY_TIMEOUT_MS || '', 10);
  return Number.isFinite(configured) && configured >= 1000 ? Math.min(configured, 120000) : 20000;
})();
// How long a deployment waits at startup for a database that is not answering
// yet. Exiting at once spends Railway's limited restarts on a short outage.
const POSTGRES_STARTUP_WAIT_MS = (() => {
  const configured = Number.parseInt(process.env.POSTGRES_STARTUP_WAIT_MS || '', 10);
  return Number.isFinite(configured) && configured >= 0 ? Math.min(configured, 10 * 60 * 1000) : 60000;
})();
const HEALTH_CHECK_TIMEOUT_MS = 2000;

const databaseHealth = {
  state: 'starting',
  markHealthy() {
    if (this.state === 'unavailable') console.log('PostgreSQL: connection recovered.');
    this.state = 'ok';
  },
  markUnavailable(reason) {
    // Logged on the transition only, so a database that stays down for an
    // hour does not write the same line for every health check.
    if (this.state !== 'unavailable') console.error(`PostgreSQL: unavailable — ${reason}`);
    this.state = 'unavailable';
  },
};

// Database errors are logged by message and code only. The connection string,
// and the password inside it, are taken out of anything that might echo them,
// and pg's `detail` field - which can quote the row a statement was writing -
// is never printed at all.
function redactDatabaseText(text) {
  let output = String(text == null ? '' : text);
  const url = String(process.env.DATABASE_URL || '');
  if (url) {
    output = output.split(url).join('[DATABASE_URL]');
    try {
      const password = decodeURIComponent(new URL(url).password || '');
      if (password.length >= 4) output = output.split(password).join('[redacted]');
    } catch { /* an unparseable URL has already failed loudly elsewhere */ }
  }
  return output.replace(/\b(postgres(?:ql)?):\/\/[^\s'"]+/gi, '$1://[redacted]');
}

function describeDatabaseError(error) {
  const message = redactDatabaseText((error && error.message) || 'unknown error').slice(0, 300);
  const code = error && error.code ? ` [${String(error.code).slice(0, 16)}]` : '';
  return `${message}${code}`;
}

function watchPostgresPool(pool) {
  pool.on('error', error => {
    databaseHealth.markUnavailable(`idle connection lost: ${describeDatabaseError(error)}`);
  });
  // The pool only listens to a client while it is idle. One checked out for a
  // transaction has no listener, and losing its connection ended the process.
  // The query in progress rejects as well, which is where it is handled.
  pool.on('connect', client => {
    client.on('error', () => undefined);
  });
}

// The database could not be reached or stopped answering, as opposed to having
// answered with an error. Worth retrying, and a 503 rather than a 500.
const DATABASE_UNAVAILABLE_CODES = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENETUNREACH', 'EPIPE',
  '57P01', '57P02', '57P03', '53300',
]);

function isDatabaseUnavailable(error) {
  if (!error) return false;
  const code = String(error.code || '');
  return DATABASE_UNAVAILABLE_CODES.has(code) || /^08/.test(code)
    || /timeout exceeded when trying to connect|connection terminated|query read timeout|client has encountered a connection error/i
      .test(String(error.message || ''));
}

function withTimeout(promise, ms, message) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(message)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// One probe at a time: a health checker that polls faster than a struggling
// database answers would otherwise queue up a connection request per poll.
function createPostgresProbe(pool) {
  let inFlight = null;
  return timeoutMs => {
    if (!inFlight) {
      inFlight = withTimeout(
        pool.query({ text: 'SELECT 1', query_timeout: timeoutMs }),
        timeoutMs,
        `no answer within ${timeoutMs}ms`
      ).then(
        () => { databaseHealth.markHealthy(); return true; },
        error => { databaseHealth.markUnavailable(describeDatabaseError(error)); return false; }
      ).finally(() => { inFlight = null; });
    }
    return inFlight;
  };
}

async function createPostgresStorage() {
  if (!process.env.DATABASE_URL) return null;

  let Pool;
  try {
    ({ Pool } = require('pg'));
  } catch (error) {
    // Thrown rather than returned as "no database": createStorage() decides
    // whether file storage is an acceptable stand-in, and in production it is not.
    throw new Error('DATABASE_URL is set but the "pg" package is unavailable.');
  }

  const { ssl, sslDescription } = await resolvePostgresSsl(process.env.DATABASE_URL);
  console.log(`Dropbox storage TLS: ${sslDescription}`);

  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl,
    // Without a bound, a database that stops answering leaves every request
    // (and the health check) waiting on a connection forever.
    connectionTimeoutMillis: POSTGRES_CONNECT_TIMEOUT_MS,
    // Enforced by the client: a statement_timeout sent at connect is refused by
    // some connection poolers. The pool discards a connection that timed out.
    query_timeout: POSTGRES_QUERY_TIMEOUT_MS,
    keepAlive: true,
  });
  watchPostgresPool(pool);

  let receipts;
  try {
    await preparePostgresDatabase(pool);
    // Workflow verification receipts: their own tables, created here with the
    // rest of the schema so they are migrated on the same boot.
    receipts = await executionReceipts.createPgReceiptStore(pool);
  } catch (error) {
    // A half-initialised pool must not keep the process alive or hold
    // connections open behind the error that is about to be reported.
    await pool.end().catch(() => undefined);
    throw error;
  }
  databaseHealth.markHealthy();

  return {
    kind: 'postgres',
    checkHealth: createPostgresProbe(pool),
    close: () => pool.end(),
    receipts,
    ...postgresStorageMethods(pool),
  };
}

// Schema creation and the one-off seeding that rides along with it. Runs once
// at startup, before the storage object exists.
async function preparePostgresDatabase(pool) {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS drops (
      id TEXT PRIMARY KEY,
      subject VARCHAR(100) NOT NULL,
      content TEXT NOT NULL,
      priority VARCHAR(16) NOT NULL,
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS title VARCHAR(200)`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS category VARCHAR(100)`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS project VARCHAR(100) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS agent VARCHAR(100) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS status VARCHAR(32) NOT NULL DEFAULT 'idea'`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS links JSONB NOT NULL DEFAULT '[]'::jsonb`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS remind_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_status VARCHAR(24) NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_result TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_error TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_session_key TEXT NOT NULL DEFAULT ''`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_claimed_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_completed_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_attempts INTEGER NOT NULL DEFAULT 0`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_rank INTEGER NOT NULL DEFAULT 3`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_build_approved BOOLEAN NOT NULL DEFAULT FALSE`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_approved_at TIMESTAMPTZ`);
  await pool.query(`ALTER TABLE drops ADD COLUMN IF NOT EXISTS orchestration_calendar_event_id TEXT NOT NULL DEFAULT ''`);
  // The idempotency key for calendar dispatch, enforced by the database rather
  // than by whoever happens to be polling: two relays, a retry and a restart all
  // race for the same block, and only one of them may create a goal for it.
  // Partial on purpose - a completed or failed goal leaves the index, so the
  // same block can be run again later.
  await pool.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS drops_calendar_execution_idx
    ON drops (orchestration_calendar_event_id)
    WHERE orchestration_calendar_event_id <> ''
      AND orchestration_status IN ('queued', 'running', 'needs_approval')
  `);
  // Pulling the due reminders is the hot path for the phone Shortcut.
  await pool.query(`CREATE INDEX IF NOT EXISTS drops_remind_at_idx ON drops (remind_at) WHERE remind_at IS NOT NULL`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS projects (
      id TEXT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      slug VARCHAR(120) NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      github_repo TEXT NOT NULL DEFAULT '',
      railway_url TEXT NOT NULL DEFAULT '',
      local_path TEXT NOT NULL DEFAULT '',
      status VARCHAR(50) NOT NULL DEFAULT '',
      current_branch VARCHAR(120) NOT NULL DEFAULT '',
      last_commit TEXT NOT NULL DEFAULT '',
      next_action TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS agents (
      id TEXT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      role VARCHAR(120) NOT NULL DEFAULT '',
      model VARCHAR(120) NOT NULL DEFAULT '',
      status VARCHAR(30) NOT NULL DEFAULT 'idle',
      current_task_id TEXT NOT NULL DEFAULT '',
      current_project_id TEXT NOT NULL DEFAULT '',
      last_heartbeat TIMESTAMPTZ,
      source VARCHAR(120) NOT NULL DEFAULT '',
      cost_tokens_today NUMERIC NOT NULL DEFAULT 0,
      notes TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS memories (
      id TEXT PRIMARY KEY,
      agent VARCHAR(50) NOT NULL,
      content TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS streaks (
      id TEXT PRIMARY KEY,
      name VARCHAR(120) NOT NULL,
      type VARCHAR(32) NOT NULL DEFAULT 'habit',
      color VARCHAR(7) NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      archived BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // The day is a calendar key (YYYY-MM-DD) rather than a DATE or a timestamp:
  // the app decides which day a mark belongs to, and storing it as text keeps
  // the driver from handing back a Date that a timezone can shift.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS streak_days (
      streak_id TEXT NOT NULL REFERENCES streaks(id) ON DELETE CASCADE,
      day CHAR(10) NOT NULL,
      note TEXT NOT NULL DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      PRIMARY KEY (streak_id, day)
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS streak_days_day_idx ON streak_days (day)`);

  // `target_at` is the first time the countdown comes due, not the next one:
  // the next one is worked out on every read from the repeat rule, so a
  // repeating card never needs a write just because a day went by.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS countdowns (
      id TEXT PRIMARY KEY,
      title VARCHAR(160) NOT NULL,
      target_at TIMESTAMPTZ NOT NULL,
      category VARCHAR(32) NOT NULL DEFAULT 'deadline',
      repeat_rule VARCHAR(16) NOT NULL DEFAULT 'none',
      next_action TEXT NOT NULL DEFAULT '',
      notes TEXT NOT NULL DEFAULT '',
      pinned BOOLEAN NOT NULL DEFAULT FALSE,
      archived BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  await pool.query(`CREATE INDEX IF NOT EXISTS countdowns_target_idx ON countdowns (target_at)`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS calendar_events (
      id TEXT PRIMARY KEY,
      title VARCHAR(200) NOT NULL,
      start_time TIMESTAMPTZ NOT NULL,
      end_time TIMESTAMPTZ NOT NULL,
      notes TEXT,
      type VARCHAR(50) DEFAULT 'meeting',
      done BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // One row per page view. `visitor_id` and `session_id` are random ids the
  // browser made up about itself - they are meaningless outside this table and
  // are never matched against anything.
  await pool.query(`
    CREATE TABLE IF NOT EXISTS visits (
      id TEXT PRIMARY KEY,
      site VARCHAR(120) NOT NULL DEFAULT '',
      visitor_id VARCHAR(64) NOT NULL,
      session_id VARCHAR(64) NOT NULL,
      path TEXT NOT NULL DEFAULT '/',
      title VARCHAR(200) NOT NULL DEFAULT '',
      referrer TEXT NOT NULL DEFAULT '',
      user_agent TEXT NOT NULL DEFAULT '',
      ip VARCHAR(64) NOT NULL DEFAULT '',
      screen VARCHAR(32) NOT NULL DEFAULT '',
      is_returning BOOLEAN NOT NULL DEFAULT FALSE,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  // The live view reads by recency and the "have I seen you before" check reads
  // by visitor, and both run on every page view.
  await pool.query(`CREATE INDEX IF NOT EXISTS visits_last_seen_idx ON visits (last_seen_at DESC)`);
  await pool.query(`CREATE INDEX IF NOT EXISTS visits_visitor_idx ON visits (visitor_id)`);
  // The storage ceiling is enforced newest-first on every recorded view.
  await pool.query(`CREATE INDEX IF NOT EXISTS visits_created_idx ON visits (created_at DESC)`);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS calendar_disabled_recurring_series (
      series_id TEXT PRIMARY KEY,
      disabled_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  await pool.query(`
    CREATE TABLE IF NOT EXISTS calendar_recurring_series_overrides (
      series_id TEXT PRIMARY KEY,
      title VARCHAR(200),
      notes TEXT,
      type VARCHAR(50),
      recurring VARCHAR(50),
      start_hour INTEGER,
      start_min INTEGER,
      end_hour INTEGER,
      end_min INTEGER,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);

  // Recurring daily events - ensure today + next 7 days always have entries
  {
    const disabledResult = await pool.query('SELECT series_id FROM calendar_disabled_recurring_series');
    const disabledSeries = new Set(disabledResult.rows.map(row => row.series_id));
    const overrideResult = await pool.query('SELECT * FROM calendar_recurring_series_overrides');
    const recurringDefinitions = mergeRecurringDefinitions(overrideResult.rows).filter(item => !disabledSeries.has(item.seriesId));
    const pad = n => String(n).padStart(2,'0');
    const toISO = (dateStr, [h, m]) => `${dateStr}T${pad(h)}:${pad(m)}:00-07:00`;
    const now = new Date();
    for (let d = 0; d < 8; d++) {
      const day = new Date(now);
      day.setUTCDate(day.getUTCDate() + d);
      const dateStr = day.toISOString().slice(0, 10);
      for (const r of recurringDefinitions) {
        const id = recurringEventId(dateStr, r.seriesId);
        await pool.query(
          'INSERT INTO calendar_events (id,title,start_time,end_time,notes,type) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (id) DO UPDATE SET title = EXCLUDED.title, start_time = EXCLUDED.start_time, end_time = EXCLUDED.end_time, notes = EXCLUDED.notes, type = EXCLUDED.type',
          [id, r.title, toISO(dateStr, r.s), toISO(dateStr, r.e), r.notes, r.type]
        );
      }
    }
    // Clean up old hardcoded seed events
    await pool.query("DELETE FROM calendar_events WHERE id IN ('seed_farmbot','seed_xam','seed_xpm','seed_xeve')");
    await pool.query("DELETE FROM calendar_events WHERE id ~ '^recur_.*_(xam|xpm|xeve|farmbot_session_night)$'");
  }

  const existingCount = await pool.query('SELECT COUNT(*)::int AS count FROM drops');
  if (existingCount.rows[0].count === 0) {
    const legacyDrops = await loadDropsFromFile();
    if (legacyDrops.length > 0) {
      const client = await pool.connect();
      let broken = null;
      try {
        await client.query('BEGIN');
        for (const drop of legacyDrops) {
          await client.query(
            `
              INSERT INTO drops (id, title, subject, category, project, agent, status, tags, links,
                                 content, priority, done, created_at, updated_at)
              VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$13)
              ON CONFLICT (id) DO NOTHING
            `,
            [
              drop.id,
              drop.title || drop.subject || 'Untitled drop',
              drop.subject || 'General',
              drop.category || drop.subject || 'General',
              drop.project || '',
              drop.agent || '',
              normalizeStatus(drop.status || (drop.done ? 'archived' : 'idea'), 'idea'),
              JSON.stringify(Array.isArray(drop.tags) ? drop.tags : []),
              JSON.stringify(Array.isArray(drop.links) ? drop.links : extractDropLinks(drop.content || '')),
              drop.content,
              drop.priority,
              Boolean(drop.done),
              drop.date || new Date().toISOString(),
            ]
          );
        }
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(rollbackError => { broken = rollbackError; });
        throw error;
      } finally {
        client.release(broken);
      }
    }
  }

  for (const agent of DEFAULT_AGENTS) {
    await pool.query(
      `
        INSERT INTO agents (id, name, role, model, status, source, notes)
        VALUES ($1,$2,$3,$4,$5,$6,$7)
        ON CONFLICT (id) DO NOTHING
      `,
      [agent.id, agent.name, agent.role, agent.model, agent.status, agent.source, agent.notes]
    );
  }
}

function postgresStorageMethods(pool) {
  return {
    async listDrops() {
      const result = await pool.query(`
        SELECT id, title, subject, category, project, agent, status, tags, links,
               content, priority, done, remind_at, created_at AS date, updated_at,
               orchestration_status, orchestration_result, orchestration_error,
               orchestration_session_key, orchestration_claimed_at,
               orchestration_completed_at, orchestration_attempts, orchestration_rank,
               orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
        FROM drops
        ORDER BY updated_at DESC, created_at DESC
      `);
      return result.rows.map(toClientDrop);
    },
    async createDrop(drop, { idempotent = false } = {}) {
      const result = await pool.query(
        `
          INSERT INTO drops (id, title, subject, category, project, agent, status, tags, links,
                             content, priority, done, remind_at, created_at, updated_at,
                             orchestration_status, orchestration_session_key, orchestration_rank)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$14,$15,$16,$17)
          ${idempotent ? 'ON CONFLICT (id) DO NOTHING' : ''}
          RETURNING id, title, subject, category, project, agent, status, tags, links,
                    content, priority, done, remind_at, created_at AS date, updated_at,
                    orchestration_status, orchestration_result, orchestration_error,
                    orchestration_session_key, orchestration_claimed_at,
                    orchestration_completed_at, orchestration_attempts, orchestration_rank,
                    orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
        `,
        [
          drop.id, drop.title, drop.subject, drop.category, drop.project, drop.agent || '',
          normalizeStatus(drop.status, 'idea'), JSON.stringify(drop.tags || []), JSON.stringify(drop.links || []),
          drop.content, drop.priority, Boolean(drop.done), drop.remind_at || null, drop.date,
          drop.orchestration_status || '', drop.orchestration_session_key || '', drop.orchestration_rank || 3,
        ]
      );
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    // See the file-storage note: the guard and the insert are one statement so a
    // duplicate poll cannot slip between them. The partial unique index behind
    // it is the backstop for two writers that reach the INSERT together.
    async createCalendarExecutionGoal(goal) {
      const values = [
        goal.id, goal.title, goal.subject, goal.category, goal.project, goal.agent || '',
        normalizeStatus(goal.status, 'idea'), JSON.stringify(goal.tags || []), JSON.stringify(goal.links || []),
        goal.content, goal.priority, goal.date,
        goal.orchestration_status || '', goal.orchestration_session_key || '', goal.orchestration_rank || 3,
        goal.orchestration_calendar_event_id,
      ];
      try {
        const result = await pool.query(`
          INSERT INTO drops (id, title, subject, category, project, agent, status, tags, links,
                             content, priority, done, remind_at, created_at, updated_at,
                             orchestration_status, orchestration_session_key, orchestration_rank,
                             orchestration_calendar_event_id)
          -- Every parameter is cast explicitly: unlike INSERT ... VALUES, the
          -- SELECT list is typed on its own and cannot borrow the target
          -- columns' types.
          SELECT $1::text, $2::varchar, $3::varchar, $4::varchar, $5::varchar, $6::varchar,
                 $7::varchar, $8::jsonb, $9::jsonb, $10::text, $11::varchar,
                 FALSE, NULL::timestamptz, $12::timestamptz, $12::timestamptz,
                 $13::varchar, $14::text, $15::integer, $16::text
          WHERE NOT EXISTS (
            SELECT 1 FROM drops
            WHERE orchestration_calendar_event_id = $16
              AND orchestration_status IN ('queued', 'running', 'needs_approval')
          )
          RETURNING id, title, subject, category, project, agent, status, tags, links,
                    content, priority, done, remind_at, created_at AS date, updated_at,
                    orchestration_status, orchestration_result, orchestration_error,
                    orchestration_session_key, orchestration_claimed_at,
                    orchestration_completed_at, orchestration_attempts, orchestration_rank,
                    orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
        `, values);
        if (result.rows[0]) return { created: true, goal: toClientDrop(result.rows[0]) };
      } catch (error) {
        // 23505: the index caught a writer that got there first. That is the
        // guard doing its job, not a failure to report upwards.
        if (error.code !== '23505') throw error;
      }
      return { created: false, goal: await this.findCalendarExecutionGoal(goal.orchestration_calendar_event_id) };
    },
    async findCalendarExecutionGoal(eventId) {
      const result = await pool.query(`
        SELECT id, title, subject, category, project, agent, status, tags, links,
               content, priority, done, remind_at, created_at AS date, updated_at,
               orchestration_status, orchestration_result, orchestration_error,
               orchestration_session_key, orchestration_claimed_at,
               orchestration_completed_at, orchestration_attempts, orchestration_rank,
               orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
        FROM drops
        WHERE orchestration_calendar_event_id = $1
        ORDER BY (orchestration_status IN ('queued', 'running', 'needs_approval')) DESC,
                 updated_at DESC
        LIMIT 1
      `, [eventId]);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async cancelCalendarExecutionGoal(eventId) {
      const result = await pool.query(`
        UPDATE drops
        SET orchestration_status = 'failed', status = 'reviewing',
            orchestration_error = 'Cancelled from the calendar before Penny claimed it.',
            orchestration_completed_at = NOW(), updated_at = NOW()
        WHERE orchestration_calendar_event_id = $1 AND orchestration_status = 'queued'
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `, [eventId]);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async claimOrchestrationGoal() {
      const result = await pool.query(`
        UPDATE drops
        SET orchestration_status = 'running', orchestration_claimed_at = NOW(),
            orchestration_attempts = orchestration_attempts + 1, updated_at = NOW()
        WHERE id = (
          SELECT id FROM drops
          WHERE agent = 'oss' AND subject = 'Mission Control' AND priority = 'urgent'
            AND (orchestration_status = 'queued' OR
                 (orchestration_status = 'running' AND orchestration_attempts < ${MAX_CLAIM_ATTEMPTS} AND id NOT LIKE 'goal-news-%' AND orchestration_claimed_at < NOW() - INTERVAL '20 minutes'))
          ORDER BY orchestration_rank DESC, created_at ASC
          FOR UPDATE SKIP LOCKED
          LIMIT 1
        )
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async failAbandonedGoals() {
      const result = await pool.query(`
        UPDATE drops
        SET orchestration_status = 'failed', status = 'reviewing', orchestration_error = $1,
            orchestration_completed_at = NOW(), updated_at = NOW()
        WHERE agent = 'oss' AND subject = 'Mission Control' AND orchestration_status = 'running'
          AND id NOT LIKE 'goal-news-%' AND orchestration_attempts >= $2::integer
          AND COALESCE(orchestration_claimed_at, 'epoch'::timestamptz) < NOW() - ($3::integer * INTERVAL '1 second')
        RETURNING *
      `, [ABANDONED_GOAL_ERROR, MAX_CLAIM_ATTEMPTS, ABANDONED_CLAIM_MS / 1000]);
      return result.rows.map(row => toClientDrop({ ...row, date: row.created_at }));
    },
    async approveOrchestrationGoal(id) {
      const result = await pool.query(`
        UPDATE drops
        SET orchestration_status = 'queued', orchestration_build_approved = TRUE,
            orchestration_approved_at = NOW(), updated_at = NOW()
        WHERE id = $1 AND agent = 'oss' AND subject = 'Mission Control'
          AND orchestration_status = 'needs_approval'
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `, [id]);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async editMissionGoal(id, patch) {
      if (isNewsGoal(id)) return null;
      const result = await pool.query(`
        UPDATE drops
        SET title = $2, content = $3, links = $4, priority = $5, updated_at = NOW()
        WHERE id = $1 AND agent = 'oss' AND subject = 'Mission Control'
          AND orchestration_status NOT IN ('running', 'completed')
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `, [id, patch.title, patch.content, JSON.stringify(patch.links || []), patch.priority]);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async deleteMissionGoal(id) {
      if (isNewsGoal(id)) return { deleted: false, reason: 'integration' };
      const result = await pool.query(`
        DELETE FROM drops
        WHERE id = $1 AND agent = 'oss' AND subject = 'Mission Control'
          AND (orchestration_status <> 'running'
               OR COALESCE(orchestration_claimed_at, 'epoch'::timestamptz) < NOW() - INTERVAL '20 minutes')
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `, [id]);
      if (result.rows[0]) return { deleted: true, goal: toClientDrop(result.rows[0]) };
      // Nothing deleted is either "no such goal" or "Penny is holding it", and
      // the caller answers those differently.
      const existing = await pool.query(
        `SELECT id FROM drops WHERE id = $1 AND agent = 'oss' AND subject = 'Mission Control'`, [id]
      );
      return { deleted: false, reason: existing.rows[0] ? 'running' : 'missing' };
    },
    async setMissionGoalState(id, { from, status, priority }) {
      if (isNewsGoal(id)) return null;
      const result = await pool.query(`
        UPDATE drops
        SET orchestration_status = $2::varchar, priority = $3::varchar, updated_at = NOW()
        WHERE id = $1 AND agent = 'oss' AND subject = 'Mission Control'
          AND orchestration_status = ANY($4::text[])
          AND NOT (orchestration_status = 'running'
                   AND COALESCE(orchestration_claimed_at, 'epoch'::timestamptz) >= NOW() - INTERVAL '20 minutes')
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `, [id, status, priority, from]);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async reorderMissionGoals(ids) {
      if (!ids.length) return true;
      await pool.query(`
        UPDATE drops AS goal
        SET orchestration_rank = ordering.rank
        FROM (
          SELECT id, $2::integer - ordinality::integer + 1 AS rank
          FROM unnest($1::text[]) WITH ORDINALITY AS ordered(id, ordinality)
        ) AS ordering
        WHERE goal.id = ordering.id AND goal.agent = 'oss' AND goal.subject = 'Mission Control'
          AND goal.orchestration_status <> 'completed'
      `, [ids, ids.length]);
      return true;
    },
    async updateOrchestrationGoal(id, patch, attempt = null) {
      const result = await pool.query(`
        UPDATE drops
        -- $2 is cast on every use. Assigned to a varchar column and compared to
        -- a string literal in the same statement, an uncast parameter makes
        -- PostgreSQL deduce two different types for it and reject the whole
        -- statement ("inconsistent types deduced for parameter $2") - which took
        -- every result write-back with it.
        SET orchestration_status = $2::varchar, orchestration_result = $3,
            orchestration_error = $4, orchestration_completed_at = $5, updated_at = NOW(),
            status = CASE WHEN $2::varchar = 'completed' THEN 'done'
                          WHEN $2::varchar = 'failed' THEN 'reviewing'
                          ELSE status END,
            done = CASE WHEN $2::varchar = 'completed' THEN TRUE ELSE done END
        WHERE id = $1 AND agent = 'oss' AND subject = 'Mission Control'
          AND ($6::boolean = FALSE OR (orchestration_status = 'running' AND orchestration_attempts = $7::integer))
        RETURNING id, title, subject, category, project, agent, status, tags, links,
                  content, priority, done, remind_at, created_at AS date, updated_at,
                  orchestration_status, orchestration_result, orchestration_error,
                  orchestration_session_key, orchestration_claimed_at,
                  orchestration_completed_at, orchestration_attempts, orchestration_rank,
                  orchestration_build_approved, orchestration_approved_at, orchestration_calendar_event_id
      `, [id, patch.orchestration_status, patch.orchestration_result || '', patch.orchestration_error || '', patch.orchestration_completed_at || null, isNewsGoal(id), attempt]);
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async deleteDrop(id) {
      if (isNewsGoal(id)) return false;
      const result = await pool.query('DELETE FROM drops WHERE id = $1', [id]);
      return result.rowCount > 0;
    },
    async deleteDrops(ids) {
      const live = ids.filter(id => !isNewsGoal(id));
      if (!live.length) return 0;
      const result = await pool.query('DELETE FROM drops WHERE id = ANY($1::text[])', [live]);
      return result.rowCount;
    },
    async moveDrops(ids, subject) {
      const live = ids.filter(id => !isNewsGoal(id));
      if (!live.length) return 0;
      const result = await pool.query(
        'UPDATE drops SET subject = $2, category = $2, updated_at = NOW() WHERE id = ANY($1::text[])',
        [live, subject]
      );
      return result.rowCount;
    },
    async updateDropDone(id, done) {
      if (isNewsGoal(id)) return null;
      const nextStatus = done ? 'archived' : 'idea';
      const result = await pool.query(
        `
          UPDATE drops
          SET done = $2, status = $3, updated_at = NOW()
          WHERE id = $1
          RETURNING id, title, subject, category, project, agent, status, tags, links,
                    content, priority, done, remind_at, created_at AS date, updated_at
        `,
        [id, done, nextStatus]
      );
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async updateDrop(id, patch) {
      if (isNewsGoal(id)) return null;
      const allowed = {
        title: 'title',
        subject: 'subject',
        category: 'category',
        project: 'project',
        agent: 'agent',
        status: 'status',
        tags: 'tags',
        links: 'links',
        content: 'content',
        priority: 'priority',
        done: 'done',
        remind_at: 'remind_at',
      };
      const sets = [];
      const values = [id];
      for (const [key, column] of Object.entries(allowed)) {
        if (patch[key] === undefined) continue;
        values.push(key === 'tags' || key === 'links' ? JSON.stringify(patch[key] || []) : patch[key]);
        sets.push(`${column} = $${values.length}`);
      }
      if (!sets.length) return null;
      const result = await pool.query(
        `
          UPDATE drops
          SET ${sets.join(', ')}, updated_at = NOW()
          WHERE id = $1
          RETURNING id, title, subject, category, project, agent, status, tags, links,
                    content, priority, done, remind_at, created_at AS date, updated_at
        `,
        values
      );
      return result.rows[0] ? toClientDrop(result.rows[0]) : null;
    },
    async listProjects() {
      const result = await pool.query('SELECT * FROM projects ORDER BY name ASC');
      return result.rows;
    },
    async createProject(project) {
      const id = `proj-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`;
      const result = await pool.query(
        `
          INSERT INTO projects (id, name, slug, description, github_repo, railway_url, local_path, status, current_branch, last_commit, next_action)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
          RETURNING *
        `,
        [
          id, project.name, project.slug, project.description || '', project.github_repo || '',
          project.railway_url || '', project.local_path || '', project.status || '',
          project.current_branch || '', project.last_commit || '', project.next_action || ''
        ]
      );
      return result.rows[0];
    },
    async updateProject(id, patch) {
      const allowed = ['name', 'slug', 'description', 'github_repo', 'railway_url', 'local_path', 'status', 'current_branch', 'last_commit', 'next_action'];
      const sets = [];
      const values = [id];
      for (const key of allowed) {
        if (patch[key] === undefined) continue;
        values.push(patch[key]);
        sets.push(`${key} = $${values.length}`);
      }
      if (!sets.length) return null;
      const result = await pool.query(`UPDATE projects SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING *`, values);
      return result.rows[0] || null;
    },
    async deleteProject(id) {
      const result = await pool.query('DELETE FROM projects WHERE id = $1', [id]);
      return result.rowCount > 0;
    },
    async getProjectOverview(id) {
      const projectResult = await pool.query('SELECT * FROM projects WHERE id = $1 OR slug = $1', [id]);
      const project = projectResult.rows[0];
      if (!project) return null;
      const dropsResult = await pool.query(
        `SELECT id, title, subject, category, project, agent, status, tags, links, content, priority, done, remind_at, created_at AS date, updated_at
         FROM drops WHERE project = $1 OR project = $2 ORDER BY updated_at DESC`,
        [project.name, project.slug]
      );
      const memoriesResult = await pool.query(
        'SELECT id, agent, content, created_at AS date, updated_at FROM memories WHERE content ILIKE $1 ORDER BY created_at DESC LIMIT 25',
        [`%${project.name}%`]
      );
      return {
        project,
        drops: dropsResult.rows.map(toClientDrop),
        memories: memoriesResult.rows,
        prompts: [],
        links: [project.github_repo, project.railway_url].filter(Boolean),
      };
    },
    async listAgents() {
      const result = await pool.query('SELECT * FROM agents ORDER BY name ASC');
      return result.rows;
    },
    async createAgent(agent) {
      const result = await pool.query(
        `
          INSERT INTO agents (id, name, role, model, status, current_task_id, current_project_id, source, cost_tokens_today, notes)
          VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
          RETURNING *
        `,
        [
          agent.id, agent.name, agent.role || '', agent.model || '', agent.status || 'idle',
          agent.current_task_id || '', agent.current_project_id || '', agent.source || '',
          agent.cost_tokens_today || 0, agent.notes || ''
        ]
      );
      return result.rows[0];
    },
    async updateAgent(id, patch) {
      const allowed = ['name', 'role', 'model', 'status', 'current_task_id', 'current_project_id', 'source', 'cost_tokens_today', 'notes'];
      const sets = [];
      const values = [id];
      for (const key of allowed) {
        if (patch[key] === undefined) continue;
        values.push(patch[key]);
        sets.push(`${key} = $${values.length}`);
      }
      if (!sets.length) return null;
      const result = await pool.query(`UPDATE agents SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $1 RETURNING *`, values);
      return result.rows[0] || null;
    },
    async heartbeatAgent(id) {
      const result = await pool.query(
        `UPDATE agents SET last_heartbeat = NOW(), status = 'running', updated_at = NOW() WHERE id = $1 RETURNING *`,
        [id]
      );
      return result.rows[0] || null;
    },
    async assignAgent(id, assignment) {
      const result = await pool.query(
        `
          UPDATE agents
          SET current_task_id = $2, current_project_id = $3, status = $4, updated_at = NOW()
          WHERE id = $1
          RETURNING *
        `,
        [
          id,
          cleanText(assignment.taskId || assignment.task_id, 200),
          cleanText(assignment.projectId || assignment.project_id, 200),
          cleanText(assignment.status, 30).toLowerCase() || 'running'
        ]
      );
      return result.rows[0] || null;
    },
    async listMemories() {
      const result = await pool.query(`
        SELECT id, agent, content, created_at AS date, updated_at
        FROM memories
        ORDER BY created_at DESC
      `);
      return result.rows;
    },
    async createMemory(mem) {
      const result = await pool.query(
        `
          INSERT INTO memories (id, agent, content, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $4)
          RETURNING id, agent, content, created_at AS date, updated_at
        `,
        [mem.id, mem.agent, mem.content, mem.date]
      );
      return result.rows[0];
    },
    async upsertMemory(mem) {
      const result = await pool.query(
        `
          INSERT INTO memories (id, agent, content, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $4)
          ON CONFLICT (id) DO UPDATE
          SET agent = EXCLUDED.agent, content = EXCLUDED.content, updated_at = NOW()
          RETURNING id, agent, content, created_at AS date, updated_at
        `,
        [mem.id, mem.agent, mem.content, mem.date]
      );
      return result.rows[0];
    },
    async updateMemory(id, content) {
      const result = await pool.query(
        `
          UPDATE memories
          SET content = $2, updated_at = NOW()
          WHERE id = $1
          RETURNING id, agent, content, created_at AS date, updated_at
        `,
        [id, content]
      );
      return result.rows[0] || null;
    },
    async deleteMemory(id) {
      const result = await pool.query('DELETE FROM memories WHERE id = $1', [id]);
      return result.rowCount > 0;
    },
    async listStreaks() {
      const streaksResult = await pool.query(`
        SELECT id, name, type, color, notes, archived, created_at, updated_at
        FROM streaks
        ORDER BY created_at ASC
      `);
      const daysResult = await pool.query('SELECT streak_id, day FROM streak_days');
      const byStreak = new Map();
      daysResult.rows.forEach(row => {
        const list = byStreak.get(row.streak_id) || [];
        list.push(row.day);
        byStreak.set(row.streak_id, list);
      });
      return streaksResult.rows.map(row => toClientStreak(row, byStreak.get(row.id) || []));
    },
    async createStreak(streak) {
      const result = await pool.query(
        `
          INSERT INTO streaks (id, name, type, color, notes, archived, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $7)
          RETURNING id, name, type, color, notes, archived, created_at, updated_at
        `,
        [streak.id, streak.name, streak.type, streak.color, streak.notes, streak.archived, streak.created_at]
      );
      return toClientStreak(result.rows[0]);
    },
    async updateStreak(id, patch) {
      const result = await pool.query(
        `
          UPDATE streaks SET
            name = COALESCE($2, name),
            type = COALESCE($3, type),
            color = COALESCE($4, color),
            notes = COALESCE($5, notes),
            archived = COALESCE($6, archived),
            updated_at = NOW()
          WHERE id = $1
          RETURNING id, name, type, color, notes, archived, created_at, updated_at
        `,
        [
          id,
          patch.name === undefined ? null : patch.name,
          patch.type === undefined ? null : patch.type,
          patch.color === undefined ? null : patch.color,
          patch.notes === undefined ? null : patch.notes,
          patch.archived === undefined ? null : patch.archived,
        ]
      );
      if (!result.rows[0]) return null;
      const days = await pool.query('SELECT day FROM streak_days WHERE streak_id = $1', [id]);
      return toClientStreak(result.rows[0], days.rows.map(row => row.day));
    },
    async deleteStreak(id) {
      const result = await pool.query('DELETE FROM streaks WHERE id = $1', [id]);
      return result.rowCount > 0;
    },
    async listCountdowns() {
      const result = await pool.query(`
        SELECT id, title, target_at, category, repeat_rule, next_action, notes, pinned, archived, created_at, updated_at
        FROM countdowns
        ORDER BY target_at ASC
      `);
      return result.rows.map(toClientCountdown);
    },
    async createCountdown(countdown) {
      const result = await pool.query(
        `
          INSERT INTO countdowns
            (id, title, target_at, category, repeat_rule, next_action, notes, pinned, archived, created_at, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $10)
          RETURNING id, title, target_at, category, repeat_rule, next_action, notes, pinned, archived, created_at, updated_at
        `,
        [
          countdown.id,
          countdown.title,
          countdown.target_at,
          countdown.category,
          countdown.repeat,
          countdown.next_action,
          countdown.notes,
          countdown.pinned,
          countdown.archived,
          countdown.created_at,
        ]
      );
      return toClientCountdown(result.rows[0]);
    },
    async updateCountdown(id, patch) {
      const result = await pool.query(
        `
          UPDATE countdowns SET
            title = COALESCE($2, title),
            target_at = COALESCE($3, target_at),
            category = COALESCE($4, category),
            repeat_rule = COALESCE($5, repeat_rule),
            next_action = COALESCE($6, next_action),
            notes = COALESCE($7, notes),
            pinned = COALESCE($8, pinned),
            archived = COALESCE($9, archived),
            updated_at = NOW()
          WHERE id = $1
          RETURNING id, title, target_at, category, repeat_rule, next_action, notes, pinned, archived, created_at, updated_at
        `,
        [
          id,
          patch.title === undefined ? null : patch.title,
          patch.target_at === undefined ? null : patch.target_at,
          patch.category === undefined ? null : patch.category,
          patch.repeat === undefined ? null : patch.repeat,
          patch.next_action === undefined ? null : patch.next_action,
          patch.notes === undefined ? null : patch.notes,
          patch.pinned === undefined ? null : patch.pinned,
          patch.archived === undefined ? null : patch.archived,
        ]
      );
      return result.rows[0] ? toClientCountdown(result.rows[0]) : null;
    },
    async deleteCountdown(id) {
      const result = await pool.query('DELETE FROM countdowns WHERE id = $1', [id]);
      return result.rowCount > 0;
    },
    async listStreakDays(range = {}) {
      const conditions = [];
      const params = [];
      if (range.from) { params.push(range.from); conditions.push(`day >= $${params.length}`); }
      if (range.to) { params.push(range.to); conditions.push(`day <= $${params.length}`); }
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await pool.query(
        `SELECT streak_id, day, note, created_at FROM streak_days ${where} ORDER BY day ASC`,
        params
      );
      return result.rows;
    },
    async markStreakDay(streakId, day, note) {
      const exists = await pool.query('SELECT 1 FROM streaks WHERE id = $1', [streakId]);
      if (!exists.rowCount) return null;
      const result = await pool.query(
        `
          INSERT INTO streak_days (streak_id, day, note)
          VALUES ($1, $2, $3)
          ON CONFLICT (streak_id, day) DO UPDATE SET note = EXCLUDED.note
          RETURNING streak_id, day, note, created_at
        `,
        [streakId, day, note]
      );
      return result.rows[0];
    },
    async unmarkStreakDay(streakId, day) {
      const result = await pool.query('DELETE FROM streak_days WHERE streak_id = $1 AND day = $2', [streakId, day]);
      return result.rowCount > 0;
    },
    async getAppSetting(key) {
      const result = await pool.query('SELECT value FROM app_settings WHERE key = $1', [key]);
      return result.rows[0] ? result.rows[0].value : null;
    },
    async setAppSetting(key, value) {
      await pool.query(
        `
          INSERT INTO app_settings (key, value, updated_at)
          VALUES ($1, $2, NOW())
          ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()
        `,
        [key, String(value)]
      );
    },
    async deleteAppSetting(key) {
      const result = await pool.query('DELETE FROM app_settings WHERE key = $1', [key]);
      return result.rowCount > 0;
    },
    async listCalendarEvents() {
      const result = await pool.query('SELECT * FROM calendar_events ORDER BY start_time ASC');
      return result.rows.map(toClientCalendarEvent);
    },
    async createCalendarEvent(ev) {
      const id = 'evt_' + Date.now() + '_' + Math.random().toString(36).slice(2,7);
      await pool.query('INSERT INTO calendar_events (id,title,start_time,end_time,notes,type) VALUES ($1,$2,$3,$4,$5,$6)',
        [id, ev.title, ev.start, ev.end, ev.notes || '', ev.type || 'meeting']);
      return id;
    },
    async deleteCalendarEvent(id) {
      const result = await pool.query('DELETE FROM calendar_events WHERE id=$1', [id]);
      return result.rowCount > 0;
    },
    async deleteRecurringSeries(seriesId) {
      if (!KNOWN_RECURRING_SERIES.has(seriesId)) return false;
      await pool.query(
        'INSERT INTO calendar_disabled_recurring_series (series_id) VALUES ($1) ON CONFLICT (series_id) DO NOTHING',
        [seriesId]
      );
      await pool.query(
        'DELETE FROM calendar_events WHERE id ~ $1',
        ['^recur_[0-9]{4}-[0-9]{2}-[0-9]{2}_' + seriesId + '$']
      );
      return true;
    },
    async patchRecurringSeries(seriesId, body) {
      if (!KNOWN_RECURRING_SERIES.has(seriesId)) return null;
      const patch = buildRecurringOverridePatch(body);
      const existingResult = await pool.query('SELECT * FROM calendar_recurring_series_overrides WHERE series_id = $1', [seriesId]);
      const currentOverride = existingResult.rows[0] || { series_id: seriesId };
      const nextOverride = Object.assign({}, currentOverride, patch, { series_id: seriesId });
      await pool.query(
        `
          INSERT INTO calendar_recurring_series_overrides
          (series_id, title, notes, type, recurring, start_hour, start_min, end_hour, end_min, updated_at)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, NOW())
          ON CONFLICT (series_id) DO UPDATE SET
            title = EXCLUDED.title,
            notes = EXCLUDED.notes,
            type = EXCLUDED.type,
            recurring = EXCLUDED.recurring,
            start_hour = EXCLUDED.start_hour,
            start_min = EXCLUDED.start_min,
            end_hour = EXCLUDED.end_hour,
            end_min = EXCLUDED.end_min,
            updated_at = NOW()
        `,
        [
          seriesId,
          nextOverride.title || null,
          nextOverride.notes !== undefined ? nextOverride.notes : null,
          nextOverride.type || null,
          nextOverride.recurring || null,
          nextOverride.start_hour !== undefined ? nextOverride.start_hour : null,
          nextOverride.start_min !== undefined ? nextOverride.start_min : null,
          nextOverride.end_hour !== undefined ? nextOverride.end_hour : null,
          nextOverride.end_min !== undefined ? nextOverride.end_min : null
        ]
      );

      const mergedDefinition = applyRecurringOverride(
        RECURRING_CALENDAR_EVENTS.find(item => item.seriesId === seriesId),
        nextOverride
      );
      const idPattern = '^recur_[0-9]{4}-[0-9]{2}-[0-9]{2}_' + seriesId + '$';
      const existingRows = await pool.query('SELECT id FROM calendar_events WHERE id ~ $1', [idPattern]);
      const pad = n => String(n).padStart(2, '0');
      const toISO = (dateStr, pair) => `${dateStr}T${pad(pair[0])}:${pad(pair[1])}:00-07:00`;
      for (const row of existingRows.rows) {
        const dateStr = row.id.slice(6, 16);
        await pool.query(
          'UPDATE calendar_events SET title = $2, start_time = $3, end_time = $4, notes = $5, type = $6 WHERE id = $1',
          [row.id, mergedDefinition.title, toISO(dateStr, mergedDefinition.s), toISO(dateStr, mergedDefinition.e), mergedDefinition.notes, mergedDefinition.type]
        );
      }
      return nextOverride;
    },
    async patchCalendarEvent(id, body) {
      if (body.done !== undefined) await pool.query('UPDATE calendar_events SET done=$1 WHERE id=$2', [body.done, id]);
      if (body.title) await pool.query('UPDATE calendar_events SET title=$1 WHERE id=$2', [body.title, id]);
      if (body.notes !== undefined) await pool.query('UPDATE calendar_events SET notes=$1 WHERE id=$2', [body.notes || '', id]);
      if (body.start) await pool.query('UPDATE calendar_events SET start_time=$1 WHERE id=$2', [body.start, id]);
      if (body.end) await pool.query('UPDATE calendar_events SET end_time=$1 WHERE id=$2', [body.end, id]);
      if (body.type) await pool.query('UPDATE calendar_events SET type=$1 WHERE id=$2', [body.type, id]);
    },
    async hasVisitor(visitorId) {
      const result = await pool.query('SELECT 1 FROM visits WHERE visitor_id = $1 LIMIT 1', [visitorId]);
      return result.rowCount > 0;
    },
    async recordVisit(visit) {
      await pool.query(
        `INSERT INTO visits (id, site, visitor_id, session_id, path, title, referrer, user_agent, ip, screen, is_returning, created_at, last_seen_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $12)`,
        [visit.id, visit.site, visit.visitor_id, visit.session_id, visit.path, visit.title, visit.referrer,
          visit.user_agent, visit.ip, visit.screen, visit.is_returning, visit.created_at]
      );
      await pool.query(
        `DELETE FROM visits WHERE id IN (
           SELECT id FROM visits ORDER BY created_at DESC OFFSET $1
         )`,
        [VISIT_MAX_STORED_ROWS]
      );
      return visit;
    },
    async touchVisit(visitorId, sessionId, seenAt) {
      // The newest row wins: a ping means "still on the page I last opened".
      const result = await pool.query(
        `UPDATE visits SET last_seen_at = $3
         WHERE id = (
           SELECT id FROM visits WHERE visitor_id = $1 AND session_id = $2
           ORDER BY created_at DESC LIMIT 1
         )
         RETURNING id`,
        [visitorId, sessionId, seenAt]
      );
      return result.rows[0] || null;
    },
    async listVisits({ since, site, limit }) {
      const conditions = [];
      const params = [];
      if (since) {
        params.push(since.toISOString());
        conditions.push(`last_seen_at >= $${params.length}`);
      }
      if (site) {
        params.push(site);
        conditions.push(`site = $${params.length}`);
      }
      params.push(limit);
      const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
      const result = await pool.query(
        `SELECT id, site, visitor_id, session_id, path, title, referrer, user_agent, ip, screen, is_returning, created_at, last_seen_at
         FROM visits ${where} ORDER BY created_at DESC LIMIT $${params.length}`,
        params
      );
      return result.rows;
    },
    async listVisitSites() {
      const result = await pool.query(`SELECT DISTINCT site FROM visits WHERE site <> '' ORDER BY site`);
      return result.rows.map(row => row.site);
    },
    async pruneVisits(before) {
      const expired = await pool.query('DELETE FROM visits WHERE created_at < $1', [before.toISOString()]);
      const overflow = await pool.query(
        `DELETE FROM visits WHERE id IN (
           SELECT id FROM visits ORDER BY created_at DESC OFFSET $1
         )`,
        [VISIT_MAX_STORED_ROWS]
      );
      return expired.rowCount + overflow.rowCount;
    },
    async clearVisits() {
      const result = await pool.query('DELETE FROM visits');
      return result.rowCount;
    },
  };
}

// Waits out a database that is briefly unreachable: a restart, or Railway's
// private DNS not answering yet in a new container. Anything else - a wrong
// password, a failed migration - is reported at once.
async function connectPostgresAtStartup() {
  // createStorage() is called near the top of this file, before the settings
  // further down exist. Yielding once lets the rest of the file load first.
  await null;
  const deadline = Date.now() + POSTGRES_STARTUP_WAIT_MS;
  for (let delay = 1000; ; delay = Math.min(delay * 2, 10000)) {
    try {
      return await createPostgresStorage();
    } catch (error) {
      if (!isDatabaseUnavailable(error) || lifecycle.shuttingDown || Date.now() + delay > deadline) throw error;
      console.error(`PostgreSQL: not reachable at startup (${describeDatabaseError(error)}); trying again in ${delay / 1000}s.`);
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

async function createStorage() {
  const isProduction = process.env.NODE_ENV === 'production'
    || Boolean(process.env.RAILWAY_ENVIRONMENT || process.env.RAILWAY_ENVIRONMENT_NAME);
  if (isProduction && !process.env.DATABASE_URL) {
    throw new Error('Persistent PostgreSQL storage is required in production; DATABASE_URL is not set.');
  }
  try {
    const postgres = isProduction ? await connectPostgresAtStartup() : await createPostgresStorage();
    storageKind = postgres ? 'postgres' : 'file';
    const storage = postgres || createFileStorage();
    await storage.deleteAppSetting('google_calendar_account');
    return storage;
  } catch (error) {
    if (isProduction) {
      throw new Error(`Persistent PostgreSQL storage is required in production: ${describeDatabaseError(error)}`);
    }
    console.error(`Failed to initialize PostgreSQL storage (${describeDatabaseError(error)}). Falling back to file storage outside production.`);
    storageKind = 'file';
    const storage = createFileStorage();
    await storage.deleteAppSetting('google_calendar_account');
    return storage;
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
};

// A URL is a page if it names no file extension, or names an .html one. Those
// fall back to the app shell when they miss, because a deep link into a view
// should still land somewhere. Everything else is an asset, and a missing
// asset is an error, not a page.
function isPageRequest(filePath) {
  const ext = path.extname(filePath);
  return ext === '' || ext === '.html';
}

// Static files used to go out whole on every navigation: "no-cache" asks the
// browser to revalidate, but with no validator it had nothing to revalidate
// with, so each page load re-downloaded 400-600 KB uncompressed. Each file now
// carries an ETag (answered with 304 when it has not changed) and text goes out
// gzipped. Both are kept per file until its mtime or size changes; the
// allowlist in static-files.js bounds how many files that can be.
const STATIC_GZIP_MIN_BYTES = 1024;
const staticFileCache = new Map();

async function loadStaticFile(filePath) {
  const stat = await fs.stat(filePath);
  if (!stat.isFile()) throw Object.assign(new Error('Not a file'), { code: 'ENOENT' });
  const cached = staticFileCache.get(filePath);
  if (cached && cached.mtimeMs === stat.mtimeMs && cached.size === stat.size) return cached;
  const data = await fs.readFile(filePath);
  const entry = {
    mtimeMs: stat.mtimeMs,
    size: stat.size,
    data,
    // Weak, because the gzipped and plain bodies share it.
    etag: `W/"${crypto.createHash('sha1').update(data).digest('base64url')}"`,
    gzip: null,
  };
  staticFileCache.set(filePath, entry);
  return entry;
}

function etagMatches(header, etag) {
  if (!header) return false;
  return String(header).split(',').some(tag => {
    const candidate = tag.trim();
    return candidate === '*' || candidate.replace(/^W\//, '') === etag.replace(/^W\//, '');
  });
}

function isCompressibleType(contentType) {
  return /^(text\/|application\/(json|javascript)|image\/svg\+xml)/.test(contentType);
}

function sendStaticFile(req, res, file, contentType, cacheControl) {
  const headers = {
    'Content-Type': contentType,
    'Cache-Control': cacheControl,
    ETag: file.etag,
    Vary: 'Accept-Encoding',
  };
  if (etagMatches(req.headers['if-none-match'], file.etag)) {
    res.writeHead(304, headers);
    res.end();
    return;
  }
  let body = file.data;
  if (
    body.length >= STATIC_GZIP_MIN_BYTES
    && isCompressibleType(contentType)
    && /\bgzip\b/i.test(String(req.headers['accept-encoding'] || ''))
  ) {
    if (!file.gzip) file.gzip = zlib.gzipSync(body);
    body = file.gzip;
    headers['Content-Encoding'] = 'gzip';
  }
  headers['Content-Length'] = body.length;
  res.writeHead(200, headers);
  res.end(body);
}

async function handleStatic(req, res, pathname) {
  let decodedPath;
  try {
    decodedPath = decodeURIComponent(pathname);
  } catch {
    // A malformed escape (/%E0%A4%A) is a bad request, not a server fault.
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
    res.end('Bad Request');
    return;
  }
  const relativePath = pathname === '/' || pathname === '/index.html'
    ? 'index.html'
    : decodedPath.replace(/^\/+/, '');
  const filePath = path.normalize(path.join(__dirname, relativePath));

  if (filePath !== __dirname && !filePath.startsWith(__dirname + path.sep)) {
    sendJson(res, 403, { error: 'Forbidden' });
    return;
  }

  try {
    // dist/ holds the server's own modules and, without DATABASE_URL, its data
    // files too. Only page assets are served; anything else is answered as if
    // it were not there (see static-files.js).
    if (!isServableStaticPath(path.relative(__dirname, filePath))) {
      throw Object.assign(new Error('Not a static asset'), { code: 'ENOENT' });
    }
    const file = await loadStaticFile(filePath);

    // Static assets carried no cache headers at all, so browsers fell back to
    // heuristic caching and the ?v= query was the only cache-buster — forget to
    // bump it and a stale stylesheet pairs with fresh markup. Revalidate
    // instead, against the ETag sendStaticFile attaches.
    sendStaticFile(
      req,
      res,
      file,
      MIME_TYPES[path.extname(filePath)] || 'text/plain; charset=utf-8',
      pathname === '/platform-watch.html' ? 'no-store' : 'no-cache',
    );
  } catch (error) {
    // Every miss used to answer with index.html at 200, assets included. A
    // half-deployed build then failed silently: the browser asked for
    // resets.css, got a page, applied none of it, and the screen looked like an
    // older version of the app rather than a broken one. A stylesheet or script
    // that is not there now says so, in the status and in the server log.
    // A missing Platform Watch deployment must not look like another app page.
    if (!isPageRequest(filePath) || pathname === '/platform-watch.html') {
      console.warn(`Static file missing: ${pathname}`);
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
      res.end('Not Found');
      return;
    }

    try {
      const file = await loadStaticFile(path.join(__dirname, 'index.html'));
      sendStaticFile(req, res, file, 'text/html; charset=utf-8', 'no-cache');
    } catch (fallbackError) {
      sendJson(res, 500, { error: 'Unable to load application shell.' });
    }
  }
}

// -- GOOGLE CALENDAR INTEGRATION --------------------------------

const GOOGLE_REFRESH_TOKEN_SETTING = 'google_calendar_refresh_token';
const CALENDAR_EVENT_META_SETTING = 'calendar_event_meta';
const CALENDAR_PREFERENCES_SETTING = 'calendar_scheduling_preferences';
const GOOGLE_OAUTH_STATE_TTL_MS = 10 * 60 * 1000;
const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
];
let gcalToken = null; // { access_token, expires_at }

function hasGcalClientCredentials() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}

// The single gate for anything holding personal Office data. It is default-deny:
// an unconfigured passphrase is a misconfiguration on a deployed host, not an
// invitation, so it answers 503 there rather than waving the request through.
// Only an undeployed developer machine may run without a passphrase.
function requireOfficeAuth(req, res, message = 'Unlock Agent Office to use the calendar.') {
  if (!PASSPHRASE_HASH) {
    if (IS_DEPLOYED) {
      sendJson(res, 503, {
        error: 'Agent Office auth is not configured. Set DROPS_PASSPHRASE_HASH or DROPS_PASSPHRASE.',
      });
      return false;
    }
    return true;
  }
  if (getSession(req)) return true;
  sendJson(res, 401, { error: message });
  return false;
}

function requireCalendarSetupAuth(req, res) {
  return requireOfficeAuth(req, res, 'Unlock Agent Office before changing the Google Calendar connection.');
}

function gcalEncryptionKey() {
  const material = process.env.CALENDAR_TOKEN_ENCRYPTION_KEY || process.env.GOOGLE_CLIENT_SECRET || '';
  if (!material) {
    const error = new Error('Google Calendar token encryption is not configured.');
    error.statusCode = 503;
    throw error;
  }
  return crypto.createHash('sha256').update(`agent-office:gcal:${material}`, 'utf8').digest();
}

function encryptGcalSecret(value) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', gcalEncryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(String(value), 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return ['v1', iv.toString('base64url'), tag.toString('base64url'), encrypted.toString('base64url')].join('.');
}

function decryptGcalSecret(value) {
  const [version, ivValue, tagValue, encryptedValue] = String(value || '').split('.');
  if (version !== 'v1' || !ivValue || !tagValue || !encryptedValue) {
    throw new Error('Stored Google Calendar credential is invalid.');
  }
  const decipher = crypto.createDecipheriv(
    'aes-256-gcm',
    gcalEncryptionKey(),
    Buffer.from(ivValue, 'base64url')
  );
  decipher.setAuthTag(Buffer.from(tagValue, 'base64url'));
  return Buffer.concat([
    decipher.update(Buffer.from(encryptedValue, 'base64url')),
    decipher.final(),
  ]).toString('utf8');
}

async function getStoredGcalSecret(key) {
  const storage = await storageReady;
  const encrypted = await storage.getAppSetting(key);
  if (!encrypted) return '';
  return decryptGcalSecret(encrypted);
}

async function setStoredGcalSecret(key, value) {
  const storage = await storageReady;
  await storage.setAppSetting(key, encryptGcalSecret(value));
}

async function deleteStoredGcalSecret(key) {
  const storage = await storageReady;
  return storage.deleteAppSetting(key);
}

// ── Agent Office event metadata store ──────────────────────────────────────
//
// Keyed by the same event id the client uses ("gcal:<googleId>" for Google
// events, the local row id otherwise). This is the authoritative copy; Google
// extendedProperties are written best effort on top of it so the data survives
// outside Agent Office.

let eventMetaCache = null;
let eventMetaLoading = null;
let eventMetaSave = Promise.resolve();

// One load, shared. Two requests that each read the map would hold two copies,
// and whichever finished second would drop the other's edit.
function loadEventMetaMap() {
  if (eventMetaCache) return Promise.resolve(eventMetaCache);
  if (!eventMetaLoading) {
    eventMetaLoading = readEventMetaMap().finally(() => { eventMetaLoading = null; });
  }
  return eventMetaLoading;
}

async function readEventMetaMap() {
  const storage = await storageReady;
  const raw = await storage.getAppSetting(CALENDAR_EVENT_META_SETTING);
  try {
    const parsed = raw ? JSON.parse(raw) : {};
    eventMetaCache = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (error) {
    console.error('Calendar event metadata was unreadable; starting from empty.', error.message);
    eventMetaCache = {};
  }
  return eventMetaCache;
}

// Saved one at a time, each writing the map as it is when its turn comes. Sent
// together they use separate connections, and the older copy can land last.
function saveEventMetaMap(map) {
  eventMetaCache = map;
  const write = eventMetaSave.then(async () => {
    const storage = await storageReady;
    await storage.setAppSetting(CALENDAR_EVENT_META_SETTING, JSON.stringify(map));
  });
  eventMetaSave = write.catch(() => undefined);
  return write;
}

async function getEventMeta(eventId) {
  if (!eventId) return {};
  const map = await loadEventMetaMap();
  return agentMeta.normalizeMeta(map[eventId]);
}

async function patchEventMeta(eventId, patch) {
  if (!eventId) return {};
  const map = await loadEventMetaMap();
  const merged = agentMeta.mergeMeta(map[eventId], patch);
  if (agentMeta.isEmptyMeta(merged)) delete map[eventId];
  else map[eventId] = merged;
  await saveEventMetaMap(map);
  return merged;
}

async function deleteEventMeta(eventId) {
  if (!eventId) return;
  const map = await loadEventMetaMap();
  if (!Object.prototype.hasOwnProperty.call(map, eventId)) return;
  delete map[eventId];
  await saveEventMetaMap(map);
}

async function getSchedulingPreferences() {
  const storage = await storageReady;
  const raw = await storage.getAppSetting(CALENDAR_PREFERENCES_SETTING);
  try {
    return scheduling.normalizePreferences(raw ? JSON.parse(raw) : {});
  } catch (error) {
    console.error('Scheduling preferences were unreadable; using defaults.', error.message);
    return scheduling.normalizePreferences({});
  }
}

async function saveSchedulingPreferences(input) {
  const normalized = scheduling.normalizePreferences(input);
  const storage = await storageReady;
  await storage.setAppSetting(CALENDAR_PREFERENCES_SETTING, JSON.stringify(normalized));
  return normalized;
}

// Every refresh token on hand, best first. The stored one comes from pressing
// Connect, so it is newer than a GOOGLE_REFRESH_TOKEN set on the deployment;
// with the variable first, a reconnect worked for an hour and then went back to
// the token it was meant to replace. getGcalToken() tries the next one when
// Google says the first is no longer valid.
async function getGcalRefreshTokens() {
  let stored = '';
  try {
    stored = await getStoredGcalSecret(GOOGLE_REFRESH_TOKEN_SETTING);
  } catch (error) {
    // Storage being down is not "never connected": let that one through.
    if (isDatabaseUnavailable(error)) throw error;
    console.error('Unable to decrypt the stored Google Calendar refresh token.', error.message);
  }
  const environmentToken = String(process.env.GOOGLE_REFRESH_TOKEN || '').trim();
  return [...new Set([stored, environmentToken].filter(Boolean))];
}

async function getGcalRefreshToken() {
  return (await getGcalRefreshTokens())[0] || '';
}

// Google's own message is far more useful than a generic failure string, and
// the common causes have a clear next step.
function describeGcalError(error) {
  const raw = (error && error.message ? String(error.message) : '').trim();
  const lower = raw.toLowerCase();
  if (lower.includes('invalid_grant')) {
    return 'The saved Google refresh token is no longer valid (invalid_grant). Reconnect Google Calendar.';
  }
  if (lower.includes('invalid_client')) {
    return 'Google rejected the OAuth client (invalid_client). Check GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the deployment.';
  }
  if (lower.includes('insufficient') || lower.includes('scope')) {
    return raw + ' - reconnect and grant calendar access.';
  }
  if (lower.includes('has not been used') || lower.includes('is disabled')) {
    return raw + ' - enable the Google Calendar API for this project.';
  }
  return raw || 'Google Calendar could not be refreshed.';
}

async function isGcalConnected() {
  return hasGcalClientCredentials() && Boolean(await getGcalRefreshToken());
}

function safeWebOrigin(value) {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : '';
  } catch {
    return '';
  }
}

function getRequestOrigin(req) {
  const configuredOrigin = safeWebOrigin(process.env.PUBLIC_APP_URL || process.env.APP_ORIGIN || '');
  if (configuredOrigin) return configuredOrigin;
  const forwardedProto = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  const protocol = forwardedProto === 'https' ? 'https' : 'http';
  const forwardedHost = String(req.headers['x-forwarded-host'] || '').split(',')[0].trim();
  const host = forwardedHost || req.headers.host || `localhost:${PORT}`;
  return safeWebOrigin(`${protocol}://${host}`) || `http://localhost:${PORT}`;
}

function getGcalRedirectUri(req) {
  const configured = String(process.env.GOOGLE_REDIRECT_URI || '').trim();
  if (configured) {
    const parsed = new URL(configured);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      throw new Error('GOOGLE_REDIRECT_URI must use http or https.');
    }
    return parsed.toString();
  }
  return `${getRequestOrigin(req)}/api/calendar/oauth/callback`;
}

function signGcalOAuthState(payload) {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const signature = crypto
    .createHmac('sha256', process.env.GOOGLE_CLIENT_SECRET)
    .update(encoded, 'utf8')
    .digest('base64url');
  return `${encoded}.${signature}`;
}

function verifyGcalOAuthState(state) {
  const [encoded, signature] = String(state || '').split('.');
  if (!encoded || !signature) return null;
  const expected = crypto
    .createHmac('sha256', process.env.GOOGLE_CLIENT_SECRET)
    .update(encoded, 'utf8')
    .digest();
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return null;

  try {
    const payload = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
    if (!payload.expiresAt || payload.expiresAt < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

function createGcalOAuthState(redirectUri) {
  return signGcalOAuthState({
    nonce: crypto.randomBytes(18).toString('base64url'),
    expiresAt: Date.now() + GOOGLE_OAUTH_STATE_TTL_MS,
    redirectUri,
  });
}

const GCAL_REQUEST_TIMEOUT_MS = (() => {
  const configured = Number.parseInt(process.env.GOOGLE_REQUEST_TIMEOUT_MS || '', 10);
  return Number.isFinite(configured) && configured >= 100 ? Math.min(configured, 60000) : 15000;
})();
// Waits before a read is tried again. Writes are never repeated: a create that
// timed out may still have been made.
const GCAL_RETRY_DELAYS_MS = [300, 1200];

// Marks a failure as Google's, so the route handler can tell Google refusing
// this server apart from this server refusing the caller.
function googleError(message, statusCode, reason = '') {
  const error = new Error(message);
  error.upstream = 'google';
  error.reason = reason;
  if (statusCode) error.statusCode = statusCode;
  return error;
}

// Always settles. A connection Google accepts and never answers, or drops half
// way through a body, used to leave the promise pending for good - and with it
// the calendar dispatch queue and every later wellness sync.
function gcalHttpsRequest(options, body) {
  return new Promise((resolve, reject) => {
    const bodyBuf = body ? Buffer.from(body) : null;
    const reqOptions = {
      ...options,
      headers: {
        ...options.headers,
        ...(bodyBuf ? { 'Content-Length': bodyBuf.length } : {})
      }
    };
    let timer = null;
    const settle = (done, value) => { clearTimeout(timer); done(value); };
    const fail = error => settle(reject, error.upstream
      ? error
      : googleError(`Google Calendar could not be reached (${error.code || error.message}).`));
    const req = https.request(reqOptions, res => {
      const chunks = [];
      res.on('data', chunk => { chunks.push(chunk); });
      res.on('error', fail);
      res.on('end', () => {
        const data = Buffer.concat(chunks).toString('utf8');
        let parsed = {};
        try {
          if (data) parsed = JSON.parse(data);
        } catch {
          // An HTML error page from a proxy in between still has a status.
          if (res.statusCode < 400) return fail(googleError('Google sent an unreadable response.', 502));
        }
        if (res.statusCode < 400) return settle(resolve, parsed);
        const detail = (parsed && parsed.error) || '';
        const first = Array.isArray(detail.errors) ? detail.errors[0] : null;
        return fail(googleError(
          detail.message || (typeof detail === 'string' && detail) || `Google API HTTP ${res.statusCode}`,
          res.statusCode,
          (first && first.reason) || ''
        ));
      });
    });
    // A deadline for the whole exchange, not for each quiet spell on the socket.
    timer = setTimeout(() => {
      req.destroy(googleError(`Google did not answer within ${GCAL_REQUEST_TIMEOUT_MS / 1000}s.`, 504));
    }, GCAL_REQUEST_TIMEOUT_MS);
    req.on('error', fail);
    if (bodyBuf) req.write(bodyBuf);
    req.end();
  });
}

let gcalTokenRefresh = null;

// Replaces the cached access token, and disowns a refresh still in flight: it
// was asked for with a credential that has just been replaced or removed.
function setGcalToken(token) {
  gcalToken = token;
  gcalTokenRefresh = null;
}

// One refresh at a time: a page load asks for the token several times over.
async function getGcalToken() {
  if (gcalToken && gcalToken.expires_at > Date.now() + 60000) {
    return gcalToken.access_token;
  }
  if (!gcalTokenRefresh) {
    const refresh = refreshGcalToken().then(token => {
      if (gcalTokenRefresh === refresh) gcalToken = token;
      return token.access_token;
    }).finally(() => {
      if (gcalTokenRefresh === refresh) gcalTokenRefresh = null;
    });
    gcalTokenRefresh = refresh;
  }
  return gcalTokenRefresh;
}

async function refreshGcalToken() {
  if (!hasGcalClientCredentials()) {
    const error = new Error('Google OAuth client credentials are not configured.');
    error.statusCode = 503;
    throw error;
  }
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
  const refreshTokens = await getGcalRefreshTokens();
  if (!refreshTokens.length) {
    const error = new Error('Google Calendar is not connected.');
    error.statusCode = 503;
    throw error;
  }
  let lastError = null;
  for (const refreshToken of refreshTokens) {
    try {
      const data = await gcalHttpsRequest({
        host: 'oauth2.googleapis.com',
        path: '/token',
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
      }, new URLSearchParams({
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
      }).toString());
      if (!data.access_token) throw googleError('Google did not return an access token.', 502);
      return {
        access_token: data.access_token,
        expires_at: Date.now() + ((data.expires_in || 3600) - 60) * 1000
      };
    } catch (error) {
      lastError = error;
      if (!/invalid_grant/i.test(error.message)) break;
    }
  }
  // Google's 400 or 401 here is about our credential, not the caller's request.
  if (lastError.statusCode < 500) lastError.statusCode = 502;
  throw lastError;
}

function isRetryableGcalRead(error) {
  if (error.statusCode === 504) return false; // Already waited the full timeout.
  if (!error.statusCode || error.statusCode >= 500 || error.statusCode === 429) return true;
  return error.statusCode === 403 && /rateLimitExceeded/i.test(error.reason);
}

async function gcalApiRequest(pathname, options = {}) {
  const method = options.method || 'GET';
  const body = options.body === undefined ? null : JSON.stringify(options.body);
  let refreshed = false;
  for (let retry = 0; ;) {
    const token = await getGcalToken();
    try {
      return await gcalHttpsRequest({
        host: 'www.googleapis.com',
        path: pathname,
        method,
        headers: {
          Authorization: `Bearer ${token}`,
          ...(body ? { 'Content-Type': 'application/json; charset=utf-8' } : {}),
        },
      }, body);
    } catch (error) {
      // Refused before its time was up: access was revoked or re-granted. Safe
      // for writes too, since a 401 means nothing was done.
      if (error.statusCode === 401 && !refreshed) {
        refreshed = true;
        if (gcalToken && gcalToken.access_token === token) setGcalToken(null);
        continue;
      }
      if (method !== 'GET' || retry >= GCAL_RETRY_DELAYS_MS.length || !isRetryableGcalRead(error)) throw error;
      await new Promise(resolve => setTimeout(resolve, GCAL_RETRY_DELAYS_MS[retry]));
      retry += 1;
    }
  }
}

function toClientGoogleEvent(event, localMeta) {
  const privateFields = (event.extendedProperties && event.extendedProperties.private) || {};
  const meta = agentMeta.resolveMeta(privateFields, localMeta);
  return {
    id: `gcal:${event.id}`,
    gcalId: event.id,
    summary: event.summary || '(No title)',
    description: event.description || '',
    location: event.location || '',
    type: meta.eventKind || privateFields.agentOfficeType || 'meeting',
    source: 'google',
    htmlLink: event.htmlLink || '',
    start: event.start || {},
    end: event.end || {},
    recurringEventId: event.recurringEventId || '',
    updated: event.updated || '',
    // Set on the workout and meal events Agent Office writes, so the Wellness
    // layer does not draw a second marker for an item Google already shows.
    wellnessKey: privateFields.aoSource === wellnessSync.SOURCE_TAG ? String(privateFields.aoWellnessKey || '') : '',
    meta,
  };
}

// ── Incremental Google sync ────────────────────────────────────────────────
//
// The state machine lives in calendar-google-sync.js so it can be driven by a
// scripted fake Google in tests; here it is just wired to the real HTTP call.

const gcalSync = googleSync.createGoogleSync({
  request: path => gcalApiRequest(path),
});

async function listGoogleCalendarEvents(options = {}) {
  const items = await gcalSync.list(options);
  const metaMap = await loadEventMetaMap();
  return items.map(event => toClientGoogleEvent(event, metaMap[`gcal:${event.id}`]));
}

function resetGcalSyncCache() {
  gcalSync.reset();
}

// ── Agent-aware calendar operations ────────────────────────────────────────

async function withLocalEventMeta(events) {
  const map = await loadEventMetaMap();
  return (Array.isArray(events) ? events : []).map(event => ({
    ...event,
    meta: agentMeta.normalizeMeta(map[event.id]),
  }));
}

// Every scheduling decision needs the same picture of the calendar: whatever is
// on it right now, plus the Agent Office metadata for each block. Times are
// flattened to plain ISO strings here so callers never have to care whether the
// event came from Google or from local storage.
function toSchedulingEvent(event) {
  const pick = side => {
    const value = event[side];
    if (!value) return '';
    if (typeof value === 'string') return value;
    return value.dateTime || value.date || '';
  };
  return {
    id: event.id,
    title: event.summary || event.title || '',
    start: pick('start'),
    end: pick('end'),
    // Carried for the execution bridge: what someone typed into a block is often
    // the only statement of what the agent is actually meant to do.
    notes: event.description || event.notes || '',
    meta: agentMeta.normalizeMeta(event.meta),
  };
}

// Steps 4 and 5 of the weekly build: the ticked planning items, placed in the
// free time left around the calendar, the work schedule and everything else
// already committed. Nothing is written - the caller shows the week, the user
// drops or reschedules what does not work, and the blocks that survive go
// through /api/calendar/schedule/commit like any other scheduled block.
async function buildPlanningWeek(body = {}) {
  const storage = await storageReady;
  const [items, preferences, events, saved] = await Promise.all([
    loadPlanningItems(storage),
    getSchedulingPreferences(),
    currentCalendarEvents(),
    loadWorkSchedule(storage),
  ]);

  return planningWeek.buildWeek({
    items,
    events,
    preferences,
    now: new Date(),
    horizonDays: body.horizonDays,
    // Step 1. The saved rota - read off a photograph or typed in, corrected
    // either way before it was saved - is what the week is built around. A
    // caller can still pass one explicitly to plan against a different week.
    workSchedule: body.workSchedule || (saved ? workSchedule.toWorkSchedule(saved) : undefined),
    respectWorkingHours: body.respectWorkingHours === true,
    only: body.only,
    pinned: body.pinned,
  });
}

async function currentCalendarEvents() {
  const storage = await storageReady;
  const source = await isGcalConnected()
    ? await listGoogleCalendarEvents()
    : await withLocalEventMeta(await storage.listCalendarEvents());
  return source.map(toSchedulingEvent).filter(event => event.start && event.end);
}

async function ensureShareBotCountdowns(storage, now = new Date()) {
  const migrationKey = 'countdowns.sharebot.persisted.v1';
  if (await storage.getAppSetting(migrationKey)) return;

  // Seed once, then let the normal persisted repeat rule own the schedule.
  // This deliberately has no calendar anchor hidden in source code.
  const cycle = new Date(now);
  cycle.setDate(cycle.getDate() + 1);
  cycle.setHours(8, 0, 0, 0);
  const offset = minutes => new Date(cycle.getTime() + minutes * 60 * 1000).toISOString();
  const createdAt = now.toISOString();
  const seeds = [
    {
      id: 'sharebot-report-crypto-economics',
      title: 'ShareBot Report 1 - Crypto, Stocks, Economics',
      target_at: offset(0),
      category: 'routine',
      repeat: 'every2days',
      next_action: 'Generate and post the crypto, stock, and economics report.',
      notes: 'Runs from the ShareBot news cycle at 8:00 AM Vancouver time every two days.',
      pinned: true,
      archived: false,
    },
    {
      id: 'sharebot-report-geopolitics',
      title: 'ShareBot Report 2 - Geopolitics',
      target_at: offset(20),
      category: 'routine',
      repeat: 'every2days',
      next_action: 'Generate and post the geopolitics report after Report 1 is done.',
      notes: 'Estimated start is about 20 minutes after the cycle begins.',
      pinned: true,
      archived: false,
    },
    {
      id: 'sharebot-report-cycle-complete',
      title: 'ShareBot Full Cycle - Estimated Complete',
      target_at: offset(40),
      category: 'routine',
      repeat: 'every2days',
      next_action: 'Confirm both reports posted or surface the failed target.',
      notes: 'Estimated completion window for both ShareBot reports.',
      pinned: true,
      archived: false,
    },
  ];
  const existing = new Set((await storage.listCountdowns()).map(item => item.id));
  for (const seed of seeds) {
    if (existing.has(seed.id)) continue;
    await storage.createCountdown({ ...seed, created_at: createdAt, updated_at: createdAt });
  }
  await storage.setAppSetting(migrationKey, createdAt);
}

async function removeLegacyTradingViewTimeframeCountdowns(storage, now = new Date()) {
  const migrationKey = 'countdowns.tradingview-timeframes.removed.v1';
  if (await storage.getAppSetting(migrationKey)) return;
  for (const symbol of ['bitcoin', 'total1', 'total2', 'total3']) {
    await storage.deleteCountdown(`tradingview-weekly-${symbol}`);
    await storage.deleteCountdown(`tradingview-monthly-${symbol}`);
  }
  await storage.setAppSetting(migrationKey, now.toISOString());
}

/**
 * Everything the Countdowns page draws, in one payload.
 *
 * The calendar half is best-effort on purpose: a countdown you typed in
 * yourself should still be readable when Google is down or was never
 * connected, so a failure there costs the events and nothing else.
 */
// The Manage categories list on the Countdowns page, which every countdown —
// shared or browser-only — files under.
async function loadCountdownCategories(storage) {
  try {
    const saved = await storage.getAppSetting('countdown-categories.v1');
    return countdowns.categoriesFrom(saved ? JSON.parse(saved) : null);
  } catch {
    return countdowns.categoriesFrom(null);
  }
}

async function buildCountdownsPayload(options = {}) {
  const storage = await storageReady;
  const now = options.now instanceof Date ? options.now : new Date();
  await removeLegacyTradingViewTimeframeCountdowns(storage, now);
  if (options.includeShareBotReports) await ensureShareBotCountdowns(storage, now);
  const stored = await storage.listCountdowns();
  const categories = await loadCountdownCategories(storage);

  let events = [];
  let calendarState = 'disconnected';
  if (options.includeEvents !== false) {
    try {
      events = await currentCalendarEvents();
      calendarState = (await isGcalConnected()) ? 'connected' : (events.length ? 'local-only' : 'disconnected');
    } catch (error) {
      console.error('Countdowns: unable to load calendar events.', error);
      calendarState = 'error';
    }
  } else {
    calendarState = 'skipped';
  }

  return {
    ...countdowns.buildUpcoming({
      countdowns: stored,
      events,
      now,
      includeArchived: Boolean(options.includeArchived),
      categories,
    }),
    calendar: { state: calendarState, connected: calendarState === 'connected' },
    // The raw events, for the today widget only. Never sent as-is: they
    // carry each event's notes.
    ...(options.keepEvents ? { calendarEvents: events } : {}),
    ...(options.includeCalendarCountdowns ? {
      calendarCountdowns: calendarCountdowns.selectTodayCountdowns({
        countdowns: stored,
        timers: await loadResetTimers(storage),
        categories,
        now,
      }),
    } : {}),
    categories,
    repeats: countdowns.REPEATS,
    timezone: process.env.TZ,
  };
}

async function suggestScheduleSlots(body = {}) {
  const preferences = await getSchedulingPreferences();
  const events = await currentCalendarEvents();
  const request = body.request && typeof body.request === 'object' ? body.request : body;
  const slots = scheduling.suggestSlots({
    preferences,
    events,
    now: new Date(),
    horizonDays: body.horizonDays,
    limit: body.limit,
    request: {
      durationMinutes: request.durationMinutes,
      priority: request.priority,
      deadline: request.deadline,
      energy: request.energy,
      agentId: request.agentId,
      projectId: request.projectId,
      executionMode: request.executionMode,
      dependsOn: request.dependsOn,
      notBefore: request.notBefore,
    },
  });
  return { slots, preferences };
}

// Turn one sentence into a previewable plan. Nothing is written here - the
// caller shows the blocks, the conflicts, and only then commits.
async function buildSchedulePlan(text) {
  const storage = await storageReady;
  const [agents, projects, preferences, events] = await Promise.all([
    storage.listAgents(),
    storage.listProjects(),
    getSchedulingPreferences(),
    currentCalendarEvents(),
  ]);

  const parsed = scheduling.parseScheduleRequest(text, { agents, projects, now: new Date() });
  if (!parsed.ok) return parsed;
  const request = parsed.request;

  const notBefore = resolvePlanNotBefore(request, events);
  const primarySlots = scheduling.suggestSlots({
    preferences,
    events,
    now: new Date(),
    limit: 3,
    request: {
      durationMinutes: request.durationMinutes,
      priority: request.priority,
      energy: request.action === 'review' ? 'medium' : 'high',
      agentId: request.agent,
      projectId: request.project,
      executionMode: request.executionMode,
      notBefore,
    },
  });

  if (!primarySlots.length) {
    return {
      ok: true,
      request,
      blocks: [],
      conflicts: ['No window in the next two weeks fits that request under your current scheduling preferences.'],
    };
  }

  const primary = primarySlots[0];
  const blocks = [{
    title: scheduling.describeRequest(request),
    start: primary.start,
    end: primary.end,
    score: primary.score,
    reasons: primary.reasons,
    warnings: primary.warnings,
    meta: {
      agentId: request.agent || '',
      projectId: request.project || '',
      eventKind: request.executionMode === 'agent-run' ? 'agent-run' : 'task',
      executionMode: request.executionMode,
      priority: request.priority,
      movable: true,
      estimatedDuration: request.durationMinutes,
      runStatus: request.executionMode === 'agent-run' ? 'scheduled' : '',
    },
  }];

  if (request.followUp) {
    const followUp = request.followUp;
    const followSlots = scheduling.suggestSlots({
      preferences,
      // The follow-up must sit after the primary block, so it has to see it.
      events: events.concat([{ id: 'plan:primary', title: blocks[0].title, start: primary.start, end: primary.end, meta: blocks[0].meta }]),
      now: new Date(),
      limit: 1,
      request: {
        durationMinutes: followUp.durationMinutes,
        priority: request.priority,
        energy: 'medium',
        agentId: followUp.agent,
        projectId: request.project,
        executionMode: followUp.executionMode,
        notBefore: primary.end,
        dependsOn: ['plan:primary'],
      },
    });
    if (followSlots.length) {
      blocks.push({
        title: `${followUp.agentName || followUp.agent || 'Follow-up'} ${followUp.action}`,
        start: followSlots[0].start,
        end: followSlots[0].end,
        score: followSlots[0].score,
        reasons: followSlots[0].reasons,
        warnings: followSlots[0].warnings,
        meta: {
          agentId: followUp.agent || '',
          projectId: request.project || '',
          eventKind: 'review',
          executionMode: followUp.executionMode,
          priority: request.priority,
          movable: true,
          estimatedDuration: followUp.durationMinutes,
          runStatus: followUp.executionMode === 'agent-run' ? 'scheduled' : '',
        },
      });
    }
  }

  // Only genuine problems belong here - "inside a deep-work window" is a reason
  // the slot won, not something to warn about before confirming.
  const conflicts = [];
  blocks.forEach(block => {
    (block.warnings || []).forEach(warning => {
      if (!conflicts.includes(warning)) conflicts.push(warning);
    });
  });

  return { ok: true, request, blocks, conflicts, preferences };
}

function resolvePlanNotBefore(request, events) {
  const now = new Date();
  const day = request.day ? new Date(request.day) : null;
  if (request.constraint === 'after-last-appointment') {
    const reference = day || now;
    const dayKey = reference.toISOString().slice(0, 10);
    const sameDayEnds = events
      .map(event => new Date(event.end))
      .filter(end => !Number.isNaN(end.getTime()) && end.toISOString().slice(0, 10) === dayKey);
    if (sameDayEnds.length) return new Date(Math.max.apply(null, sameDayEnds)).toISOString();
  }
  if (day) {
    const dayStart = new Date(day);
    dayStart.setHours(0, 0, 0, 0);
    return (dayStart > now ? dayStart : now).toISOString();
  }
  return now.toISOString();
}

async function commitScheduleBlocks(blocks) {
  const storage = await storageReady;
  const connected = await isGcalConnected();
  const created = [];
  for (const block of blocks) {
    if (!block || !block.title || !block.start || !block.end) continue;
    const payload = {
      title: String(block.title).slice(0, 300),
      start: block.start,
      end: block.end,
      notes: typeof block.notes === 'string' ? block.notes : '',
      type: (block.meta && block.meta.eventKind) || 'task',
      meta: block.meta || {},
    };
    if (connected) {
      try {
        created.push(await createGoogleCalendarEvent(payload));
      } catch (error) {
        // Say what did land, so the week is not accepted twice to fix the rest.
        if (created.length) {
          error.partial = `${created.length} of ${blocks.length} blocks were added before this failed.`;
        }
        throw error;
      }
      continue;
    }
    const id = await storage.createCalendarEvent(payload);
    if (payload.meta && Object.keys(payload.meta).length) await patchEventMeta(id, payload.meta);
    created.push({ id, source: 'local', ...payload });
  }
  return created;
}

// ── Calendar → Penny execution bridge ──────────────────────────────────────
//
// A calendar block never orchestrates anything. When one comes due it submits a
// Mission Control goal - the same row, the same claim, the same relay, the same
// approval gate Mission Control already uses - and from then on the block only
// mirrors what that goal reports. Penny stays the single orchestrator, and the
// calendar can only ever show execution state that actually happened.
//
//   block → goal (queued)  →  relay claims  →  block running
//                          →  Penny finishes →  block completed / failed
//                          →  approval asked →  block needs_input

// How late a block may still be picked up. A block whose window closed while the
// relay was down is not silently started hours later - it stays scheduled and
// waits for a person, which is the honest outcome.
const CALENDAR_DUE_GRACE_MS = 15 * 60 * 1000;

/**
 * Dispatch runs one at a time, process-wide.
 *
 * PostgreSQL settles a concurrent dispatch inside the statement itself. File
 * storage cannot: it read-modify-writes one JSON file, so two overlapping
 * dispatches can both read "no live goal for this block" and both create one -
 * and a read that lands mid-write sees truncated JSON and throws outright.
 * Serialising the whole critical section makes the file-storage guarantee as
 * real as the index-backed one, and costs nothing: dispatch is a handful of
 * calls per relay cycle, not a hot path.
 */
let dispatchQueue = Promise.resolve();

function serializeDispatch(work) {
  const next = dispatchQueue.then(work, work);
  // A rejected dispatch must not poison the queue for everyone behind it.
  dispatchQueue = next.then(() => {}, () => {});
  return next;
}

// A dispatched-but-unclaimed block is holding a slot just as much as a running
// one, so both count against the cap.
async function agentRunCapacity(exceptEventId = '') {
  const preferences = await getSchedulingPreferences();
  const map = await loadEventMetaMap();
  const inFlight = Object.keys(map).filter(key => {
    if (key === exceptEventId) return false;
    const meta = agentMeta.normalizeMeta(map[key]);
    if (meta.runStatus === 'running') return true;
    return Boolean(meta.executionId) && meta.runStatus === 'scheduled';
  }).length;
  if (inFlight >= preferences.maxConcurrentAgentRuns) {
    return {
      ok: false,
      inFlight,
      error: `Already at the ${preferences.maxConcurrentAgentRuns} concurrent agent run limit.`,
    };
  }
  return { ok: true, inFlight, remaining: preferences.maxConcurrentAgentRuns - inFlight };
}

/**
 * Is the machine that runs Penny actually there?
 *
 * Fail closed: no answer means no dispatch. Marking a block running against a
 * gateway that is not listening would invent an execution, which is the one
 * thing this bridge must never do.
 */
async function pennyAvailability(options = {}) {
  // The relay only sweeps after its own heartbeat succeeded, so a request that
  // carries the gateway token is itself the evidence.
  if (options.trustCaller) return { available: true, reason: '' };

  const heartbeat = describeGatewayHeartbeat();
  if (heartbeat.fresh) return { available: true, reason: '' };

  const storage = await storageReady;
  const saved = await storage.getAppSetting(GATEWAY_LOCAL_SETTING_KEY);
  const probe = await probeGateway(normalizeGatewayUrl(saved) || DEFAULT_GATEWAY_URL);
  if (probe.reachable) return { available: true, reason: '' };

  return {
    available: false,
    reason: heartbeat.received
      ? `Penny is currently unavailable - the last OpenClaw heartbeat was ${heartbeat.age_seconds}s ago.`
      : 'Penny is currently unavailable - OpenClaw has not reported in.',
  };
}

// What Penny is being asked to do, assembled from the block itself. The relay
// wraps this in the standing orchestrator prompt (sole orchestrator, delegate to
// specialists, [BUILD_APPROVAL_REQUIRED] for build work), so the approval model
// is inherited rather than re-stated - and cannot be weakened from here.
function buildCalendarExecutionRequest(event, meta) {
  const lines = [
    'Scheduled Agent Office calendar block.',
    '',
    `Block: ${event.title || 'Untitled block'}`,
    `Scheduled window: ${event.start} to ${event.end}`,
    `Requested specialist: ${meta.agentId}`,
  ];
  if (meta.projectId) lines.push(`Project: ${meta.projectId}`);
  if (meta.taskId) lines.push(`Task: ${meta.taskId}`);
  if (meta.expectedOutput) lines.push(`Expected output: ${meta.expectedOutput}`);
  if (Array.isArray(meta.requiredInputs) && meta.requiredInputs.length) {
    lines.push(`Required inputs: ${meta.requiredInputs.join(', ')}`);
  }
  if (event.notes) lines.push('', 'Block notes:', String(event.notes).slice(0, 2000));
  lines.push(
    '',
    `Delegate the work to ${meta.agentId} and have that specialist do it.`,
    'Report back one result: what was done, what you found, and a link to the output if there is one.'
  );
  return lines.join('\n');
}

/**
 * Submit one calendar block to Penny.
 *
 * The block stays `scheduled` on the way out. It becomes `running` only when the
 * relay actually claims the goal, which is the difference between "we asked" and
 * "an agent is working".
 */
function dispatchCalendarEventRun(eventId, options = {}) {
  return serializeDispatch(() => dispatchOneCalendarRun(eventId, options));
}

async function dispatchOneCalendarRun(eventId, options) {
  const storage = await storageReady;
  const events = await currentCalendarEvents();
  const event = events.find(item => item.id === eventId);
  if (!event) return { ok: false, statusCode: 404, error: 'Calendar event not found.' };

  // A Google-born block can carry its Agent Office fields in Google's own
  // properties, so the resolved view is what decides whether it is executable;
  // the local map still wins wherever both have an opinion.
  const meta = agentMeta.mergeMeta(event.meta, await getEventMeta(eventId));
  if (!agentMeta.isExecutable(meta)) {
    return {
      ok: false,
      statusCode: 400,
      error: 'This block is not an agent run. Set an agent and executionMode "agent-run" first.',
    };
  }

  const agent = (await storage.listAgents()).find(item => item.id === meta.agentId);
  if (!agent) {
    return { ok: false, statusCode: 400, error: `No agent named "${meta.agentId}" is in the registry.` };
  }

  const runStatus = meta.runStatus || 'scheduled';
  if (runStatus === 'running' || runStatus === 'needs_input') {
    return { ok: false, statusCode: 409, error: 'This block is already running.' };
  }
  if (runStatus === 'completed') {
    return { ok: false, statusCode: 409, error: 'This block already completed. Retry it to run it again.' };
  }
  if (meta.executionId) {
    return { ok: false, statusCode: 409, error: 'This block has already been sent to Penny.', executionId: meta.executionId };
  }

  const capacity = await agentRunCapacity(eventId);
  if (!capacity.ok) return { ok: false, statusCode: 409, error: capacity.error };

  const penny = await pennyAvailability(options);
  if (!penny.available) return { ok: false, statusCode: 503, error: penny.reason, pennyUnavailable: true };

  const existingGoals = (await storage.listDrops()).filter(drop =>
    drop.agent === 'oss' && drop.subject === 'Mission Control' && drop.orchestration_status !== 'completed'
  );
  const orchestrationRank = Math.max(0, ...existingGoals.map(drop => Number(drop.orchestration_rank) || 0)) + 1;

  // One session per goal, exactly as Mission Control does it. An approval pause
  // keeps the same goal and so resumes the same session; a retry is a new goal
  // and starts clean, rather than continuing a conversation that already failed.
  const goalId = `goal-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`;
  const sessionKey = `agent:oss:calendar-${goalId.replace(/[^a-zA-Z0-9_-]/g, '').slice(-80)}`;

  const submitted = await storage.createCalendarExecutionGoal({
    id: goalId,
    date: new Date().toISOString(),
    done: false,
    // A recurring block runs under the same title every day, and the Outbox is
    // easier to read when those do not all collide.
    title: await uniqueDropTitle(storage, deriveDropTitle({
      title: event.title,
      content: event.title || 'Calendar agent run',
    })),
    subject: 'Mission Control',
    category: 'Mission Control',
    project: meta.projectId || '',
    agent: 'oss',
    status: 'inbox',
    tags: ['penny', 'orchestration', 'calendar'],
    links: [],
    content: buildCalendarExecutionRequest(event, meta),
    // Only urgent goals are claimable by the relay, and a block whose start time
    // has arrived is by definition due now.
    priority: 'urgent',
    remind_at: null,
    orchestration_status: 'queued',
    orchestration_rank: orchestrationRank,
    orchestration_session_key: sessionKey,
    orchestration_calendar_event_id: eventId,
  });

  // Losing the race is the guard working: the block already has an execution and
  // the caller is told which one, not handed a second job.
  if (!submitted.created) {
    if (submitted.goal) {
      await patchEventMeta(eventId, {
        executionId: submitted.goal.id,
        pennySessionId: submitted.goal.orchestration_session_key,
      });
    }
    return {
      ok: false,
      statusCode: 409,
      error: 'This block already has a Penny execution in flight.',
      executionId: submitted.goal ? submitted.goal.id : '',
    };
  }

  const updated = await patchEventMeta(eventId, {
    // Pin the resolved identity locally at dispatch. From here on the run is
    // driven by goal updates, and those must not depend on a Google round trip
    // to know which agent and project the block belongs to.
    agentId: meta.agentId,
    projectId: meta.projectId || null,
    taskId: meta.taskId || null,
    executionMode: 'agent-run',
    executionId: submitted.goal.id,
    pennySessionId: submitted.goal.orchestration_session_key,
    runStatus: 'scheduled',
    runProgress: 'Submitted to Penny - waiting to be claimed.',
  });

  return {
    ok: true,
    value: {
      eventId,
      executionId: submitted.goal.id,
      pennySessionId: submitted.goal.orchestration_session_key,
      runStatus: updated.runStatus || 'scheduled',
      meta: updated,
      status: agentMeta.describeRun(updated),
    },
  };
}

// Cancelling before Penny claims the goal is safe and reversible. Once it is
// claimed the work is running on another machine, and this system has no way to
// stop it, so it says so rather than pretending.
function cancelCalendarEventRun(eventId) {
  // Same queue as dispatch: a cancel and a dispatch touch the same two records,
  // and a delete can arrive while the sweep is mid-dispatch.
  return serializeDispatch(() => cancelOneCalendarRun(eventId));
}

async function cancelOneCalendarRun(eventId) {
  const storage = await storageReady;
  const meta = await getEventMeta(eventId);
  if (!meta.executionId) {
    return { ok: false, statusCode: 409, error: 'This block has no pending Penny execution.' };
  }
  const cancelled = await storage.cancelCalendarExecutionGoal(eventId);
  if (!cancelled) {
    return {
      ok: false,
      statusCode: 409,
      error: 'Penny has already claimed this execution; it cannot be cancelled from here.',
    };
  }
  const updated = await patchEventMeta(eventId, {
    executionId: null,
    pennySessionId: null,
    approvalId: null,
    runProgress: null,
    runStatus: 'scheduled',
  });
  return { ok: true, value: { eventId, cancelled: cancelled.id, meta: updated } };
}

// The first http(s) link Penny reported, if any - a PR, a commit, a report, a
// deployment she actually made. Never synthesised: a run whose result contains
// no link gets no result URL, because there is nothing to link to.
function resultUrlFromGoal(goal) {
  const matches = String(goal.orchestration_result || '').match(/https?:\/\/[^\s<>()[\]"']+/g) || [];
  for (const candidate of matches) {
    // Trailing punctuation belongs to the sentence, not the URL.
    const normalized = normalizeHttpUrl(candidate.replace(/[.,;:]+$/, ''));
    if (normalized) return normalized;
  }
  return '';
}

function summariseGoalResult(goal) {
  const text = cleanText(goal.orchestration_result || goal.orchestration_error || '', 4000);
  if (!text) return '';
  // The first paragraph is Penny's own summary line often enough to be the right
  // thing to put on a calendar block; the whole result stays on the goal.
  const paragraph = text.split(/\n\s*\n/)[0].replace(/\s+/g, ' ').trim();
  return (paragraph || text).slice(0, 500);
}

/**
 * Bring one calendar block into line with the goal Penny is actually working.
 *
 * Everything the calendar knows about a run arrives through here, which is why
 * there is no path that writes `running` or `completed` from anything other than
 * a real goal state.
 */
async function mirrorGoalOntoCalendar(goal) {
  const eventId = goal && goal.orchestration_calendar_event_id;
  if (!eventId) return null;

  const meta = await getEventMeta(eventId);
  const from = meta.runStatus || 'scheduled';
  const state = goal.orchestration_status;

  let action = '';
  const payload = {};
  const metaPatch = {};

  if (state === 'running' && from !== 'running') {
    action = 'start';
    payload.progress = 'Penny claimed this run.';
  } else if (state === 'needs_approval' && from !== 'needs_input') {
    action = 'needs_input';
    payload.progress = 'Penny proposed a build and is waiting for your approval.';
    payload.summary = summariseGoalResult(goal);
    metaPatch.approvalId = goal.id;
  } else if (state === 'completed' && from !== 'completed') {
    action = 'complete';
    payload.summary = summariseGoalResult(goal);
    const resultUrl = resultUrlFromGoal(goal);
    if (resultUrl) payload.resultUrl = resultUrl;
    payload.progress = '';
  } else if (state === 'failed' && from !== 'failed') {
    action = 'fail';
    payload.summary = cleanText(goal.orchestration_error, 500) || summariseGoalResult(goal);
    payload.progress = '';
  } else if (state === 'queued' && from === 'needs_input') {
    // Approved and re-queued: still not running until the relay claims it again.
    return { eventId, action: '', from, to: from };
  }

  if (!action) return { eventId, action: '', from, to: from };

  let result = await advanceEventRun(eventId, { action, ...payload }, { fromPenny: true, metaPatch });

  // The block can be behind its goal - a crash between the two writes, or a
  // result that arrived while the calendar was mid-update. The goal was claimed,
  // so the run genuinely started; walk the block through `start` and finish the
  // move rather than leaving it stuck on a stale state.
  if (!result.ok && action !== 'start' && goal.orchestration_claimed_at && from !== 'running') {
    const caughtUp = await advanceEventRun(eventId, { action: 'start' }, { fromPenny: true });
    if (caughtUp.ok) {
      result = await advanceEventRun(eventId, { action, ...payload }, { fromPenny: true, metaPatch });
    }
  }

  if (!result.ok) {
    console.error(`Could not mirror goal ${goal.id} onto calendar event ${eventId}: ${result.error}`);
    return { eventId, action, from, to: from, error: result.error };
  }
  return { eventId, action, from: result.value.from, to: result.value.to };
}

function isCalendarEventDue(event, now) {
  const start = new Date(event.start).getTime();
  const end = new Date(event.end).getTime();
  if (Number.isNaN(start)) return false;
  const closes = Math.max(Number.isNaN(end) ? start : end, start + CALENDAR_DUE_GRACE_MS);
  const at = now.getTime();
  return at >= start && at <= closes;
}

/**
 * Which blocks are due to run right now.
 *
 * A block with required inputs is deliberately not swept up: nobody has
 * confirmed those inputs exist, so it waits for a person to start it rather than
 * being handed to an agent that will immediately get stuck.
 */
async function dueCalendarRuns(now = new Date()) {
  const events = await currentCalendarEvents();
  const due = [];
  for (const event of events) {
    const meta = agentMeta.mergeMeta(event.meta, await getEventMeta(event.id));
    if (!agentMeta.isExecutable(meta)) continue;
    if ((meta.runStatus || 'scheduled') !== 'scheduled') continue;
    if (meta.executionId) continue;
    if (Array.isArray(meta.requiredInputs) && meta.requiredInputs.length) continue;
    if (!isCalendarEventDue(event, now)) continue;
    due.push({ event, meta });
  }
  return due.sort((a, b) => new Date(a.event.start) - new Date(b.event.start));
}

/**
 * Re-derive calendar state from the goals themselves.
 *
 * This is what makes a restart safe. Nothing is re-launched: every block that
 * carries an execution id is compared against the goal it points at, and the
 * block moves to match. A block whose goal has vanished is not quietly completed
 * - it is released for a retry, or failed with the reason.
 */
async function reconcileCalendarExecutions() {
  const storage = await storageReady;
  const map = await loadEventMetaMap();
  const reconciled = [];

  for (const eventId of Object.keys(map)) {
    const meta = agentMeta.normalizeMeta(map[eventId]);
    if (!meta.executionId) continue;
    if (meta.runStatus === 'completed' || meta.runStatus === 'failed') continue;

    const goal = await storage.findCalendarExecutionGoal(eventId);
    if (!goal || goal.id !== meta.executionId) {
      // The goal this block points at is gone. Say so; do not guess an outcome.
      if (meta.runStatus === 'running' || meta.runStatus === 'needs_input') {
        const failed = await advanceEventRun(eventId, {
          action: 'fail',
          summary: 'The Penny execution record for this block is missing.',
        }, { fromPenny: true, metaPatch: { executionId: null, pennySessionId: null } });
        reconciled.push({ eventId, action: 'fail', ok: failed.ok });
      } else {
        await patchEventMeta(eventId, { executionId: null, pennySessionId: null, runProgress: null });
        reconciled.push({ eventId, action: 'release', ok: true });
      }
      continue;
    }

    const mirrored = await mirrorGoalOntoCalendar(goal);
    if (mirrored && mirrored.action) reconciled.push({ eventId, action: mirrored.action, ok: !mirrored.error });
  }

  return reconciled;
}

/**
 * One pass of the due sweep, run inside the relay's existing poll cycle.
 *
 * Reconcile first: a restart that left blocks pointing at finished goals should
 * settle before anything new is dispatched, so the concurrency count is real.
 */
async function sweepDueCalendarRuns(now = new Date(), options = {}) {
  // Before reconciling, so a block whose goal was given up on is released and
  // stops holding one of the concurrent-run slots.
  for (const goal of await (await storageReady).failAbandonedGoals()) {
    console.warn(`Mission Control: goal ${goal.id} was claimed ${goal.orchestration_attempts} times without a result; marked failed.`);
  }
  const reconciled = await reconcileCalendarExecutions();
  const due = await dueCalendarRuns(now);
  const dispatched = [];
  const skipped = [];

  for (const item of due) {
    const capacity = await agentRunCapacity(item.event.id);
    if (!capacity.ok) {
      skipped.push({ eventId: item.event.id, reason: capacity.error });
      continue;
    }
    const result = await dispatchCalendarEventRun(item.event.id, options);
    if (result.ok) {
      dispatched.push({ eventId: item.event.id, executionId: result.value.executionId });
      continue;
    }
    skipped.push({ eventId: item.event.id, reason: result.error });
    // Penny being down is not this block's problem and not the next one's
    // either; the whole sweep waits for the next cycle.
    if (result.pennyUnavailable) break;
  }

  return { checked: due.length, dispatched, skipped, reconciled };
}

/**
 * Drive one calendar block through its run lifecycle and keep the agent roster,
 * the block, and the agent's memory in step.
 *
 * Two callers, one path. A person clicking through `/run` gets the guards; the
 * Penny bridge passes `fromPenny` because the state it is writing *is* the real
 * execution state, so refusing it would be refusing the truth.
 */
async function advanceEventRun(eventId, body = {}, options = {}) {
  const storage = await storageReady;
  const fromPenny = Boolean(options.fromPenny);
  const action = String(body.action || '').trim().toLowerCase();
  if (!agentMeta.RUN_ACTIONS.includes(action)) {
    return { ok: false, statusCode: 400, error: `action must be one of: ${agentMeta.RUN_ACTIONS.join(', ')}.` };
  }

  const current = await getEventMeta(eventId);

  // A block Penny is working has exactly one source of truth, and it is not this
  // endpoint. Letting a click mark it running or completed is how a calendar
  // starts lying about what an agent did.
  if (!fromPenny && current.executionId && action !== 'reset') {
    return {
      ok: false,
      statusCode: 409,
      error: 'This block is running through Penny; its status follows the real execution.',
    };
  }

  if (!fromPenny && action === 'start' && current.executionMode === 'agent-run') {
    const capacity = await agentRunCapacity(eventId);
    if (!capacity.ok) return { ok: false, statusCode: 409, error: capacity.error };
  }

  const transition = agentMeta.runTransition(current, action, {
    progress: body.progress,
    summary: body.summary,
    resultUrl: body.resultUrl,
    findings: body.findings,
  });
  if (!transition.ok) return { ok: false, statusCode: 409, error: transition.error };

  const meta = await patchEventMeta(eventId, {
    ...transition.patch,
    ...(options.metaPatch || {}),
  });

  // Mirror the new run state onto the Google event when there is one, so the
  // status survives outside Agent Office. Best effort by design.
  const googleId = gcalEventIdFromRoute(eventId);
  if (googleId && await isGcalConnected()) {
    try {
      await patchGoogleCalendarEvent(googleId, { meta });
    } catch (error) {
      console.error('Could not mirror the run status onto Google Calendar.', error.message);
    }
  }

  let agent = null;
  if (transition.agentId) {
    agent = await storage.updateAgent(transition.agentId, transition.agentPatch);
    if (agent && (action === 'start' || action === 'progress')) {
      agent = await storage.heartbeatAgent(transition.agentId);
    }
  }

  // A finished run leaves a trace the agent can read back later.
  if ((action === 'complete' || action === 'fail') && transition.agentId) {
    const summary = [
      action === 'complete' ? 'Completed' : 'Failed',
      meta.projectId ? `project ${meta.projectId}` : '',
      meta.runSummary || '',
      meta.resultUrl || '',
    ].filter(Boolean).join(' - ');
    try {
      await storage.createMemory({
        id: `mem_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        agent: transition.agentId,
        // `date` is what createMemory reads on both backends. This wrote
        // `created_at` instead, which file storage kept verbatim and PostgreSQL
        // rejected as a null - so on the deployment the completion summary was
        // quietly lost every time, inside the catch below.
        date: new Date().toISOString(),
        content: summary.slice(0, 1000),
      });
    } catch (error) {
      console.error('Could not record the run summary in agent memory.', error.message);
    }
  }

  return {
    ok: true,
    value: {
      eventId,
      from: transition.from,
      to: transition.to,
      meta,
      status: agentMeta.describeRun(meta),
      agent,
    },
  };
}

// "What are my agents doing today?" - one grouped answer instead of the whole
// calendar with agent work mixed into ordinary appointments.
async function buildAgentTimeline() {
  const storage = await storageReady;
  const [events, agents] = await Promise.all([currentCalendarEvents(), storage.listAgents()]);
  const now = new Date();
  const agentEvents = events.filter(event => agentMeta.isAgentOwned(event.meta));

  const byAgent = new Map();
  agentEvents.forEach(event => {
    const key = event.meta.agentId || 'unassigned';
    if (!byAgent.has(key)) byAgent.set(key, []);
    byAgent.get(key).push({
      id: event.id,
      title: event.title,
      start: event.start,
      end: event.end,
      projectId: event.meta.projectId || '',
      runStatus: event.meta.runStatus || 'scheduled',
      status: agentMeta.describeRun(event.meta, now),
      resultUrl: event.meta.resultUrl || '',
    });
  });

  return {
    generatedAt: now.toISOString(),
    agents: Array.from(byAgent.entries()).map(([agentId, blocks]) => {
      const record = agents.find(item => item.id === agentId) || null;
      return {
        agentId,
        name: record ? record.name : agentId,
        status: record ? record.status : 'unknown',
        lastHeartbeat: record ? record.last_heartbeat : null,
        blocks: blocks.sort((a, b) => new Date(a.start) - new Date(b.start)),
      };
    }),
    waitingForYou: agentEvents
      .filter(event => event.meta.runStatus === 'needs_input')
      .map(event => ({ id: event.id, title: event.title, agentId: event.meta.agentId || '' })),
    completedOutputs: agentEvents
      .filter(event => event.meta.runStatus === 'completed' && event.meta.resultUrl)
      .map(event => ({ id: event.id, title: event.title, resultUrl: event.meta.resultUrl })),
  };
}

function toGoogleDateTime(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    const error = new Error('Calendar event date/time is invalid.');
    error.statusCode = 400;
    throw error;
  }
  return date.toISOString();
}

async function createGoogleCalendarEvent(event) {
  const meta = agentMeta.normalizeMeta({ eventKind: event.type || 'meeting', ...(event.meta || {}) });
  const created = await gcalApiRequest('/calendar/v3/calendars/primary/events', {
    method: 'POST',
    body: {
      summary: event.title,
      description: event.notes || '',
      location: typeof event.location === 'string' ? event.location : undefined,
      start: { dateTime: toGoogleDateTime(event.start), timeZone: process.env.APP_TIMEZONE || 'America/Vancouver' },
      end: { dateTime: toGoogleDateTime(event.end), timeZone: process.env.APP_TIMEZONE || 'America/Vancouver' },
      extendedProperties: {
        private: {
          agentOfficeType: event.type || meta.eventKind || 'meeting',
          ...agentMeta.metaToGooglePrivate(meta),
        },
      },
    },
  });
  // Keep the local mapping table in step so a later Google write failure cannot
  // lose the Agent Office side of the event.
  const clientEvent = toClientGoogleEvent(created, meta);
  if (!agentMeta.isEmptyMeta(meta)) await patchEventMeta(clientEvent.id, meta);
  gcalSync.upsert(created);
  return clientEvent;
}

async function patchGoogleCalendarEvent(eventId, patch) {
  const body = {};
  if (typeof patch.title === 'string' && patch.title.trim()) body.summary = patch.title.trim();
  if (patch.notes !== undefined) body.description = typeof patch.notes === 'string' ? patch.notes : '';
  if (patch.location !== undefined) body.location = typeof patch.location === 'string' ? patch.location : '';
  if (patch.start) body.start = { dateTime: toGoogleDateTime(patch.start), timeZone: process.env.APP_TIMEZONE || 'America/Vancouver' };
  if (patch.end) body.end = { dateTime: toGoogleDateTime(patch.end), timeZone: process.env.APP_TIMEZONE || 'America/Vancouver' };

  const metaPatch = patch.meta && typeof patch.meta === 'object' ? { ...patch.meta } : {};
  if (patch.type) metaPatch.eventKind = String(patch.type);
  if (patch.type || Object.keys(metaPatch).length) {
    // A patch leaves the properties it does not name as they were, so a field
    // that is now empty has to be sent as null. Otherwise a finished run's
    // execution id stays on the Google event, is read back on the next sync, and
    // the block can never be dispatched again.
    const merged = await patchEventMeta(`gcal:${eventId}`, metaPatch);
    body.extendedProperties = {
      private: {
        agentOfficeType: merged.eventKind || String(patch.type || 'meeting'),
        ...agentMeta.metaToGooglePatch(merged),
      },
    };
  }
  if (Object.keys(body).length === 0) return {};
  const updated = await gcalApiRequest(`/calendar/v3/calendars/primary/events/${encodeURIComponent(eventId)}`, {
    method: 'PATCH',
    body,
  });
  if (updated && updated.id) gcalSync.upsert(updated);
  return updated;
}

async function deleteGoogleCalendarEvent(eventId) {
  await wellnessGoogleApi.remove(eventId);
  await deleteEventMeta(`gcal:${eventId}`);
}

// ── Workouts and meals into Google ─────────────────────────────────────────
//
// calendar-wellness-sync.js decides what to write; this is the Google side of
// it. Only events tagged aoSource=wellness are ever listed, so the pass cannot
// see - let alone change - anything else on the calendar.

const WELLNESS_SYNC_INTERVAL_MS = (() => {
  const configured = Number(process.env.CALENDAR_WELLNESS_SYNC_INTERVAL_MS);
  if (!Number.isFinite(configured) || configured < 0) return 15 * 60 * 1000;
  // 0 turns the automatic sync off; "Sync now" still works. Anything else gets
  // a one-minute floor so a mistyped value cannot hammer Google.
  return configured === 0 ? 0 : Math.max(60 * 1000, Math.round(configured));
})();

const wellnessGoogleApi = {
  async list({ timeMin, timeMax }) {
    const events = [];
    let pageToken = '';
    for (let page = 0; page < 10; page += 1) {
      const params = new URLSearchParams({
        privateExtendedProperty: `aoSource=${wellnessSync.SOURCE_TAG}`,
        timeMin,
        timeMax,
        singleEvents: 'true',
        maxResults: '250',
      });
      if (pageToken) params.set('pageToken', pageToken);
      const data = await gcalApiRequest(`/calendar/v3/calendars/primary/events?${params.toString()}`);
      events.push(...(Array.isArray(data.items) ? data.items : []));
      pageToken = data.nextPageToken || '';
      if (!pageToken) break;
    }
    return events;
  },
  async create(body) {
    const created = await gcalApiRequest('/calendar/v3/calendars/primary/events', { method: 'POST', body });
    if (created && created.id) gcalSync.upsert(created);
    return created;
  },
  async patch(id, body) {
    const updated = await gcalApiRequest(`/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}`, { method: 'PATCH', body });
    if (updated && updated.id) gcalSync.upsert(updated);
    return updated;
  },
  async remove(id) {
    try {
      await gcalApiRequest(`/calendar/v3/calendars/primary/events/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (error) {
      // Already deleted in Google is the outcome this call wanted.
      if (error.statusCode !== 404 && error.statusCode !== 410) throw error;
    }
    gcalSync.remove(id);
  },
};

let wellnessSyncRunning = null;
let lastWellnessSync = null;

// Which sources are paused, from one app_settings row. Survives restarts and
// redeploys, unlike CALENDAR_WELLNESS_SYNC_INTERVAL_MS, and pauses one source
// without the other.
async function loadWellnessPause(storage) {
  return wellnessSync.normalizePause(await storage.getAppSetting(wellnessSync.PAUSE_STORAGE_KEY));
}

async function saveWellnessPause(storage, pause) {
  const normalized = wellnessSync.normalizePause(pause);
  if (normalized.workout || normalized.meals) {
    await storage.setAppSetting(wellnessSync.PAUSE_STORAGE_KEY, JSON.stringify(normalized));
  } else {
    await storage.deleteAppSetting(wellnessSync.PAUSE_STORAGE_KEY);
  }
  return normalized;
}

/**
 * One pass of the workout and meal sync, or the reason it did not run. Calls
 * that land while a pass is running share it rather than starting a second.
 */
function runWellnessGoogleSync() {
  if (wellnessSyncRunning) return wellnessSyncRunning;
  wellnessSyncRunning = (async () => {
    const config = calendarWellness.resolveConfig(process.env, { deployed: IS_DEPLOYED });
    if (!config.workout.ok && !config.meals.ok) {
      lastWellnessSync = { ranAt: new Date().toISOString(), skipped: 'Neither the Wellness Tracker nor Nutri-Mind is configured.' };
      return lastWellnessSync;
    }
    // A paused source still gets a pass: it is what takes its events off.
    const paused = await loadWellnessPause(await storageReady);
    if (!(await isGcalConnected())) {
      lastWellnessSync = { ranAt: new Date().toISOString(), skipped: 'Google Calendar is not connected.' };
      return lastWellnessSync;
    }
    try {
      lastWellnessSync = await wellnessSync.runWellnessSync({
        readWellness: range => wellnessReader.read({ ...range, deployed: IS_DEPLOYED }),
        api: wellnessGoogleApi,
        timeZone: process.env.TZ,
        paused,
      });
    } catch (error) {
      lastWellnessSync = { ranAt: new Date().toISOString(), error: (error && error.message) || 'Sync failed.' };
    }
    return lastWellnessSync;
  })().finally(() => { wellnessSyncRunning = null; });
  return wellnessSyncRunning;
}

function logWellnessSync(result) {
  if (!result) return;
  if (result.error) {
    console.error(`Workouts & meals sync failed: ${result.error}`);
  } else if (!result.skipped && (result.created || result.updated || result.deleted || result.failed)) {
    console.log(`Workouts & meals sync: ${result.created} created, ${result.updated} updated, ${result.deleted} deleted, ${result.failed} failed`);
  }
}

function startWellnessSync() {
  if (WELLNESS_SYNC_INTERVAL_MS === 0) {
    console.log('Workouts & meals: Google sync off (CALENDAR_WELLNESS_SYNC_INTERVAL_MS=0)');
    return null;
  }
  console.log(`Workouts & meals: Google sync every ${Math.round(WELLNESS_SYNC_INTERVAL_MS / 60000)} min`);
  const tick = () => {
    if (lifecycle.shuttingDown) return;
    runWellnessGoogleSync().then(logWellnessSync, error => console.error('Workouts & meals sync failed:', error.message));
  };
  // The first pass waits a moment so a restart does not race its own startup.
  setTimeout(tick, 20 * 1000).unref();
  return setInterval(tick, WELLNESS_SYNC_INTERVAL_MS).unref();
}

function gcalEventIdFromRoute(id) {
  return String(id || '').startsWith('gcal:') ? String(id).slice(5) : '';
}

function sendGcalOAuthResult(res, ok, message) {
  const safeMessage = String(message || '').replace(/[&<>"']/g, character => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  })[character]);
  const eventName = ok ? 'ao-google-calendar-connected' : 'ao-google-calendar-error';
  res.writeHead(ok ? 200 : 400, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(`<!doctype html>
<html><head><meta charset="utf-8"><title>Google Calendar</title></head>
<body style="background:#0a0c11;color:#e2e8f0;font-family:system-ui,sans-serif;padding:40px;text-align:center">
  <h2 style="color:${ok ? '#22c55e' : '#ef4444'}">${ok ? 'Google Calendar connected' : 'Google Calendar connection failed'}</h2>
  <p>${safeMessage}</p>
  <script>
    if (window.opener) window.opener.postMessage({ type: ${JSON.stringify(eventName)} }, window.location.origin);
    setTimeout(function () { window.close(); }, 1200);
  </script>
</body></html>`);
}

// -- PHONE INBOX / iOS SHORTCUTS --------------------------------
//
// The Dropbox UI is gated by a passphrase and a session cookie, which a phone
// Shortcut cannot hold. These endpoints are the same Dropbox behind a static
// bearer token instead: one to drop something in from the phone, one to pull
// back whatever has come due, and two to clear or push out a reminder.
//
// The token is deliberately separate from the Dropbox passphrase - it lives on
// the phone in plain text, so losing it should not hand over the web session
// too. Rotate it by changing SHORTCUTS_TOKEN.

const SHORTCUTS_TOKEN = String(process.env.SHORTCUTS_TOKEN || '').trim();
const SHORTCUTS_TOKEN_MIN_LENGTH = 16;
const SHORTCUTS_DEFAULT_LIMIT = 25;
const SHORTCUTS_MAX_LIMIT = 100;
const SHORTCUTS_FAILURE_LIMIT = 10;
const SHORTCUTS_FAILURE_WINDOW_MS = 5 * 60 * 1000;
const REMINDER_SUBJECT = 'Reminder';
const shortcutsFailures = new Map();

function shortcutsClientKey(req) {
  return clientIp(req);
}

// A bearer token on the open internet invites guessing. Ten wrong tokens from
// one address buys a five-minute timeout - enough to make an online search
// pointless, short enough that a typo is not a lockout.
function shortcutsThrottled(key) {
  const entry = shortcutsFailures.get(key);
  if (!entry) return false;
  if (Date.now() - entry.first > SHORTCUTS_FAILURE_WINDOW_MS) {
    shortcutsFailures.delete(key);
    return false;
  }
  return entry.count >= SHORTCUTS_FAILURE_LIMIT;
}

function recordShortcutsFailure(key) {
  sweepFailures(shortcutsFailures, SHORTCUTS_FAILURE_WINDOW_MS);
  const entry = shortcutsFailures.get(key);
  if (!entry || Date.now() - entry.first > SHORTCUTS_FAILURE_WINDOW_MS) {
    shortcutsFailures.set(key, { count: 1, first: Date.now() });
    return;
  }
  entry.count += 1;
}

function readShortcutsToken(req, url) {
  const bearer = /^bearer\s+(.+)$/i.exec(String(req.headers.authorization || '').trim());
  if (bearer) return bearer[1].trim();
  const header = req.headers['x-shortcuts-token'];
  if (header) return String(header).trim();
  return String(url.searchParams.get('token') || '').trim();
}

function requireShortcutsAuth(req, res, url) {
  if (!SHORTCUTS_TOKEN) {
    sendJson(res, 503, {
      error: 'The phone inbox is not configured. Set SHORTCUTS_TOKEN to a long random string.',
    });
    return false;
  }
  if (SHORTCUTS_TOKEN.length < SHORTCUTS_TOKEN_MIN_LENGTH) {
    sendJson(res, 503, {
      error: `SHORTCUTS_TOKEN must be at least ${SHORTCUTS_TOKEN_MIN_LENGTH} characters.`,
    });
    return false;
  }

  const key = shortcutsClientKey(req);
  if (shortcutsThrottled(key)) {
    sendJson(res, 429, { error: 'Too many bad tokens. Try again in a few minutes.' });
    return false;
  }

  const supplied = readShortcutsToken(req, url);
  if (!supplied || !safeCompareHash(supplied, sha256(SHORTCUTS_TOKEN))) {
    recordShortcutsFailure(key);
    sendJson(res, 401, { error: 'Invalid or missing token.' });
    return false;
  }

  shortcutsFailures.delete(key);
  return true;
}

// A Shortcut can send JSON, a form, or nothing at all with everything in the
// query string. All three end up as one flat object, with the body winning
// over the query when a field appears twice.
async function readShortcutsInput(req, url) {
  const fields = {};
  for (const [key, value] of url.searchParams.entries()) {
    if (key !== 'token') fields[key] = value;
  }

  const raw = req.method === 'GET' ? '' : await readRawBody(req);
  if (!raw) return fields;

  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  if (contentType.includes('application/json')) {
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const error = new Error('Invalid JSON');
      error.statusCode = 400;
      throw error;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      const error = new Error('Body must be a JSON object.');
      error.statusCode = 400;
      throw error;
    }
    return { ...fields, ...parsed };
  }

  if (contentType.includes('application/x-www-form-urlencoded')) {
    for (const [key, value] of new URLSearchParams(raw).entries()) fields[key] = value;
    return fields;
  }

  // Plain text: the whole body is the note. This is what the iOS share sheet
  // sends when a Shortcut passes its input straight through.
  return { ...fields, text: raw };
}

function firstDefined(input, keys) {
  for (const key of keys) {
    if (input[key] !== undefined && input[key] !== null && String(input[key]).trim() !== '') return input[key];
  }
  return undefined;
}

// -- MISSION CONTROL GOALS ------------------------------------
//
// A Mission Control goal is a drop, but it is not any drop: Penny's queue is
// the drops she owns, filed under her subject, that carry an orchestration
// state. One definition, used by the panel's own route and by the machine
// route Main Hub's dashboard card reads.
function isMissionControlGoal(drop) {
  return drop.agent === 'oss' && drop.subject === 'Mission Control' && Boolean(drop.orchestration_status) &&
    drop.orchestration_status !== 'reference';
}

// Penny's order: what is still outstanding first, in the rank Jason dragged
// them into, then the completed history newest-first.
function selectMissionControlGoals(drops, { includeCompleted = true } = {}) {
  return drops
    .filter(drop => isMissionControlGoal(drop) &&
      (includeCompleted || drop.orchestration_status !== 'completed'))
    .sort((a, b) => {
      const aCompleted = a.orchestration_status === 'completed';
      const bCompleted = b.orchestration_status === 'completed';
      if (aCompleted !== bCompleted) return aCompleted ? 1 : -1;
      if (!aCompleted) return (Number(b.orchestration_rank) || 1) - (Number(a.orchestration_rank) || 1);
      return new Date(b.updated_at || b.date) - new Date(a.updated_at || a.date);
    });
}

function isOpenDrop(drop) {
  return !drop.done && drop.status !== 'done' && drop.status !== 'archived';
}

function endOfToday(now) {
  const end = new Date(now.getTime());
  end.setHours(23, 59, 59, 999);
  return end;
}

function shortcutDropUrl(req, id) {
  return `${getRequestOrigin(req)}/mission-board.html?view=ios&task=${encodeURIComponent(id)}`;
}

// The Reminders screen files a drop under a category id — "custom-<uuid>" for
// one made in Manage categories — and keeps the names in a registry beside the
// drops. That registry sits behind the browser session, so a machine reading
// the projection below would only ever see the id. Defaults and the deleted →
// Uncategorized rule mirror reminder-categories.js, which draws the same names.
const REMINDER_CATEGORY_DEFAULTS = ['Personal', 'Work', 'Subscriptions', 'Bills', 'Other'];

async function loadReminderCategoryLabels(storage) {
  let registry = null;
  try {
    const saved = await storage.getAppSetting('reminder-categories.v1');
    registry = saved ? JSON.parse(saved) : null;
  } catch {
    registry = null;
  }
  const items = Array.isArray(registry)
    ? registry
    : REMINDER_CATEGORY_DEFAULTS.map(id => ({ id, label: id, deleted: false }));
  return new Map(items.map(item => [item.id, item.deleted ? 'Uncategorized' : item.label]));
}

// The registry as the Fix Queue screen shows it: saved entries, or the
// defaults before anything has been saved. Deleted entries stay as tombstones.
async function loadReminderCategoryRegistry(storage) {
  try {
    const saved = await storage.getAppSetting('reminder-categories.v1');
    const registry = saved ? JSON.parse(saved) : null;
    if (Array.isArray(registry)) return registry;
  } catch {
    // Fall through to the defaults, as the browser does.
  }
  return REMINDER_CATEGORY_DEFAULTS.map(id => ({ id, label: id, deleted: false }));
}

// A Shortcut names a category the way Jason sees it ("House"), not by the
// "custom-<uuid>" id the registry files it under. Resolve the name to that id
// so the reminder lands in the existing category instead of starting a
// look-alike one. An exact id still works, so older Shortcuts keep working.
// A name that matches nothing is refused with the list, rather than quietly
// creating a stray category out of a typo.
function resolveShortcutCategory(registry, raw) {
  const wanted = String(raw ?? '').trim();
  if (!wanted || ['uncategorized', 'none'].includes(wanted.toLowerCase())) return { ok: true, id: '' };
  const byId = registry.find(item => item.id === wanted);
  if (byId) return { ok: true, id: byId.id };
  const lower = wanted.toLowerCase();
  const byLabel = registry.find(item => !item.deleted && item.label.trim().toLowerCase() === lower);
  if (byLabel) return { ok: true, id: byLabel.id };
  const names = registry.filter(item => !item.deleted).map(item => item.label);
  return {
    ok: false,
    error: `No Fix Queue category called "${wanted.slice(0, 60)}". Use one of: ${names.concat('Uncategorized').join(', ')}.`,
  };
}

function shortcutCategoryLabel(drop, labels) {
  const id = drop.category || drop.subject || '';
  if (!id) return drop.project === 'iOS' ? 'Uncategorized' : '';
  if (id === 'uncategorized') return 'Uncategorized';
  return labels.get(id) || id;
}

function toShortcutItem(drop, now, req, categoryLabels = new Map()) {
  const reminder = reminderTime.describeReminder(drop.remind_at, now);
  return {
    id: drop.id,
    title: drop.title || 'Untitled drop',
    content: drop.content || '',
    subject: drop.subject || '',
    category: drop.category || drop.subject || '',
    category_label: shortcutCategoryLabel(drop, categoryLabels),
    project: drop.project || '',
    priority: drop.priority || 'normal',
    status: drop.status || 'inbox',
    tags: drop.tags || [],
    created_at: drop.date,
    remind_at: drop.remind_at || '',
    due: reminder ? reminder.due : false,
    due_label: reminder ? reminder.label : '',
    due_relative: reminder ? reminder.relative : '',
    url: shortcutDropUrl(req, drop.id),
  };
}

// A goal row carries one field the drop projection has none for: the state
// Penny has the goal in. A card that reads goals through /api/shortcuts/drops
// can only ever say "queued" for all of them, which is the thing a reader of
// that card most wants to know and the one thing it cannot tell them.
function toShortcutGoal(drop, now, req) {
  return {
    ...toShortcutItem(drop, now, req),
    orchestration_status: drop.orchestration_status || '',
    rank: Number(drop.orchestration_rank) || 0,
    updated_at: toIsoOrEmpty(drop.updated_at) || drop.date,
  };
}

// due=now (default) is what a "what did I put down for later?" Shortcut wants:
// reminders whose time has arrived. The other scopes are there so one Shortcut
// can show today's list, everything pending, or the whole open Dropbox.
function selectShortcutDrops(drops, scope, now) {
  const open = drops.filter(isOpenDrop);
  const withReminder = open.filter(drop => drop.remind_at);
  const byDue = (a, b) => new Date(a.remind_at) - new Date(b.remind_at);

  if (scope === 'any') {
    const rest = open.filter(drop => !drop.remind_at)
      .sort((a, b) => new Date(b.updated_at || b.date) - new Date(a.updated_at || a.date));
    return withReminder.sort(byDue).concat(rest);
  }
  if (scope === 'all' || scope === 'upcoming') {
    const pending = scope === 'upcoming'
      ? withReminder.filter(drop => new Date(drop.remind_at) > now)
      : withReminder;
    return pending.sort(byDue);
  }
  const cutoff = scope === 'today' ? endOfToday(now) : now;
  return withReminder.filter(drop => new Date(drop.remind_at) <= cutoff).sort(byDue);
}

function shortcutsTextReport(items, scope) {
  if (!items.length) {
    return scope === 'any' ? 'Dropbox is clear.' : 'Nothing due.';
  }
  const heading = `${items.length} ${items.length === 1 ? 'item' : 'items'}`;
  const lines = items.map(item => {
    const when = item.due_relative ? ` — ${item.due_relative}` : '';
    return `• ${item.title}${when}`;
  });
  return [heading, ...lines].join('\n');
}

// The category a Fix Queue reminder is listed under: '' for Uncategorized,
// including one whose category has since been deleted.
function fixQueueCategoryId(drop, registry) {
  const raw = drop.category || drop.subject || '';
  if (!raw || raw === 'uncategorized') return '';
  return registry.some(item => item.id === raw && item.deleted) ? '' : raw;
}

// The Fix Queue read back as the screen shows it: one block per category in
// registry order, Uncategorized last, empty categories left out.
function groupFixQueue(items, drops, registry) {
  const byId = new Map(drops.map(drop => [drop.id, drop]));
  const order = registry.filter(item => !item.deleted).map(item => item.id);
  const groups = new Map();
  for (const item of items) {
    const id = fixQueueCategoryId(byId.get(item.id) || {}, registry);
    if (!groups.has(id)) groups.set(id, { category: item.category_label, count: 0, items: [] });
    const group = groups.get(id);
    group.count += 1;
    group.items.push(item);
  }
  const rank = id => (id === '' ? Number.MAX_SAFE_INTEGER : order.indexOf(id) === -1 ? order.length : order.indexOf(id));
  return [...groups.entries()]
    .sort(([a, ga], [b, gb]) => rank(a) - rank(b) || ga.category.localeCompare(gb.category))
    .map(([, group]) => group);
}

function fixQueueText(groups, total, category) {
  if (!total) return category ? `Nothing in ${category}.` : 'Fix Queue is empty.';
  const lines = [`Fix Queue · ${total} ${total === 1 ? 'item' : 'items'}`];
  for (const group of groups) {
    lines.push('', `${group.category} (${group.count})`);
    for (const item of group.items) {
      lines.push(`• ${item.title}${item.due_relative ? ` — ${item.due_relative}` : ''}`);
    }
  }
  return lines.join('\n');
}

function shortcutsGoalsText(items) {
  if (!items.length) return 'No goals queued for Penny.';
  const heading = `${items.length} ${items.length === 1 ? 'goal' : 'goals'}`;
  const lines = items.map(item => {
    const state = item.orchestration_status ? ` — ${item.orchestration_status}` : '';
    return `• ${item.title}${state}`;
  });
  return [heading, ...lines].join('\n');
}

function sendText(res, statusCode, text) {
  res.writeHead(statusCode, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(text);
}

function buildShortcutDropPayload(input) {
  const content = String(firstDefined(input, ['content', 'text', 'note', 'body']) ?? '').trim();
  if (!content) {
    return { ok: false, error: 'Send some text: use "text" (or a plain-text body) for the note.' };
  }

  const when = firstDefined(input, ['remind_at', 'remind', 'when', 'due']);
  const explicitSubject = String(firstDefined(input, ['subject', 'category']) ?? '').trim();
  const explicitProject = String(firstDefined(input, ['project']) ?? '').trim();
  const url = String(firstDefined(input, ['url', 'link']) ?? '').trim();

  return {
    ok: true,
    value: {
      content: url && !content.includes(url) ? `${content}\n${url}` : content,
      // Titles come off the note itself. Left blank, deriveDropTitle would
      // reach for the subject and every phone drop would be called "Inbox".
      title: deriveDropTitle({ title: firstDefined(input, ['title']), content }),
      // Reminders are separated by project, not subject. Keep subject free
      // unless the caller explicitly uses it for their own grouping.
      subject: explicitSubject,
      project: explicitProject || 'iOS',
      agent: firstDefined(input, ['agent']) ?? '',
      tags: firstDefined(input, ['tags']) ?? '',
      priority: String(firstDefined(input, ['priority']) ?? 'normal').toLowerCase(),
      status: String(firstDefined(input, ['status']) ?? 'inbox').toLowerCase(),
      remind_at: when,
    },
  };
}

async function handleShortcutsRequest(req, res, url, storage) {
  const pathname = url.pathname;
  const now = new Date();

  // Read-only machine access for CoachClaw. Authentication is handled by the
  // shared /api/shortcuts gate before this dispatcher runs.
  if (req.method === 'GET' && pathname === '/api/shortcuts/planning/brief') {
    sendJson(res, 200, planning.buildSchedulingBrief(await loadPlanningItems(storage)));
    return true;
  }

  // A finished workflow run reported from outside — an iOS Shortcut that
  // saw a ChatGPT task deliver, or any script holding the phone-inbox token.
  // Agent Office cannot read ChatGPT tasks itself, so this is how a result
  // and its delivery state reach Mission Control.
  if (req.method === 'POST' && pathname === '/api/shortcuts/workflow-runs') {
    const outcome = await recordWorkflowRun(storage, await readJsonBody(req), 'reported');
    sendJson(res, outcome.status, outcome.body);
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/shortcuts/status') {
    const drops = await storage.listDrops();
    const due = selectShortcutDrops(drops, 'now', now);
    const upcoming = selectShortcutDrops(drops, 'upcoming', now);
    sendJson(res, 200, {
      ok: true,
      due: due.length,
      upcoming: upcoming.length,
      next: upcoming.length ? toShortcutItem(upcoming[0], now, req) : null,
    });
    return true;
  }

  // The evening roll-up pulls this. It is the same selection the Countdowns
  // page leads with, as plain text a Shortcut can paste straight into a note.
  if (req.method === 'GET' && pathname === '/api/shortcuts/countdowns') {
    const payload = await buildCountdownsPayload({ now });
    const limit = Number.parseInt(url.searchParams.get('limit') || '', 10);
    if (String(url.searchParams.get('format') || 'text') === 'text') {
      sendText(res, 200, countdowns.formatRollupText(payload, limit));
      return true;
    }
    sendJson(res, 200, {
      ok: true,
      now: payload.now,
      counts: payload.counts,
      items: countdowns.selectRollupItems(payload, limit),
    });
    return true;
  }

  // The Countdown Timers page behind the same token. This is the personal
  // reset-timer list from /resets.html, not the Agent Office countdowns above:
  // different records, different workflow, one phone.
  //
  // Nothing in here carries a webhook URL. selectShortcutTimers() is the only
  // way a timer reaches this response, and it hands back a projection that has
  // no field to put one in.
  // This month's bill — the Subscriptions / Bills view on countdowns.html,
  // worked out by the same month-bill.js the page draws it with, for Main
  // Hub's System Logs. Titles, costs and due times only. ?tz= is the
  // reader's IANA time zone, so the month ends where it ends for them; an
  // unknown one falls back to APP_TIMEZONE.
  if (req.method === 'GET' && pathname === '/api/shortcuts/month-bill') {
    sendJson(res, 200, await buildMonthBillPayload(storage, now, monthBill.validTimeZone(url.searchParams.get('tz'))));
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/shortcuts/reset-timers') {
    const stored = await loadResetTimers(storage);
    const state = resetTimers.normalizeStateFilter(url.searchParams.get('state') || 'active');
    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '', 10);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, SHORTCUTS_MAX_LIMIT)
      : SHORTCUTS_DEFAULT_LIMIT;
    const categories = await loadCountdownCategories(storage);
    const items = resetTimers.selectShortcutTimers(stored, { state, limit, now, categories });

    if (String(url.searchParams.get('format') || 'json').toLowerCase() === 'text') {
      sendText(res, 200, resetTimers.formatShortcutText(items, state));
      return true;
    }

    sendJson(res, 200, {
      generated_at: now.toISOString(),
      state,
      count: items.length,
      items,
    });
    return true;
  }

  // The TraderClaw learning journal, for anything that cannot hold a web
  // session — the evening roll-up Shortcut, and Main Hub's dashboard card.
  //
  // `/api/traderclaw-journal` above is session-authenticated, which is right for
  // the page that renders the whole journal: entries carry a thesis, a lesson
  // and quality notes, and those are the journal's substance rather than a
  // summary of it. This route is the summary. It carries what a roll-up says
  // out loud — which asset, which way, how it went, and whether the gate let it
  // through — and nothing else, the same way the reset timers above hand back a
  // projection rather than the record that holds a Pushcut webhook.
  if (req.method === 'GET' && pathname === '/api/shortcuts/traderclaw-journal') {
    const stored = await storage.getAppSetting(TRADERCLAW_JOURNAL_KEY);
    let journal = null;
    try { journal = stored ? JSON.parse(stored) : null; } catch { journal = null; }

    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '', 10);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, SHORTCUTS_MAX_LIMIT)
      : SHORTCUTS_DEFAULT_LIMIT;

    // Already newest first when it was stored, so this is a slice and not a sort.
    const entries = (Array.isArray(journal && journal.entries) ? journal.entries : [])
      .slice(0, limit)
      .map(entry => ({
        record_id: entry.record_id || '',
        record_type: entry.record_type || '',
        timestamp_utc: entry.timestamp_utc || '',
        asset: entry.asset || '',
        direction: entry.direction || '',
        timeframe: entry.timeframe || '',
        strategy: (entry.strategy && entry.strategy.name) || '',
        // The two verdicts a roll-up is actually read for: how the trade ended,
        // and whether the promotion gate let the strategy through.
        result_status: (entry.result && entry.result.status) || '',
        r_multiple: (entry.result && entry.result.r_multiple) || '',
        gate_status: (entry.promotion_gate && entry.promotion_gate.status) || '',
      }));

    const counts = (journal && journal.counts) || { entries: 0, validated: 0, rejected: 0 };

    if (String(url.searchParams.get('format') || 'json').toLowerCase() === 'text') {
      const lines = entries.length
        ? entries.map(entry => {
            const head = [entry.asset, entry.direction].filter(Boolean).join(' ') || entry.record_id;
            const tail = [entry.result_status, entry.r_multiple && `${entry.r_multiple}R`, entry.gate_status]
              .filter(Boolean).join(' · ');
            return `\u2022 ${head}${tail ? ` \u2014 ${tail}` : ''}`;
          })
        : ['Nothing in the journal yet.'];
      sendText(res, 200, [
        `${counts.entries} entries · ${counts.validated} validated · ${counts.rejected} rejected`,
        ...lines,
      ].join('\n'));
      return true;
    }

    sendJson(res, 200, {
      generated_at: now.toISOString(),
      synced_at: (journal && journal.synced_at) || null,
      counts,
      count: entries.length,
      entries,
    });
    return true;
  }

  if (req.method === 'POST' && pathname === '/api/shortcuts/drops') {
    const input = await readShortcutsInput(req, url);
    const built = buildShortcutDropPayload(input);
    if (!built.ok) {
      sendJson(res, 400, { error: built.error });
      return true;
    }

    // Fix Queue reminders file under a category from the registry.
    if (built.value.project === 'iOS' && built.value.subject) {
      const resolved = resolveShortcutCategory(await loadReminderCategoryRegistry(storage), built.value.subject);
      if (!resolved.ok) {
        sendJson(res, 400, { error: resolved.error });
        return true;
      }
      built.value.subject = resolved.id;
    }

    const payload = validateDropInput(built.value);
    if (!payload.ok) {
      sendJson(res, 400, { error: payload.error });
      return true;
    }

    const drop = await storage.createDrop({
      id: `drop-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
      date: new Date().toISOString(),
      done: false,
      ...payload.value,
      title: await uniqueDropTitle(storage, payload.value.title),
    });

    const item = toShortcutItem(drop, now, req, await loadReminderCategoryLabels(storage));
    if (String(url.searchParams.get('format') || '') === 'text') {
      const where = drop.project === 'iOS' ? ` → ${item.category_label}` : '';
      sendText(res, 201, item.due_relative
        ? `Saved: ${item.title}${where} (${item.due_relative})`
        : `Saved: ${item.title}${where}`);
      return true;
    }
    sendJson(res, 201, item);
    return true;
  }

  // The Fix Queue's categories, for a Shortcut's "Choose from List". Text is
  // one name per line, which Shortcuts splits into a list by itself.
  if (req.method === 'GET' && pathname === '/api/shortcuts/categories') {
    const names = (await loadReminderCategoryRegistry(storage))
      .filter(item => !item.deleted).map(item => item.label).concat('Uncategorized');
    if (String(url.searchParams.get('format') || '') === 'text') {
      sendText(res, 200, names.join('\n'));
      return true;
    }
    sendJson(res, 200, { count: names.length, categories: names });
    return true;
  }

  // Everything open in the Fix Queue, grouped by category. due= takes the same
  // scopes as /api/shortcuts/drops but defaults to `any`: the question here is
  // "what is in there?", not "what has come due?".
  if (req.method === 'GET' && pathname === '/api/shortcuts/fix-queue') {
    const scope = String(url.searchParams.get('due') || 'any').toLowerCase();
    if (!['now', 'today', 'all', 'upcoming', 'any'].includes(scope)) {
      sendJson(res, 400, { error: 'due must be one of now, today, upcoming, all, or any.' });
      return true;
    }
    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '', 10);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, SHORTCUTS_MAX_LIMIT)
      : SHORTCUTS_MAX_LIMIT;

    const registry = await loadReminderCategoryRegistry(storage);
    let drops = (await storage.listDrops()).filter(drop => drop.project === 'iOS');
    const categoryFilter = String(url.searchParams.get('category') || '').trim();
    let categoryName = '';
    if (categoryFilter) {
      const resolved = resolveShortcutCategory(registry, categoryFilter);
      if (!resolved.ok) {
        sendJson(res, 400, { error: resolved.error });
        return true;
      }
      categoryName = resolved.id ? registry.find(item => item.id === resolved.id).label : 'Uncategorized';
      drops = drops.filter(drop => fixQueueCategoryId(drop, registry) === resolved.id);
    }

    const selected = selectShortcutDrops(drops, scope, now);
    const categoryLabels = await loadReminderCategoryLabels(storage);
    const items = selected.slice(0, limit).map(drop => toShortcutItem(drop, now, req, categoryLabels));
    const groups = groupFixQueue(items, drops, registry);

    if (String(url.searchParams.get('format') || '') === 'text') {
      sendText(res, 200, fixQueueText(groups, items.length, categoryName));
      return true;
    }
    sendJson(res, 200, {
      scope,
      count: items.length,
      total: selected.length,
      generated_at: now.toISOString(),
      categories: groups,
    });
    return true;
  }

  if (req.method === 'GET' && pathname === '/api/shortcuts/drops') {
    const scope = String(url.searchParams.get('due') || 'now').toLowerCase();
    if (!['now', 'today', 'all', 'upcoming', 'any'].includes(scope)) {
      sendJson(res, 400, { error: 'due must be one of now, today, upcoming, all, or any.' });
      return true;
    }

    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '', 10);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, SHORTCUTS_MAX_LIMIT)
      : SHORTCUTS_DEFAULT_LIMIT;

    let drops = await storage.listDrops();
    const categoryFilter = String(url.searchParams.get('category') || '').trim();
    if (categoryFilter) {
      const registry = await loadReminderCategoryRegistry(storage);
      const resolved = resolveShortcutCategory(registry, categoryFilter);
      if (!resolved.ok) {
        sendJson(res, 400, { error: resolved.error });
        return true;
      }
      drops = drops.filter(drop => drop.project === 'iOS' && fixQueueCategoryId(drop, registry) === resolved.id);
    }
    const selected = selectShortcutDrops(drops, scope, now).slice(0, limit);
    const categoryLabels = await loadReminderCategoryLabels(storage);
    const items = selected.map(drop => toShortcutItem(drop, now, req, categoryLabels));

    if (String(url.searchParams.get('format') || '') === 'text') {
      sendText(res, 200, shortcutsTextReport(items, scope));
      return true;
    }

    sendJson(res, 200, {
      scope,
      count: items.length,
      generated_at: now.toISOString(),
      items,
    });
    return true;
  }

  // Mission Control's queue, for anything that shows Penny's goals outside the
  // panel itself — Main Hub's Daily Dashboard is the first.
  //
  // Deliberately not /api/shortcuts/drops with a subject filter. A goal carries
  // no reminder time, so it sorts behind every drop that has one in the `any`
  // scope, and that feed stops at SHORTCUTS_MAX_LIMIT: a dashboard reading
  // goals out of it went blank over a full queue the moment the open Dropbox
  // passed a hundred rows. This answers the narrow question in Penny's own
  // order, so a goal's place in the response is its place in her queue rather
  // than an accident of how much else is open.
  //
  // Completed goals are left out unless asked for: the panel keeps them as
  // history, and a card showing outstanding work should not have to filter
  // them back out.
  if (req.method === 'GET' && pathname === '/api/shortcuts/goals') {
    const includeCompleted = ['1', 'true', 'yes'].includes(
      String(url.searchParams.get('completed') || '').toLowerCase());
    const requestedLimit = Number.parseInt(url.searchParams.get('limit') || '', 10);
    const limit = Number.isFinite(requestedLimit) && requestedLimit > 0
      ? Math.min(requestedLimit, SHORTCUTS_MAX_LIMIT)
      : SHORTCUTS_MAX_LIMIT;

    const selected = selectMissionControlGoals(await storage.listDrops(), { includeCompleted });
    const items = selected.slice(0, limit).map(goal => toShortcutGoal(goal, now, req));

    if (String(url.searchParams.get('format') || '') === 'text') {
      sendText(res, 200, shortcutsGoalsText(items));
      return true;
    }

    sendJson(res, 200, {
      count: items.length,
      // The queue's own length, so a reader can tell a short card from a
      // truncated one without asking for everything again.
      total: selected.length,
      generated_at: now.toISOString(),
      items,
    });
    return true;
  }

  const action = /^\/api\/shortcuts\/drops\/(.+)\/(done|snooze)$/.exec(pathname);
  if (action && req.method === 'POST') {
    const id = decodeURIComponent(action[1]).trim();
    if (!id) {
      sendJson(res, 400, { error: 'Drop id is required.' });
      return true;
    }

    if (action[2] === 'done') {
      const drop = await storage.updateDrop(id, { status: 'done', done: true, remind_at: null });
      if (!drop) {
        sendJson(res, 404, { error: 'Drop not found.' });
        return true;
      }
      const item = toShortcutItem(drop, now, req);
      if (String(url.searchParams.get('format') || '') === 'text') {
        sendText(res, 200, `Done: ${item.title}`);
        return true;
      }
      sendJson(res, 200, item);
      return true;
    }

    const input = await readShortcutsInput(req, url);
    const until = firstDefined(input, ['until', 'remind_at', 'when']);
    const relative = firstDefined(input, ['for', 'snooze']);
    const parsed = reminderTime.parseReminderTime(until ?? relative ?? '1h');
    if (!parsed.ok) {
      sendJson(res, 400, { error: parsed.error });
      return true;
    }
    if (!parsed.at) {
      sendJson(res, 400, { error: 'Snoozing needs a time, e.g. for=1h or until=tomorrow 9am.' });
      return true;
    }

    const drop = await storage.updateDrop(id, { remind_at: parsed.at.toISOString() });
    if (!drop) {
      sendJson(res, 404, { error: 'Drop not found.' });
      return true;
    }
    const item = toShortcutItem(drop, now, req);
    if (String(url.searchParams.get('format') || '') === 'text') {
      sendText(res, 200, `Snoozed: ${item.title} (${item.due_relative})`);
      return true;
    }
    sendJson(res, 200, item);
    return true;
  }

  return false;
}

// -- RESET TIMER NOTIFICATIONS ----------------------------------
//
// The Countdown Timers page used to fire its own Pushcut webhooks from the
// browser, which meant a notification only arrived if the page happened to be
// open, and `no-cors` meant even then nothing could tell whether it had landed.
// This is that job moved to where the timers already live.
//
// The loop is deliberately dull: every RESET_TIMER_INTERVAL_MS it reads the
// stored timers, sends whatever is due, and writes back what happened. All of
// the decisions - due, already sent, retryable yet - are in reset-timers.js.

const RESET_TIMER_INTERVAL_MS = (() => {
  const configured = Number(process.env.RESET_TIMER_INTERVAL_MS);
  if (!Number.isFinite(configured) || configured < 0) return 45 * 1000;
  // 0 turns the processor off. Anything else gets a floor, so a mistyped value
  // is a fast loop rather than a spin.
  return configured === 0 ? 0 : Math.max(100, Math.round(configured));
})();

// Delivery goes to Pushcut and nowhere else - reset-timers.js decides that, and
// a timer whose webhook points anywhere else fails without a request being made.
//
// The test suite runs its own stand-in server on loopback, so there is exactly
// one way to widen that, and resolveWebhookAllowance() is built to make it
// useless in production: RESET_TIMER_ALLOW_LOOPBACK_WEBHOOKS must carry the
// acknowledgement verbatim, it only ever admits loopback, and a deployment
// refuses it. Set on Railway by accident it logs a line and changes nothing.
const resetTimerAllowTarget = (() => {
  const allowance = resetTimers.resolveWebhookAllowance({ env: process.env, deployed: IS_DEPLOYED });
  if (allowance) {
    console.warn('Reset timers: loopback webhook destinations allowed for local testing.');
  } else if (process.env.RESET_TIMER_ALLOW_LOOPBACK_WEBHOOKS) {
    console.warn('Reset timers: RESET_TIMER_ALLOW_LOOPBACK_WEBHOOKS is not in effect; delivery stays Pushcut-only.');
  }
  return allowance;
})();

// One cycle at a time. A slow Pushcut must not let the next tick start a second
// send of the same occurrence before the first one has been written down.
// The cycle in progress, if any - a promise, so shutdown can wait for it.
let resetTimerCycleInFlight = null;

// A category deleted in Manage categories files nothing, as on the page: a
// card still carrying that id is not a bill until it is filed again.
async function deletedCountdownCategories(storage) {
  try {
    const saved = JSON.parse(await storage.getAppSetting('countdown-categories.v1') || 'null');
    return new Set((Array.isArray(saved) ? saved : []).filter(item => item && item.deleted).map(item => String(item.id)));
  } catch {
    return new Set();
  }
}

async function buildMonthBillPayload(storage, now = new Date(), timeZone = '') {
  const deleted = await deletedCountdownCategories(storage);
  const cards = (await loadResetTimers(storage)).map(monthBill.billCard).filter(Boolean);
  const summary = monthBill.billSummary(cards, now, {
    isBill: card => card.id !== happyHour.HAPPY_HOUR_ID && card.category === monthBill.BILLS_CATEGORY
      && !deleted.has(card.category),
    timeZone,
  });
  return monthBill.billPayload(summary, { now, timezone: process.env.TZ || '' });
}

// One read-change-write of an app_settings row at a time. Without this, two
// planning items ticked together each saved a list missing the other's change,
// and the timer cycle could write over an edit made while it was running.
const settingQueues = new Map();

function withSettingLock(key, work) {
  const next = (settingQueues.get(key) || Promise.resolve()).then(work);
  settingQueues.set(key, next.catch(() => undefined));
  return next;
}

async function loadResetTimers(storage) {
  return resetTimers.parseStoredTimers(await storage.getAppSetting(resetTimers.STORAGE_KEY));
}

// Planning Mode's checklist lives in one app_settings row, the same way the
// reset timers do: it is a personal list of a few dozen lines, not a table
// anything joins against.
async function loadPlanningItems(storage) {
  return planning.parseStoredItems(await storage.getAppSetting(planning.STORAGE_KEY));
}

// The work schedule is one row like the planning list, and for the same reason:
// it is a handful of recurring shifts, not an event store. Nothing has one
// until it is saved, so the absence is a real answer rather than an empty
// record standing in for one.
async function loadWorkSchedule(storage) {
  return workSchedule.parseStored(await storage.getAppSetting(workSchedule.STORAGE_KEY));
}

async function saveWorkSchedule(storage, schedule) {
  const encoded = workSchedule.encode(schedule);
  if (encoded.length > workSchedule.MAX_ENCODED_LENGTH) return 'That work schedule is too large to store.';
  await storage.setAppSetting(workSchedule.STORAGE_KEY, encoded);
  return null;
}

// Returns an error string instead of throwing, because every caller here turns
// it straight into a status code.
async function savePlanningItems(storage, items) {
  if (items.length > planning.MAX_ITEMS) return `A planning list holds at most ${planning.MAX_ITEMS} items.`;
  const encoded = planning.encodeItems(items);
  if (encoded.length > planning.MAX_ENCODED_LENGTH) return 'The planning list is too large to store.';
  await storage.setAppSetting(planning.STORAGE_KEY, encoded);
  return null;
}

/**
 * One pass of the reset-timer processor.
 *
 * The stored list is read again after delivery so the write only touches the
 * notification fields of timers that have not moved underneath it - the page
 * writes the same key, and a full-array overwrite here would undo an edit made
 * while a webhook was in flight.
 *
 * @returns {Promise<{results: Array, applied: number, timers: Array}>}
 */
async function runResetTimerCycle(storage, options = {}) {
  const stored = await loadResetTimers(storage);
  const outcome = await resetTimers.processDueTimers({ timers: stored, ...options });
  if (!outcome.changed) return { results: outcome.results, applied: 0, timers: stored };

  const applied = await withSettingLock(resetTimers.STORAGE_KEY, async () => {
    const current = await loadResetTimers(storage);
    const merged = resetTimers.applyTimerUpdates(current, outcome.updates);
    if (merged.applied) await storage.setAppSetting(resetTimers.STORAGE_KEY, JSON.stringify(merged.items));
    return merged.applied;
  });
  return { results: outcome.results, applied, timers: stored };
}

// Failures are logged one line per timer, by title and webhook host. The URL
// itself is never written anywhere: its query string is the Pushcut secret.
function logResetTimerResults(stored, results) {
  const byId = new Map(resetTimers.normalizeTimers(stored).map(timer => [timer.id, timer]));
  for (const result of results) {
    if (result.outcome !== 'delivered' && result.outcome !== 'failed') continue;
    const timer = byId.get(result.id);
    const name = timer ? timer.title : result.id;
    const target = timer ? resetTimers.describeWebhook(timer.webhookUrl) : 'the webhook';
    if (result.outcome === 'delivered') {
      console.log(`Reset timer: sent "${name}" to ${target} (${result.status}).`);
    } else {
      console.warn(`Reset timer: "${name}" could not be sent to ${target} — ${result.reason}`);
    }
  }
}

async function tickResetTimers(storage) {
  if (resetTimerCycleInFlight || lifecycle.shuttingDown) return;
  resetTimerCycleInFlight = runResetTimerTick(storage);
  try {
    await resetTimerCycleInFlight;
  } finally {
    resetTimerCycleInFlight = null;
  }
}

// A cycle marks a timer sent only after Pushcut has answered, and writes that
// back in one step at the end. A shutdown that cuts a cycle short therefore
// leaves the timer due rather than recorded as delivered: the next process
// sends it, at worst a second time, but never silently skips it.
async function runResetTimerTick(storage) {
  try {
    const { results, timers } = await runResetTimerCycle(storage, { allowTarget: resetTimerAllowTarget });
    logResetTimerResults(timers, results);
  } catch (error) {
    console.error('Reset timer processor failed:', resetTimers.redactWebhook(error && error.message, ''));
  }
}

function startResetTimerProcessor(storage) {
  if (RESET_TIMER_INTERVAL_MS === 0) {
    console.log('Reset timers: notification processor off (RESET_TIMER_INTERVAL_MS=0)');
    return null;
  }
  console.log(`Reset timers: notification processor on, every ${Math.round(RESET_TIMER_INTERVAL_MS / 1000)}s`);
  // unref'd for the same reason the visit prune is: an idle timer should never
  // be the thing keeping the process alive.
  return setInterval(() => { tickResetTimers(storage); }, RESET_TIMER_INTERVAL_MS).unref();
}

// -- WEBSITE VISITORS -------------------------------------------
//
// This is what a shop dashboard's live view actually is, minus the shop: a
// random id the browser keeps about itself, one row per page view, and a
// "still here" ping while the tab is open. That is enough to answer "is anyone
// on the site right now, what are they reading, and have they been before".
//
// It deliberately stops there. The id is generated in the browser and means
// nothing anywhere else, there is no lookup against any outside service, and
// nothing here tries to put a name to a visitor.
//
// The id lives in the visitor's own storage rather than in a cookie set here,
// because the tracker is meant to be dropped onto any site you run - a cookie
// from this origin would not survive the trip to a different domain.

const VISIT_LIVE_WINDOW_MS = 5 * 60 * 1000;
const VISIT_TRACK_LIMIT = (() => {
  const configured = Number.parseInt(process.env.VISITS_TRACK_LIMIT || '', 10);
  return Number.isFinite(configured) && configured >= 10 ? Math.min(configured, 5000) : 300;
})();
const VISIT_TRACK_WINDOW_MS = 5 * 60 * 1000;
const VISIT_MAX_ROWS = 20000;
const VISIT_MAX_STORED_ROWS = (() => {
  const configured = Number.parseInt(process.env.VISITS_MAX_STORED_ROWS || '', 10);
  return Number.isFinite(configured) && configured >= 1 ? Math.min(configured, 1000000) : 100000;
})();
const VISIT_DEFAULT_DAYS = 7;
const VISIT_MAX_DAYS = 365;
const VISIT_PRUNE_INTERVAL_MS = 60 * 60 * 1000;
const VISIT_ID_PATTERN = /^[A-Za-z0-9_-]{8,64}$/;
// Almost nothing here runs JavaScript, so this catches the few that do rather
// than being the front line. The front line is that the tracker is a script.
const BOT_USER_AGENT = /bot|crawl|spider|slurp|headlesschrome|phantomjs|puppeteer|playwright|curl|wget|python-requests|axios|monitor|uptime|pingdom|semrush|ahrefs|facebookexternalhit|scrape/i;
const visitTrackCounts = new Map();
const VISIT_RATE_BUCKET_MAX = 10000;
const VISIT_ALLOWED_HOSTS_CONFIGURED = Boolean(String(process.env.VISITS_ALLOWED_HOSTS || '').trim());
const VISIT_ALLOWED_HOSTS = (() => {
  const hosts = new Set(String(process.env.VISITS_ALLOWED_HOSTS || '')
    .split(',')
    .map(value => value.trim().toLowerCase())
    .filter(Boolean));
  if (IS_DEPLOYED && ALLOWED_ORIGIN) {
    try { hosts.add(new URL(ALLOWED_ORIGIN).hostname.toLowerCase()); } catch { /* invalid deployment config is handled elsewhere */ }
  }

  return hosts;
})();

// An IP address is kept per view so a run of odd traffic can be told apart from
// a run of real traffic. Ninety days is long enough to compare a month against
// the one before it and short enough that this is not an archive.
const VISIT_RETENTION_DAYS = (() => {
  const configured = Number.parseInt(process.env.VISITS_RETENTION_DAYS || '', 10);
  if (!Number.isFinite(configured) || configured < 1) return 90;
  return Math.min(configured, 3650);
})();

// Which address a request came from is what every throttle here is keyed on,
// so it cannot be whatever the caller writes in a header. A forwarding header
// is believed only when a proxy that sets it is known to be in front:
//
//   - On Railway the edge documents X-Real-IP as the client's address.
//     X-Forwarded-For is not documented there, and its first entry is exactly
//     the one a caller controls - which is what this used to read, letting a
//     script pick a fresh "address" for every guess at the passphrase.
//   - Anywhere else nothing is trusted by default, and the socket's peer is the
//     answer. CLIENT_IP_HEADER names the header to use behind some other proxy:
//     `x-real-ip`, `x-forwarded-for` (its last entry, the one the proxy itself
//     appended) or `none`.
//
// A header that is missing or does not hold an IP address falls back to the
// socket rather than to a shared "unknown" bucket a stranger could fill.
const CLIENT_IP_HEADERS = new Set(['x-real-ip', 'x-forwarded-for']);
const CLIENT_IP_HEADER = (() => {
  const configured = String(process.env.CLIENT_IP_HEADER || '').trim().toLowerCase();
  if (configured === 'none') return '';
  if (CLIENT_IP_HEADERS.has(configured)) return configured;
  if (configured) {
    console.warn(`CLIENT_IP_HEADER="${configured.slice(0, 40)}" is not one of x-real-ip, x-forwarded-for or none; trusting no header.`);
    return '';
  }
  return isRailwayEnvironment() ? 'x-real-ip' : '';
})();

function isRailwayEnvironment() {
  return Boolean(
    process.env.RAILWAY_ENVIRONMENT
    || process.env.RAILWAY_ENVIRONMENT_NAME
    || process.env.RAILWAY_PROJECT_ID
    || process.env.RAILWAY_SERVICE_ID
  );
}

function normalizeIpAddress(value) {
  let candidate = String(value || '').trim();
  if (candidate.startsWith('[') && candidate.endsWith(']')) candidate = candidate.slice(1, -1);
  // An IPv4 client on a dual-stack socket arrives as ::ffff:a.b.c.d; it is the
  // same caller as a.b.c.d and has to share its throttle.
  if (/^::ffff:\d+\.\d+\.\d+\.\d+$/i.test(candidate)) candidate = candidate.slice(7);
  return net.isIP(candidate) ? candidate.toLowerCase() : '';
}

function clientIp(req) {
  if (CLIENT_IP_HEADER) {
    const raw = req.headers[CLIENT_IP_HEADER];
    // A repeated header arrives as an array (X-Real-IP) or a joined list
    // (X-Forwarded-For); either way the last value is the proxy's own.
    const values = String(Array.isArray(raw) ? raw.join(',') : raw || '').split(',');
    const forwarded = normalizeIpAddress(values[values.length - 1]);
    if (forwarded) return forwarded;
  }
  return normalizeIpAddress(req.socket.remoteAddress) || req.socket.remoteAddress || 'unknown';
}

// A tracker endpoint has to be open to the internet to do its job, so it gets
// the same treatment as the phone inbox: a ceiling per address, high enough
// that no real browsing session reaches it.
function visitTrackThrottled(key) {
  const now = Date.now();
  if (visitTrackCounts.size >= VISIT_RATE_BUCKET_MAX && !visitTrackCounts.has(key)) {
    for (const [candidate, value] of visitTrackCounts) {
      if (now - value.first > VISIT_TRACK_WINDOW_MS) visitTrackCounts.delete(candidate);
    }
    if (visitTrackCounts.size >= VISIT_RATE_BUCKET_MAX) return true;
  }
  const entry = visitTrackCounts.get(key);
  if (!entry || now - entry.first > VISIT_TRACK_WINDOW_MS) {
    visitTrackCounts.set(key, { count: 1, first: now });
    return false;
  }
  entry.count += 1;
  return entry.count > VISIT_TRACK_LIMIT;
}

function visitSiteAllowed(site) {
  if (!IS_DEPLOYED && !VISIT_ALLOWED_HOSTS_CONFIGURED) return true;
  return Boolean(site) && VISIT_ALLOWED_HOSTS.has(String(site).toLowerCase());
}

function isBotUserAgent(userAgent) {
  return BOT_USER_AGENT.test(String(userAgent || ''));
}

function trimTo(value, max) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

// The site a view belongs to is the hostname, whether the tracker sent it or
// the browser did. Everything else is a label on the row.
function normalizeVisitSite(input, req) {
  const candidate = trimTo(input.site, 200) || String(req.headers.origin || '') || '';
  if (!candidate) return '';
  try {
    return trimTo(new URL(candidate).hostname, 120);
  } catch {
    return trimTo(candidate.replace(/^https?:\/\//, '').split('/')[0], 120);
  }
}

function normalizeVisitPath(input) {
  const raw = trimTo(input.path, 600) || '/';
  try {
    const url = new URL(raw);
    return trimTo(url.pathname + url.search, 500) || '/';
  } catch {
    return trimTo(raw.startsWith('/') ? raw : `/${raw}`, 500);
  }
}

// Clicking from one page of a site to the next is not a referrer - it is the
// visitor still being on the site. Only somewhere else counts.
function normalizeVisitReferrer(input, site) {
  const raw = trimTo(input.referrer, 600);
  if (!raw) return '';
  try {
    const url = new URL(raw);
    if (site && url.hostname === site) return '';
    return trimTo(url.hostname + url.pathname, 300);
  } catch {
    return trimTo(raw, 300);
  }
}

function normalizeVisitInput(input, req) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, error: 'Body must be a JSON object.' };
  }

  const visitorId = trimTo(input.visitor_id || input.visitorId, 64);
  const sessionId = trimTo(input.session_id || input.sessionId, 64);
  if (!VISIT_ID_PATTERN.test(visitorId)) return { ok: false, error: 'A visitor id is required.' };
  if (!VISIT_ID_PATTERN.test(sessionId)) return { ok: false, error: 'A session id is required.' };

  const event = trimTo(input.event, 16) || 'view';
  if (event !== 'view' && event !== 'ping') {
    return { ok: false, error: 'Event must be view or ping.' };
  }

  const site = normalizeVisitSite(input, req);
  if (!visitSiteAllowed(site)) return { ok: false, error: 'Site is not allowed.' };
  const screen = trimTo(input.screen, 32);

  return {
    ok: true,
    value: {
      event,
      site,
      visitor_id: visitorId,
      session_id: sessionId,
      path: normalizeVisitPath(input),
      title: trimTo(input.title, 200),
      referrer: normalizeVisitReferrer(input, site),
      screen: /^\d{1,5}x\d{1,5}$/.test(screen) ? screen : '',
      user_agent: trimTo(req.headers['user-agent'], 400),
      ip: clientIp(req),
    },
  };
}

function visitTimestamp(visit) {
  const value = visit.last_seen_at || visit.created_at;
  return value instanceof Date ? value.getTime() : new Date(value).getTime();
}

function bumpCount(map, key, visitorId) {
  const entry = map.get(key) || { count: 0, visitors: new Set() };
  entry.count += 1;
  entry.visitors.add(visitorId);
  map.set(key, entry);
  return entry;
}

function rankedCounts(map, toRow, limit = 12) {
  return [...map.entries()]
    .map(([key, entry]) => toRow(key, entry))
    .sort((a, b) => b.views - a.views)
    .slice(0, limit);
}

/**
 * Turn the raw rows into the numbers the page shows.
 *
 * Both storages hand back rows rather than aggregates so there is one copy of
 * this arithmetic instead of one per backend. The row cap is what keeps that
 * honest on a busy month.
 */
function summarizeVisits(rows, nowMs) {
  const liveCutoff = nowMs - VISIT_LIVE_WINDOW_MS;
  const visitors = new Set();
  const sessions = new Set();
  const returningVisitors = new Set();
  const pages = new Map();
  const referrers = new Map();
  const sites = new Map();
  const liveByVisitor = new Map();

  for (const row of rows) {
    visitors.add(row.visitor_id);
    sessions.add(row.session_id);
    if (row.is_returning) returningVisitors.add(row.visitor_id);

    bumpCount(pages, `${row.site}\u0000${row.path}`, row.visitor_id);
    bumpCount(sites, row.site, row.visitor_id);
    if (row.referrer) bumpCount(referrers, row.referrer, row.visitor_id);

    // Rows arrive newest first, so the first row seen for a visitor is the page
    // they are on now.
    if (visitTimestamp(row) >= liveCutoff && !liveByVisitor.has(row.visitor_id)) {
      liveByVisitor.set(row.visitor_id, row);
    }
  }

  return {
    totals: {
      visitors: visitors.size,
      sessions: sessions.size,
      pageviews: rows.length,
      returning: returningVisitors.size,
      new: visitors.size - returningVisitors.size,
      live: liveByVisitor.size,
    },
    live: [...liveByVisitor.values()].map(toClientVisit).sort((a, b) => b.last_seen_at.localeCompare(a.last_seen_at)),
    recent: rows.slice(0, 100).map(toClientVisit),
    top_pages: rankedCounts(pages, (key, entry) => {
      const [site, pagePath] = key.split('\u0000');
      return { site, path: pagePath, views: entry.count, visitors: entry.visitors.size };
    }),
    top_referrers: rankedCounts(referrers, (referrer, entry) => (
      { referrer, views: entry.count, visitors: entry.visitors.size }
    )),
    sites: rankedCounts(sites, (site, entry) => (
      { site, views: entry.count, visitors: entry.visitors.size }
    ), 50),
  };
}

function toClientVisit(row) {
  return {
    id: row.id,
    site: row.site || '',
    visitor_id: row.visitor_id,
    session_id: row.session_id,
    path: row.path || '/',
    title: row.title || '',
    referrer: row.referrer || '',
    ip: row.ip || '',
    screen: row.screen || '',
    device: describeDevice(row.user_agent),
    is_returning: Boolean(row.is_returning),
    created_at: toIsoOrEmpty(row.created_at),
    last_seen_at: toIsoOrEmpty(row.last_seen_at || row.created_at),
  };
}

// Enough of the user agent to tell a phone from a laptop on the dashboard, and
// nothing that would go looking for anything else.
function describeDevice(userAgent) {
  const ua = String(userAgent || '');
  if (!ua) return '';
  const platform = /iPhone|iPod/i.test(ua) ? 'iPhone'
    : /iPad/i.test(ua) ? 'iPad'
      : /Android/i.test(ua) ? 'Android'
        : /Macintosh|Mac OS X/i.test(ua) ? 'Mac'
          : /Windows/i.test(ua) ? 'Windows'
            : /Linux/i.test(ua) ? 'Linux'
              : '';
  const browser = /Edg\//i.test(ua) ? 'Edge'
    : /OPR\/|Opera/i.test(ua) ? 'Opera'
      : /Firefox\//i.test(ua) ? 'Firefox'
        : /Chrome\//i.test(ua) ? 'Chrome'
          : /Safari\//i.test(ua) ? 'Safari'
            : '';
  return [platform, browser].filter(Boolean).join(' · ');
}

function parseVisitDays(url) {
  const raw = Number.parseInt(url.searchParams.get('days') || '', 10);
  if (!Number.isFinite(raw) || raw < 1) return VISIT_DEFAULT_DAYS;
  return Math.min(raw, VISIT_MAX_DAYS);
}

async function pruneOldVisits(storage) {
  if (lifecycle.shuttingDown) return;
  try {
    const before = new Date(Date.now() - VISIT_RETENTION_DAYS * 24 * 60 * 60 * 1000);
    const removed = await storage.pruneVisits(before);
    if (removed) console.log(`Visitors: pruned ${removed} view(s) older than ${VISIT_RETENTION_DAYS} days.`);
  } catch (error) {
    console.error('Visitors: prune failed.', error);
  }
}

// -- OPENCLAW GATEWAY -------------------------------------------
//
// "Is the gateway on my machine running?" has two answers depending on where
// this server is, and the page needs both because the honest answer differs.
//
//   Same machine  - this server can just ask. It has no CORS rules and no
//                   mixed-content rules, and it can read the reply, so it can
//                   tell OpenClaw apart from anything else on that port.
//   Deployed      - it cannot. `localhost` from a container is the container.
//                   Nothing reachable from here is the machine in question, so
//                   the machine has to report in instead.
//
// The browser cannot do either job. A cross-origin `no-cors` probe returns an
// opaque response: it resolves for a 404, for a 500, and for any unrelated
// server on that port, so it can only ever say "something answered". That is
// what the old check did, and why pointing it at this app's own port showed
// green.

const GATEWAY_PROBE_PATHS = ['/health', '/api/health', '/status', '/api/status', '/agents', '/api/agents', '/'];
const GATEWAY_PROBE_TIMEOUT_MS = 2500;
const GATEWAY_HEARTBEAT_STALE_MS = 90 * 1000;
const GATEWAY_MAX_PROBE_BYTES = 64 * 1024;
const GATEWAY_TOKEN = String(process.env.GATEWAY_TOKEN || '').trim();
const GATEWAY_TOKEN_MIN_LENGTH = 16;

function requireGatewayToken(res, req) {
  if (!GATEWAY_TOKEN || GATEWAY_TOKEN.length < GATEWAY_TOKEN_MIN_LENGTH) {
    sendJson(res, 503, { error: `Set GATEWAY_TOKEN on the server to a random string of at least ${GATEWAY_TOKEN_MIN_LENGTH} characters.` });
    return false;
  }
  const supplied = String(req.headers['x-gateway-token'] || '').trim();
  if (!supplied || !safeCompareHash(supplied, sha256(GATEWAY_TOKEN))) {
    sendJson(res, 401, { error: 'Invalid or missing gateway token.' });
    return false;
  }
  return true;
}
const GATEWAY_LOCAL_SETTING_KEY = 'ao-gateway-local';
const DEFAULT_GATEWAY_URL = 'http://localhost:18789';

// Deliberately in memory. A beat every 30 seconds is not worth a database
// write, and a restart is corrected by the next one.
let lastGatewayHeartbeat = null;
let missionScheduleAccess = Promise.resolve();

// The cron inventory is the one part of a beat worth keeping across a restart:
// every deploy would otherwise blank Mission Control's cron list until the
// desktop relay next reports, which it only does while it is running.
const CRON_INVENTORY_KEY = 'gateway_cron_inventory_v1';
let savedCronJobs = '';

// Written only when the list changes, not on every 30-second beat.
async function rememberCronInventory(at, jobs) {
  const value = JSON.stringify(jobs);
  if (value === savedCronJobs) return;
  savedCronJobs = value;
  try { await (await storageReady).setAppSetting(CRON_INVENTORY_KEY, JSON.stringify({ at, jobs })); } catch (error) {
    console.error(`Could not save the cron inventory: ${error.message}`);
  }
}

// -- MISSION CONTROL WORKFLOWS ---------------------------------
//
// Mission Control shows the recurring workflows Penny/OpenClaw and ChatGPT
// deliver to Jason. Definitions and runs are separate records in one app
// setting; the OpenClaw cron inventory from the desktop relay is laid over
// them on every read (workflow-dashboard.js owns the rules). Nothing here
// creates, enables, runs, deletes or reschedules an external automation:
// these are dashboard records only.
const WORKFLOWS_KEY = 'mission_workflows_v1';
const INVENTORY_ARCHIVE_KEY = 'mission_inventory_archive_v1';
const INVENTORY_QUARANTINE_KEY = 'mission_inventory_quarantine_v1';
const LEGACY_SCHEDULES_KEY = 'mission_schedules_v1';
const MAX_WORKFLOWS = 500;
const MAX_WORKFLOW_RUNS = 1000;
let workflowStoreAccess = Promise.resolve();

// One writer at a time: an import, a recorded run and an edit all rewrite the
// same setting, and the last of two interleaved writes would win.
async function withWorkflowStore(fn) {
  const previous = workflowStoreAccess;
  let release;
  workflowStoreAccess = new Promise(resolve => { release = resolve; });
  await previous;
  try { return await fn(); } finally { release(); }
}

function newWorkflowId(prefix = 'wf') {
  return `${prefix}-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`}`;
}

async function readWorkflowStore(storage) {
  let stored = null;
  try { stored = JSON.parse(await storage.getAppSetting(WORKFLOWS_KEY) || 'null'); } catch {}
  const store = {
    records: Array.isArray(stored && stored.records) ? stored.records : [],
    runs: Array.isArray(stored && stored.runs) ? stored.runs : [],
    acknowledged_overlaps: Array.isArray(stored && stored.acknowledged_overlaps) ? stored.acknowledged_overlaps : [],
    legacy_migrated_at: (stored && stored.legacy_migrated_at) || '',
  };
  // The earlier manual schedule list becomes workflow records once. Its own
  // setting is left untouched, so this can be undone by deleting the records.
  if (!store.legacy_migrated_at) {
    let legacy = [];
    try { legacy = JSON.parse(await storage.getAppSetting(LEGACY_SCHEDULES_KEY) || '[]'); } catch {}
    for (const item of Array.isArray(legacy) ? legacy : []) {
      try {
        const record = workflowDashboard.normalizeWorkflow(workflowDashboard.fromLegacySchedule(item));
        store.records.push({ ...record, id: newWorkflowId() });
      } catch (error) {
        console.error(`Could not carry over the tracked schedule "${item && item.title}": ${error.message}`);
      }
    }
    store.legacy_migrated_at = new Date().toISOString();
    await writeWorkflowStore(storage, store);
  }
  return store;
}

async function writeWorkflowStore(storage, store) {
  store.runs = store.runs.slice(-MAX_WORKFLOW_RUNS);
  await storage.setAppSetting(WORKFLOWS_KEY, JSON.stringify(store));
}

async function readInventoryArchive(storage) {
  try {
    const stored = JSON.parse(await storage.getAppSetting(INVENTORY_ARCHIVE_KEY) || '[]');
    return Array.isArray(stored) ? stored : [];
  } catch { return []; }
}

async function currentCronSnapshot() {
  const heartbeat = describeGatewayHeartbeat();
  const inventory = lastGatewayHeartbeat
    ? { at: lastGatewayHeartbeat.at, jobs: lastGatewayHeartbeat.cron_jobs || [] }
    : await recallCronInventory();
  return {
    jobs: inventory ? inventory.jobs : [],
    updated_at: inventory ? new Date(inventory.at).toISOString() : '',
    fresh: heartbeat.fresh,
  };
}

async function buildWorkflowPayload(storage) {
  const store = await readWorkflowStore(storage);
  const dashboard = workflowDashboard.buildDashboard({
    records: store.records, runs: store.runs, snapshot: await currentCronSnapshot(),
    acknowledged: store.acknowledged_overlaps, now: Date.now(),
  });
  const archive = (await readInventoryArchive(storage)).map(entry => ({
    ...entry,
    imported_workflows: store.records.filter(record => record.archive_id === entry.id).length,
  }));
  return { ...dashboard, archive };
}

// A goal moved to the inventory archive keeps everything needed to put it
// back exactly as it was: its text, its state, and whether it was active.
// Callers hold the workflow store lock: the archive is one setting, and two
// moves at once would each write back a list missing the other's entry.
async function archiveGoalAsInventory(storage, goal, reason) {
  const moved = await storage.setMissionGoalState(goal.id, {
    from: ['queued', 'failed', 'needs_approval', 'running'],
    status: 'reference', priority: 'normal',
  });
  if (!moved) return null;
  const archive = await readInventoryArchive(storage);
  const entry = {
    id: newWorkflowId('inv'),
    goal_id: goal.id,
    title: goal.title,
    content: goal.content || '',
    links: goal.links || [],
    previous_status: goal.orchestration_status === 'running' ? 'queued' : goal.orchestration_status,
    previous_priority: goal.priority || 'normal',
    reason,
    archived_at: new Date().toISOString(),
  };
  archive.push(entry);
  await storage.setAppSetting(INVENTORY_ARCHIVE_KEY, JSON.stringify(archive));
  return entry;
}

// The two schedule inventories pasted into Mission Control as goals are
// reference data. Left in the queue, an Active one is exactly what Penny's
// claim picks up. Each is moved to the archive once; one Jason restores is
// not moved again.
const INVENTORY_GOAL_TITLE = /^(?:openclaw cron jobs|chatgpt task scheduling)(?: \(\d+\))?$/i;

async function quarantineInventoryGoals(storage) {
  let handled = [];
  try { handled = JSON.parse(await storage.getAppSetting(INVENTORY_QUARANTINE_KEY) || '[]'); } catch {}
  if (!Array.isArray(handled)) handled = [];
  const candidates = (await storage.listDrops()).filter(drop =>
    isMissionControlGoal(drop) && INVENTORY_GOAL_TITLE.test(String(drop.title || '').trim()) &&
    drop.orchestration_status !== 'completed' && !handled.includes(drop.id));
  for (const goal of candidates) {
    const entry = await archiveGoalAsInventory(storage, goal, 'Schedule inventory moved out of Penny\'s queue automatically.');
    if (!entry) continue; // Penny holds a live claim; try again on the next start.
    handled.push(goal.id);
    console.log(`Mission Control: moved the inventory goal "${goal.title}" to workflow reference.`);
  }
  if (candidates.length) await storage.setAppSetting(INVENTORY_QUARANTINE_KEY, JSON.stringify(handled));
}

function findWorkflowForRun(dashboard, input) {
  const id = cleanText(input.workflow_id, 160);
  const provider = workflowDashboard.PROVIDERS[input.provider] ? input.provider : (input.provider ? workflowDashboard.providerKey(input.provider) : '');
  const providerId = cleanText(input.provider_id, 160);
  const name = cleanText(input.workflow || input.name, 180).toLowerCase();
  return dashboard.workflows.find(w => id && w.id === id) ||
    dashboard.workflows.find(w => providerId && w.provider_id === providerId && (!provider || w.provider === provider)) ||
    dashboard.workflows.find(w => name && w.name.toLowerCase() === name && (!provider || w.provider === provider)) ||
    null;
}

async function recordWorkflowRun(storage, input, source) {
  return withWorkflowStore(async () => {
    const dashboard = await buildWorkflowPayload(storage);
    const workflow = findWorkflowForRun(dashboard, input);
    if (!workflow) return { status: 404, body: { error: 'No workflow matches that id, provider id or name.' } };
    let run;
    try {
      run = workflowDashboard.normalizeRun({ ...input, workflow_id: workflow.id, source });
    } catch (error) {
      return { status: 400, body: { error: error.message } };
    }
    run.id = newWorkflowId('run');
    const store = await readWorkflowStore(storage);
    store.runs.push(run);
    await writeWorkflowStore(storage, store);
    return { status: 201, body: { run, workflow: { id: workflow.id, name: workflow.name } } };
  });
}

async function recallCronInventory() {
  try {
    const stored = JSON.parse(await (await storageReady).getAppSetting(CRON_INVENTORY_KEY) || 'null');
    if (stored && Array.isArray(stored.jobs) && Number.isFinite(stored.at)) {
      return { at: stored.at, jobs: stored.jobs.map(normalizeCronJob).filter(Boolean) };
    }
  } catch {}
  return null;
}

function normalizeCronJob(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const id = cleanText(raw.id, 120);
  if (!id) return null;
  const schedule = raw.schedule && typeof raw.schedule === 'object' ? raw.schedule : {};
  return {
    id,
    name: cleanText(raw.name, 180) || 'Unnamed cron job',
    internal_name: cleanText(raw.internal_name, 180),
    description: cleanText(raw.description, 500),
    agent_id: cleanText(raw.agent_id, 80),
    enabled: raw.enabled !== false,
    schedule: {
      kind: cleanText(schedule.kind, 20),
      expr: cleanText(schedule.expr, 120),
      tz: cleanText(schedule.tz, 80),
      every_ms: Number(schedule.every_ms) || null,
      at: cleanText(schedule.at, 60),
    },
    next_run_at_ms: Number(raw.next_run_at_ms) || null,
    last_run_at_ms: Number(raw.last_run_at_ms) || null,
    last_run_status: cleanText(raw.last_run_status, 40),
    last_run_error: cleanText(raw.last_run_error, 500),
  };
}

// "localhost:18789" is a host and a port; "file:///etc/passwd" is a scheme.
// Both have a colon, so the two have to be told apart before anything is
// prepended - otherwise a rejected scheme becomes a fetchable http address.
function normalizeGatewayUrl(raw) {
  const value = String(raw || '').trim();
  if (!value) return '';

  let withScheme;
  const declared = value.match(/^([a-z][a-z0-9+.-]*):\/\//i);
  if (declared) {
    if (!/^https?$/i.test(declared[1])) return '';
    withScheme = value;
  } else if (/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(value)) {
    // A scheme with no slashes - mailto:, javascript:, file: - is not an
    // address this is willing to fetch either.
    return '';
  } else {
    withScheme = `http://${value}`;
  }

  try {
    const url = new URL(withScheme);
    // Only ever speak HTTP. This server fetches whatever address the owner put
    // in Settings, so the scheme is pinned and the reply is read but never
    // forwarded anywhere.
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return '';
    return url.origin + url.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
}

// What came back, in the loosest terms that are still useful: is it JSON, and
// does it look like a list of agents.
function describeGatewayBody(text) {
  const body = String(text || '').trim();
  if (!body) return { shape: 'empty', agents: [], openclaw: false };

  let parsed;
  try {
    parsed = JSON.parse(body);
  } catch {
    return { shape: body.startsWith('<') ? 'html' : 'text', agents: [], openclaw: false };
  }

  const list = Array.isArray(parsed) ? parsed
    : Array.isArray(parsed && parsed.agents) ? parsed.agents
      : null;

  if (list && list.every(item => item && typeof item === 'object')) {
    return { shape: Array.isArray(parsed) ? 'json array' : 'json object with agents[]', agents: list, openclaw: true };
  }
  const openclaw = Boolean(parsed && parsed.ok === true && String(parsed.status || '').toLowerCase() === 'live');
  return { shape: Array.isArray(parsed) ? 'json array' : 'json object', agents: [], openclaw };
}

// An OpenClaw agent, whatever shape it arrived in. Unknown fields are dropped
// rather than guessed at, so a missing status reads as unknown, not as idle.
function toGatewayAgent(raw, index) {
  const pick = (...keys) => {
    for (const key of keys) {
      const value = raw[key];
      if (typeof value === 'string' && value.trim()) return value.trim().slice(0, 120);
    }
    return '';
  };
  const id = pick('id', 'agent_id', 'agentId', 'slug', 'name') || `agent_${index + 1}`;
  return {
    id,
    name: pick('name', 'label', 'title') || id,
    role: pick('role', 'description', 'kind', 'type'),
    model: pick('model', 'engine'),
    status: pick('status', 'state') || 'unknown',
  };
}

// Node's fetch reports every connection-level failure as "fetch failed" and
// puts the reason - ECONNREFUSED, ENOTFOUND - on error.cause. Reading only the
// message loses exactly the detail that says "nothing is listening".
function probeFailureReason(error) {
  if (!error) return 'failed';
  if (error.name === 'TimeoutError' || error.name === 'AbortError') return 'timed out';
  const code = (error.cause && error.cause.code) || error.code || '';
  return String(code || error.message || 'failed');
}

async function probeGatewayEndpoint(url) {
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'manual',
    headers: { Accept: 'application/json, text/plain;q=0.9, */*;q=0.8' },
    signal: AbortSignal.timeout(GATEWAY_PROBE_TIMEOUT_MS),
  });

  const raw = await response.text();
  const text = raw.length > GATEWAY_MAX_PROBE_BYTES ? raw.slice(0, GATEWAY_MAX_PROBE_BYTES) : raw;
  const described = describeGatewayBody(text);
  return { status: response.status, ok: response.ok, ...described };
}

/**
 * Ask the gateway directly, and report what actually answered.
 *
 * The endpoint list is walked in full rather than stopped at the first hit,
 * because the point is as much "which paths does this gateway have" as
 * "is it up" - that is what turns an unknown API into a configured one.
 */
async function probeGateway(baseUrl) {
  const url = normalizeGatewayUrl(baseUrl);
  if (!url) {
    return { attempted: false, url: '', reachable: false, error: 'No gateway URL is set.', endpoints: [], agents: [], agents_endpoint: '' };
  }

  const endpoints = [];
  let reachable = false;
  let error = '';
  let agents = [];
  let agentsEndpoint = '';
  let openclaw = false;

  for (const path of GATEWAY_PROBE_PATHS) {
    const target = path === '/' ? url : url + path;
    try {
      const result = await probeGatewayEndpoint(target);
      reachable = true;
      if (result.openclaw) openclaw = true;
      endpoints.push({ path, status: result.status, shape: result.shape, agents: result.agents.length, openclaw: Boolean(result.openclaw) });

      if (!agents.length && result.ok && result.agents.length) {
        agents = result.agents.map(toGatewayAgent);
        agentsEndpoint = path;
      }
    } catch (probeError) {
      const reason = probeFailureReason(probeError);
      endpoints.push({ path, status: 0, shape: reason, agents: 0 });
      // Nothing listening on the port fails the same way for every path, so
      // there is no point walking the rest of the list.
      if (!reachable && /ECONNREFUSED|ENOTFOUND|EAI_AGAIN|ECONNRESET|EHOSTUNREACH/i.test(reason)) {
        error = `Nothing is listening at ${url} (${reason}).`;
        break;
      }
      if (!error) error = reason;
    }
  }

  return {
    attempted: true,
    url,
    reachable,
    openclaw,
    error: reachable ? '' : (error || 'Not reachable.'),
    endpoints,
    agents,
    agents_endpoint: agentsEndpoint,
  };
}

function describeGatewayHeartbeat() {
  const configured = Boolean(GATEWAY_TOKEN) && GATEWAY_TOKEN.length >= GATEWAY_TOKEN_MIN_LENGTH;
  if (!lastGatewayHeartbeat) {
    return { configured, received: false, fresh: false, age_seconds: null, host: '', agents: [] };
  }
  const ageMs = Date.now() - lastGatewayHeartbeat.at;
  return {
    configured,
    received: true,
    fresh: ageMs <= GATEWAY_HEARTBEAT_STALE_MS,
    age_seconds: Math.round(ageMs / 1000),
    received_at: new Date(lastGatewayHeartbeat.at).toISOString(),
    host: lastGatewayHeartbeat.host,
    version: lastGatewayHeartbeat.version,
    agents: lastGatewayHeartbeat.agents,
  };
}

async function readJsonFileSafe(filePath, fallback = null) {
  try {
    return JSON.parse(await fs.readFile(filePath, 'utf8'));
  } catch {
    return fallback;
  }
}

function homePath(...parts) {
  const home = process.env.USERPROFILE || process.env.HOME || '';
  return home ? path.join(home, ...parts) : '';
}

function sessionStatusFromRecords(records, now = Date.now()) {
  const sessions = Object.values(records || {}).filter(item => item && typeof item === 'object');
  if (!sessions.length) return { status: 'idle', updatedAt: 0 };

  let newest = 0;
  let running = false;
  for (const session of sessions) {
    const updatedAt = Number(session.updatedAt || session.lastInteractionAt || session.sessionStartedAt || 0);
    if (updatedAt > newest) newest = updatedAt;
    if (String(session.status || '').toLowerCase() === 'running') running = true;
  }

  const ageMs = newest ? now - newest : Infinity;
  if (running && ageMs <= 15 * 60 * 1000) return { status: 'running', updatedAt: newest };
  if (ageMs <= 2 * 60 * 60 * 1000) return { status: 'active', updatedAt: newest };
  return { status: 'idle', updatedAt: newest };
}

async function readLocalOpenClawAgents() {
  const configPath = process.env.OPENCLAW_CONFIG_PATH || homePath('.openclaw', 'openclaw.json');
  const config = await readJsonFileSafe(configPath, {});
  const agentConfig = config && config.agents;
  const configured = Array.isArray(agentConfig && agentConfig.list)
    ? agentConfig.list
    : Object.entries((agentConfig && agentConfig.entries) || {}).map(([id, agent]) => ({ id, ...agent }));
  const now = Date.now();

  const agents = [];
  for (const agent of configured) {
    if (!agent || typeof agent !== 'object') continue;
    const id = String(agent.id || agent.name || '').trim();
    if (!id) continue;

    const sessionPaths = [];
    if (agent.agentDir) sessionPaths.push(path.join(path.dirname(agent.agentDir), 'sessions', 'sessions.json'));
    sessionPaths.push(homePath('.openclaw', 'agents', id, 'sessions', 'sessions.json'));

    let sessionState = { status: 'idle', updatedAt: 0 };
    for (const sessionPath of sessionPaths.filter(Boolean)) {
      const records = await readJsonFileSafe(sessionPath, null);
      if (records) {
        sessionState = sessionStatusFromRecords(records, now);
        break;
      }
    }

    agents.push({
      id,
      name: String(agent.name || (agent.identity && agent.identity.name) || id).trim(),
      role: String(agent.description || '').trim().slice(0, 180),
      model: String((agent.model && agent.model.primary) || '').trim(),
      status: sessionState.status,
      source: 'OpenClaw local config',
    });
  }

  return agents;
}

async function buildGatewayStatus(storage, requestedUrl) {
  const requested = String(requestedUrl || '').trim();
  const saved = await storage.getAppSetting(GATEWAY_LOCAL_SETTING_KEY);

  // An address that was asked for and cannot be used is reported as such.
  // Quietly falling back to the default would answer a question about a
  // different machine than the one that was typed in.
  const rejected = requested && !normalizeGatewayUrl(requested);
  const target = normalizeGatewayUrl(requested) || normalizeGatewayUrl(saved) || DEFAULT_GATEWAY_URL;

  const probe = rejected
    ? {
      attempted: false,
      url: '',
      reachable: false,
      error: 'That is not an http:// or https:// address.',
      endpoints: [],
      agents: [],
      agents_endpoint: '',
    }
    : await probeGateway(target);
  const heartbeat = describeGatewayHeartbeat();
  const localAgents = probe.reachable && probe.openclaw && !probe.agents.length
    ? await readLocalOpenClawAgents()
    : [];

  // A live probe is the stronger answer - it was true a second ago, from here.
  // A fresh heartbeat is the only answer available when the gateway is on a
  // machine this server cannot reach at all.
  const source = probe.reachable ? 'probe' : heartbeat.fresh ? 'heartbeat' : 'none';
  const agents = probe.agents.length ? probe.agents
    : localAgents.length ? localAgents
      : heartbeat.fresh && heartbeat.agents.length ? heartbeat.agents
      : [];

  return {
    alive: source !== 'none',
    source,
    agents,
    agents_source: probe.agents.length ? 'probe' : localAgents.length ? 'local-openclaw' : agents.length ? 'heartbeat' : '',
    heartbeat_stale_seconds: GATEWAY_HEARTBEAT_STALE_MS / 1000,
    probe,
    heartbeat,
  };
}

function cleanJournalText(value, max = 1200) {
  return String(value || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

function normalizeJournalEntry(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const recordId = cleanJournalText(raw.record_id, 160);
  const timestamp = cleanJournalText(raw.timestamp_utc, 40);
  if (!recordId || !timestamp || Number.isNaN(Date.parse(timestamp))) return null;
  const pickObject = (value, keys) => Object.fromEntries(keys.map(key => [key, cleanJournalText(value && value[key], 700)]));
  return {
    record_id: recordId,
    record_type: cleanJournalText(raw.record_type, 60),
    timestamp_utc: timestamp,
    asset: cleanJournalText(raw.asset, 40),
    direction: cleanJournalText(raw.direction, 20),
    timeframe: cleanJournalText(raw.timeframe, 30),
    regime: cleanJournalText(raw.regime, 100),
    strategy: pickObject(raw.strategy, ['name', 'version']),
    thesis: pickObject(raw.thesis, ['setup', 'invalidation']),
    result: pickObject(raw.result, ['status', 'r_multiple', 'expectancy_r', 'profit_factor', 'max_drawdown_r', 'mfe_r', 'mae_r']),
    quality: pickObject(raw.quality, ['data', 'news']),
    lesson: pickObject(raw.lesson, ['what_worked', 'what_failed', 'evidence_based_lesson']),
    promotion_gate: pickObject(raw.promotion_gate, ['status', 'sample_size', 'out_of_sample', 'walk_forward', 'reason']),
  };
}

function normalizeJournalPayload(raw) {
  const entries = (Array.isArray(raw && raw.entries) ? raw.entries : [])
    .map(normalizeJournalEntry).filter(Boolean).slice(-50)
    .sort((a, b) => Date.parse(b.timestamp_utc) - Date.parse(a.timestamp_utc));
  const summaries = (Array.isArray(raw && raw.weekly_summaries) ? raw.weekly_summaries : [])
    .filter(item => item && typeof item === 'object')
    .slice(-8)
    .map(item => ({
      name: cleanJournalText(item.name, 120),
      updated_at: cleanJournalText(item.updated_at, 40),
      content: cleanJournalText(item.content, 8000),
    }));
  return {
    version: 1,
    synced_at: new Date().toISOString(),
    entries,
    weekly_summaries: summaries,
    counts: {
      entries: entries.length,
      validated: entries.filter(item => /validated|paper_candidate/i.test(item.promotion_gate.status)).length,
      rejected: entries.filter(item => /reject|failed/i.test(item.promotion_gate.status) || /failed/i.test(item.result.status)).length,
    },
  };
}

// ---------------------------------------------------------------

const server = http.createServer(async (req, res) => {
  // `GET //` is a valid request line and not a valid URL. Thrown here, outside
  // the handler's try, it used to end the process - for anyone, signed in or not.
  let parsedUrl;
  try {
    parsedUrl = new URL(req.url, getRequestOrigin(req));
  } catch {
    applySecurityHeaders(res);
    sendJson(res, 400, { error: 'Bad request.' });
    return;
  }
  const pathname = parsedUrl.pathname;

  if (pathname === '/healthz' && (req.method === 'GET' || req.method === 'HEAD')) {
    await answerHealthCheck(res);
    return;
  }

  // Once shutdown has begun, a request arriving on a connection that was
  // already open is turned away instead of starting work - and database
  // writes - that the exit is about to cut off.
  if (lifecycle.shuttingDown) {
    res.setHeader('Connection', 'close');
    sendJson(res, 503, { error: 'Agent Office is restarting. Try again in a moment.' }, { 'Retry-After': '5' });
    return;
  }
  trackRequest(res);

  applySecurityHeaders(res);
  applyCorsHeaders(req, res);

  // The tracker script runs on whichever sites you put it on, so its one
  // endpoint answers any origin. It carries no cookies and returns nothing
  // about anybody, so there is nothing here for another page to read back.
  if (pathname === '/api/visits/track') {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    res.end();
    return;
  }

  try {
    const storage = await storageReady;

    if (await handleNewsBatchIntegration({ req, res, pathname, storage, readJsonBody, sendJson })) return;
    // Main Hub's System Logs reads the Audit Log through this, server to server,
    // with its own token. Read-only; audits-data.js stays the only history.
    if (await handleAuditsSummaryIntegration({ req, res, pathname, sendJson })) return;
    if (await handleVerificationApi({
      req, res, pathname, searchParams: parsedUrl.searchParams, service: verificationFor(storage),
      requireDropsAuth, requireGatewayToken, readJsonBody, sendJson,
    })) return;

    if (req.method === 'GET' && pathname === '/api/session') {
      const activeSession = getSession(req);
      const hint = parseCookies(req)[SESSION_HINT_COOKIE];
      // Whether this instance gates the page at all. A deployed host with no
      // passphrase is a misconfiguration rather than an open house: it stays
      // gated, and its data routes go on answering 503.
      const gated = Boolean(PASSPHRASE_HASH) || IS_DEPLOYED;
      if (!gated) {
        if (hint !== SESSION_HINT_NO_GATE) setOpenGateCookie(res);
      } else if (activeSession && hint !== SESSION_HINT_SIGNED_IN) {
        // A hint that disagrees with the session it stands for - a no-gate one
        // left from before a passphrase was set, say - would paint the next
        // load from the wrong answer. Put it back in step.
        setSessionCookies(res, activeSession.token, Math.floor(SESSION_TTL_MS / 1000));
      } else if (!activeSession && hint) {
        // The readable hint is never evidence of authentication. Clear it when
        // its signed session token is absent, expired, or invalid. This also
        // takes back a no-gate hint left over from before a passphrase was set.
        clearSessionCookie(res);
      }
      sendJson(res, 200, {
        authenticated: Boolean(activeSession),
        configured: Boolean(PASSPHRASE_HASH),
        gated,
      });
      return;
    }

    if (pathname === '/api/top-picks') {
      if (!requireDropsAuth(res, req)) return;
      if (req.method !== 'GET') return sendJson(res, 405, { error: 'Use GET.' }, { Allow: 'GET' });
      const result = await topPicks(parsedUrl.searchParams.get('list'));
      if (!result) return sendJson(res, 400, { error: 'Unknown list' });
      return sendJson(res, 200, result, { 'Cache-Control': 'private, no-store' });
    }

    if (pathname === '/api/watch') {
      if (!requireDropsAuth(res, req)) return;
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'Use GET.' }, { Allow: 'GET' });
        return;
      }
      const payload = await intelRadarWatch.getWatchPayload(parsedUrl.searchParams.get('refresh') === '1');
      sendJson(res, 200, payload);
      return;
    }

    // Latest Skills & Plugins on Platform Watch. Refreshed daily on its own;
    // ?refresh=1 asks for a fresh pull, which the feed throttles.
    if (pathname === '/api/skills-plugins') {
      if (!requireDropsAuth(res, req)) return;
      if (req.method !== 'GET') {
        sendJson(res, 405, { error: 'Use GET.' }, { Allow: 'GET' });
        return;
      }
      const payload = await releaseFeed.getPayload(parsedUrl.searchParams.get('refresh') === '1');
      sendJson(res, 200, payload);
      return;
    }

    // -- WEBSITE VISITORS ----------------------------------------

    // Open on purpose: the browsers reporting in are strangers by definition.
    // It never answers with anything, so it cannot be read as a data source.
    if (pathname === '/api/visits/track') {
      if (req.method !== 'POST') {
        sendJson(res, 405, { error: 'Use POST.' });
        return;
      }
      if (visitTrackThrottled(clientIp(req))) {
        res.writeHead(429, { 'Cache-Control': 'no-store' });
        res.end();
        return;
      }

      // sendBeacon posts text/plain, which is what keeps this a simple request
      // with no preflight round trip on someone else's page load.
      const raw = await readRawBody(req);
      let parsed = null;
      try {
        parsed = raw ? JSON.parse(raw) : null;
      } catch {
        parsed = null;
      }

      const normalized = normalizeVisitInput(parsed, req);
      if (!normalized.ok || isBotUserAgent(normalized.value.user_agent)) {
        // A malformed or automated beacon is dropped without comment - there is
        // nothing on the other end that would do anything with an error.
        res.writeHead(204, { 'Cache-Control': 'no-store' });
        res.end();
        return;
      }

      const visit = normalized.value;
      const now = new Date().toISOString();
      if (visit.event === 'ping') {
        await storage.touchVisit(visit.visitor_id, visit.session_id, now);
      } else {
        const seenBefore = await storage.hasVisitor(visit.visitor_id);
        await storage.recordVisit({
          id: `vis_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`,
          site: visit.site,
          visitor_id: visit.visitor_id,
          session_id: visit.session_id,
          path: visit.path,
          title: visit.title,
          referrer: visit.referrer,
          user_agent: visit.user_agent,
          ip: visit.ip,
          screen: visit.screen,
          is_returning: seenBefore,
          created_at: now,
          last_seen_at: now,
        });
      }

      res.writeHead(204, { 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    if (req.method === 'GET' && pathname === '/api/visits/summary') {
      if (!requireDropsAuth(res, req)) return;
      const days = parseVisitDays(parsedUrl);
      const site = String(parsedUrl.searchParams.get('site') || '').trim();
      const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
      const rows = await storage.listVisits({ since, site, limit: VISIT_MAX_ROWS });
      sendJson(res, 200, {
        days,
        site,
        retention_days: VISIT_RETENTION_DAYS,
        live_window_minutes: VISIT_LIVE_WINDOW_MS / 60000,
        truncated: rows.length >= VISIT_MAX_ROWS,
        all_sites: await storage.listVisitSites(),
        ...summarizeVisits(rows, Date.now()),
      });
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/visits') {
      if (!requireDropsAuth(res, req)) return;
      const removed = await storage.clearVisits();
      sendJson(res, 200, { removed });
      return;
    }

    // -- OPENCLAW GATEWAY ----------------------------------------

    if (req.method === 'GET' && pathname === '/api/gateway/status') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await buildGatewayStatus(storage, parsedUrl.searchParams.get('url')));
      return;
    }

    // -- PENNY ORCHESTRATION BRIDGE -----------------------------

    if (req.method === 'GET' && pathname === '/api/orchestration/goals') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, selectMissionControlGoals(await storage.listDrops()));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/orchestration/goals') {
      if (!requireDropsAuth(res, req)) return;
      const input = await readJsonBody(req);
      const goal = cleanText(input.goal || input.content, 10000);
      const priority = cleanText(input.priority, 24).toLowerCase() === 'urgent' ? 'urgent' : 'normal';
      const sourceUrl = normalizeHttpUrl(input.source_url);
      if (input.source_url && !sourceUrl) {
        sendJson(res, 400, { error: 'Conversation link must be a valid http or https URL.' });
        return;
      }
      if (!goal) {
        sendJson(res, 400, { error: 'Goal is required.' });
        return;
      }
      const id = `goal-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`;
      const title = await uniqueDropTitle(storage, deriveDropTitle({ title: input.title, content: goal }));
      const existingGoals = (await storage.listDrops()).filter(drop =>
        drop.agent === 'oss' && drop.subject === 'Mission Control' && drop.orchestration_status !== 'completed'
      );
      const orchestrationRank = Math.max(0, ...existingGoals.map(drop => Number(drop.orchestration_rank) || 0)) + 1;
      const created = await storage.createDrop({
        id, date: new Date().toISOString(), done: false, title,
        subject: 'Mission Control', category: 'Mission Control', project: cleanText(input.project, 100),
        agent: 'oss', status: 'inbox', tags: ['penny', 'orchestration'], links: sourceUrl ? [sourceUrl] : [],
        content: goal, priority, remind_at: null,
        orchestration_status: 'queued',
        orchestration_rank: orchestrationRank,
        orchestration_session_key: `agent:oss:mission-control-${id.replace(/[^a-zA-Z0-9_-]/g, '').slice(-80)}`,
      });
      sendJson(res, 201, created);
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/orchestration/goals/order') {
      if (!requireDropsAuth(res, req)) return;
      const input = await readJsonBody(req);
      const ids = Array.isArray(input.ids)
        ? [...new Set(input.ids.map(id => cleanText(id, 160)).filter(Boolean))].slice(0, 100)
        : [];
      if (!ids.length) {
        sendJson(res, 400, { error: 'At least one goal is required to save the order.' });
        return;
      }
      await storage.reorderMissionGoals(ids);
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/orchestration/goals/') && pathname.endsWith('/edit')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/orchestration/goals/'.length, -'/edit'.length).trim();
      const input = await readJsonBody(req);
      const content = cleanText(input.goal || input.content, 10000);
      const sourceUrl = normalizeHttpUrl(input.source_url);
      if (!content) {
        sendJson(res, 400, { error: 'Goal is required.' });
        return;
      }
      if (input.source_url && !sourceUrl) {
        sendJson(res, 400, { error: 'Conversation link must be a valid http or https URL.' });
        return;
      }
      const updated = await storage.editMissionGoal(id, {
        title: deriveDropTitle({ title: input.title, content }), content,
        links: sourceUrl ? [sourceUrl] : [],
        priority: cleanText(input.priority, 24).toLowerCase() === 'urgent' ? 'urgent' : 'normal',
      });
      if (!updated) {
        sendJson(res, 409, { error: 'Running and completed goals cannot be edited.' });
        return;
      }
      sendJson(res, 200, updated);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/orchestration/goals/claim') {
      if (!requireGatewayToken(res, req)) return;
      const goal = await storage.claimOrchestrationGoal();
      // A calendar block turns `running` here and nowhere else: the moment Penny
      // takes the goal is the moment an agent is genuinely working on it.
      if (goal && goal.orchestration_calendar_event_id) {
        await mirrorGoalOntoCalendar(goal).catch(error =>
          console.error('Could not mark the calendar block running.', error.message));
      }
      sendJson(res, 200, { goal });
      return;
    }

    if (req.method === 'POST' && pathname.startsWith('/api/orchestration/goals/') && pathname.endsWith('/approve')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/orchestration/goals/'.length, -'/approve'.length).trim();
      const goal = await storage.approveOrchestrationGoal(id);
      if (!goal) {
        sendJson(res, 409, { error: 'This goal is not waiting for build approval.' });
        return;
      }
      sendJson(res, 200, goal);
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/orchestration/goals/')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/orchestration/goals/'.length).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Goal id is required.' });
        return;
      }
      const removal = await storage.deleteMissionGoal(id);
      if (!removal.deleted) {
        sendJson(res, ['running', 'integration'].includes(removal.reason) ? 409 : 404, {
          error: removal.reason === 'integration' ? 'News integration tickets are retained for idempotency and cannot be deleted.' : removal.reason === 'running'
            ? 'Penny is working on this goal. Wait for the run to finish or fail before deleting it.'
            : 'Goal not found.',
        });
        return;
      }
      // A dispatched calendar block reads its state from its goal, so a deleted
      // goal has to leave the block somewhere final rather than stuck on
      // "queued" with nothing left to run it.
      if (removal.goal.orchestration_calendar_event_id) {
        await mirrorGoalOntoCalendar({
          ...removal.goal,
          orchestration_status: 'failed',
          orchestration_error: 'Goal deleted from Mission Control.',
        }).catch(error => console.error('Could not release the calendar block.', error.message));
      }
      sendJson(res, 200, { ok: true, goal: removal.goal });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/orchestration/goals/')) {
      if (!requireGatewayToken(res, req)) return;
      const id = pathname.slice('/api/orchestration/goals/'.length).trim();
      const input = await readJsonBody(req, MAX_MACHINE_BODY_BYTES);
      const state = cleanText(input.status, 24).toLowerCase();
      if (!['needs_approval', 'completed', 'failed'].includes(state)) {
        sendJson(res, 400, { error: 'Status must be needs_approval, completed, or failed.' });
        return;
      }
      const goal = await storage.updateOrchestrationGoal(id, {
        orchestration_status: state,
        orchestration_result: cleanText(input.result, 40000),
        orchestration_error: cleanText(input.error, 5000),
        orchestration_completed_at: state === 'needs_approval' ? null : new Date().toISOString(),
      }, input.attempt);
      if (!goal) {
        sendJson(res, isNewsGoal(id) ? 409 : 404, { error: isNewsGoal(id) ? 'Stale or missing news claim attempt.' : 'Goal not found.' });
        return;
      }
      // A completion becomes an execution receipt, checked independently.
      // Observation only: the goal and this response are unchanged by it.
      await verificationFor(storage).recordGoalCompletion(goal);
      // Penny's own report is the only thing that finishes a calendar block.
      if (goal.orchestration_calendar_event_id) {
        await mirrorGoalOntoCalendar(goal).catch(error =>
          console.error('Could not write the run result back to the calendar.', error.message));
      }
      sendJson(res, 200, goal);
      return;
    }

    // The machine running OpenClaw reports in here when this server cannot
    // reach it. Token-authenticated rather than session-authenticated: it is a
    // script on a desktop, and it holds no cookie.
    if (req.method === 'POST' && pathname === '/api/gateway/heartbeat') {
      if (!requireGatewayToken(res, req)) return;

      const body = await readJsonBody(req, MAX_MACHINE_BODY_BYTES);
      const rawAgents = Array.isArray(body.agents) ? body.agents.slice(0, 100) : [];
      const rawCronJobs = Array.isArray(body.cron_jobs) ? body.cron_jobs.slice(0, 1000) : [];
      // A beat without a cron list (the relay could not read it yet) keeps the
      // list already known rather than reporting that every job is gone.
      const knownCronJobs = Array.isArray(body.cron_jobs) ? null
        : lastGatewayHeartbeat ? lastGatewayHeartbeat.cron_jobs
        : ((await recallCronInventory()) || { jobs: [] }).jobs;
      lastGatewayHeartbeat = {
        at: Date.now(),
        host: String(body.host || '').trim().slice(0, 120),
        version: String(body.version || '').trim().slice(0, 60),
        agents: rawAgents.filter(agent => agent && typeof agent === 'object').map(toGatewayAgent),
        cron_jobs: knownCronJobs || rawCronJobs.map(normalizeCronJob).filter(Boolean),
      };

      if (Array.isArray(body.cron_jobs)) await rememberCronInventory(lastGatewayHeartbeat.at, lastGatewayHeartbeat.cron_jobs);

      sendJson(res, 200, { ok: true, agents: lastGatewayHeartbeat.agents.length, cron_jobs: lastGatewayHeartbeat.cron_jobs.length });
      // The heartbeat is the verification clock: no timer of its own.
      verificationFor(storage).kick();
      return;
    }

    // -- MISSION CONTROL WORKFLOWS ---------------------------------
    // Dashboard records only: no route here reaches OpenClaw or ChatGPT.
    if (pathname === '/api/workflows' || pathname.startsWith('/api/workflows/')) {
      if (!requireDropsAuth(res, req)) return;
      const rest = pathname.slice('/api/workflows'.length).replace(/^\/+/, '');
      const segments = rest ? rest.split('/').map(decodeURIComponent) : [];

      if (req.method === 'GET' && !segments.length) {
        // Under the lock: the first read also carries over the old schedules.
        sendJson(res, 200, await withWorkflowStore(() => buildWorkflowPayload(storage)));
        return;
      }

      if (req.method === 'POST' && segments[0] === 'import' && segments.length === 1) {
        const input = await readJsonBody(req, 512 * 1024);
        const provider = cleanText(input.provider, 20) || 'other';
        const parsed = workflowDashboard.parseImport(String(input.text || ''), { provider });
        if (input.dry_run) {
          sendJson(res, 200, { ...parsed, drafts: parsed.drafts.map(draft => ({ ...draft, dedupe_key: workflowDashboard.dedupeKey(draft) })) });
          return;
        }
        if (!parsed.drafts.length) {
          sendJson(res, 400, { error: parsed.errors[0] || 'Nothing to import.', errors: parsed.errors });
          return;
        }
        const archiveId = cleanText(input.archive_id, 160);
        const result = await withWorkflowStore(async () => {
          const store = await readWorkflowStore(storage);
          const archive = archiveId ? (await readInventoryArchive(storage)).find(entry => entry.id === archiveId) : null;
          const sourceLabel = archive ? `Imported from the inventory "${archive.title}"` : (cleanText(input.source_label, 200) || 'Imported inventory');
          const merged = workflowDashboard.mergeImport(store.records, parsed.drafts, {
            newId: () => newWorkflowId(), sourceLabel, archiveId: archive ? archive.id : '',
          });
          if (merged.records.length > MAX_WORKFLOWS) return { error: `At most ${MAX_WORKFLOWS} workflows are supported.` };
          store.records = merged.records;
          await writeWorkflowStore(storage, store);
          return merged.summary;
        });
        if (result.error) { sendJson(res, 400, { error: result.error }); return; }
        sendJson(res, 200, { ...result, errors: parsed.errors });
        return;
      }

      if (req.method === 'POST' && segments[0] === 'overlaps' && segments[1] === 'acknowledge') {
        const key = cleanText((await readJsonBody(req)).key, 4000);
        if (!key) { sendJson(res, 400, { error: 'Overlap key is required.' }); return; }
        await withWorkflowStore(async () => {
          const store = await readWorkflowStore(storage);
          if (!store.acknowledged_overlaps.includes(key)) store.acknowledged_overlaps.push(key);
          await writeWorkflowStore(storage, store);
        });
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method === 'POST' && segments[0] === 'archive' && segments[2] === 'restore' && segments.length === 3) {
        const outcome = await withWorkflowStore(async () => {
          const archive = await readInventoryArchive(storage);
          const entry = archive.find(item => item.id === segments[1] && !item.restored_at);
          if (!entry) return { status: 404, body: { error: 'Archived inventory not found.' } };
          const goal = await storage.setMissionGoalState(entry.goal_id, {
            from: ['reference'], status: entry.previous_status || 'queued', priority: entry.previous_priority || 'normal',
          });
          if (!goal) return { status: 409, body: { error: 'The original goal is no longer in Mission Control, so it cannot be restored.' } };
          entry.restored_at = new Date().toISOString();
          await storage.setAppSetting(INVENTORY_ARCHIVE_KEY, JSON.stringify(archive));
          return { status: 200, body: { ok: true, goal } };
        });
        sendJson(res, outcome.status, outcome.body);
        return;
      }

      if (req.method === 'POST' && !segments.length) {
        const input = await readJsonBody(req);
        let record;
        try {
          record = workflowDashboard.normalizeWorkflow({ ...input, source: 'manual' });
        } catch (error) { sendJson(res, 400, { error: error.message }); return; }
        const created = await withWorkflowStore(async () => {
          const store = await readWorkflowStore(storage);
          if (store.records.length >= MAX_WORKFLOWS) return null;
          const key = workflowDashboard.dedupeKey(record);
          if (store.records.some(existing => workflowDashboard.dedupeKey(existing) === key)) return { duplicate: true };
          const saved = { ...record, id: newWorkflowId() };
          store.records.push(saved);
          await writeWorkflowStore(storage, store);
          return saved;
        });
        if (!created) { sendJson(res, 400, { error: `At most ${MAX_WORKFLOWS} workflows are supported.` }); return; }
        if (created.duplicate) { sendJson(res, 409, { error: 'A workflow with that provider and id (or name) is already tracked.' }); return; }
        sendJson(res, 201, created);
        return;
      }

      if (req.method === 'POST' && segments.length === 2 && segments[1] === 'runs') {
        const outcome = await recordWorkflowRun(storage, { ...(await readJsonBody(req)), workflow_id: segments[0] }, 'manual');
        sendJson(res, outcome.status, outcome.body);
        return;
      }

      if ((req.method === 'PATCH' || req.method === 'DELETE') && segments.length === 1) {
        const id = segments[0];
        const input = req.method === 'PATCH' ? await readJsonBody(req) : {};
        const outcome = await withWorkflowStore(async () => {
          const store = await readWorkflowStore(storage);
          const index = store.records.findIndex(record => record.id === id);
          const live = (await currentCronSnapshot()).jobs.find(job => `openclaw:${job.id}` === id ||
            (index >= 0 && store.records[index].provider === 'openclaw' && store.records[index].provider_id === job.id));
          if (req.method === 'DELETE') {
            if (index < 0) return { status: live ? 409 : 404, body: { error: live ? 'This workflow comes from the OpenClaw cron inventory. Remove it in OpenClaw; the dashboard only mirrors it.' : 'Workflow not found.' } };
            const [removed] = store.records.splice(index, 1);
            await writeWorkflowStore(storage, store);
            return { status: 200, body: { ok: true, removed, note: 'Removed from the dashboard only. The automation itself was not changed.' } };
          }
          // OpenClaw owns a live job's schedule and enabled state; only
          // Jason's annotations are editable here.
          if (live && ('schedule' in input || 'enabled' in input || 'provider_id' in input)) {
            return { status: 409, body: { error: 'Schedule and enabled state come from OpenClaw. Change them there; the dashboard updates on the next report.' } };
          }
          let base = index >= 0 ? store.records[index] : null;
          if (!base && live) {
            const view = workflowDashboard.mergeOpenClaw([], { jobs: [live] }).views[0];
            base = { ...view, id: newWorkflowId(), source: 'imported', source_label: 'Annotations on a live OpenClaw job' };
          }
          if (!base) return { status: 404, body: { error: 'Workflow not found.' } };
          const editable = ['name', 'purpose', 'agent', 'delivery', 'category', 'schedule', 'enabled', 'prompt', 'provider_id'];
          const patch = Object.fromEntries(editable.filter(key => key in input).map(key => [key, input[key]]));
          let updated;
          try {
            const nowIso = new Date().toISOString();
            updated = workflowDashboard.stampPromptChange(
              workflowDashboard.normalizeWorkflow({ ...base, ...patch, updated_at: nowIso }), base, nowIso);
          } catch (error) { return { status: 400, body: { error: error.message } }; }
          updated.id = base.id;
          if (index >= 0) store.records[index] = updated; else store.records.push(updated);
          await writeWorkflowStore(storage, store);
          return { status: 200, body: updated };
        });
        sendJson(res, outcome.status, outcome.body);
        return;
      }

      sendJson(res, 405, { error: 'Method not allowed.' });
      return;
    }

    // Moves a goal (a schedule inventory pasted in as one) out of Penny's
    // queue into the inventory archive. Reversible from the archive.
    if (req.method === 'POST' && pathname.startsWith('/api/orchestration/goals/') && pathname.endsWith('/reference')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/orchestration/goals/'.length, -'/reference'.length).trim();
      const goal = (await storage.listDrops()).find(drop => drop.id === id && isMissionControlGoal(drop));
      if (!goal) { sendJson(res, 404, { error: 'Goal not found.' }); return; }
      const entry = await withWorkflowStore(() => archiveGoalAsInventory(storage, goal, 'Moved to workflow reference from Mission Control.'));
      if (!entry) {
        sendJson(res, 409, { error: goal.orchestration_status === 'completed' ? 'Completed goals stay in the goal history.' : 'Penny is working on this goal. Wait for the run to finish before moving it.' });
        return;
      }
      sendJson(res, 200, { ok: true, archive: entry });
      return;
    }

    // Display-only registry; no orchestration side effects.
    if (pathname === '/api/mission-schedules') {
      if (!requireDropsAuth(res, req)) return;
      const previousAccess = missionScheduleAccess;
      let releaseAccess;
      missionScheduleAccess = new Promise(resolve => { releaseAccess = resolve; });
      await previousAccess;
      try {
      const key = 'mission_schedules_v1';
      const stored = await storage.getAppSetting(key);
      const items = stored ? JSON.parse(stored) : [];
      if (req.method === 'GET') { sendJson(res, 200, { items }); return; }
      if (req.method === 'PUT') {
        const input = await readJsonBody(req);
        if (JSON.stringify(input.previous) !== JSON.stringify(items)) {
          sendJson(res, 409, { error: 'Schedules changed. Refresh before saving again.' }); return;
        }
        try {
          if (!Array.isArray(input.items) || input.items.length > 200) throw new Error('At most 200 schedules are supported.');
          const next = input.items.map(require('./mission-schedules.js').validate);
          await storage.setAppSetting(key, JSON.stringify(next));
          sendJson(res, 200, { items: next });
        } catch (error) { sendJson(res, 400, { error: error.message }); }
        return;
      }
      sendJson(res, 405, { error: 'Method not allowed.' }); return;
      } finally { releaseAccess(); }
    }

    if (req.method === 'GET' && pathname === '/api/cron-jobs') {
      if (!requireDropsAuth(res, req)) return;
      const heartbeat = describeGatewayHeartbeat();
      const inventory = lastGatewayHeartbeat
        ? { at: lastGatewayHeartbeat.at, jobs: lastGatewayHeartbeat.cron_jobs || [] }
        : await recallCronInventory();
      sendJson(res, 200, {
        jobs: inventory ? inventory.jobs : [],
        updated_at: inventory ? new Date(inventory.at).toISOString() : null,
        fresh: heartbeat.fresh,
      });
      return;
    }

    // -- SHAREBOT67 NEWSROOM ------------------------------------
    //
    // ShareBot67's newsroom lives in the Market Dashboard. This reads its
    // health endpoint from *this* process, because reading it needs an
    // x-admin-key and a key in browser JavaScript is a published key. The
    // browser gets a normalized summary and never the credential; see
    // sharebot-newsroom.js for the rest of the boundary.
    //
    // Read-only, and behind the same Office session as everything else. The
    // target is fixed by MARKET_DASHBOARD_URL — no request parameter chooses
    // it — so `?url=` and friends here do nothing at all. Always answers 200
    // with a `state`: an unreachable newsroom is a status to display, not a
    // reason for this app to fail.
    if (req.method === 'GET' && pathname === '/api/sharebot/newsroom-health') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await sharebotNewsroom.readNewsroomHealth({ deployed: IS_DEPLOYED }));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/traderclaw-journal') {
      if (!requireDropsAuth(res, req)) return;
      const stored = await storage.getAppSetting(TRADERCLAW_JOURNAL_KEY);
      let payload = null;
      try { payload = stored ? JSON.parse(stored) : null; } catch { payload = null; }
      sendJson(res, 200, payload || {
        version: 1,
        synced_at: null,
        entries: [],
        weekly_summaries: [],
        counts: { entries: 0, validated: 0, rejected: 0 },
      });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/traderclaw-journal/sync') {
      if (!JOURNAL_TOKEN || JOURNAL_TOKEN.length < JOURNAL_TOKEN_MIN_LENGTH) {
        sendJson(res, 503, { error: `Set JOURNAL_TOKEN to at least ${JOURNAL_TOKEN_MIN_LENGTH} characters.` });
        return;
      }
      const supplied = String(req.headers['x-journal-token'] || '').trim();
      if (!supplied || !safeCompareHash(supplied, sha256(JOURNAL_TOKEN))) {
        sendJson(res, 401, { error: 'Invalid or missing journal token.' });
        return;
      }
      const payload = normalizeJournalPayload(await readJsonBody(req, MAX_MACHINE_BODY_BYTES));
      await storage.setAppSetting(TRADERCLAW_JOURNAL_KEY, JSON.stringify(payload));
      sendJson(res, 200, { ok: true, synced_at: payload.synced_at, counts: payload.counts });
      return;
    }

    // The Settings page needs to know whether the phone inbox is usable and
    // which URLs to paste into Shortcuts. It never returns the token itself.
    if (req.method === 'GET' && pathname === '/api/shortcuts/setup') {
      if (!requireDropsAuth(res, req)) return;
      const origin = getRequestOrigin(req);
      sendJson(res, 200, {
        configured: Boolean(SHORTCUTS_TOKEN) && SHORTCUTS_TOKEN.length >= SHORTCUTS_TOKEN_MIN_LENGTH,
        token_present: Boolean(SHORTCUTS_TOKEN),
        min_token_length: SHORTCUTS_TOKEN_MIN_LENGTH,
        send_url: `${origin}/api/shortcuts/drops`,
        pull_url: `${origin}/api/shortcuts/drops?due=now`,
        pull_text_url: `${origin}/api/shortcuts/drops?due=now&format=text`,
        status_url: `${origin}/api/shortcuts/status`,
        countdowns_url: `${origin}/api/shortcuts/countdowns?limit=5&format=text`,
        reset_timers_url: `${origin}/api/shortcuts/reset-timers?limit=5&format=text`,
        categories_url: `${origin}/api/shortcuts/categories?format=text`,
        fix_queue_url: `${origin}/api/shortcuts/fix-queue?format=text`,
        header: 'X-Shortcuts-Token',
      });
      return;
    }

    if (pathname.startsWith('/api/shortcuts/')) {
      if (!requireShortcutsAuth(req, res, parsedUrl)) return;
      if (await handleShortcutsRequest(req, res, parsedUrl, storage)) return;
      sendJson(res, 404, { error: 'Unknown phone inbox endpoint.' });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/session') {
      if (!PASSPHRASE_HASH) {
        sendJson(res, 503, {
          error: 'Dropbox auth is not configured. Set DROPS_PASSPHRASE_HASH or DROPS_PASSPHRASE.',
        });
        return;
      }

      const loginKey = clientIp(req);
      if (loginThrottled(loginKey)) {
        sendJson(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
        return;
      }

      const body = await readJsonBody(req);
      // Asked again now the body is in: requests opened together all pass the
      // check above before any of them has failed. Nothing below awaits.
      if (loginThrottled(loginKey)) {
        sendJson(res, 429, { error: 'Too many attempts. Try again in a few minutes.' });
        return;
      }
      const passphrase = body && typeof body.passphrase === 'string' ? body.passphrase : '';
      if (!passphrase || !safeCompareHash(passphrase, PASSPHRASE_HASH)) {
        recordLoginFailure(loginKey);
        sendJson(res, 401, { error: 'Incorrect passphrase.' });
        return;
      }

      loginFailures.delete(loginKey);
      issueSession(res);
      sendJson(res, 200, { authenticated: true });
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/session') {
      clearSessionCookie(res);
      sendJson(res, 200, { authenticated: false });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/drops') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await storage.listDrops());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/drops') {
      if (!requireDropsAuth(res, req)) return;

      const payload = validateDropInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const drop = await storage.createDrop({
        id: `drop-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
        date: new Date().toISOString(),
        done: false,
        ...payload.value,
        title: await uniqueDropTitle(storage, payload.value.title),
      });

      sendJson(res, 201, drop);
      return;
    }

    // A folder is only the subject its notes share, so the folder actions are
    // batch operations on notes: the page sends the ids it is showing, and only
    // those are touched.
    if (req.method === 'POST' && (pathname === '/api/drops/bulk-delete' || pathname === '/api/drops/bulk-move')) {
      if (!requireDropsAuth(res, req)) return;

      const payload = validateBulkDropInput(await readJsonBody(req), pathname.endsWith('move'));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      if (pathname.endsWith('delete')) {
        sendJson(res, 200, { ok: true, deleted: await storage.deleteDrops(payload.ids) });
      } else {
        sendJson(res, 200, { ok: true, moved: await storage.moveDrops(payload.ids, payload.subject) });
      }
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/drops/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = pathname.slice('/api/drops/'.length).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Drop id is required.' });
        return;
      }

      const deleted = await storage.deleteDrop(id);
      if (!deleted) {
        sendJson(res, 404, { error: 'Drop not found.' });
        return;
      }

      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/drops/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = pathname.slice('/api/drops/'.length).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Drop id is required.' });
        return;
      }

      const payload = validatePatchInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const drop = await storage.updateDrop(id, payload.value);
      if (!drop) {
        sendJson(res, 404, { error: 'Drop not found.' });
        return;
      }

      sendJson(res, 200, drop);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/projects') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await storage.listProjects());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/projects') {
      if (!requireDropsAuth(res, req)) return;
      const payload = validateProjectInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }
      sendJson(res, 201, await storage.createProject(payload.value));
      return;
    }

    if (req.method === 'GET' && pathname.startsWith('/api/projects/') && pathname.endsWith('/overview')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/projects/'.length, -'/overview'.length).trim();
      const overview = await storage.getProjectOverview(id);
      if (!overview) {
        sendJson(res, 404, { error: 'Project not found.' });
        return;
      }
      sendJson(res, 200, overview);
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/projects/')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/projects/'.length).trim();
      const payload = validateProjectInput(await readJsonBody(req), true);
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }
      const project = await storage.updateProject(id, payload.value);
      if (!project) {
        sendJson(res, 404, { error: 'Project not found.' });
        return;
      }
      sendJson(res, 200, project);
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/projects/')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/projects/'.length).trim();
      const deleted = await storage.deleteProject(id);
      if (!deleted) {
        sendJson(res, 404, { error: 'Project not found.' });
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/agents') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await storage.listAgents());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/agents') {
      if (!requireDropsAuth(res, req)) return;
      const payload = validateAgentInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }
      sendJson(res, 201, await storage.createAgent(payload.value));
      return;
    }

    if (req.method === 'POST' && pathname.startsWith('/api/agents/') && pathname.endsWith('/heartbeat')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/agents/'.length, -'/heartbeat'.length).trim();
      const agent = await storage.heartbeatAgent(id);
      if (!agent) {
        sendJson(res, 404, { error: 'Agent not found.' });
        return;
      }
      sendJson(res, 200, agent);
      return;
    }

    if (req.method === 'POST' && pathname.startsWith('/api/agents/') && pathname.endsWith('/assign')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/agents/'.length, -'/assign'.length).trim();
      const agent = await storage.assignAgent(id, await readJsonBody(req));
      if (!agent) {
        sendJson(res, 404, { error: 'Agent not found.' });
        return;
      }
      sendJson(res, 200, agent);
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/agents/')) {
      if (!requireDropsAuth(res, req)) return;
      const id = pathname.slice('/api/agents/'.length).trim();
      const payload = validateAgentInput(await readJsonBody(req), true);
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }
      const agent = await storage.updateAgent(id, payload.value);
      if (!agent) {
        sendJson(res, 404, { error: 'Agent not found.' });
        return;
      }
      sendJson(res, 200, agent);
      return;
    }

    // -- MEMORIES API -------------------------------------------
    if (req.method === 'POST' && pathname === '/api/memories/sync') {
      if (!requireGatewayToken(res, req)) return;
      const body = await readJsonBody(req, MAX_MACHINE_BODY_BYTES);
      const incoming = body && Array.isArray(body.memories) ? body.memories : [];
      if (!incoming.length || incoming.length > 50) {
        sendJson(res, 400, { error: 'Provide between 1 and 50 memory snapshots.' });
        return;
      }
      const now = new Date().toISOString();
      const synced = [];
      for (const item of incoming) {
        const payload = validateMemoryInput(item);
        if (!payload.ok) {
          sendJson(res, 400, { error: payload.error });
          return;
        }
        const safeAgent = payload.value.agent.toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 50);
        if (!safeAgent) {
          sendJson(res, 400, { error: 'Memory agent id is invalid.' });
          return;
        }
        synced.push(await storage.upsertMemory({
          id: `openclaw-sync-${safeAgent}`,
          agent: safeAgent,
          content: payload.value.content,
          date: now,
        }));
      }
      sendJson(res, 200, { ok: true, synced: synced.length, memories: synced });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/memories') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await storage.listMemories());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/memories') {
      if (!requireDropsAuth(res, req)) return;

      const payload = validateMemoryInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const mem = await storage.createMemory({
        id: `mem-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
        date: new Date().toISOString(),
        ...payload.value,
      });

      sendJson(res, 201, mem);
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/memories/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = pathname.slice('/api/memories/'.length).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Memory id is required.' });
        return;
      }

      const payload = validateMemoryPatchInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const mem = await storage.updateMemory(id, payload.value.content);
      if (!mem) {
        sendJson(res, 404, { error: 'Memory not found.' });
        return;
      }

      sendJson(res, 200, mem);
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/memories/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = pathname.slice('/api/memories/'.length).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Memory id is required.' });
        return;
      }

      const deleted = await storage.deleteMemory(id);
      if (!deleted) {
        sendJson(res, 404, { error: 'Memory not found.' });
        return;
      }

      sendJson(res, 200, { ok: true });
      return;
    }

    // -- STREAKS API --------------------------------------------
    // The calendar is read in one request: the streaks with their running
    // counts, plus every mark in the window being drawn.
    if (req.method === 'GET' && pathname === '/api/streaks') {
      if (!requireDropsAuth(res, req)) return;

      const from = parsedUrl.searchParams.get('from') || '';
      const to = parsedUrl.searchParams.get('to') || '';
      if ((from && !isDayKey(from)) || (to && !isDayKey(to))) {
        sendJson(res, 400, { error: 'from and to must be YYYY-MM-DD dates.' });
        return;
      }

      const [streaks, days] = await Promise.all([
        storage.listStreaks(),
        storage.listStreakDays({ from, to }),
      ]);
      sendJson(res, 200, { streaks, days, today: todayKey() });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/streaks') {
      if (!requireDropsAuth(res, req)) return;

      const payload = validateStreakInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const streak = await storage.createStreak({
        id: `streak-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        ...payload.value,
      });

      sendJson(res, 201, streak);
      return;
    }

    // A day is marked with PUT and cleared with DELETE, so a Shortcut that
    // fires twice on the same day cannot turn a kept day back off.
    {
      const dayRoute = /^\/api\/streaks\/([^/]+)\/days\/([^/]+)$/.exec(pathname);
      if (dayRoute && (req.method === 'PUT' || req.method === 'POST' || req.method === 'DELETE')) {
        if (!requireDropsAuth(res, req)) return;

        const streakId = decodeURIComponent(dayRoute[1]);
        const day = decodeURIComponent(dayRoute[2]);
        if (!isDayKey(day)) {
          sendJson(res, 400, { error: 'The day must be a YYYY-MM-DD date.' });
          return;
        }

        if (req.method === 'DELETE') {
          const deleted = await storage.unmarkStreakDay(streakId, day);
          sendJson(res, 200, { ok: true, marked: false, removed: deleted, day });
          return;
        }

        const body = await readJsonBody(req);
        const marked = await storage.markStreakDay(streakId, day, cleanText(body.note, 300));
        if (!marked) {
          sendJson(res, 404, { error: 'Streak not found.' });
          return;
        }

        sendJson(res, 200, { ok: true, marked: true, day: marked.day, note: marked.note || '' });
        return;
      }
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/streaks/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = decodeURIComponent(pathname.slice('/api/streaks/'.length)).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Streak id is required.' });
        return;
      }

      const payload = validateStreakInput(await readJsonBody(req), true);
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const streak = await storage.updateStreak(id, payload.value);
      if (!streak) {
        sendJson(res, 404, { error: 'Streak not found.' });
        return;
      }

      sendJson(res, 200, streak);
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/streaks/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = decodeURIComponent(pathname.slice('/api/streaks/'.length)).trim();
      const deleted = await storage.deleteStreak(id);
      if (!deleted) {
        sendJson(res, 404, { error: 'Streak not found.' });
        return;
      }

      sendJson(res, 200, { ok: true });
      return;
    }

    // -- WORK SCHEDULE API ---------------------------------------
    // Step 1 of the weekly build: the hours you are at work, which the week is
    // planned around rather than over. Read off a photograph or typed in; both
    // end at the same PUT, because both are corrected by eye first.
    if (req.method === 'GET' && pathname === '/api/planning/work-schedule') {
      if (!requireDropsAuth(res, req)) return;
      const saved = await loadWorkSchedule(storage);
      sendJson(res, 200, {
        schedule: saved,
        summary: saved ? workSchedule.summarize(saved) : null,
        reader_configured: workScheduleReader.isConfigured(),
      });
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/planning/work-schedule') {
      if (!requireDropsAuth(res, req)) return;

      const payload = workSchedule.validateInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const saved = { ...payload.value, updated_at: new Date().toISOString() };
      const failure = await saveWorkSchedule(storage, saved);
      if (failure) {
        sendJson(res, 400, { error: failure });
        return;
      }

      sendJson(res, 200, { schedule: saved, summary: workSchedule.summarize(saved) });
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/planning/work-schedule') {
      if (!requireDropsAuth(res, req)) return;
      await storage.deleteAppSetting(workSchedule.STORAGE_KEY);
      sendJson(res, 200, { schedule: null, summary: null });
      return;
    }

    // Reading a photo returns a draft and saves nothing. The page shows it for
    // correction and PUTs what comes back: a rota nobody checked is a week
    // built on whatever the camera happened to catch.
    if (req.method === 'POST' && pathname === '/api/planning/work-schedule/read') {
      if (!requireDropsAuth(res, req)) return;

      const body = await readJsonBody(req, MAX_PHOTO_BODY_BYTES);
      const draft = await workScheduleReader.readSchedulePhoto(body);
      if (!draft.ok) {
        sendJson(res, draft.status, { error: draft.error });
        return;
      }

      sendJson(res, 200, draft.value);
      return;
    }

    // -- PLANNING MODE API --------------------------------------
    // The weekly planning checklist. Two states per item and they never stand
    // in for each other: `schedule_this_week` is a request to CoachClaw to find
    // time for something, `completed` is a record that it happened. See
    // planning.js for why that matters.
    if (req.method === 'GET' && pathname === '/api/planning') {
      if (!requireDropsAuth(res, req)) return;
      const items = await loadPlanningItems(storage);
      sendJson(res, 200, { items, counts: planning.summarize(items) });
      return;
    }

    // Step 2 of the weekly build: what CoachClaw should try to schedule, in the
    // shape calendar-scheduling.js reads. Unticked items are not in here and
    // have not been deleted either - they are next week's list.
    if (req.method === 'GET' && pathname === '/api/planning/brief') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, planning.buildSchedulingBrief(await loadPlanningItems(storage)));
      return;
    }

    // Steps 4 to 6: the proposed week. This reads the calendar and writes
    // nothing; accepting the week posts its blocks to
    // /api/calendar/schedule/commit, which is where they become real.
    if (req.method === 'POST' && pathname === '/api/planning/week') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await buildPlanningWeek(await readJsonBody(req)));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/planning') {
      if (!requireDropsAuth(res, req)) return;

      const payload = planning.validateInput(await readJsonBody(req));
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const item = planning.createItem(payload.value);
      const failure = await withSettingLock(planning.STORAGE_KEY, async () =>
        savePlanningItems(storage, [...await loadPlanningItems(storage), item]));
      if (failure) {
        sendJson(res, 400, { error: failure });
        return;
      }

      sendJson(res, 201, item);
      return;
    }

    if ((req.method === 'PATCH' || req.method === 'DELETE') && pathname.startsWith('/api/planning/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = decodeURIComponent(pathname.slice('/api/planning/'.length)).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Planning item id is required.' });
        return;
      }

      // The body is read before the list: everything from the read of the list
      // to its write happens under the lock.
      let patch = null;
      if (req.method === 'PATCH') {
        const payload = planning.validateInput(await readJsonBody(req), true);
        if (!payload.ok) {
          sendJson(res, 400, { error: payload.error });
          return;
        }
        patch = payload.value;
      }

      const outcome = await withSettingLock(planning.STORAGE_KEY, async () => {
        const items = await loadPlanningItems(storage);
        const index = items.findIndex(entry => entry.id === id);
        if (index === -1) return { status: 404, body: { error: 'Planning item not found.' } };
        const updated = patch ? planning.applyUpdate(items[index], patch) : null;
        const next = items.slice();
        if (updated) next[index] = updated;
        else next.splice(index, 1);
        const failure = await savePlanningItems(storage, next);
        if (failure) return { status: 400, body: { error: failure } };
        return { status: 200, body: updated || { ok: true } };
      });
      sendJson(res, outcome.status, outcome.body);
      return;
    }

    // -- COUNTDOWNS API -----------------------------------------
    // Countdown titles, notes, and next actions are personal records. Browser
    // reads and writes use the Office session; machine consumers use the
    // narrower token-authenticated endpoints below.
    if (req.method === 'GET' && pathname === '/api/reset-timers') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, { items: await loadResetTimers(storage) });
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/reset-timers') {
      if (!requireDropsAuth(res, req)) return;
      // Room for the largest list validateStoredItems() accepts.
      const body = await readJsonBody(req, resetTimers.MAX_ENCODED_LENGTH * 2);
      // Records are stored exactly as the page wrote them - webhook URL and
      // notification history included - because this is the one place they
      // live. Only the shape and the size are the server's business.
      const checked = resetTimers.validateStoredItems(body && body.items);
      if (!checked.ok) {
        sendJson(res, checked.status, { error: checked.error });
        return;
      }
      await withSettingLock(resetTimers.STORAGE_KEY, () =>
        storage.setAppSetting(resetTimers.STORAGE_KEY, checked.encoded));
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/countdowns/rollup') {
      if (!requireDropsAuth(res, req)) return;
      const payload = await buildCountdownsPayload();
      const limit = Number.parseInt(parsedUrl.searchParams.get('limit') || '', 10);
      const items = countdowns.selectRollupItems(payload, limit);
      if (String(parsedUrl.searchParams.get('format') || '') === 'text') {
        sendText(res, 200, countdowns.formatRollupText(payload, limit));
        return;
      }
      sendJson(res, 200, { now: payload.now, counts: payload.counts, items });
      return;
    }

    // Happy Hour, for anything that shows it outside resets.html — Main Hub's
    // Daily Dashboard is the first. The schedule lives in happy-hour.js, which
    // the page loads too, so there is one deal table rather than two.
    //
    // Open, like the countdowns below it: this is a grocery flyer, not a
    // personal record. Nothing from the reset-timer store is touched, and that
    // store stays behind requireDropsAuth where it belongs.
    if (pathname === '/api/happy-hour') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Only GET is supported for Happy Hour.' });
        return;
      }
      const now = new Date();
      const details = happyHour.happyHourDetails(now);
      sendJson(res, 200, {
        now: now.toISOString(),
        timezone: process.env.TZ,
        phase: details.phase,
        meal: details.meal,
        deal: details.deal,
        dayName: details.dayName,
        title: details.title,
        message: details.message,
        targetAt: details.target.toISOString(),
        remainingMs: Math.max(0, details.target.getTime() - now.getTime()),
      });
      return;
    }

    // The Daily Dashboard's Today and Next Up cards.
    //
    // Deliberately not /api/countdowns. That route is this page's whole payload
    // — every bucket, notes and all — and a dashboard card had no business
    // depending on it. This one answers the narrower question and hands back
    // only the fields a row draws, so the page here can grow without moving
    // anything on the dashboard.
    //
    // This projection includes personal titles and next actions. It is consumed
    // server-to-server by Main Hub, so reuse the existing machine token rather
    // than exposing it as an anonymous read.
    if (pathname === '/api/widgets/today') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        sendJson(res, 405, { error: 'Only GET is supported for the today widget.' });
        return;
      }
      if (!requireShortcutsAuth(req, res, parsedUrl)) return;

      const now = new Date();
      const payload = await buildCountdownsPayload({ now, keepEvents: true, includeCalendarCountdowns: true });
      const limit = Number.parseInt(parsedUrl.searchParams.get('limit') || '', 10);
      const month = `${now.getMonth() + 1}`.padStart(2, '0');
      const day = `${now.getDate()}`.padStart(2, '0');

      sendJson(res, 200, {
        now: now.toISOString(),
        // This server pins TZ to APP_TIMEZONE at boot, so "today" here is the
        // same day the dashboard means without either side converting anything.
        timezone: process.env.TZ,
        date: `${now.getFullYear()}-${month}-${day}`,
        ...countdowns.selectWidgetToday(payload, { limit }),
        // Today's whole calendar, outside the countdown cap. `calendar` says
        // whether an empty list means a free day or a broken sync.
        events: countdowns.selectTodayEvents(payload.calendarEvents, now),
        // The calendar's separate marker layer includes countdowns and reset
        // timers. It stays whole even when the next-up list is capped.
        calendarCountdowns: payload.calendarCountdowns,
        calendar: payload.calendar.state,
      });
      return;
    }

    // The Calendar's Countdowns layer: every countdown and Countdown Timer
    // occurrence inside the range on screen. A read-only projection of the
    // two stores - it never runs the migrations /api/countdowns does, never
    // rolls a timer forward and never sends anything - and it carries no
    // webhook URL and no notes.
    if (req.method === 'GET' && pathname === '/api/calendar/countdowns') {
      if (!requireDropsAuth(res, req)) return;
      const now = new Date();
      const range = calendarCountdowns.parseRange(
        parsedUrl.searchParams.get('from'),
        parsedUrl.searchParams.get('to'),
        now
      );
      if (!range.ok) {
        sendJson(res, 400, { error: range.error });
        return;
      }
      const [storedCountdowns, storedTimers, categories] = await Promise.all([
        storage.listCountdowns(),
        loadResetTimers(storage),
        loadCountdownCategories(storage),
      ]);
      sendJson(res, 200, {
        ...calendarCountdowns.buildCalendarCountdowns({
          countdowns: storedCountdowns,
          timers: storedTimers,
          categories,
          from: range.from,
          to: range.to,
          now,
          includeInactive: parsedUrl.searchParams.get('inactive') === '1',
        }),
        timezone: process.env.TZ,
      });
      return;
    }

    // The Calendar's Wellness layer: the Wellness Tracker's workout rota and
    // Nutri-Mind's planned meals, read from those apps for the range on
    // screen. Nothing is stored here or written to Google; the diet sync code
    // stays in this process and only titles and lines come back.
    if (req.method === 'GET' && pathname === '/api/calendar/wellness') {
      if (!requireDropsAuth(res, req)) return;
      const now = new Date();
      const range = calendarCountdowns.parseRange(
        parsedUrl.searchParams.get('from'),
        parsedUrl.searchParams.get('to'),
        now
      );
      if (!range.ok) {
        sendJson(res, 400, { error: range.error });
        return;
      }
      sendJson(res, 200, {
        ...(await wellnessReader.read({ from: range.from, to: range.to, now, deployed: IS_DEPLOYED })),
        timezone: process.env.TZ,
        googleSync: {
          auto: WELLNESS_SYNC_INTERVAL_MS > 0,
          intervalMs: WELLNESS_SYNC_INTERVAL_MS,
          paused: await loadWellnessPause(storage),
          last: lastWellnessSync,
        },
      });
      return;
    }

    // Pause or resume workouts and/or meals on the calendar. Pausing deletes
    // that source's Google events from today on and writes nothing new for it;
    // resuming writes the week back. Either way a pass runs straight away, so
    // the calendar changes now rather than in up to 15 minutes. Fields left out
    // keep their state.
    if (req.method === 'PUT' && pathname === '/api/calendar/wellness/sync/pause') {
      if (!requireDropsAuth(res, req)) return;
      const input = await readJsonBody(req);
      if (!input || typeof input !== 'object' || Array.isArray(input)) {
        sendJson(res, 400, { error: 'Send { "workout": true|false, "meals": true|false }.' });
        return;
      }
      const current = await loadWellnessPause(storage);
      const next = { ...current };
      for (const key of ['workout', 'meals']) {
        if (!(key in input)) continue;
        if (typeof input[key] !== 'boolean') {
          sendJson(res, 400, { error: `${key} must be true or false.` });
          return;
        }
        next[key] = input[key];
      }
      const saved = await saveWellnessPause(storage, next);
      // A pass already under way read the old setting; let it finish, then
      // run one that sees the new one.
      if (wellnessSyncRunning) await wellnessSyncRunning.catch(() => {});
      const sync = await runWellnessGoogleSync();
      logWellnessSync(sync);
      sendJson(res, 200, { paused: saved, sync });
      return;
    }

    // Write this week's workouts and meals into Google now, rather than on the
    // next automatic pass. Answers with what the pass did, or why it did not run.
    if (req.method === 'POST' && pathname === '/api/calendar/wellness/sync') {
      if (!requireDropsAuth(res, req)) return;
      const result = await runWellnessGoogleSync();
      logWellnessSync(result);
      sendJson(res, result.error ? 502 : 200, result);
      return;
    }

    if (req.method === 'GET' && pathname === '/api/countdowns') {
      if (!requireDropsAuth(res, req)) return;
      sendJson(res, 200, await buildCountdownsPayload({
        includeArchived: parsedUrl.searchParams.get('archived') === '1',
        includeEvents: parsedUrl.searchParams.get('events') !== '0',
        includeShareBotReports: parsedUrl.searchParams.get('sharebot') === '1',
      }));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/countdowns') {
      if (!requireDropsAuth(res, req)) return;

      const categories = await loadCountdownCategories(storage);
      const payload = countdowns.validateCountdownInput(await readJsonBody(req), false, categories);
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const now = new Date().toISOString();
      const created = await storage.createCountdown({
        id: `countdown-${typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : Date.now()}`,
        created_at: now,
        updated_at: now,
        ...payload.value,
      });

      sendJson(res, 201, countdowns.decorateCountdown(created, new Date(), categories));
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/countdowns/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = decodeURIComponent(pathname.slice('/api/countdowns/'.length)).trim();
      if (!id) {
        sendJson(res, 400, { error: 'Countdown id is required.' });
        return;
      }

      const categories = await loadCountdownCategories(storage);
      const payload = countdowns.validateCountdownInput(await readJsonBody(req), true, categories);
      if (!payload.ok) {
        sendJson(res, 400, { error: payload.error });
        return;
      }

      const updated = await storage.updateCountdown(id, payload.value);
      if (!updated) {
        sendJson(res, 404, { error: 'Countdown not found.' });
        return;
      }

      sendJson(res, 200, countdowns.decorateCountdown(updated, new Date(), categories));
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/countdowns/')) {
      if (!requireDropsAuth(res, req)) return;

      const id = decodeURIComponent(pathname.slice('/api/countdowns/'.length)).trim();
      const deleted = await storage.deleteCountdown(id);
      if (!deleted) {
        sendJson(res, 404, { error: 'Countdown not found.' });
        return;
      }

      sendJson(res, 200, { ok: true });
      return;
    }

    // Private category registry. Deleted entries remain as tombstones so older
    // clients cannot bring a removed category back through a timer record.
    if (pathname === '/api/countdown-categories' || pathname === '/api/reminder-categories') {
      if (!requireDropsAuth(res, req)) return;
      const reminders = pathname === '/api/reminder-categories';
      const key = reminders ? 'reminder-categories.v1' : 'countdown-categories.v1';
      if (req.method === 'GET') {
        const saved = await storage.getAppSetting(key);
        sendJson(res, 200, { items: saved ? JSON.parse(saved) : null });
        return;
      }
      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        const items = body.items;
        if (!Array.isArray(items) || items.length > 200 || items.some(item =>
          !item || typeof item.id !== 'string' || !(reminders
            ? item.id.trim() === item.id && item.id.length > 0 && item.id.length <= 100 && !/[\u0000-\u001f]/.test(item.id)
            : /^[a-z0-9][a-z0-9-]{0,79}$/.test(item.id))
          || ['all', 'uncategorized'].includes(item.id)
          || typeof item.label !== 'string' || !item.label.trim() || item.label.trim().length > 60
          || typeof item.deleted !== 'boolean')
          || new Set(items.map(item => item.id)).size !== items.length) {
          sendJson(res, 400, { error: 'Provide unique categories with names of 1–60 characters.' });
          return;
        }
        const saved = await storage.getAppSetting(key);
        const previous = saved ? JSON.parse(saved) : null;
        if (JSON.stringify(body.previous ?? null) !== JSON.stringify(previous)) {
          sendJson(res, 409, { error: 'Categories changed in another browser. Reopen Manage categories and try again.' });
          return;
        }
        const clean = items.map(({ id, label, deleted }) => ({ id, label: label.trim(), deleted }));
        const activeNames = clean.filter(item => !item.deleted).map(item => item.label.toLowerCase());
        if (new Set(activeNames).size !== activeNames.length || activeNames.includes('uncategorized')) {
          sendJson(res, 400, { error: 'Each category needs a different name.' });
          return;
        }
        await storage.setAppSetting(key, JSON.stringify(clean));
        sendJson(res, 200, { items: clean });
        return;
      }
      sendJson(res, 405, { error: 'Only GET and PUT are supported.' });
      return;
    }

    // -- APP SETTINGS API ----------------------------------------
    if (pathname.startsWith('/api/settings/')) {
      const key = decodeURIComponent(pathname.slice('/api/settings/'.length).trim());
      if (!ALLOWED_APP_SETTING_KEYS.has(key)) {
        sendJson(res, 404, { error: 'Setting not found.' });
        return;
      }

      if (!requireDropsAuth(res, req)) return;

      if (req.method === 'GET') {
        sendJson(res, 200, { key, value: await storage.getAppSetting(key) });
        return;
      }

      if (req.method === 'PUT') {
        const body = await readJsonBody(req);
        const value = typeof body.value === 'string' ? body.value.trim() : '';
        if (value.length > 200) {
          sendJson(res, 400, { error: 'Setting value is too long.' });
          return;
        }
        await storage.setAppSetting(key, value);
        sendJson(res, 200, { key, value });
        return;
      }

      if (req.method === 'DELETE') {
        await storage.deleteAppSetting(key);
        sendJson(res, 200, { key, value: null });
        return;
      }
    }

    // -- GOOGLE CALENDAR API -------------------------------------

    if (req.method === 'GET' && pathname === '/api/calendar/oauth/start') {
      if (!hasGcalClientCredentials()) {
        sendJson(res, 503, {
          error: 'Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET before connecting Google Calendar.',
        });
        return;
      }
      if (!requireCalendarSetupAuth(req, res)) return;

      const redirectUri = getGcalRedirectUri(req);
      const state = createGcalOAuthState(redirectUri);
      const params = new URLSearchParams({
        client_id: process.env.GOOGLE_CLIENT_ID,
        redirect_uri: redirectUri,
        response_type: 'code',
        scope: GOOGLE_SCOPES.join(' '),
        access_type: 'offline',
        prompt: 'consent',
        include_granted_scopes: 'true',
        state,
      });
      sendJson(res, 200, {
        url: `https://accounts.google.com/o/oauth2/v2/auth?${params}`,
        redirectUri,
      });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/calendar/oauth/callback') {
      if (!hasGcalClientCredentials()) {
        sendGcalOAuthResult(res, false, 'Google OAuth client credentials are not configured.');
        return;
      }
      if (parsedUrl.searchParams.get('error')) {
        sendGcalOAuthResult(res, false, 'Google authorization was cancelled or denied.');
        return;
      }
      const code = parsedUrl.searchParams.get('code');
      const state = verifyGcalOAuthState(parsedUrl.searchParams.get('state'));
      if (!code || !state) {
        sendGcalOAuthResult(res, false, 'The authorization request expired or could not be verified.');
        return;
      }
      if (state.redirectUri !== getGcalRedirectUri(req)) {
        sendGcalOAuthResult(res, false, 'The Google OAuth redirect URI did not match the original request.');
        return;
      }

      const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET } = process.env;
      const body = new URLSearchParams({
        code,
        client_id: GOOGLE_CLIENT_ID,
        client_secret: GOOGLE_CLIENT_SECRET,
        redirect_uri: state.redirectUri,
        grant_type: 'authorization_code'
      }).toString();
      try {
        const data = await gcalHttpsRequest({
          host: 'oauth2.googleapis.com',
          path: '/token',
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' }
        }, body);
        const existingRefreshToken = await getGcalRefreshToken();
        const refreshToken = data.refresh_token || existingRefreshToken;
        if (!refreshToken) {
          sendGcalOAuthResult(res, false, 'Google did not return offline access. Revoke the app in Google Account permissions, then connect again.');
          return;
        }
        if (data.refresh_token) {
          await setStoredGcalSecret(GOOGLE_REFRESH_TOKEN_SETTING, data.refresh_token);
        }
        // A newly authorized account invalidates any sync token from the old one.
        resetGcalSyncCache();
        setGcalToken({
          access_token: data.access_token,
          expires_at: Date.now() + ((data.expires_in || 3600) - 60) * 1000,
        });
        sendGcalOAuthResult(res, true, 'Authorization is complete. You can return to Calendar.');
      } catch (error) {
        console.error('Google Calendar OAuth callback failed.', error);
        sendGcalOAuthResult(res, false, 'Google could not complete the token exchange. Check the OAuth client and redirect URI.');
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/calendar/status') {
      const activeSession = getSession(req);
      // A locked caller learns the lock state and nothing about the Google
      // connection behind it: not the last sync time, not Google's error text,
      // not this deployment's OAuth redirect. It also does not get to make the
      // server spend a token refresh against Google on every anonymous request.
      // Same rule requireOfficeAuth applies, so "locked" here means the
      // calendar routes themselves would refuse this caller.
      const gated = Boolean(PASSPHRASE_HASH) || IS_DEPLOYED;
      if (gated && !activeSession) {
        sendJson(res, 200, {
          authRequired: Boolean(PASSPHRASE_HASH),
          authenticated: false,
          locked: true,
          syncState: 'locked',
        });
        return;
      }
      const googleConfigured = hasGcalClientCredentials();
      const connected = googleConfigured && await isGcalConnected();
      // A stored refresh token is not proof it still works - check it, so the
      // UI cannot report "connected" while every call is failing.
      let tokenValid = null;
      let tokenError = null;
      if (connected) {
        try {
          await getGcalToken();
          tokenValid = true;
        } catch (error) {
          tokenValid = false;
          tokenError = describeGcalError(error);
        }
      }
      // One canonical shape. Everything else in the app - the toolbar chip, the
      // connection bar, the tests - reads these six fields; the legacy keys
      // below stay only so older clients keep working.
      let syncState = 'disconnected';
      if (!googleConfigured) syncState = 'unconfigured';
      else if (!connected) syncState = 'disconnected';
      else if (tokenValid === false) syncState = 'auth-error';
      else syncState = 'healthy';

      sendJson(res, 200, {
        configured: googleConfigured,
        connected: connected && tokenValid !== false,
        lastSyncedAt: gcalSync.lastSyncedAt,
        syncState,
        error: tokenError || null,

        // Legacy fields.
        googleConfigured,
        tokenValid,
        tokenError,
        authRequired: Boolean(PASSPHRASE_HASH),
        authenticated: Boolean(activeSession),
        redirectUri: googleConfigured ? getGcalRedirectUri(req) : null,
      });
      return;
    }

    if (req.method === 'DELETE' && pathname === '/api/calendar/oauth/connection') {
      if (!requireCalendarSetupAuth(req, res)) return;
      if (String(process.env.GOOGLE_REFRESH_TOKEN || '').trim()) {
        sendJson(res, 409, {
          error: 'GOOGLE_REFRESH_TOKEN is set by the deployment. Remove that Railway variable to disconnect it.',
        });
        return;
      }
      await deleteStoredGcalSecret(GOOGLE_REFRESH_TOKEN_SETTING);
      setGcalToken(null);
      resetGcalSyncCache();
      sendJson(res, 200, { connected: false, syncState: 'disconnected' });
      return;
    }

    if (req.method === 'GET' && pathname === '/api/calendar/events') {
      if (!requireOfficeAuth(req, res)) return;
      // The client needs to tell "nothing is scheduled" apart from "the sync
      // broke" apart from "you never connected". One explicit state does that;
      // an empty array on its own never could.
      if (!await isGcalConnected()) {
        const localEvents = await withLocalEventMeta(await storage.listCalendarEvents());
        sendJson(res, 200, {
          events: localEvents,
          googleConnected: false,
          // Blocks created inside Agent Office still exist without Google, so
          // "disconnected" and "disconnected with local work" are not the same
          // thing to show the user.
          calendarState: localEvents.length ? 'local-only' : 'disconnected',
          syncState: hasGcalClientCredentials() ? 'disconnected' : 'unconfigured',
          lastSyncedAt: null,
        });
        return;
      }
      try {
        // Google is the single source of truth once connected - locally stored
        // events are not merged in, so the calendar mirrors Google exactly.
        const googleEvents = await listGoogleCalendarEvents({
          force: parsedUrl.searchParams.get('refresh') === 'full',
        });
        sendJson(res, 200, {
          events: googleEvents,
          googleConnected: true,
          calendarState: googleEvents.length ? 'connected-with-events' : 'connected-empty',
          syncState: 'healthy',
          lastSyncedAt: gcalSync.lastSyncedAt,
        });
      } catch (error) {
        console.error('Unable to load Google Calendar events.', error);
        sendJson(res, 200, {
          events: [],
          googleConnected: true,
          calendarState: 'sync-error',
          syncState: 'error',
          lastSyncedAt: gcalSync.lastSyncedAt,
          googleError: describeGcalError(error),
        });
      }
      return;
    }

    if (req.method === 'GET' && pathname === '/api/calendar/preferences') {
      if (!requireOfficeAuth(req, res)) return;
      sendJson(res, 200, { preferences: await getSchedulingPreferences() });
      return;
    }

    if (req.method === 'PUT' && pathname === '/api/calendar/preferences') {
      if (!requireCalendarSetupAuth(req, res)) return;
      const body = await readJsonBody(req);
      const preferences = await saveSchedulingPreferences(body.preferences || body);
      sendJson(res, 200, { preferences });
      return;
    }

    if (req.method === 'POST' && pathname === '/api/calendar/schedule/suggest') {
      if (!requireOfficeAuth(req, res)) return;
      const body = await readJsonBody(req);
      sendJson(res, 200, await suggestScheduleSlots(body));
      return;
    }

    if (req.method === 'POST' && pathname === '/api/calendar/schedule/plan') {
      if (!requireOfficeAuth(req, res)) return;
      const body = await readJsonBody(req);
      const plan = await buildSchedulePlan(typeof body.text === 'string' ? body.text : '');
      if (!plan.ok) {
        sendJson(res, 400, { error: plan.error });
        return;
      }
      sendJson(res, 200, plan);
      return;
    }

    if (req.method === 'POST' && pathname === '/api/calendar/schedule/commit') {
      if (!requireCalendarSetupAuth(req, res)) return;
      const body = await readJsonBody(req);
      const blocks = Array.isArray(body.blocks) ? body.blocks : [];
      if (!blocks.length) {
        sendJson(res, 400, { error: 'No blocks to schedule.' });
        return;
      }
      sendJson(res, 201, { created: await commitScheduleBlocks(blocks) });
      return;
    }

    if (req.method === 'POST' && /^\/api\/calendar\/events\/.+\/run$/.test(pathname)) {
      if (!requireCalendarSetupAuth(req, res)) return;
      const id = decodeURIComponent(pathname.slice('/api/calendar/events/'.length, -'/run'.length));
      const body = await readJsonBody(req);
      const result = await advanceEventRun(id, body);
      sendJson(res, result.ok ? 200 : (result.statusCode || 409), result.ok ? result.value : { error: result.error });
      return;
    }

    // "Start now" - hand this block to Penny. It stays scheduled until Penny
    // claims it; nothing here marks it running.
    if (req.method === 'POST' && /^\/api\/calendar\/events\/.+\/dispatch$/.test(pathname)) {
      if (!requireCalendarSetupAuth(req, res)) return;
      const id = decodeURIComponent(pathname.slice('/api/calendar/events/'.length, -'/dispatch'.length));
      const result = await dispatchCalendarEventRun(id);
      sendJson(
        res,
        result.ok ? 202 : (result.statusCode || 409),
        result.ok ? result.value : { error: result.error, executionId: result.executionId || '' }
      );
      return;
    }

    // Cancel a submitted run that Penny has not claimed yet.
    if (req.method === 'DELETE' && /^\/api\/calendar\/events\/.+\/dispatch$/.test(pathname)) {
      if (!requireCalendarSetupAuth(req, res)) return;
      const id = decodeURIComponent(pathname.slice('/api/calendar/events/'.length, -'/dispatch'.length));
      const result = await cancelCalendarEventRun(id);
      sendJson(res, result.ok ? 200 : (result.statusCode || 409), result.ok ? result.value : { error: result.error });
      return;
    }

    // What the calendar knows about one block's execution, straight from the
    // goal rather than from the block's own copy of it.
    if (req.method === 'GET' && /^\/api\/calendar\/events\/.+\/execution$/.test(pathname)) {
      if (!requireOfficeAuth(req, res)) return;
      const id = decodeURIComponent(pathname.slice('/api/calendar/events/'.length, -'/execution'.length));
      const meta = await getEventMeta(id);
      const goal = meta.executionId ? await storage.findCalendarExecutionGoal(id) : null;
      sendJson(res, 200, {
        eventId: id,
        executionId: meta.executionId || '',
        pennySessionId: meta.pennySessionId || '',
        approvalId: meta.approvalId || '',
        runStatus: meta.runStatus || '',
        status: agentMeta.describeRun(meta),
        stale: agentMeta.isRunStale(meta),
        execution: goal
          ? {
            id: goal.id,
            state: goal.orchestration_status,
            attempts: goal.orchestration_attempts,
            claimedAt: goal.orchestration_claimed_at,
            completedAt: goal.orchestration_completed_at,
            buildApproved: goal.orchestration_build_approved,
            result: goal.orchestration_result,
            error: goal.orchestration_error,
          }
          : null,
      });
      return;
    }

    // The due sweep. Driven by the OpenClaw relay's existing poll cycle, which is
    // why this is gateway-token authenticated and there is no second scheduler.
    if (req.method === 'POST' && pathname === '/api/calendar/runs/due') {
      if (!requireGatewayToken(res, req)) return;
      sendJson(res, 200, await sweepDueCalendarRuns(new Date(), { trustCaller: true }));
      return;
    }

    if (req.method === 'GET' && pathname === '/api/calendar/agent-timeline') {
      if (!requireOfficeAuth(req, res)) return;
      sendJson(res, 200, await buildAgentTimeline());
      return;
    }

    if (req.method === 'POST' && pathname === '/api/calendar/events') {
      if (!requireOfficeAuth(req, res)) return;
      const body = await readJsonBody(req);
      if (!body.title || !body.start || !body.end) { sendJson(res, 400, { error: 'title, start, end required' }); return; }
      if (await isGcalConnected()) {
        const event = await createGoogleCalendarEvent(body);
        sendJson(res, 201, { id: event.id, gcalId: event.gcalId, event });
        return;
      }
      const id = await storage.createCalendarEvent(body);
      const meta = await patchEventMeta(id, agentMeta.normalizeMeta({
        eventKind: body.type || 'meeting',
        ...(body.meta || {}),
      }));
      sendJson(res, 201, { id, source: 'local', meta });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/calendar/series/')) {
      if (!requireOfficeAuth(req, res)) return;
      const seriesId = pathname.slice('/api/calendar/series/'.length).trim();
      if (!seriesId || !isValidRecurringSeriesId(seriesId)) {
        sendJson(res, 400, { error: 'Recurring series id is required.' });
        return;
      }
      const deleted = await storage.deleteRecurringSeries(seriesId);
      if (!deleted) {
        sendJson(res, 404, { error: 'Recurring series not found.' });
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/calendar/series/')) {
      if (!requireOfficeAuth(req, res)) return;
      const seriesId = pathname.slice('/api/calendar/series/'.length).trim();
      if (!seriesId || !isValidRecurringSeriesId(seriesId)) {
        sendJson(res, 400, { error: 'Recurring series id is required.' });
        return;
      }
      const body = await readJsonBody(req);
      const updated = await storage.patchRecurringSeries(seriesId, body);
      if (!updated) {
        sendJson(res, 404, { error: 'Recurring series not found.' });
        return;
      }
      sendJson(res, 200, { ok: true });
      return;
    }

    if (req.method === 'DELETE' && pathname.startsWith('/api/calendar/events/')) {
      if (!requireOfficeAuth(req, res)) return;
      const id = decodeURIComponent(pathname.slice('/api/calendar/events/'.length));
      // Deleting the block cancels work that has not started. Work Penny has
      // already claimed is running on another machine and is left alone - the
      // goal stays in Mission Control rather than disappearing silently.
      const pendingExecution = await serializeDispatch(() => storage.cancelCalendarExecutionGoal(id));
      const googleEventId = gcalEventIdFromRoute(id);
      const cancelledExecution = pendingExecution ? pendingExecution.id : '';
      if (googleEventId) {
        await deleteGoogleCalendarEvent(googleEventId);
        await deleteEventMeta(id);
        sendJson(res, 200, { ok: true, source: 'google', cancelledExecution });
        return;
      }
      await storage.deleteCalendarEvent(id);
      await deleteEventMeta(id);
      sendJson(res, 200, { ok: true, source: 'local', cancelledExecution });
      return;
    }

    if (req.method === 'PATCH' && pathname.startsWith('/api/calendar/events/')) {
      if (!requireOfficeAuth(req, res)) return;
      const id = decodeURIComponent(pathname.slice('/api/calendar/events/'.length));
      const body = await readJsonBody(req);
      const googleEventId = gcalEventIdFromRoute(id);
      if (googleEventId) {
        await patchGoogleCalendarEvent(googleEventId, body);
        sendJson(res, 200, { ok: true, source: 'google', meta: await getEventMeta(id) });
        return;
      }
      await storage.patchCalendarEvent(id, body);
      const metaPatch = body.meta && typeof body.meta === 'object' ? { ...body.meta } : {};
      if (body.type) metaPatch.eventKind = String(body.type);
      const meta = Object.keys(metaPatch).length ? await patchEventMeta(id, metaPatch) : await getEventMeta(id);
      sendJson(res, 200, { ok: true, source: 'local', meta });
      return;
    }


    if (req.method === 'POST' && pathname === '/api/calendar/quick-add') {
      if (!requireOfficeAuth(req, res)) return;
      if (!await isGcalConnected()) {
        sendJson(res, 503, { error: 'Google Calendar is not connected.' });
        return;
      }
      const body = await readJsonBody(req);
      const text = typeof body.text === 'string' ? body.text.trim() : '';
      if (!text) {
        sendJson(res, 400, { error: 'text is required.' });
        return;
      }
      const qs = new URLSearchParams({ text });
      const created = await gcalApiRequest(`/calendar/v3/calendars/primary/events/quickAdd?${qs}`, {
        method: 'POST',
      });
      if (created && created.id) gcalSync.upsert(created);
      // quickAdd events start as plain meetings; the Agent Assistant's planner
      // is what attaches agent/project metadata.
      sendJson(res, 201, created);
      return;
    }

    // ── Config files (per-agent workspace markdown) ────────────────
    // Today CONFIG_FILES_DIR holds a placeholder README and nothing else, which
    // is what makes this the right moment to gate it: point it at a real
    // OpenClaw workspace later and the same handler starts serving SOUL.md,
    // USER.md and MEMORY.md - the agent's instructions and the owner's context.
    if (req.method === 'GET' && pathname.startsWith('/api/config-files')) {
      if (!requireOfficeAuth(req, res, 'Unlock Agent Office to read config files.')) return;
      const CONFIG_DIR = process.env.CONFIG_FILES_DIR || path.join(__dirname, 'config-files');
      const FILE_NAMES = ['SOUL.md','IDENTITY.md','USER.md','AGENTS.md','TOOLS.md','HEARTBEAT.md','MEMORY.md'];
      const agentParam = pathname.slice('/api/config-files'.length).replace(/^\//, '').split('/')[0];

      if (!agentParam) {
        // List available agents (subdirectories)
        try {
          const entries = await fs.readdir(CONFIG_DIR, { withFileTypes: true });
          const agents = entries.filter(e => e.isDirectory()).map(e => e.name);
          sendJson(res, 200, { agents });
        } catch { sendJson(res, 200, { agents: [] }); }
        return;
      }

      // Sanitize agent name
      const safeAgent = agentParam.replace(/[^a-zA-Z0-9_-]/g, '');
      const agentDir = path.join(CONFIG_DIR, safeAgent);
      const results = {};
      await Promise.all(FILE_NAMES.map(async name => {
        try { results[name] = await fs.readFile(path.join(agentDir, name), 'utf8'); }
        catch { results[name] = null; }
      }));
      sendJson(res, 200, results);
      return;
    }

    // ------------------------------------------------------------

    // The Visitors dashboard has been removed. Old bookmarks return to Office.
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/visitors.html') {
      res.writeHead(308, { Location: '/', 'Cache-Control': 'no-store' });
      res.end();
      return;
    }

    // Keep existing bookmarks, but use a fresh canonical URL for Platform Watch.
    // This runs before the login gate so `next` also uses the canonical page.
    if ((req.method === 'GET' || req.method === 'HEAD') && pathname === '/intel-radar.html') {
      res.writeHead(308, {
        Location: `/platform-watch.html${parsedUrl.search}`,
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    const isWebsitePage = req.method === 'GET' && (pathname === '/' || pathname.endsWith('.html'));
    if (isWebsitePage && pathname !== '/login.html' && PASSPHRASE_HASH && !getSession(req)) {
      const next = `${pathname}${parsedUrl.search || ''}`;
      res.writeHead(302, {
        Location: `/login.html?next=${encodeURIComponent(next)}`,
        'Cache-Control': 'no-store',
      });
      res.end();
      return;
    }

    await handleStatic(req, res, pathname);
  } catch (error) {
    const failure = describeRequestFailure(error);
    if (failure.status >= 500) {
      console.error(`${req.method} ${pathname} failed (${failure.status}): ${describeDatabaseError(error)}`);
    }
    // Part of the answer has gone out already; writing headers again would throw.
    if (res.headersSent) {
      res.end();
      return;
    }
    sendJson(res, failure.status, { error: failure.message });
  }
});

// What a caller is told when a request fails. An unexpected error is logged by
// the handler and answered without its text, which can name tables and hosts.
function describeRequestFailure(error) {
  if (error && error.upstream === 'google') {
    // Google's 401 is about this server's access to Google. Passed on as a 401,
    // the page reads it as an expired Office session and asks for the passphrase.
    const status = !error.statusCode || error.statusCode === 401 ? 502 : error.statusCode;
    return { status, message: [error.partial, describeGcalError(error)].filter(Boolean).join(' ') };
  }
  if (error instanceof URIError) return { status: 400, message: 'Bad request.' };
  if (error && error.statusCode) return { status: error.statusCode, message: error.message || 'Request failed.' };
  if (isDatabaseUnavailable(error)) {
    return { status: 503, message: 'The database is not answering. Try again in a moment.' };
  }
  return { status: 500, message: 'Internal server error' };
}

// -- LIFECYCLE -------------------------------------------------
//
// What the process is doing, for /healthz and for shutdown. `storage` is set
// only once startup has finished, immediately before the server listens, so a
// health check can never report ready on a half-initialised instance.
const SHUTDOWN_TIMEOUT_MS = (() => {
  const configured = Number.parseInt(process.env.SHUTDOWN_TIMEOUT_MS || '', 10);
  return Number.isFinite(configured) && configured >= 100 ? Math.min(configured, 120000) : 8000;
})();
const lifecycle = {
  storage: null,
  shuttingDown: false,
  activeRequests: 0,
  timers: [],
};

function trackRequest(res) {
  lifecycle.activeRequests += 1;
  res.once('close', () => {
    lifecycle.activeRequests -= 1;
    // A keep-alive connection that just finished its last request is idle
    // now; close it so server.close() is not left waiting on it.
    if (lifecycle.shuttingDown) server.closeIdleConnections();
  });
}

// Railway calls this until it answers 2xx before sending traffic to a new
// deployment. It says only whether this instance can serve: no version, no
// configuration, and no session needed.
async function answerHealthCheck(res) {
  if (lifecycle.shuttingDown) {
    sendJson(res, 503, { ok: false, status: 'shutting_down' });
    return;
  }
  if (!lifecycle.storage) {
    sendJson(res, 503, { ok: false, status: 'starting' });
    return;
  }
  let healthy = false;
  try {
    healthy = await lifecycle.storage.checkHealth(HEALTH_CHECK_TIMEOUT_MS);
  } catch {
    healthy = false;
  }
  if (lifecycle.shuttingDown) {
    sendJson(res, 503, { ok: false, status: 'shutting_down' });
    return;
  }
  sendJson(res, healthy ? 200 : 503, { ok: healthy, database: healthy ? 'ok' : 'unavailable' });
}

// SIGTERM is how Railway retires a deployment; SIGINT is Ctrl-C locally. The
// order matters: stop taking requests and stop the timers first, so nothing
// new reaches the database; then let what is already running finish; and only
// then close the pool. Everything after the first signal is bounded by
// SHUTDOWN_TIMEOUT_MS, so a request that never ends cannot hold the exit up.
//
// Workflow verification needs nothing here: a receipt is claimed under a
// lease and only recorded once checked, so a sweep cut short is picked up
// again by the next process when the lease runs out.
let shutdownPromise = null;

function shutdown(signal) {
  if (shutdownPromise) {
    console.warn(`Agent Office: ${signal} received while already shutting down; still waiting.`);
    return shutdownPromise;
  }
  lifecycle.shuttingDown = true;
  console.log(`Agent Office: ${signal} received, shutting down (${lifecycle.activeRequests} request(s) in flight).`);

  for (const timer of lifecycle.timers) clearInterval(timer);
  lifecycle.timers = [];

  const drained = new Promise(resolve => {
    if (!server.listening) {
      resolve();
      return;
    }
    server.close(() => resolve());
    server.closeIdleConnections();
  });

  const finish = (async () => {
    await drained;
    if (resetTimerCycleInFlight) await resetTimerCycleInFlight;
    const storage = lifecycle.storage || await storageReady.catch(() => null);
    if (storage && typeof storage.close === 'function') await storage.close();
  })();

  shutdownPromise = withTimeout(finish, SHUTDOWN_TIMEOUT_MS, `shutdown did not finish within ${SHUTDOWN_TIMEOUT_MS}ms`)
    .then(() => {
      console.log('Agent Office: shutdown complete.');
      return 0;
    }, error => {
      console.error(`Agent Office: ${redactDatabaseText(error && error.message)}; exiting anyway.`);
      server.closeAllConnections();
      return 1;
    })
    .then(code => {
      process.exit(code);
    });
  return shutdownPromise;
}

process.on('SIGTERM', () => { shutdown('SIGTERM'); });
process.on('SIGINT', () => { shutdown('SIGINT'); });

storageReady.then(async storage => {
  // Before the first request, so no claim can reach an inventory goal first.
  await quarantineInventoryGoals(storage).catch(error =>
    console.error(`Could not move inventory goals out of Penny's queue: ${error.message}`));
  return storage;
}).then(storage => {
  // A signal during startup has already begun the exit; listening now would
  // only accept requests the shutdown is about to abandon.
  if (lifecycle.shuttingDown) return;
  lifecycle.storage = storage;
  server.listen(PORT, onListening.bind(null, storage));
}).catch(error => {
  console.error('Agent Office startup failed:', redactDatabaseText(error && error.message));
  process.exitCode = 1;
});

function onListening(storage) {
  console.log(`Agent Office running on port ${PORT}`);
  // Resume any verification left pending by the previous process.
  const verifier = verificationFor(storage);
  console.log(`Workflow verification: ${verifier.mode}`);
  verifier.kick();
  if (storageKind === 'postgres') {
    console.log('Dropbox storage: PostgreSQL');
  } else {
    console.log(`Dropbox storage: JSON file fallback in ${DATA_DIR}`);
  }
  console.log(`Visitors: keeping ${VISIT_RETENTION_DAYS} days of page views`);
  pruneOldVisits(storage);
  // unref'd so an idle prune timer is never the reason the process stays up.
  lifecycle.timers.push(setInterval(() => pruneOldVisits(storage), VISIT_PRUNE_INTERVAL_MS).unref());

  for (const timer of [startResetTimerProcessor(storage), startWellnessSync()]) {
    if (timer) lifecycle.timers.push(timer);
  }
  releaseFeed.startDailyRefresh();

  if (!PASSPHRASE_HASH && IS_DEPLOYED) {
    console.error(
      'Agent Office auth: NOT CONFIGURED on a deployed host — every route holding personal data '
      + 'answers 503 until DROPS_PASSPHRASE_HASH or DROPS_PASSPHRASE is set.'
    );
  } else if (!PASSPHRASE_HASH) {
    console.warn('Agent Office auth: off (development only — set DROPS_PASSPHRASE before deploying)');
  } else {
    console.log('Agent Office auth: on');
  }
  if (PASSPHRASE_HASH && IS_DEPLOYED && SESSION_SECRET.length < SESSION_SECRET_MIN_LENGTH) {
    console.error(`Agent Office sessions: NOT CONFIGURED — set SESSION_SECRET to at least ${SESSION_SECRET_MIN_LENGTH} characters.`);
  } else if (PASSPHRASE_HASH && SESSION_SECRET.length >= SESSION_SECRET_MIN_LENGTH) {
    console.log('Agent Office sessions: signed for multi-process use');
  }

  if (!SHORTCUTS_TOKEN) {
    console.log('Phone inbox: off (set SHORTCUTS_TOKEN to use /api/shortcuts/*)');
  } else if (SHORTCUTS_TOKEN.length < SHORTCUTS_TOKEN_MIN_LENGTH) {
    console.warn(`Phone inbox: disabled — SHORTCUTS_TOKEN is shorter than ${SHORTCUTS_TOKEN_MIN_LENGTH} characters.`);
  } else {
    console.log('Phone inbox: on at /api/shortcuts/*');
  }

  const auditsSummaryToken = String(process.env.AUDITS_SUMMARY_TOKEN || '').trim();
  if (!auditsSummaryToken) {
    console.log('Audit summary integration: off (set AUDITS_SUMMARY_TOKEN to serve /api/integrations/audits/summary)');
  } else if (auditsSummaryToken.length < 32) {
    console.warn('Audit summary integration: disabled — AUDITS_SUMMARY_TOKEN is shorter than 32 characters.');
  } else {
    console.log('Audit summary integration: on at /api/integrations/audits/summary');
  }
}
