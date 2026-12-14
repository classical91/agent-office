'use strict';

// The study plan on the Calendar — read from Academic Hub, which owns it.
//
// Academic Hub keeps a weekly rotation (flashcards, the AI test and the
// language reading, each on chosen weekdays) and reports it with its daily
// status at `GET /api/integrations/main-hub/status?date=`, behind the same
// integration token main-hub uses: which items today plans and whether each
// is done, plus the plan for today and the six days after. Nothing is copied
// into Google Calendar or this app's stores: change the rotation in Academic
// Hub and it moves here on the next load.
//
// One marker per day, at a nominal time (CALENDAR_STUDY_TIME, default 19:00):
// Academic Hub says which day, not when. Markers take no time
// (`blocksTime: false`), so scheduling ignores them, like wellness markers.
// Past days are not drawn: a plan shown for yesterday would read as a record.
//
// Served alongside workouts and meals by /api/calendar/wellness, but read by
// its own reader: the wellness Google sync never sees these items.

const DAY_MS = 24 * 60 * 60 * 1000;
const DEFAULT_TIMEOUT_MS = 6000;
const CACHE_TTL_MS = 60 * 1000;
const DEFAULT_TIME = '19:00';
const STUDY_COLOR = '#a78bfa';
const ITEMS = [
  { key: 'flashcards', text: 'Flashcards', emoji: '🗂' },
  { key: 'test', text: 'AI Daily Test', emoji: '📝' },
  { key: 'reading', text: 'Language Reading', emoji: '🗣' },
];

const SOURCE_STATES = {
  OK: 'ok',
  NOT_CONFIGURED: 'not_configured',
  AUTH_ERROR: 'auth_error',
  UNREACHABLE: 'unreachable',
  ERROR: 'error',
};

function text(value, max = 200) {
  if (value === null || value === undefined) return '';
  return String(value).trim().slice(0, max);
}

function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

function dateKey(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-');
}

/** A local Date for a `YYYY-MM-DD` key at `clock`, or null. */
function at(key, clock) {
  const day = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(key || ''));
  const time = /^(\d{1,2}):(\d{2})$/.exec(String(clock || ''));
  if (!day) return null;
  const hours = time && Number(time[1]) <= 23 ? Number(time[1]) : 19;
  const minutes = time && Number(time[2]) <= 59 ? Number(time[2]) : 0;
  return new Date(Number(day[1]), Number(day[2]) - 1, Number(day[3]), hours, minutes);
}

function isLoopback(hostname) {
  const host = String(hostname || '').replace(/^\[|\]$/g, '').toLowerCase();
  return host === 'localhost' || host === '::1' || /^127(?:\.\d{1,3}){3}$/.test(host);
}

/**
 * Academic Hub's address and token, or the reason they cannot be used. The
 * token rides on every request, so a deployment must use HTTPS; plain HTTP is
 * allowed only against loopback.
 */
function resolveConfig(env = process.env, { deployed = false } = {}) {
  const raw = text(env.ACADEMIC_HUB_BASE_URL, 500);
  const token = text(env.ACADEMIC_HUB_TOKEN, 500);
  const time = /^\d{1,2}:\d{2}$/.test(text(env.CALENDAR_STUDY_TIME, 5)) ? text(env.CALENDAR_STUDY_TIME, 5) : DEFAULT_TIME;
  if (!raw) return { ok: false, reason: 'Set ACADEMIC_HUB_BASE_URL to show this.', time };
  let url;
  try {
    url = new URL(raw);
  } catch (error) {
    return { ok: false, reason: 'ACADEMIC_HUB_BASE_URL is not a valid URL.', time };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    return { ok: false, reason: 'ACADEMIC_HUB_BASE_URL must be an http or https address.', time };
  }
  if (deployed && url.protocol !== 'https:' && !isLoopback(url.hostname)) {
    return { ok: false, reason: 'ACADEMIC_HUB_BASE_URL must use https.', time };
  }
  if (!token) return { ok: false, reason: 'Set ACADEMIC_HUB_TOKEN to show this.', time };
  return { ok: true, base: url.origin + url.pathname.replace(/\/+$/, ''), token, time };
}

/**
 * One marker per planned day in [from, to), from today onward. Today's lines
 * say what is already done; later days only what is planned.
 */
function studyItems(payload, { from, to, now, base, time }) {
  const week = Array.isArray(payload && payload.week) ? payload.week : [];
  const today = dateKey(now);
  const floor = startOfDay(now).getTime();
  return week.slice(0, 14).map(day => {
    const key = text(day && day.date, 10);
    const plan = day && day.plan && typeof day.plan === 'object' ? day.plan : {};
    const when = at(key, time);
    if (!when) return null;
    const dayStart = startOfDay(when).getTime();
    if (dayStart < floor || dayStart < startOfDay(from).getTime() || dayStart >= to.getTime()) return null;
    const planned = ITEMS.filter(item => plan[item.key] === true);
    if (!planned.length) return null;
    const isToday = key === today;
    const lines = planned.map(item => {
      const section = isToday && payload[item.key] && typeof payload[item.key] === 'object' ? payload[item.key] : null;
      const done = Boolean(section && section.completed === true);
      return { emoji: item.emoji, text: item.text, detail: done ? 'Done' : '' };
    });
    const doneCount = lines.filter(line => line.detail === 'Done').length;
    return {
      id: `study:${key}`,
      source: 'study',
      date: key,
      title: planned.map(item => item.text).join(' · '),
      subtitle: isToday ? `${doneCount} of ${planned.length} done today` : '',
      label: 'Study',
      emoji: '📚',
      at: when.toISOString(),
      lines,
      color: STUDY_COLOR,
      state: isToday && doneCount === planned.length ? 'passed' : (when.getTime() < now.getTime() ? 'passed' : 'upcoming'),
      href: base,
      appLabel: 'Academic Hub',
      blocksTime: false,
    };
  }).filter(Boolean);
}

function failureState(error) {
  if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
    return { state: SOURCE_STATES.UNREACHABLE, message: 'timed out' };
  }
  const code = (error && error.cause && error.cause.code) || '';
  if (code) return { state: SOURCE_STATES.UNREACHABLE, message: text(code, 60) };
  return { state: SOURCE_STATES.ERROR, message: text((error && error.message) || 'failed', 300) };
}

/**
 * A reader that keeps a good answer for a minute, so switching views does
 * not re-ask Academic Hub every time. A failure is asked again next load.
 */
function createStudyReader(options = {}) {
  const fetchImpl = options.fetchImpl || globalThis.fetch;
  const ttlMs = Number.isFinite(options.ttlMs) ? options.ttlMs : CACHE_TTL_MS;
  const timeoutMs = Number.isFinite(options.timeoutMs) ? options.timeoutMs : DEFAULT_TIMEOUT_MS;
  const cache = new Map();

  async function read({ from, to, now = new Date(), env = process.env, deployed = false }) {
    const config = resolveConfig(env, { deployed });
    if (!config.ok) {
      return { items: [], status: { state: SOURCE_STATES.NOT_CONFIGURED, message: config.reason } };
    }
    // Nothing on screen from today onward: no need to ask.
    if (to.getTime() <= startOfDay(now).getTime() || from.getTime() >= startOfDay(now).getTime() + 7 * DAY_MS) {
      return { items: [], status: { state: SOURCE_STATES.OK, message: '' } };
    }
    const url = `${config.base}/api/integrations/main-hub/status?date=${dateKey(now)}`;
    try {
      let payload;
      const hit = cache.get(url);
      if (hit && Date.now() - hit.at < ttlMs) {
        payload = hit.payload;
      } else {
        const response = await fetchImpl(url, {
          method: 'GET',
          // The token is on this request; a redirect must not carry it elsewhere.
          redirect: 'manual',
          headers: { Accept: 'application/json', Authorization: `Bearer ${config.token}` },
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (response.status === 401 || response.status === 403) {
          cache.delete(url);
          return { items: [], status: { state: SOURCE_STATES.AUTH_ERROR, message: 'Academic Hub refused ACADEMIC_HUB_TOKEN.' } };
        }
        if (response.status < 200 || response.status >= 300) {
          cache.delete(url);
          return { items: [], status: { state: SOURCE_STATES.ERROR, message: `Academic Hub answered ${response.status}` } };
        }
        payload = await response.json();
        cache.set(url, { at: Date.now(), payload });
      }
      if (!payload || !Array.isArray(payload.week)) {
        return {
          items: [],
          status: { state: SOURCE_STATES.ERROR, message: 'Academic Hub sent no weekly plan; it may need updating.' },
        };
      }
      return {
        items: studyItems(payload, { from, to, now, base: config.base, time: config.time }),
        status: { state: SOURCE_STATES.OK, message: '' },
      };
    } catch (error) {
      return { items: [], status: failureState(error) };
    }
  }

  return { read, clear: () => cache.clear() };
}

module.exports = { createStudyReader, resolveConfig, studyItems, SOURCE_STATES, STUDY_COLOR };
