'use strict';

// The study plan on the Calendar: Academic Hub's weekly rotation, drawn as one
// marker a day, read live and never written to Google.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createStudyReader, resolveConfig, studyItems } = require('../agent-office-deploy/dist/calendar-study.js');

const NOW = new Date(2026, 11, 14, 13, 0); // Monday 14 December, 1pm local
const FROM = new Date(2026, 11, 14);
const TO = new Date(2026, 11, 21);
const ENV = { ACADEMIC_HUB_BASE_URL: 'https://academics.example/', ACADEMIC_HUB_TOKEN: 'secret-token-123' };

function key(offset) {
  const d = new Date(2026, 11, 14 + offset);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Flashcards daily, the test Mon/Wed/Fri, the reading Tue/Thu/Sat.
function status(overrides = {}) {
  return {
    date: key(0),
    completed: 1,
    total: 2,
    flashcards: { planned: true, completed: true, due: 0, reviewed: 12 },
    test: { planned: true, completed: false, score: null, subject: null },
    reading: { planned: false, completed: false, language: null },
    week: Array.from({ length: 7 }, (_, i) => ({
      date: key(i),
      weekday: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i],
      plan: { flashcards: true, test: [0, 2, 4].includes(i), reading: [1, 3, 5].includes(i) },
    })),
    ...overrides,
  };
}

function fakeFetch(handler) {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, init });
    const { status: code = 200, body = status() } = handler(url, init) || {};
    return { status: code, json: async () => body };
  };
  return { calls, fetchImpl };
}

test('draws one marker a day, from today, listing what each day plans', async () => {
  const { calls, fetchImpl } = fakeFetch(() => null);
  const reader = createStudyReader({ fetchImpl });
  const result = await reader.read({ from: FROM, to: TO, now: NOW, env: ENV });
  assert.equal(result.status.state, 'ok');
  assert.equal(result.items.length, 7);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].url, `https://academics.example/api/integrations/main-hub/status?date=${key(0)}`);
  assert.equal(calls[0].init.headers.Authorization, 'Bearer secret-token-123');
  assert.equal(calls[0].init.redirect, 'manual');

  const [monday, tuesday] = result.items;
  assert.equal(monday.id, `study:${key(0)}`);
  assert.equal(monday.title, 'Flashcards · AI Daily Test');
  assert.equal(monday.subtitle, '1 of 2 done today');
  assert.deepEqual(monday.lines.map(line => line.detail), ['Done', '']);
  assert.equal(monday.blocksTime, false);
  assert.equal(new Date(monday.at).getHours(), 19);
  assert.equal(tuesday.title, 'Flashcards · Language Reading');
  assert.equal(tuesday.subtitle, '');
  // The token never reaches the browser.
  assert.equal(JSON.stringify(result).includes('secret-token-123'), false);
});

test('a rest day and days already past are not drawn', () => {
  const payload = status();
  payload.week[6].plan = { flashcards: false, test: false, reading: false };
  const later = new Date(2026, 11, 16, 9, 0); // Wednesday
  const items = studyItems(payload, { from: FROM, to: TO, now: later, base: 'https://a.example', time: '19:00' });
  assert.deepEqual(items.map(item => item.date), [key(2), key(3), key(4), key(5)]);
});

test('says why it cannot read, without guessing a plan', async () => {
  const reader = createStudyReader({ fetchImpl: async () => { throw new Error('should not be called'); } });
  const unset = await reader.read({ from: FROM, to: TO, now: NOW, env: {} });
  assert.equal(unset.status.state, 'not_configured');

  const refused = createStudyReader(fakeFetch(() => ({ status: 401, body: {} })));
  assert.equal((await refused.read({ from: FROM, to: TO, now: NOW, env: ENV })).status.state, 'auth_error');

  const old = createStudyReader(fakeFetch(() => ({ body: status({ week: undefined }) })));
  const answer = await old.read({ from: FROM, to: TO, now: NOW, env: ENV });
  assert.equal(answer.status.state, 'error');
  assert.match(answer.status.message, /no weekly plan/);
  assert.deepEqual(answer.items, []);
});

test('a deployment needs https, and a custom time is honoured', () => {
  assert.equal(resolveConfig({ ...ENV, ACADEMIC_HUB_BASE_URL: 'http://academics.example' }, { deployed: true }).ok, false);
  assert.equal(resolveConfig({ ...ENV, ACADEMIC_HUB_BASE_URL: 'http://127.0.0.1:4000' }, { deployed: true }).ok, true);
  assert.equal(resolveConfig({ ...ENV, CALENDAR_STUDY_TIME: '06:30' }).time, '06:30');
  assert.equal(resolveConfig({ ...ENV, CALENDAR_STUDY_TIME: 'soon' }).time, '19:00');
});

test('the Google wellness sync is never handed study items', () => {
  const server = fs.readFileSync(path.join(__dirname, '..', 'agent-office-deploy', 'dist', 'server.js'), 'utf8');
  assert.match(server, /readWellness: range => wellnessReader\.read\(/);
  assert.doesNotMatch(server, /readWellness: range => [^\n]*studyReader/);
});
