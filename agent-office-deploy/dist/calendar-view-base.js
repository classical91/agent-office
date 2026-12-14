(function () {
  // The day and week grids cover the whole day so nothing can fall outside the
  // drawn window, and one hour is a readable band rather than a screenful — at
  // 200px an hour a laptop showed about three hours at a time.
  const ROW_HEIGHT = 56;
  const HOUR_START = 0;
  const HOUR_END = 24;
  // Where the grid parks itself when a day has no events to scroll to.
  const DEFAULT_SCROLL_HOUR = 8;
  const MIN_WINDOW_MINUTES = 45;
  const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
  const PRIORITY_RANK = { normal: 1, high: 2, urgent: 3 };
  const TYPE_META = {
    meeting: {
      label: 'Meeting',
      color: '#a5b4fc',
      surface: 'rgba(99, 102, 241, 0.18)',
      border: 'rgba(129, 140, 248, 0.45)',
      dot: '#818cf8'
    },
    task: {
      label: 'Task',
      color: '#86efac',
      surface: 'rgba(34, 197, 94, 0.18)',
      border: 'rgba(74, 222, 128, 0.40)',
      dot: '#4ade80'
    },
    deadline: {
      label: 'Deadline',
      color: '#fdba74',
      surface: 'rgba(249, 115, 22, 0.18)',
      border: 'rgba(251, 146, 60, 0.42)',
      dot: '#fb923c'
    },
    reminder: {
      label: 'Reminder',
      color: '#67e8f9',
      surface: 'rgba(6, 182, 212, 0.18)',
      border: 'rgba(34, 211, 238, 0.40)',
      dot: '#22d3ee'
    },
    automation: {
      label: 'Automation',
      color: '#d8b4fe',
      surface: 'rgba(168, 85, 247, 0.18)',
      border: 'rgba(192, 132, 252, 0.40)',
      dot: '#c084fc'
    },
    focus: {
      label: 'Focus',
      color: '#93c5fd',
      surface: 'rgba(59, 130, 246, 0.18)',
      border: 'rgba(96, 165, 250, 0.40)',
      dot: '#60a5fa'
    },
    // Agent-owned kinds. These are what make the calendar an Agent Office
    // surface rather than a Google Calendar clone.
    'agent-run': {
      label: 'Agent run',
      color: '#fde68a',
      surface: 'rgba(245, 158, 11, 0.18)',
      border: 'rgba(251, 191, 36, 0.42)',
      dot: '#fbbf24'
    },
    review: {
      label: 'Review',
      color: '#f9a8d4',
      surface: 'rgba(236, 72, 153, 0.18)',
      border: 'rgba(244, 114, 182, 0.42)',
      dot: '#f472b6'
    }
  };

  // Where an event came from beats what kind of event it is. Everything the
  // Wellness Tracker, Nutri-Mind or Planning puts on the calendar wears one
  // colour per source - the Google copy, the marker and the agenda row alike -
  // so a week of workouts reads as workouts instead of a rainbow of plan-day
  // colours and event types. Green and amber match the Google colours the
  // wellness sync writes (Basil, Banana).
  const CATEGORY_META = {
    workout: {
      label: 'Workout',
      color: '#86efac',
      surface: 'rgba(34, 197, 94, 0.20)',
      border: 'rgba(34, 197, 94, 0.55)',
      dot: '#22c55e'
    },
    diet: {
      label: 'Diet',
      color: '#fcd34d',
      surface: 'rgba(245, 158, 11, 0.20)',
      border: 'rgba(245, 158, 11, 0.55)',
      dot: '#f59e0b'
    },
    planning: {
      label: 'Planning',
      color: '#99f6e4',
      surface: 'rgba(20, 184, 166, 0.20)',
      border: 'rgba(45, 212, 191, 0.55)',
      dot: '#2dd4bf'
    },
    study: {
      label: 'Study',
      color: '#ddd6fe',
      surface: 'rgba(139, 92, 246, 0.20)',
      border: 'rgba(167, 139, 250, 0.55)',
      dot: '#a78bfa'
    }
  };

  // The source category of a calendar event, or '' for an ordinary event.
  function eventCategory(event) {
    if (!event) return '';
    const key = String(event.wellnessKey || '');
    if (key.indexOf('workout:') === 0) return 'workout';
    if (key.indexOf('meal:') === 0) return 'diet';
    const meta = event.meta || {};
    if (meta.planningItemId) return 'planning';
    return '';
  }

  // The colours an event is drawn in: its source's when it has one, its
  // type's otherwise.
  function eventStyle(event) {
    return CATEGORY_META[eventCategory(event)] || TYPE_META[event && event.type] || TYPE_META.meeting;
  }

  function wellnessCategory(item) {
    if (item && item.source === 'study') return 'study';
    return item && item.source === 'meal' ? 'diet' : 'workout';
  }

  function startOfDay(date) {
    const d = new Date(date);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  function withTime(date, hour, minute) {
    const d = startOfDay(date);
    d.setHours(hour, minute || 0, 0, 0);
    return d;
  }

  function addDays(date, days) {
    const d = new Date(date);
    d.setDate(d.getDate() + days);
    return d;
  }

  function addMonths(date, months) {
    const d = new Date(date);
    d.setMonth(d.getMonth() + months);
    return d;
  }

  function addMinutes(date, minutes) {
    return new Date(date.getTime() + minutes * 60000);
  }

  function startOfWeek(date) {
    const d = startOfDay(date);
    const day = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - day);
    return d;
  }

  function formatLocalIso(date) {
    const d = new Date(date);
    const pad = value => String(value).padStart(2, '0');
    return [
      d.getFullYear(),
      pad(d.getMonth() + 1),
      pad(d.getDate())
    ].join('-') + 'T' + [pad(d.getHours()), pad(d.getMinutes())].join(':');
  }

  function parseLocalIso(value) {
    return new Date(value);
  }

  function dateKey(value) {
    const d = value instanceof Date ? value : parseLocalIso(value);
    return formatLocalIso(d).slice(0, 10);
  }

  function parseDateKey(value) {
    return new Date(value + 'T00:00');
  }

  function sameDay(a, b) {
    return dateKey(a) === dateKey(b);
  }

  function sameMonth(a, b) {
    const da = a instanceof Date ? a : parseLocalIso(a);
    const db = b instanceof Date ? b : parseLocalIso(b);
    return da.getFullYear() === db.getFullYear() && da.getMonth() === db.getMonth();
  }

  function compareEvents(a, b) {
    return parseLocalIso(a.start) - parseLocalIso(b.start);
  }

  function compareTasks(a, b) {
    if (PRIORITY_RANK[b.priority] !== PRIORITY_RANK[a.priority]) {
      return PRIORITY_RANK[b.priority] - PRIORITY_RANK[a.priority];
    }
    return parseLocalIso(a.due) - parseLocalIso(b.due);
  }

  function durationMinutes(item) {
    const start = parseLocalIso(item.start);
    const end = parseLocalIso(item.end);
    return Math.round((end - start) / 60000);
  }

  // en-CA renders "3:00 p.m."; the periods read as noise once the label sits
  // beside a title, so the calendar uses the plain "3:00 PM" form everywhere.
  function formatTime(date) {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: '2-digit'
    }).format(date);
  }

  // Month pills share one line with the title, so an on-the-hour event drops
  // the ":00" and keeps the width for the title.
  function formatPillTime(date) {
    return new Intl.DateTimeFormat('en-US', {
      hour: 'numeric',
      minute: date.getMinutes() ? '2-digit' : undefined
    }).format(date);
  }

  function formatShortDate(date) {
    return new Intl.DateTimeFormat('en-CA', {
      month: 'short',
      day: 'numeric'
    }).format(date);
  }

  function formatLongDate(date) {
    return new Intl.DateTimeFormat('en-CA', {
      weekday: 'long',
      month: 'long',
      day: 'numeric'
    }).format(date);
  }

  function formatRange(start, end) {
    return formatTime(start) + ' - ' + formatTime(end);
  }

  function formatTimeInput(value) {
    const date = value instanceof Date ? value : parseLocalIso(value);
    const pad = amount => String(amount).padStart(2, '0');
    return pad(date.getHours()) + ':' + pad(date.getMinutes());
  }

  function combineInputDateTime(dateValue, timeValue) {
    if (!dateValue || !timeValue) return null;
    const combined = new Date(dateValue + 'T' + timeValue);
    return Number.isNaN(combined.getTime()) ? null : combined;
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function timezoneLabel() {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Local';
    const sample = new Intl.DateTimeFormat('en-CA', {
      timeZoneName: 'short'
    }).formatToParts(new Date()).find(part => part.type === 'timeZoneName');
    return zone + (sample ? ' / ' + sample.value : '');
  }

  function relativeCountdown(date) {
    const diff = Math.round((date - new Date()) / 3600000);
    if (Math.abs(diff) < 1) return 'Soon';
    if (diff > 0 && diff < 24) return 'In ' + diff + 'h';
    if (diff <= 0 && diff > -24) return Math.abs(diff) + 'h ago';
    const days = Math.round(diff / 24);
    return days > 0 ? 'In ' + days + 'd' : Math.abs(days) + 'd ago';
  }

  let uidCount = 0;
  function uid(prefix) {
    uidCount += 1;
    return prefix + '_' + uidCount;
  }

  function makeEvent(baseDate, offsetDays, startHour, startMinute, endHour, endMinute, extra) {
    return Object.assign({
      id: uid('evt'),
      title: 'Untitled event',
      type: 'meeting',
      start: formatLocalIso(withTime(addDays(baseDate, offsetDays), startHour, startMinute)),
      end: formatLocalIso(withTime(addDays(baseDate, offsetDays), endHour, endMinute)),
      notes: '',
      attachments: []
    }, extra || {});
  }

  function makeTask(baseDate, offsetDays, hour, minute, extra) {
    return Object.assign({
      id: uid('tsk'),
      title: 'Untitled task',
      duration: 60,
      due: formatLocalIso(withTime(addDays(baseDate, offsetDays), hour, minute || 0)),
      priority: 'normal',
      done: false,
      notes: '',
      tags: []
    }, extra || {});
  }

  function seedState() {
    const today = startOfDay(new Date());
    // No seeded events: everything comes from Google via /api/calendar/events.
    const events = [];
    events.sort(compareEvents);

    const tasks = [].sort(compareTasks);

    const upcoming = events.find(event => parseLocalIso(event.end) >= new Date());

    return {
      today,
      cursorDate: today,
      selectedDate: today,
      selectedEventId: upcoming ? upcoming.id : null,
      editingEventId: null,
      editDraft: null,
      creatingEvent: false,
      view: 'month',
      search: '',
      command: 'call client next Tuesday at 2pm',
      flash: null,
      flashTimer: null,
      draggedTaskId: null,
      filters: Object.keys(TYPE_META).reduce((acc, key) => {
        acc[key] = true;
        return acc;
      }, {}),
      events,
      tasks,
      gcalFetchStarted: false,
      gcalConfigured: false,
      gcalError: null,
      // Explicit states instead of "no events means something is wrong". An
      // empty connected calendar and a broken sync look identical otherwise.
      calendarState: 'loading',
      syncState: 'loading',
      lastSyncedAt: null,
      // Agent Timeline lanes: which slice of the calendar is on screen.
      lane: 'all',
      agentFilter: '',
      projectFilter: '',
      // Filled in from /api/calendar/preferences; the defaults here only cover
      // the first paint.
      preferences: null,
      // The Countdowns layer: markers projected from the countdown and timer
      // stores by /api/calendar/countdowns. Loaded on its own so it stays up
      // when Google is down, and kept apart from `events` so nothing that
      // edits, deletes, dispatches or looks for free time can reach it.
      showCountdowns: readCountdownPreference(),
      countdownItems: [],
      countdownUpcoming: [],
      countdownStatus: 'idle',
      countdownError: null,
      countdownRangeKey: null,
      selectedCountdownId: null,
      // Countdown categories filtered off the calendar, and whether the row of
      // category chips is open.
      hiddenCountdownCategories: readHiddenCountdownCategories(),
      countdownFilterOpen: false,
      // The Wellness layer: workouts from the Wellness Tracker and meals from
      // Nutri-Mind, read by /api/calendar/wellness. Kept apart from `events`
      // for the same reason as countdowns: nothing that edits, deletes or looks
      // for free time can reach it.
      showWellness: readWellnessPreference(),
      wellnessItems: [],
      wellnessSources: null,
      wellnessStatus: 'idle',
      wellnessError: null,
      wellnessRangeKey: null,
      selectedWellnessId: null,
      // How the last write into Google went (/api/calendar/wellness/sync).
      wellnessGoogleSync: null,
      wellnessSyncing: false,
      wellnessPauseSaving: false
    };
  }

  // "Synced 2 min ago" - a status the toolbar can show without the user having
  // to open anything.
  function relativeTime(value) {
    if (!value) return '';
    const then = new Date(value);
    if (Number.isNaN(then.getTime())) return '';
    const seconds = Math.max(0, Math.round((Date.now() - then.getTime()) / 1000));
    if (seconds < 45) return 'just now';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return minutes + ' min ago';
    const hours = Math.round(minutes / 60);
    if (hours < 24) return hours + (hours === 1 ? ' hour ago' : ' hours ago');
    return Math.round(hours / 24) + ' days ago';
  }

  // Upper bound on pills drawn into one month cell; fitMonthCells() trims this
  // down to whatever the row height actually allows.
  const MONTH_PILL_CAP = 8;

  const LANES = [
    { id: 'all', label: 'Calendar' },
    { id: 'agent-runs', label: 'Agent runs' },
    { id: 'automations', label: 'Automations' },
    { id: 'deadlines', label: 'Deadlines' },
    { id: 'waiting', label: 'Waiting for me' },
    { id: 'completed', label: 'Completed outputs' }
  ];

  function eventMeta(event) {
    return (event && event.meta) || {};
  }

  function matchesLane(event) {
    const meta = eventMeta(event);
    switch (state.lane) {
      case 'agent-runs':
        return Boolean(meta.agentId) || meta.executionMode === 'agent-run' || meta.eventKind === 'agent-run';
      case 'automations':
        return event.type === 'automation' || meta.eventKind === 'automation';
      case 'deadlines':
        return event.type === 'deadline' || meta.eventKind === 'deadline';
      case 'waiting':
        return meta.runStatus === 'needs_input';
      case 'completed':
        return meta.runStatus === 'completed';
      default:
        return true;
    }
  }

  function matchesAgentFilters(event) {
    const meta = eventMeta(event);
    if (state.agentFilter && meta.agentId !== state.agentFilter) return false;
    if (state.projectFilter && meta.projectId !== state.projectFilter) return false;
    return true;
  }

  function knownAgentIds() {
    const seen = [];
    state.events.forEach(event => {
      const id = eventMeta(event).agentId;
      if (id && seen.indexOf(id) === -1) seen.push(id);
    });
    return seen.sort();
  }

  function knownProjectIds() {
    const seen = [];
    state.events.forEach(event => {
      const id = eventMeta(event).projectId;
      if (id && seen.indexOf(id) === -1) seen.push(id);
    });
    return seen.sort();
  }

  const RUN_LABELS = {
    scheduled: 'Scheduled',
    running: 'Running',
    needs_input: 'Needs input',
    completed: 'Completed',
    failed: 'Failed'
  };

  // A run whose heartbeat aged out has not failed - nobody knows what it did.
  // Matches RUN_STALE_MS on the server.
  const RUN_STALE_MS = 20 * 60 * 1000;

  function isRunStale(meta) {
    if (!meta || meta.runStatus !== 'running' || !meta.runHeartbeatAt) return false;
    const beat = new Date(meta.runHeartbeatAt);
    if (Number.isNaN(beat.getTime())) return false;
    return Date.now() - beat.getTime() > RUN_STALE_MS;
  }

  function runLabel(meta) {
    if (meta.runStatus === 'running' && isRunStale(meta)) return 'Execution status unknown';
    // Waiting on an approval and waiting on an answer both park the run on
    // Jason, but they ask for different things.
    if (meta.runStatus === 'needs_input' && meta.approvalId) return 'Needs approval';
    return RUN_LABELS[meta.runStatus] || meta.runStatus;
  }

  // The single line that turns a calendar block into a status readout:
  // "Running · 18 minutes elapsed · 3 findings".
  function runStatusLine(event) {
    const meta = eventMeta(event);
    if (!meta.runStatus) return '';
    const parts = [runLabel(meta)];
    if (meta.runStartedAt) {
      const started = new Date(meta.runStartedAt);
      if (!Number.isNaN(started.getTime())) {
        const until = meta.runEndedAt ? new Date(meta.runEndedAt) : new Date();
        const minutes = Math.max(0, Math.round((until.getTime() - started.getTime()) / 60000));
        parts.push(minutes + (meta.runEndedAt ? ' minutes total' : ' minutes elapsed'));
      }
    }
    if (meta.runFindings) parts.push(meta.runFindings + ' findings');
    if (meta.runProgress) parts.push(meta.runProgress);
    return parts.join(' · ');
  }


  // ─── Countdowns layer ─────────────────────────────────────────────────────
  //
  // Countdowns and Countdown Timers drawn on the dates they land. They are
  // markers, not blocks: they take no time, they are not Google events, and
  // the only thing a marker can do is open its own countdown, where it is
  // edited. Viewing one never starts a run, sends a notification, or writes to
  // the timer store.

  const COUNTDOWN_PREF_KEY = 'ao-calendar-countdowns';
  const COUNTDOWN_HIDDEN_KEY = 'ao-calendar-countdown-hidden';
  // Lanes that slice the calendar by agent work have no countdowns in them.
  const COUNTDOWN_LANES = ['all', 'deadlines'];
  let countdownTicket = 0;

  function readCountdownPreference() {
    try {
      return localStorage.getItem(COUNTDOWN_PREF_KEY) !== 'off';
    } catch (error) {
      return true;
    }
  }

  function writeCountdownPreference(on) {
    try {
      localStorage.setItem(COUNTDOWN_PREF_KEY, on ? 'on' : 'off');
    } catch (error) {
      // The toggle still works for this visit.
    }
  }

  function readHiddenCountdownCategories() {
    try {
      const saved = JSON.parse(localStorage.getItem(COUNTDOWN_HIDDEN_KEY) || '[]');
      return Array.isArray(saved) ? saved.filter(id => typeof id === 'string') : [];
    } catch (error) {
      return [];
    }
  }

  function writeHiddenCountdownCategories(ids) {
    try {
      localStorage.setItem(COUNTDOWN_HIDDEN_KEY, JSON.stringify(ids));
    } catch (error) {
      // The filter still works for this visit.
    }
  }

  // The dates on screen, so a month grid asks for its six weeks and an agenda
  // for its fortnight.
  function countdownRange() {
    if (state.view === 'month') {
      const from = monthMatrix(state.cursorDate)[0];
      return { from, to: addDays(from, 42) };
    }
    if (state.view === 'week') {
      const from = startOfWeek(state.cursorDate);
      return { from, to: addDays(from, 7) };
    }
    if (state.view === 'agenda') return { from: state.selectedDate, to: addDays(state.selectedDate, 14) };
    return { from: state.selectedDate, to: addDays(state.selectedDate, 1) };
  }

  async function loadCountdowns(force) {
    const range = countdownRange();
    const key = range.from.toISOString() + '|' + range.to.toISOString();
    if (!force && key === state.countdownRangeKey) return;
    state.countdownRangeKey = key;
    const ticket = ++countdownTicket;
    if (!state.countdownItems.length && state.countdownStatus !== 'ready') state.countdownStatus = 'loading';
    try {
      const query = '?from=' + encodeURIComponent(range.from.toISOString()) + '&to=' + encodeURIComponent(range.to.toISOString());
      const resp = await fetch('/api/calendar/countdowns' + query, { credentials: 'same-origin' });
      if (ticket !== countdownTicket) return;
      if (resp.status === 401) {
        state.countdownStatus = 'locked';
        state.countdownItems = [];
        state.countdownUpcoming = [];
        render();
        return;
      }
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      if (ticket !== countdownTicket) return;
      state.countdownItems = Array.isArray(data.items) ? data.items : [];
      state.countdownUpcoming = Array.isArray(data.upcoming) ? data.upcoming : [];
      state.countdownStatus = 'ready';
      state.countdownError = null;
      if (state.selectedCountdownId && !findCountdown(state.selectedCountdownId)) state.selectedCountdownId = null;
      render();
    } catch (error) {
      if (ticket !== countdownTicket) return;
      // The range key stays set, so render() does not retry in a loop; Retry,
      // navigation and returning to the tab all ask again.
      state.countdownStatus = 'error';
      state.countdownError = error && error.message ? error.message : String(error);
      render();
    }
  }

  function countdownMatchesSearch(item, term) {
    if (!term) return true;
    return [item.title, item.rotation, item.nextAction, item.categoryLabel]
      .join(' ')
      .toLowerCase()
      .includes(term);
  }

  function countdownCategoryShown(item) {
    return state.hiddenCountdownCategories.indexOf(item.category) === -1;
  }

  // Everything the layer would draw before the category filter, so the filter
  // chips can still count what they hide.
  function countdownsBeforeCategoryFilter() {
    if (!state.showCountdowns) return [];
    if (COUNTDOWN_LANES.indexOf(state.lane) === -1) return [];
    if (state.agentFilter || state.projectFilter) return [];
    const term = state.search.trim().toLowerCase();
    return state.countdownItems.filter(item => countdownMatchesSearch(item, term));
  }

  function visibleCountdowns() {
    return countdownsBeforeCategoryFilter().filter(countdownCategoryShown);
  }

  // One entry per category the loaded countdowns use, in first-seen order.
  function countdownCategories() {
    const counts = {};
    countdownsBeforeCategoryFilter().forEach(item => { counts[item.category] = (counts[item.category] || 0) + 1; });
    const seen = {};
    return state.countdownItems.concat(state.countdownUpcoming).reduce((list, item) => {
      if (seen[item.category]) return list;
      seen[item.category] = true;
      list.push({ id: item.category, label: item.categoryLabel || item.category, color: item.color, count: counts[item.category] || 0 });
      return list;
    }, []);
  }

  function countdownsForDate(date) {
    return visibleCountdowns().filter(item => sameDay(new Date(item.at), date));
  }

  function findCountdown(id) {
    if (!id) return null;
    return state.countdownItems.find(item => item.id === id)
      || state.countdownUpcoming.find(item => item.id === id)
      || null;
  }

  function countdownDuration(ms, long) {
    const abs = Math.abs(ms);
    const days = Math.floor(abs / 86400000);
    const hours = Math.floor((abs % 86400000) / 3600000);
    const minutes = Math.floor((abs % 3600000) / 60000);
    const unit = (count, word) => count + ' ' + word + (count === 1 ? '' : 's');
    if (long) {
      if (days) return hours ? unit(days, 'day') + ' ' + unit(hours, 'hr') : unit(days, 'day');
      if (hours) return minutes ? unit(hours, 'hr') + ' ' + unit(minutes, 'min') : unit(hours, 'hr');
      return unit(Math.max(1, minutes), 'min');
    }
    if (days) return days + 'd' + (hours && days < 10 ? ' ' + hours + 'h' : '');
    if (hours) return hours + 'h' + (minutes ? ' ' + minutes + 'm' : '');
    return Math.max(1, minutes) + 'm';
  }

  // Worked out from the clock on every call, so the label keeps moving between
  // loads. A one-off that has passed is overdue; a repeating one has simply
  // passed - its next occurrence is already on the calendar.
  function countdownLeft(at, oneOff, long) {
    const ms = Date.parse(at) - Date.now();
    if (Number.isNaN(ms)) return '';
    if (Math.abs(ms) < 60000) return long ? 'Due now' : 'now';
    if (ms < 0) {
      if (oneOff) return long ? 'Overdue by ' + countdownDuration(ms, true) : 'overdue';
      return long ? 'Passed ' + countdownDuration(ms, true) + ' ago' : 'passed';
    }
    return long ? 'In ' + countdownDuration(ms, true) : countdownDuration(ms, false);
  }

  function countdownLeftSpan(item, long) {
    const oneOff = item.repeat === 'none';
    return '<span class="calendar-countdown-left" data-countdown-at="' + escapeHtml(item.at) + '"'
      + ' data-countdown-oneoff="' + (oneOff ? '1' : '0') + '"'
      + (long ? ' data-countdown-long="1"' : '') + '>'
      + escapeHtml(countdownLeft(item.at, oneOff, long))
      + '</span>';
  }

  function countdownTitle(item) {
    return item.title + (item.rotation ? ' · ' + item.rotation : '');
  }

  function countdownClasses(base, item) {
    return base + ' is-' + escapeHtml(item.state || 'upcoming')
      + (item.weekendQuiet ? ' is-quiet' : '')
      + (state.selectedCountdownId === item.id ? ' active' : '');
  }

  // Ids come from records the browser wrote, so they travel in a data
  // attribute rather than being spliced into an inline script.
  function countdownClick(jump) {
    return ' onclick="event.stopPropagation();CAL.selectCountdown(this.dataset.countdownId' + (jump ? ', true' : '') + ')"';
  }

  function renderCountdownPill(item) {
    const at = new Date(item.at);
    return '<button type="button" class="' + countdownClasses('calendar-event small calendar-countdown-pill', item) + '"'
      + ' style="--countdown-color:' + escapeHtml(item.color) + ';"'
      + ' data-countdown-id="' + escapeHtml(item.id) + '"' + countdownClick(false)
      + ' title="' + escapeHtml('Countdown · ' + formatTime(at) + ' · ' + countdownTitle(item)) + '">'
      + '<span class="calendar-countdown-glyph" aria-hidden="true">&#9203;</span>'
      + '<span class="calendar-event-title">' + escapeHtml(countdownTitle(item)) + '</span>'
      + countdownLeftSpan(item, false)
      + '</button>';
  }

  // A line across the day column at the moment it lands, with the label hung
  // off it. It reserves no height, so it never pushes an event aside.
  function renderCountdownMarker(item) {
    const at = new Date(item.at);
    const top = ((at.getHours() + at.getMinutes() / 60) - HOUR_START) * ROW_HEIGHT;
    return '<button type="button" class="' + countdownClasses('calendar-countdown-marker', item) + '"'
      + ' style="top:' + top + 'px;--countdown-color:' + escapeHtml(item.color) + ';"'
      + ' data-countdown-id="' + escapeHtml(item.id) + '"' + countdownClick(false)
      + ' title="' + escapeHtml('Countdown · ' + formatTime(at) + ' · ' + countdownTitle(item)) + '">'
      + '<span class="calendar-countdown-marker-label">'
      + '<span class="calendar-countdown-glyph" aria-hidden="true">&#9203;</span>'
      + '<span class="calendar-countdown-marker-title">' + escapeHtml(formatPillTime(at) + ' ' + countdownTitle(item)) + '</span>'
      + countdownLeftSpan(item, false)
      + '</span></button>';
  }

  function renderCountdownAgendaRow(item) {
    const at = new Date(item.at);
    return '<button type="button" class="' + countdownClasses('calendar-agenda-row calendar-countdown-row', item) + '"'
      + ' style="--countdown-color:' + escapeHtml(item.color) + ';"'
      + ' data-countdown-id="' + escapeHtml(item.id) + '"' + countdownClick(false) + '>'
      + '<div class="calendar-agenda-row-time">' + escapeHtml(formatTime(at)) + '</div>'
      + '<div class="calendar-agenda-row-copy"><strong>' + escapeHtml(countdownTitle(item)) + '</strong>'
      + '<span>' + escapeHtml(item.nextAction || item.repeatLabel) + ' · ' + countdownLeftSpan(item, true) + '</span>'
      + '</div>'
      + '<span class="calendar-status-chip"><span class="calendar-chip-swatch" style="background:' + escapeHtml(item.color) + '"></span>' + escapeHtml(item.categoryLabel) + '</span>'
      + '</button>';
  }

  function renderCountdownBar() {
    const on = state.showCountdowns;
    const count = on ? visibleCountdowns().length : state.countdownItems.length;
    const toggle = '<button type="button" class="calendar-lane-chip calendar-countdown-toggle' + (on ? ' active' : '') + '"'
      + ' aria-pressed="' + (on ? 'true' : 'false') + '" onclick="CAL.toggleCountdowns()"'
      + ' title="' + (on ? 'Hide countdowns from the calendar' : 'Show countdowns on the calendar') + '">'
      + '<span aria-hidden="true">&#9203;</span> Countdowns'
      + (state.countdownStatus === 'ready' ? '<span class="calendar-lane-count">' + count + '</span>' : '')
      + '</button>';
    const hiddenCount = state.hiddenCountdownCategories.length;
    const filter = on && state.countdownStatus === 'ready' && countdownCategories().length
      ? '<button type="button" class="calendar-lane-chip calendar-countdown-filter-toggle' + (state.countdownFilterOpen ? ' active' : '') + '"'
        + ' aria-expanded="' + (state.countdownFilterOpen ? 'true' : 'false') + '" onclick="CAL.toggleCountdownFilter()"'
        + ' title="Choose which countdown categories show on the calendar">'
        + 'Filter' + (hiddenCount ? '<span class="calendar-lane-count">' + hiddenCount + ' hidden</span>' : '')
        + '</button>'
      : '';
    let body = '';
    if (on) {
      if (state.countdownStatus === 'loading' || state.countdownStatus === 'idle') {
        body = '<span class="calendar-countdown-status">Loading countdowns…</span>';
      } else if (state.countdownStatus === 'locked') {
        body = '<span class="calendar-countdown-status">Unlock Agent Office to show countdowns.</span>'
          + '<button type="button" class="calendar-lane-chip" onclick="CAL.unlockCountdowns()">Unlock</button>';
      } else if (state.countdownStatus === 'error') {
        body = '<span class="calendar-countdown-status is-error">Countdowns unavailable' + (state.countdownError ? ' (' + escapeHtml(state.countdownError) + ')' : '') + '.</span>'
          + '<button type="button" class="calendar-lane-chip" onclick="CAL.loadCountdowns(true)">Retry</button>';
      } else if (!state.countdownUpcoming.filter(countdownCategoryShown).length) {
        body = '<span class="calendar-countdown-status">' + (state.countdownUpcoming.length ? 'Every upcoming countdown is filtered out.' : 'Nothing counting down.') + '</span>';
      } else {
        body = state.countdownUpcoming.filter(countdownCategoryShown).map(item => '<button type="button" class="' + countdownClasses('calendar-lane-chip calendar-countdown-chip', item) + '"'
          + ' style="--countdown-color:' + escapeHtml(item.color) + ';"'
          + ' data-countdown-id="' + escapeHtml(item.id) + '"' + countdownClick(true)
          + ' title="' + escapeHtml(formatLongDate(new Date(item.at)) + ' · ' + formatTime(new Date(item.at))) + '">'
          + '<span class="calendar-countdown-dot" aria-hidden="true"></span>'
          + escapeHtml(countdownTitle(item))
          + countdownLeftSpan(item, false)
          + '</button>').join('');
      }
    }
    return '<div class="calendar-countdown-bar"><div class="calendar-lane-row">' + toggle + filter + body + renderWellnessToggle() + '</div>'
      + (filter && state.countdownFilterOpen ? renderCountdownFilterPopover() : '')
      + '</div>';
  }

  // The category list floats over the grid, anchored under the Filter button,
  // rather than opening a row that shoves the whole month down.
  function renderCountdownFilterPopover() {
    const rows = countdownCategories().map(category => {
      const shown = state.hiddenCountdownCategories.indexOf(category.id) === -1;
      return '<button type="button" class="calendar-countdown-category' + (shown ? ' active' : ' is-hidden') + '"'
        + ' style="--countdown-color:' + escapeHtml(category.color) + ';"'
        + ' aria-pressed="' + (shown ? 'true' : 'false') + '"'
        + ' data-countdown-category="' + escapeHtml(category.id) + '" onclick="CAL.toggleCountdownCategory(this.dataset.countdownCategory)"'
        + ' title="' + escapeHtml((shown ? 'Hide ' : 'Show ') + category.label + ' countdowns') + '">'
        + '<span class="calendar-countdown-check" aria-hidden="true"></span>'
        + '<span class="calendar-countdown-category-label">' + escapeHtml(category.label) + '</span>'
        + '<span class="calendar-lane-count">' + category.count + '</span>'
        + '</button>';
    }).join('');
    const reset = state.hiddenCountdownCategories.length
      ? '<button type="button" class="calendar-popover-link" onclick="CAL.showAllCountdownCategories()">Show all</button>'
      : '';
    return '<div class="calendar-countdown-popover" role="group" aria-label="Countdown categories">'
      + '<div class="calendar-popover-head"><span class="calendar-popover-title">Show on calendar</span>' + reset + '</div>'
      + '<div class="calendar-popover-list">' + rows + '</div>'
      + '</div>';
  }

  // Anchor the popover under the Filter button. The chip row scrolls
  // sideways, so the button's place is only known once it has been laid out.
  function placeCountdownFilterPopover() {
    const popover = document.querySelector('.calendar-countdown-popover');
    const toggle = document.querySelector('.calendar-countdown-filter-toggle');
    const bar = popover && popover.parentElement;
    if (!popover || !toggle || !bar) return;
    const barBox = bar.getBoundingClientRect();
    const toggleBox = toggle.getBoundingClientRect();
    const maxLeft = Math.max(8, barBox.width - popover.offsetWidth - 8);
    popover.style.left = Math.min(Math.max(8, toggleBox.left - barBox.left), maxLeft) + 'px';
    popover.style.top = (toggleBox.bottom - barBox.top + 6) + 'px';
  }

  function toggleCountdownFilter() {
    state.countdownFilterOpen = !state.countdownFilterOpen;
    render();
  }

  function closeCountdownFilter() {
    if (!state.countdownFilterOpen) return;
    state.countdownFilterOpen = false;
    render();
  }

  // Click anywhere else, or press Escape, and the popover goes away. Capture
  // phase on pointerdown: a category click re-renders the popover, so by the
  // time a bubbling click reached the document its target would be detached.
  document.addEventListener('pointerdown', event => {
    if (!state.countdownFilterOpen) return;
    const target = event.target;
    if (target && target.closest && target.closest('.calendar-countdown-popover, .calendar-countdown-filter-toggle')) return;
    closeCountdownFilter();
  }, true);
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') closeCountdownFilter();
  });

  function toggleCountdownCategory(id) {
    if (!id) return;
    const hidden = state.hiddenCountdownCategories;
    state.hiddenCountdownCategories = hidden.indexOf(id) === -1 ? hidden.concat(id) : hidden.filter(other => other !== id);
    writeHiddenCountdownCategories(state.hiddenCountdownCategories);
    const selected = findCountdown(state.selectedCountdownId);
    if (selected && !countdownCategoryShown(selected)) state.selectedCountdownId = null;
    render();
  }

  function showAllCountdownCategories() {
    state.hiddenCountdownCategories = [];
    writeHiddenCountdownCategories([]);
    render();
  }

  function renderCountdownDetail() {
    const item = state.showCountdowns ? findCountdown(state.selectedCountdownId) : null;
    if (!item) return '';
    const at = new Date(item.at);
    const chips = [item.categoryLabel, item.repeatLabel]
      .concat(item.weekendQuiet ? ['Weekend - quiet'] : [])
      .map(label => '<span class="calendar-status-chip">' + escapeHtml(label) + '</span>')
      .join('');
    return '<div class="' + countdownClasses('calendar-countdown-detail', item).replace(' active', '') + '" style="--countdown-color:' + escapeHtml(item.color) + ';" role="region" aria-label="Countdown details">'
      + '<div class="calendar-countdown-detail-main">'
      + '<div class="calendar-detail-label">' + (item.source === 'timer' ? 'Countdown timer' : 'Countdown') + '</div>'
      + '<div class="calendar-detail-title">' + escapeHtml(item.title) + (item.rotation ? ' <span class="calendar-countdown-rotation">· ' + escapeHtml(item.rotation) + '</span>' : '') + '</div>'
      + '<div class="calendar-detail-meta">' + escapeHtml(formatLongDate(at) + ' · ' + formatTime(at)) + ' · ' + countdownLeftSpan(item, true) + '</div>'
      + (item.nextAction ? '<div class="calendar-countdown-next">Next: ' + escapeHtml(item.nextAction) + '</div>' : '')
      + '<div class="calendar-countdown-chips">' + chips + '</div>'
      + '</div>'
      + '<div class="calendar-countdown-detail-actions">'
      + '<a class="calendar-btn primary tiny" href="' + escapeHtml(item.href) + '">Open countdown</a>'
      + '<button type="button" class="calendar-btn tiny ghost" onclick="CAL.selectCountdown(null)">Close</button>'
      + '</div>'
      + '</div>';
  }

  function selectCountdown(id, jump) {
    const item = findCountdown(id);
    if (!item) {
      state.selectedCountdownId = null;
      render();
      return;
    }
    state.selectedCountdownId = state.selectedCountdownId === id && !jump ? null : id;
    if (jump && state.selectedCountdownId) {
      const day = startOfDay(new Date(item.at));
      state.selectedDate = day;
      state.cursorDate = day;
    }
    render();
  }

  function toggleCountdowns() {
    state.showCountdowns = !state.showCountdowns;
    writeCountdownPreference(state.showCountdowns);
    if (!state.showCountdowns) state.selectedCountdownId = null;
    render();
  }

  async function unlockCountdowns() {
    try {
      if (typeof window.ensureDropsSession === 'function' && !(await window.ensureDropsSession(true))) return;
    } catch (error) {
      return;
    }
    loadCountdowns(true);
    loadWellness(true);
  }

  // The time-left labels move in place; nothing else on the board re-renders.
  function tickCountdownLabels() {
    document.querySelectorAll('[data-countdown-at]').forEach(node => {
      const label = countdownLeft(node.dataset.countdownAt, node.dataset.countdownOneoff === '1', node.dataset.countdownLong === '1');
      if (node.textContent !== label) node.textContent = label;
    });
  }

  window.setInterval(tickCountdownLabels, 30000);
  // A countdown edited on its own page, or rolled forward by the server, shows
  // up when this tab is looked at again.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.showCountdowns && state.countdownStatus !== 'idle') loadCountdowns(true);
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && state.showCountdowns && state.countdownStatus === 'ready') loadCountdowns(true);
  }, 5 * 60 * 1000);

  // ─── Wellness layer ───────────────────────────────────────────────────────
  //
  // Today's workout from the Wellness Tracker's rota and the meals planned in
  // Nutri-Mind, drawn on the days they land. Like countdowns they are markers:
  // they take no time, they are not Google events, and the one thing a marker
  // can do is open the app that owns it, where it is changed.

  const WELLNESS_PREF_KEY = 'ao-calendar-wellness';
  const WELLNESS_LANES = ['all'];
  const WELLNESS_SOURCE_LABELS = { workout: 'Workouts', meals: 'Meals', study: 'Study plan' };
  let wellnessTicket = 0;

  function readWellnessPreference() {
    try {
      return localStorage.getItem(WELLNESS_PREF_KEY) !== 'off';
    } catch (error) {
      return true;
    }
  }

  function writeWellnessPreference(on) {
    try {
      localStorage.setItem(WELLNESS_PREF_KEY, on ? 'on' : 'off');
    } catch (error) {
      // The toggle still works for this visit.
    }
  }

  async function loadWellness(force) {
    // The same dates the countdowns ask for: whatever is on screen.
    const range = countdownRange();
    const key = range.from.toISOString() + '|' + range.to.toISOString();
    if (!force && key === state.wellnessRangeKey) return;
    state.wellnessRangeKey = key;
    const ticket = ++wellnessTicket;
    if (!state.wellnessItems.length && state.wellnessStatus !== 'ready') state.wellnessStatus = 'loading';
    try {
      const query = '?from=' + encodeURIComponent(range.from.toISOString()) + '&to=' + encodeURIComponent(range.to.toISOString());
      const resp = await fetch('/api/calendar/wellness' + query, { credentials: 'same-origin' });
      if (ticket !== wellnessTicket) return;
      if (resp.status === 401) {
        state.wellnessStatus = 'locked';
        state.wellnessItems = [];
        state.wellnessSources = null;
        render();
        return;
      }
      if (!resp.ok) throw new Error('HTTP ' + resp.status);
      const data = await resp.json();
      if (ticket !== wellnessTicket) return;
      state.wellnessItems = (Array.isArray(data.items) ? data.items : []).map(item => Object.assign({}, item, {
        color: CATEGORY_META[wellnessCategory(item)].dot
      }));
      state.wellnessSources = data.sources || null;
      state.wellnessGoogleSync = data.googleSync || null;
      state.wellnessStatus = 'ready';
      state.wellnessError = null;
      if (state.selectedWellnessId && !findWellness(state.selectedWellnessId)) state.selectedWellnessId = null;
      render();
    } catch (error) {
      if (ticket !== wellnessTicket) return;
      state.wellnessStatus = 'error';
      state.wellnessError = error && error.message ? error.message : String(error);
      render();
    }
  }

  // Items already written into Google arrive as ordinary events, tagged with
  // their key; the layer leaves those to the event so nothing is drawn twice.
  function syncedWellnessKeys() {
    const keys = new Set();
    state.events.forEach(event => { if (event.wellnessKey) keys.add(event.wellnessKey); });
    return keys;
  }

  // Paused means "keep this off my calendar": its previews go too, not only
  // its writes to Google.
  function isWellnessPaused(item) {
    const paused = (state.wellnessGoogleSync && state.wellnessGoogleSync.paused) || {};
    // The study plan is never written to Google, so there is nothing to pause.
    if (item.source === 'study') return false;
    return item.source === 'meal' ? Boolean(paused.meals) : Boolean(paused.workout);
  }

  function visibleWellness() {
    if (!state.showWellness) return [];
    if (WELLNESS_LANES.indexOf(state.lane) === -1) return [];
    if (state.agentFilter || state.projectFilter) return [];
    const term = state.search.trim().toLowerCase();
    const synced = syncedWellnessKeys();
    return state.wellnessItems.filter(item => {
      if (synced.has(item.id) || isWellnessPaused(item)) return false;
      if (!term) return true;
      return [item.title, item.subtitle || '', item.label].concat((item.lines || []).map(line => line.text))
        .join(' ')
        .toLowerCase()
        .includes(term);
    });
  }

  function wellnessForDate(date) {
    return visibleWellness().filter(item => sameDay(new Date(item.at), date));
  }

  function findWellness(id) {
    if (!id) return null;
    return state.wellnessItems.find(item => item.id === id) || null;
  }

  function wellnessTitle(item) {
    return item.source === 'meal' ? item.label + ' · ' + item.title : item.title;
  }

  function wellnessClasses(base, item) {
    return base + ' calendar-wellness is-' + escapeHtml(item.state || 'upcoming')
      + ' is-' + escapeHtml(item.source)
      + (state.selectedWellnessId === item.id ? ' active' : '');
  }

  function wellnessClick() {
    return ' onclick="event.stopPropagation();CAL.selectWellness(this.dataset.wellnessId)"';
  }

  // Countdown pills and markers already draw "a thing at a moment, not a
  // block", so wellness markers reuse that look in their own colour.
  function renderWellnessPill(item) {
    return '<button type="button" class="' + wellnessClasses('calendar-event small calendar-countdown-pill calendar-wellness-pill', item) + '"'
      + ' style="--countdown-color:' + escapeHtml(item.color) + ';"'
      + ' data-wellness-id="' + escapeHtml(item.id) + '"' + wellnessClick()
      + ' title="' + escapeHtml(item.label + ' · ' + wellnessTitle(item)) + '">'
      + '<span class="calendar-countdown-glyph" aria-hidden="true">' + escapeHtml(item.emoji) + '</span>'
      + '<span class="calendar-event-title">' + escapeHtml(wellnessTitle(item)) + '</span>'
      + '</button>';
  }

  function renderWellnessMarker(item) {
    const at = new Date(item.at);
    const top = ((at.getHours() + at.getMinutes() / 60) - HOUR_START) * ROW_HEIGHT;
    return '<button type="button" class="' + wellnessClasses('calendar-countdown-marker calendar-wellness-marker', item) + '"'
      + ' style="top:' + top + 'px;--countdown-color:' + escapeHtml(item.color) + ';"'
      + ' data-wellness-id="' + escapeHtml(item.id) + '"' + wellnessClick()
      + ' title="' + escapeHtml(item.label + ' · ' + wellnessTitle(item)) + '">'
      + '<span class="calendar-countdown-marker-label">'
      + '<span class="calendar-countdown-glyph" aria-hidden="true">' + escapeHtml(item.emoji) + '</span>'
      + '<span class="calendar-countdown-marker-title">' + escapeHtml(wellnessTitle(item)) + '</span>'
      + '</span></button>';
  }

  function renderWellnessAgendaRow(item) {
    const detail = item.source === 'workout' || item.source === 'study'
      ? item.subtitle || item.appLabel
      : item.appLabel;
    return '<button type="button" class="' + wellnessClasses('calendar-agenda-row calendar-countdown-row', item) + '"'
      + ' style="--countdown-color:' + escapeHtml(item.color) + ';"'
      + ' data-wellness-id="' + escapeHtml(item.id) + '"' + wellnessClick() + '>'
      + '<div class="calendar-agenda-row-time">' + escapeHtml(item.emoji + ' ' + item.label) + '</div>'
      + '<div class="calendar-agenda-row-copy"><strong>' + escapeHtml(item.title) + '</strong>'
      + '<span>' + escapeHtml(detail) + '</span>'
      + '</div>'
      + '<span class="calendar-status-chip"><span class="calendar-chip-swatch" style="background:' + escapeHtml(item.color) + '"></span>' + escapeHtml(item.appLabel) + '</span>'
      + '</button>';
  }

  // A source that cannot be read says why, so "no meals" is never confused
  // with "Nutri-Mind is not set up".
  function wellnessSourceNotes() {
    const sources = state.wellnessSources || {};
    return Object.keys(WELLNESS_SOURCE_LABELS).map(key => {
      const source = sources[key];
      if (!source || source.state === 'ok') return '';
      const isError = source.state !== 'empty' && source.state !== 'not_configured';
      return '<span class="calendar-countdown-status' + (isError ? ' is-error' : '') + '">'
        + escapeHtml(WELLNESS_SOURCE_LABELS[key] + ': ' + (source.message || source.state.replace(/_/g, ' ')))
        + '</span>';
    }).join('');
  }

  function renderWellnessToggle() {
    const on = state.showWellness;
    const count = on ? visibleWellness().length : state.wellnessItems.length;
    const toggle = '<button type="button" class="calendar-lane-chip calendar-countdown-toggle calendar-wellness-toggle' + (on ? ' active' : '') + '"'
      + ' aria-pressed="' + (on ? 'true' : 'false') + '" onclick="CAL.toggleWellness()">'
      + '<span aria-hidden="true">&#127947;</span> Workouts, meals &amp; study'
      + (state.wellnessStatus === 'ready' ? '<span class="calendar-lane-count">' + count + '</span>' : '')
      + '</button>';
    let body = '';
    if (on) {
      if (state.wellnessStatus === 'loading' || state.wellnessStatus === 'idle') {
        body = '<span class="calendar-countdown-status">Loading workouts, meals and study…</span>';
      } else if (state.wellnessStatus === 'locked') {
        body = '';
      } else if (state.wellnessStatus === 'error') {
        body = '<span class="calendar-countdown-status is-error">Workouts, meals and study unavailable' + (state.wellnessError ? ' (' + escapeHtml(state.wellnessError) + ')' : '') + '.</span>'
          + '<button type="button" class="calendar-lane-chip" onclick="CAL.loadWellness(true)">Retry</button>';
      } else {
        body = wellnessSourceNotes() + renderWellnessGoogleSync();
      }
    } else if (state.wellnessStatus === 'ready') {
      // Pausing should not need the previews switched on first.
      body = renderWellnessPauseChips();
    }
    return toggle + body;
  }

  function wellnessSyncSummary(last) {
    if (!last) return 'Not synced to Google yet';
    if (last.skipped) return 'Google sync: ' + last.skipped;
    if (last.error) return 'Google sync failed: ' + last.error;
    const changes = [];
    if (last.created) changes.push(last.created + ' added');
    if (last.updated) changes.push(last.updated + ' updated');
    if (last.deleted) changes.push(last.deleted + ' removed');
    if (last.failed) changes.push(last.failed + ' failed');
    return 'Synced to Google ' + relativeTime(last.ranAt) + (changes.length ? ' (' + changes.join(', ') + ')' : '');
  }

  function renderWellnessGoogleSync() {
    const info = state.wellnessGoogleSync || {};
    const last = info.last || null;
    const paused = info.paused || {};
    const isError = Boolean(last && (last.error || last.failed));
    const allPaused = Boolean(paused.workout && paused.meals);
    return '<span class="calendar-countdown-status' + (isError ? ' is-error' : '') + '">' + escapeHtml(wellnessSyncSummary(last)) + '</span>'
      + '<button type="button" class="calendar-lane-chip" onclick="CAL.syncWellnessToGoogle()"' + (state.wellnessSyncing || allPaused ? ' disabled' : '') + '>'
      + (state.wellnessSyncing ? 'Syncing…' : 'Sync to Google now')
      + '</button>'
      + renderWellnessPauseChips();
  }

  // One chip per source: pressed means it is paused.
  function renderWellnessPauseChips() {
    const paused = (state.wellnessGoogleSync && state.wellnessGoogleSync.paused) || {};
    return Object.keys(WELLNESS_SOURCE_LABELS).map(key => {
      const isPaused = Boolean(paused[key]);
      return '<button type="button" class="calendar-lane-chip' + (isPaused ? ' active' : '') + '"'
        + ' aria-pressed="' + (isPaused ? 'true' : 'false') + '"'
        + ' title="' + (isPaused ? 'Put ' + WELLNESS_SOURCE_LABELS[key].toLowerCase() + ' back on your calendar' : 'Take ' + WELLNESS_SOURCE_LABELS[key].toLowerCase() + ' off your calendar from today on') + '"'
        + ' onclick="CAL.setWellnessSyncPaused(\'' + key + '\', ' + (isPaused ? 'false' : 'true') + ')"'
        + (state.wellnessPauseSaving ? ' disabled' : '') + '>'
        + (isPaused ? '&#9654; Resume ' : '&#10074;&#10074; Pause ') + WELLNESS_SOURCE_LABELS[key].toLowerCase()
        + '</button>';
    }).join('');
  }

  // Pauses or resumes one source. Pausing takes its events off Google from
  // today on and hides its previews here; resuming writes the week back. The
  // server runs the pass before answering, so the events are reloaded after.
  async function setWellnessSyncPaused(source, paused) {
    if (!WELLNESS_SOURCE_LABELS[source] || state.wellnessPauseSaving) return;
    state.wellnessPauseSaving = true;
    render();
    try {
      const body = {};
      body[source] = Boolean(paused);
      const resp = await fetch('/api/calendar/wellness/sync/pause', {
        method: 'PUT',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || 'HTTP ' + resp.status);
      const sync = data.sync || null;
      state.wellnessGoogleSync = Object.assign({}, state.wellnessGoogleSync, { paused: data.paused }, sync ? { last: sync } : {});
      const label = WELLNESS_SOURCE_LABELS[source];
      if (sync && sync.error) setFlash(label + (paused ? ' paused' : ' resumed') + ', but Google could not be updated: ' + sync.error, 'warn');
      else if (sync && sync.skipped) setFlash(label + (paused ? ' paused' : ' resumed') + '. ' + sync.skipped, 'warn');
      else if (paused) setFlash(label + ' paused and taken off your calendar' + (sync && sync.deleted ? ' (' + sync.deleted + ' removed).' : '.'), 'success');
      else setFlash(label + ' resumed and back on your calendar' + (sync && sync.created ? ' (' + sync.created + ' added).' : '.'), 'success');
      if (sync && !sync.error && !sync.skipped) loadGoogleEvents();
    } catch (error) {
      setFlash('Could not change the sync: ' + (error && error.message ? error.message : error), 'warn');
    } finally {
      state.wellnessPauseSaving = false;
      render();
    }
  }

  // Writes this week's workouts and meals into Google straight away, then
  // reloads the events so the new ones replace their layer markers.
  async function syncWellnessToGoogle() {
    if (state.wellnessSyncing) return;
    state.wellnessSyncing = true;
    render();
    try {
      const resp = await fetch('/api/calendar/wellness/sync', { method: 'POST', credentials: 'same-origin' });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok && !data.error) data.error = 'HTTP ' + resp.status;
      state.wellnessGoogleSync = Object.assign({}, state.wellnessGoogleSync, { last: data });
      if (data.error) setFlash('Workouts & meals: ' + data.error, 'warn');
      else if (data.skipped) setFlash(data.skipped, 'warn');
      else setFlash('Workouts & meals synced to Google.', 'success');
      if (!data.error && !data.skipped) loadGoogleEvents();
    } catch (error) {
      setFlash('Workouts & meals sync failed: ' + (error && error.message ? error.message : error), 'warn');
    } finally {
      state.wellnessSyncing = false;
      render();
    }
  }

  function renderWellnessDetail() {
    const item = state.showWellness ? findWellness(state.selectedWellnessId) : null;
    if (!item) return '';
    const at = new Date(item.at);
    const lines = (item.lines || []).map(line => '<li>'
      + (line.emoji ? '<span aria-hidden="true">' + escapeHtml(line.emoji) + '</span> ' : '')
      + escapeHtml(line.text)
      + (line.detail ? ' <span class="calendar-wellness-line-detail">' + escapeHtml(line.detail) + '</span>' : '')
      + '</li>').join('');
    return '<div class="calendar-countdown-detail calendar-wellness-detail" style="--countdown-color:' + escapeHtml(item.color) + ';" role="region" aria-label="' + escapeHtml(item.label) + ' details">'
      + '<div class="calendar-countdown-detail-main">'
      + '<div class="calendar-detail-label">' + escapeHtml(item.emoji + ' ' + item.label) + '</div>'
      + '<div class="calendar-detail-title">' + escapeHtml(item.title) + '</div>'
      + (item.subtitle ? '<div class="calendar-detail-meta">' + escapeHtml(item.subtitle) + '</div>' : '')
      + '<div class="calendar-detail-meta">' + escapeHtml(formatLongDate(at)) + ' · shown at ' + escapeHtml(formatTime(at)) + '</div>'
      + (lines ? '<ul class="calendar-wellness-lines">' + lines + '</ul>' : '')
      + '</div>'
      + '<div class="calendar-countdown-detail-actions">'
      + '<a class="calendar-btn primary tiny" href="' + escapeHtml(item.href) + '" target="_blank" rel="noopener noreferrer">Open in ' + escapeHtml(item.appLabel) + ' ↗</a>'
      + '<button type="button" class="calendar-btn tiny ghost" onclick="CAL.selectWellness(null)">Close</button>'
      + '</div>'
      + '</div>';
  }

  function selectWellness(id) {
    const item = findWellness(id);
    state.selectedWellnessId = item && state.selectedWellnessId !== id ? id : null;
    render();
  }

  function toggleWellness() {
    state.showWellness = !state.showWellness;
    writeWellnessPreference(state.showWellness);
    if (!state.showWellness) state.selectedWellnessId = null;
    render();
  }

  // Tonight's dinner changed on the phone shows up when this tab is looked at
  // again; the server keeps each answer for a minute, so this is cheap.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && state.showWellness && state.wellnessStatus !== 'idle') loadWellness(true);
  });
  window.setInterval(() => {
    if (document.visibilityState === 'visible' && state.showWellness && state.wellnessStatus === 'ready') loadWellness(true);
  }, 5 * 60 * 1000);

  const state = seedState();
  function visibleEvents() {
    const term = state.search.trim().toLowerCase();
    return state.events.filter(event => {
      if (!state.filters[event.type]) return false;
      if (!matchesLane(event)) return false;
      if (!matchesAgentFilters(event)) return false;
      if (!term) return true;
      const haystack = [event.title, event.notes, event.location]
        .concat(event.attachments || [])
        .map(item => (typeof item === 'string' ? item : item && item.label ? item.label : ''))
        .join(' ')
        .toLowerCase();
      return haystack.includes(term);
    }).sort(compareEvents);
  }

  function visibleTasks() {
    const term = state.search.trim().toLowerCase();
    return state.tasks.filter(task => {
      if (task.done) return false;
      if (!term) return true;
      return [task.title, task.notes].concat(task.tags || []).join(' ').toLowerCase().includes(term);
    }).sort(compareTasks);
  }

  function allEventsForDate(date) {
    return state.events.filter(event => sameDay(event.start, date)).sort(compareEvents);
  }

  function eventsForDate(date) {
    return visibleEvents()
      .filter(event => sameDay(event.start, date))
      .sort((a, b) => parseLocalIso(a.start) - parseLocalIso(b.start));
  }

  function findEvent(id) {
    return state.events.find(event => event.id === id);
  }

  function findTask(id) {
    return state.tasks.find(task => task.id === id);
  }

  function ensureSelection() {
    if (findEvent(state.selectedEventId)) return;
    const next = visibleEvents().find(event => parseLocalIso(event.end) >= new Date()) || visibleEvents()[0] || state.events[0];
    state.selectedEventId = next ? next.id : null;
  }

  function resetEventEditor() {
    state.editingEventId = null;
    state.editDraft = null;
    state.creatingEvent = false;
  }

  function syncEventEditor() {
    if (state.creatingEvent) return;
    if (!state.editingEventId) return;
    if (state.editingEventId !== state.selectedEventId || !state.editDraft || !findEvent(state.editingEventId)) {
      resetEventEditor();
    }
  }

  function overlapLayout(dayEvents) {
    const laidOut = dayEvents.map(event => ({ event, column: 0, columns: 1 }));
    const active = [];
    laidOut.forEach(current => {
      const currentStart = parseLocalIso(current.event.start);
      for (let i = active.length - 1; i >= 0; i -= 1) {
        const activeEnd = parseLocalIso(active[i].event.end);
        if (activeEnd <= currentStart) active.splice(i, 1);
      }
      const used = active.map(item => item.column);
      let column = 0;
      while (used.includes(column)) column += 1;
      current.column = column;
      active.push(current);
      const columns = Math.max.apply(null, active.map(item => item.column)) + 1;
      active.forEach(item => {
        item.columns = Math.max(item.columns, columns);
      });
    });
    return laidOut;
  }

  function clockToParts(text, fallbackHour) {
    const match = /^(\d{1,2}):(\d{2})$/.exec(String(text || ''));
    if (!match) return [fallbackHour, 0];
    return [Number(match[1]), Number(match[2])];
  }

  // The working day is whatever the user declared in scheduling preferences,
  // not a hardcoded 08:00-18:00.
  function freeWindows(date, minimumMinutes) {
    const preferences = state.preferences || {};
    const minMinutes = minimumMinutes || preferences.minFocusMinutes || MIN_WINDOW_MINUTES;
    const startParts = clockToParts(preferences.workdayStart, 8);
    const endParts = clockToParts(preferences.workdayEnd, 18);
    const dayStart = withTime(date, startParts[0], startParts[1]);
    const dayEnd = withTime(date, endParts[0], endParts[1]);
    const busy = allEventsForDate(date)
      .map(event => ({
        start: new Date(Math.max(parseLocalIso(event.start), dayStart)),
        end: new Date(Math.min(parseLocalIso(event.end), dayEnd))
      }))
      .filter(slot => slot.end > dayStart && slot.start < dayEnd)
      .sort((a, b) => a.start - b.start);

    const merged = [];
    busy.forEach(slot => {
      const last = merged[merged.length - 1];
      if (!last || slot.start > last.end) {
        merged.push({ start: slot.start, end: slot.end });
      } else if (slot.end > last.end) {
        last.end = slot.end;
      }
    });

    const windows = [];
    let cursor = dayStart;
    merged.forEach(slot => {
      if (slot.start - cursor >= minMinutes * 60000) {
        windows.push({ start: cursor, end: slot.start });
      }
      if (slot.end > cursor) cursor = slot.end;
    });
    if (dayEnd - cursor >= minMinutes * 60000) {
      windows.push({ start: cursor, end: dayEnd });
    }
    return windows;
  }

  function nextUpcoming(limit) {
    const from = new Date();
    return state.events
      .filter(event => parseLocalIso(event.end) >= from)
      .sort(compareEvents)
      .slice(0, limit || 3);
  }

  function upcomingDeadlines(limit) {
    const deadlineEvents = state.events
      .filter(event => event.type === 'deadline' || event.type === 'reminder')
      .map(event => ({
        kind: 'event',
        id: event.id,
        title: event.title,
        due: event.start,
        type: event.type
      }));
    const taskDeadlines = state.tasks
      .filter(task => !task.done)
      .map(task => ({
        kind: 'task',
        id: task.id,
        title: task.title,
        due: task.due,
        type: 'task',
        priority: task.priority
      }));
    return deadlineEvents.concat(taskDeadlines)
      .sort((a, b) => parseLocalIso(a.due) - parseLocalIso(b.due))
      .slice(0, limit || 5);
  }

  function overdueItems() {
    const now = new Date();
    const missedEvents = state.events.filter(event => event.missed || (event.type === 'reminder' && parseLocalIso(event.end) < now));
    const overdueTasks = state.tasks.filter(task => !task.done && parseLocalIso(task.due) < now);
    return missedEvents.map(event => ({
      id: event.id,
      title: event.title,
      copy: event.notes || 'Missed reminder'
    })).concat(overdueTasks.map(task => ({
      id: task.id,
      title: task.title,
      copy: 'Task due ' + relativeCountdown(parseLocalIso(task.due))
    }))).slice(0, 4);
  }

  function buildSuggestions() {
    const suggestions = [];
    const tomorrow = addDays(state.today, 1);
    const tomorrowWindows = freeWindows(tomorrow, 90);
    if (tomorrowWindows.length >= 2) {
      suggestions.push({
        title: 'You have ' + tomorrowWindows.length + ' empty focus blocks tomorrow.',
        copy: 'The calendar can turn one of those windows into protected work with a single drop.',
        cta: 'Jump to tomorrow',
        action: "CAL.jumpToDate('" + dateKey(tomorrow) + "')"
      });
    }

    const urgentTask = visibleTasks().find(task => task.priority === 'urgent') || visibleTasks()[0];
    if (urgentTask) {
      suggestions.push({
        title: urgentTask.title + ' should be scheduled before ' + formatShortDate(parseLocalIso(urgentTask.due)) + '.',
        copy: 'It needs about ' + urgentTask.duration + ' minutes and currently has no time block.',
        cta: 'Block it now',
        action: "CAL.blockTask('" + urgentTask.id + "')"
      });
    }

    const focus = findEvent('evt_focus_tomorrow');
    const meeting = findEvent('evt_strategy_review');
    if (focus && meeting && parseLocalIso(focus.start) < parseLocalIso(meeting.end) && parseLocalIso(focus.end) > parseLocalIso(meeting.start)) {
      suggestions.push({
        title: 'Move strategy review? It overlaps with deep work.',
        copy: 'A slight shift preserves the focus block and keeps the review on the same day.',
        cta: 'Move 30m later',
        action: "CAL.shiftEvent('evt_strategy_review', 30)"
      });
    }

    const clientCall = findEvent('evt_client_call');
    if (clientCall) {
      suggestions.push({
        title: 'Northwind call can auto-create a recap task.',
        copy: 'That keeps the follow-up from slipping after the meeting ends.',
        cta: 'Add recap',
        action: "CAL.createRecapFor('evt_client_call')"
      });
    }

    return suggestions.slice(0, 4);
  }

  function priorityBanner() {
    const deadlines = upcomingDeadlines(2);
    const nextDeadline = deadlines[0];
    const selectedWindows = freeWindows(state.selectedDate, 45);
    const taskCount = visibleTasks().length;
    const automations = state.events.filter(event => event.type === 'automation').length;
    const deadlineDate = nextDeadline ? parseLocalIso(nextDeadline.due) : null;
    const isOverdue = deadlineDate ? deadlineDate < startOfDay(new Date()) : false;
    const headline = nextDeadline
      ? (isOverdue ? 'Clear the overdue item: ' + nextDeadline.title + '.' : 'Protect time before ' + nextDeadline.title + '.')
      : 'The day is clear enough to start a focus block.';
    const copy = nextDeadline
      ? (isOverdue
        ? nextDeadline.title + ' slipped past ' + formatShortDate(deadlineDate) + '. Use the next open window on ' + formatShortDate(state.selectedDate) + ' to catch up before stacking more meetings.'
        : 'You have ' + selectedWindows.length + ' open windows on ' + formatShortDate(state.selectedDate) + '. The best move is to schedule the highest priority task before ' + formatShortDate(deadlineDate) + '.')
      : 'No urgent deadlines are crowding the board, so the agent can aggressively protect deep work.';
    return {
      headline,
      copy,
      metrics: [
        { label: 'Free windows', value: selectedWindows.length },
        { label: 'Tasks to schedule', value: taskCount },
        { label: 'Automations', value: automations }
      ]
    };
  }

  function monthMatrix(anchor) {
    const first = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    const gridStart = startOfWeek(first);
    const days = [];
    for (let i = 0; i < 42; i += 1) {
      days.push(addDays(gridStart, i));
    }
    return days;
  }

  function currentRangeLabel() {
    if (state.view === 'month') {
      return new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' }).format(state.cursorDate);
    }
    if (state.view === 'agenda') {
      const start = state.selectedDate;
      const end = addDays(start, 13);
      return formatShortDate(start) + ' - ' + formatShortDate(end);
    }
    if (state.view === 'day') {
      return formatLongDate(state.selectedDate);
    }
    const start = startOfWeek(state.cursorDate);
    const end = addDays(start, 6);
    return formatShortDate(start) + ' - ' + formatShortDate(end);
  }

  function renderLegend() {
    const categories = Object.keys(CATEGORY_META).map(category => {
      const meta = CATEGORY_META[category];
      const count = state.events.filter(event => eventCategory(event) === category).length
        + visibleWellness().filter(item => wellnessCategory(item) === category).length;
      return '<span class="calendar-legend-chip"><span class="calendar-legend-swatch" style="background:' + meta.dot + '"></span>' + meta.label + ' <span class="calendar-badge">' + count + '</span></span>';
    }).join('');
    return categories + Object.keys(TYPE_META).map(type => {
      const meta = TYPE_META[type];
      const count = state.events.filter(event => event.type === type && !eventCategory(event)).length;
      return '<span class="calendar-legend-chip"><span class="calendar-legend-swatch" style="background:' + meta.dot + '"></span>' + meta.label + ' <span class="calendar-badge">' + count + '</span></span>';
    }).join('');
  }

  function renderCommandExamples() {
    const samples = [
      'call client next Tuesday at 2pm',
      'focus block tomorrow at 9 for 90m',
      'remind me to send invoice Friday at 4pm'
    ];
    return samples.map(sample => '<button class="calendar-chip" onclick="CAL.loadCommand(\'' + sample + '\')">' + escapeHtml(sample) + '</button>').join('');
  }

  function renderMiniCalendar() {
    const days = monthMatrix(state.cursorDate);
    return '<div class="calendar-mini-month">'
      + '<div class="calendar-mini-header">'
      + '<div class="calendar-mini-title">' + escapeHtml(new Intl.DateTimeFormat('en-CA', { month: 'long', year: 'numeric' }).format(state.cursorDate)) + '</div>'
      + '<div class="calendar-nav">'
      + '<button class="calendar-nav-btn" onclick="CAL.navigate(-1)">Prev</button>'
      + '<button class="calendar-nav-btn" onclick="CAL.goToday()">Today</button>'
      + '<button class="calendar-nav-btn" onclick="CAL.navigate(1)">Next</button>'
      + '</div></div>'
      + '<div class="calendar-mini-labels">' + WEEKDAY_LABELS.map(label => '<div class="calendar-mini-label">' + label + '</div>').join('') + '</div>'
      + '<div class="calendar-mini-grid">'
      + days.map(day => {
        const classes = ['calendar-mini-cell'];
        if (!sameMonth(day, state.cursorDate)) classes.push('muted');
        if (sameDay(day, state.today)) classes.push('current');
        if (sameDay(day, state.selectedDate)) classes.push('selected');
        return '<button class="' + classes.join(' ') + '" onclick="CAL.jumpToDate(\'' + dateKey(day) + '\')">' + day.getDate() + '</button>';
      }).join('')
      + '</div></div>';
  }

  function renderFilters() {
    return Object.keys(TYPE_META).map(type => {
      const meta = TYPE_META[type];
      const count = state.events.filter(event => event.type === type).length;
      return '<button class="calendar-filter' + (state.filters[type] ? ' active' : '') + '" onclick="CAL.toggleFilter(\'' + type + '\')">'
        + '<span class="calendar-filter-meta"><span class="calendar-filter-swatch" style="background:' + meta.dot + '"></span>' + meta.label + '</span>'
        + '<span class="calendar-filter-count">' + count + '</span>'
        + '</button>';
    }).join('');
  }

  function renderFreeWindows() {
    const windows = freeWindows(state.selectedDate, 45);
    if (!windows.length) return '<div class="calendar-empty">No meaningful free windows on this day. The schedule is packed.</div>';
    return windows.slice(0, 4).map(window => {
      const minutes = Math.round((window.end - window.start) / 60000);
      return '<div class="calendar-window"><strong>' + formatRange(window.start, window.end) + '</strong><span>' + minutes + ' minutes open for focus or follow-up work.</span></div>';
    }).join('');
  }

  function renderOverdue() {
    const items = overdueItems();
    if (!items.length) return '<div class="calendar-empty">Nothing overdue right now.</div>';
    return items.map(item => '<div class="calendar-list-item"><div class="calendar-item-title">' + escapeHtml(item.title) + '</div><div class="calendar-item-meta">' + escapeHtml(item.copy) + '</div></div>').join('');
  }

  function renderLeftRail() {
    return '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Calendar search</div></div>'
      + '<input class="calendar-search" type="text" placeholder="Search meetings, tasks, notes..." value="' + escapeHtml(state.search) + '" oninput="CAL.setSearch(this.value)" />'
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Mini calendar</div></div>'
      + renderMiniCalendar()
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Event filters</div></div>'
      + '<div class="calendar-filter-list">' + renderFilters() + '</div>'
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Free time windows</div><button class="calendar-section-link" onclick="CAL.blockTopTask()">Block top task</button></div>'
      + '<div class="calendar-window-list">' + renderFreeWindows() + '</div>'
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Overdue / missed</div></div>'
      + '<div class="calendar-list">' + renderOverdue() + '</div>'
      + '</div>';
  }
  function renderPriorityBanner() {
    const banner = priorityBanner();
    return '<div class="calendar-priority-banner">'
      + '<div class="calendar-banner-copy">'
      + '<div class="calendar-banner-label">Daily priority</div>'
      + '<div class="calendar-banner-title">' + escapeHtml(banner.headline) + '</div>'
      + '<div class="calendar-banner-subtitle">' + escapeHtml(banner.copy) + '</div>'
      + '</div>'
      + '<div class="calendar-banner-metrics">'
      + banner.metrics.map(metric => '<div class="calendar-metric"><div class="calendar-metric-label">' + escapeHtml(metric.label) + '</div><div class="calendar-metric-value">' + escapeHtml(metric.value) + '</div></div>').join('')
      + '</div>'
      + '</div>';
  }

  function renderDeadlineStrip() {
    const deadlines = upcomingDeadlines(4);
    return '<div class="calendar-deadline-strip">' + deadlines.map(item => {
      const date = parseLocalIso(item.due);
      return '<button class="calendar-deadline-pill" onclick="' + (item.kind === 'event' ? 'CAL.selectEvent(\'' + item.id + '\')' : 'CAL.blockTask(\'' + item.id + '\')') + '">'
        + '<span class="calendar-chip-swatch" style="background:' + (TYPE_META[item.type] || TYPE_META.meeting).dot + '"></span>'
        + escapeHtml(item.title)
        + '<span class="calendar-deadline-day">' + escapeHtml(formatShortDate(date)) + '</span>'
        + '</button>';
    }).join('') + '</div>';
  }

  // One truthful indicator, derived from the server's canonical sync state -
  // no more hardcoded status text sitting next to a live connection.
  function syncIndicator() {
    const map = {
      loading: { tone: 'pending', label: 'Checking sync…' },
      healthy: { tone: 'ok', label: state.lastSyncedAt ? 'Synced ' + relativeTime(state.lastSyncedAt) : 'Synced' },
      disconnected: { tone: 'idle', label: 'Connect Google Calendar' },
      unconfigured: { tone: 'idle', label: 'Google OAuth not set up' },
      'auth-error': { tone: 'bad', label: 'Reconnect Google Calendar' },
      error: { tone: 'bad', label: 'Sync failed' }
    };
    const chip = map[state.syncState] || map.loading;
    // On a phone the chip shrinks to its dot, so the label rides along as the
    // tooltip and the accessible name.
    const title = state.gcalError || chip.label;
    return '<button class="calendar-sync-chip is-' + chip.tone + '" type="button"'
      + ' title="' + escapeHtml(title) + '" aria-label="' + escapeHtml(chip.label) + '"'
      + ' onclick="CAL.openSyncPanel()">'
      + '<span class="calendar-sync-dot"></span>'
      + escapeHtml(chip.label)
      + '</button>';
  }

  const CHEVRON_LEFT = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  const CHEVRON_RIGHT = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

  // No menu button of its own: the sidebar is reached through the focus rail
  // in Focus Mode and the topbar hamburger out of it, which is the one drawer
  // the rest of the app opens.
  function renderToolbar() {
    return '<div class="calendar-toolbar">'
      + '<div><div class="calendar-range-main">' + escapeHtml(currentRangeLabel()) + '</div><div class="calendar-range-sub">' + escapeHtml(timezoneLabel()) + '</div></div>'
      + '<div class="calendar-toolbar-controls">'
      + '<div class="calendar-nav">'
      + '<button class="calendar-nav-btn" onclick="CAL.goToday()">Today</button>'
      + '<button class="calendar-nav-btn is-icon" onclick="CAL.navigate(-1)" aria-label="Previous" title="Previous">' + CHEVRON_LEFT + '</button>'
      + '<button class="calendar-nav-btn is-icon" onclick="CAL.navigate(1)" aria-label="Next" title="Next">' + CHEVRON_RIGHT + '</button>'
      + '</div>'
      + '<div class="calendar-view-switcher">'
      + ['day', 'week', 'month', 'agenda'].map(view => '<button class="calendar-view-btn' + (state.view === view ? ' active' : '') + '" onclick="CAL.changeView(\'' + view + '\')">' + view + '</button>').join('')
      + '</div>'
      + syncIndicator()
      + '<a class="calendar-nav-btn calendar-planning-link" href="/planning.html" title="Open Planning Mode">Planning Mode</a>'
      + '</div></div>';
  }

  // The Agent Timeline: answer "what are my agents doing today?" without every
  // agent action being mixed into ordinary appointments.
  function renderLaneBar() {
    const agents = knownAgentIds();
    const projects = knownProjectIds();
    const laneButtons = LANES.map(lane => {
      let count = state.events.length;
      if (lane.id !== 'all') {
        const previous = state.lane;
        state.lane = lane.id;
        count = state.events.filter(matchesLane).length;
        // Countdowns are drawn in the Deadlines lane, so they count there too.
        if (lane.id === 'deadlines') count += visibleCountdowns().length;
        state.lane = previous;
      }
      const active = state.lane === lane.id;
      // An empty lane stays clickable but reads as empty, so a row of zeros
      // does not look like a row of broken buttons.
      const empty = !active && lane.id !== 'all' && !count;
      return '<button class="calendar-lane' + (active ? ' active' : '') + (empty ? ' is-empty' : '') + '" type="button"'
        + (empty ? ' title="' + escapeHtml('Nothing in ' + lane.label + ' yet') + '"' : '')
        + ' onclick="CAL.setLane(\'' + lane.id + '\')">' + escapeHtml(lane.label)
        + '<span class="calendar-lane-count">' + count + '</span></button>';
    }).join('');

    const agentChips = agents.map(id => '<button class="calendar-lane-chip' + (state.agentFilter === id ? ' active' : '') + '" type="button"'
      + ' onclick="CAL.setAgentFilter(\'' + escapeHtml(id) + '\')">' + escapeHtml(id) + '</button>').join('');
    const projectChips = projects.map(id => '<button class="calendar-lane-chip' + (state.projectFilter === id ? ' active' : '') + '" type="button"'
      + ' onclick="CAL.setProjectFilter(\'' + escapeHtml(id) + '\')">' + escapeHtml(id) + '</button>').join('');

    return '<div class="calendar-lane-bar">'
      + '<div class="calendar-lane-row">' + laneButtons + '</div>'
      + (agentChips || projectChips
        ? '<div class="calendar-lane-row secondary">' + agentChips + projectChips
          + ((state.agentFilter || state.projectFilter)
            ? '<button class="calendar-lane-chip clear" type="button" onclick="CAL.clearAgentFilters()">Clear</button>'
            : '')
          + '</div>'
        : '')
      + '</div>';
  }

  // What the board shows when there is nothing to draw, and why.
  function renderCalendarStateNotice() {
    if (state.calendarState === 'connected-with-events') return '';
    const notices = {
      loading: { title: 'Loading your calendar…', copy: 'Checking the Google Calendar connection.' },
      'connected-empty': {
        title: 'Your Google Calendar is connected.',
        copy: 'Nothing is scheduled in this range.'
      },
      'local-only': {
        title: 'Google Calendar is not connected.',
        copy: 'Showing the blocks Agent Office stores locally. Connect an account to sync them with Google.',
        action: 'Connect Google Calendar'
      },
      disconnected: {
        title: 'Google Calendar is not connected.',
        copy: 'Connect an account to see real events here. Agent Office does not invent placeholder events.',
        action: 'Connect Google Calendar'
      },
      'sync-error': {
        title: 'Sync failed.',
        copy: state.gcalError || 'Google could not be reached.',
        action: 'Open sync settings'
      }
    };
    const notice = notices[state.calendarState];
    if (!notice) return '';
    return '<div class="calendar-state-notice">'
      + '<div class="calendar-state-title">' + escapeHtml(notice.title) + '</div>'
      + '<div class="calendar-state-copy">' + escapeHtml(notice.copy) + '</div>'
      + (notice.action ? '<button class="calendar-btn primary" onclick="CAL.openSyncPanel()">' + escapeHtml(notice.action) + '</button>' : '')
      + '</div>';
  }

  function renderMonthView() {
    const days = monthMatrix(state.cursorDate);
    const dayNames = WEEKDAY_LABELS.map(label => '<div class="calendar-month-weekday">' + label + '</div>').join('');
    const cells = days.map(day => {
      const dateEvents = eventsForDate(day);
      // Countdowns lead the cell: a deadline is the thing on that day most
      // worth not scrolling past.
      const dateCountdowns = countdownsForDate(day);
      const dayCountdowns = dateCountdowns.slice(0, MONTH_PILL_CAP);
      const dateWellness = wellnessForDate(day);
      const dayWellness = dateWellness.slice(0, Math.max(0, MONTH_PILL_CAP - dayCountdowns.length));
      const dayEvents = dateEvents.slice(0, Math.max(0, MONTH_PILL_CAP - dayCountdowns.length - dayWellness.length));
      const more = Math.max(0, dateEvents.length + dateCountdowns.length + dateWellness.length
        - dayEvents.length - dayCountdowns.length - dayWellness.length);
      const classes = ['calendar-month-cell'];
      if (!sameMonth(day, state.cursorDate)) classes.push('is-other');
      if (sameDay(day, state.today)) classes.push('is-today');
      if (sameDay(day, state.selectedDate)) classes.push('selected');
      return '<div class="' + classes.join(' ') + '" onclick="CAL.jumpToDate(\'' + dateKey(day) + '\')" ondragover="CAL.allowTaskDrop(event)" ondrop="CAL.dropTask(event, \'' + dateKey(day) + '\', 10)">'
        + '<div class="calendar-day-number">' + day.getDate() + '</div>'
        + '<div class="calendar-month-events" data-extra="' + more + '">'
        + dayCountdowns.map(renderCountdownPill).join('')
        + dayWellness.map(renderWellnessPill).join('')
        + dayEvents.map(event => renderEventPill(event, true)).join('')
        + '</div>'
        // The overflow line sits outside the clipped pill list so it stays
        // readable in short month rows. fitMonthCells() fills in the count once
        // the cell has been laid out; the line keeps its space either way so
        // the measurement does not chase its own reflow. Clicking it opens the
        // day, which is the only place the hidden events can be read.
        + '<button type="button" class="calendar-more"' + (more ? '' : ' style="visibility:hidden;"')
        + ' onclick="event.stopPropagation(); CAL.openDay(\'' + dateKey(day) + '\')">'
        + (more ? '+' + more + ' more' : '')
        + '</button>'
        + '</div>';
    }).join('');
    // The week holding today gets a taller row (see calendar-v3.html), so the
    // day you most need to read shows its whole list instead of "+N more".
    const todayIndex = days.findIndex(day => sameDay(day, state.today));
    const todayRow = todayIndex >= 0 ? ' data-today-row="' + Math.floor(todayIndex / 7) + '"' : '';
    return '<div class="calendar-month-grid"' + todayRow + '>' + dayNames + cells + '</div>';
  }

  // How many pills fit in a month cell depends on the row height, which is a
  // fraction of the viewport. Rather than guess a constant, hide the pills that
  // spill past the cell and fold them into the "+N more" line. Hidden pills stay
  // in the DOM so the mobile day popup still reads the full day off the cell.
  function fitMonthCells() {
    if (state.view !== 'month') return;
    const cells = document.querySelectorAll('.calendar-month-cell');
    cells.forEach(cell => {
      const list = cell.querySelector('.calendar-month-events');
      const moreLine = cell.querySelector('.calendar-more');
      if (!list || !moreLine) return;
      const pills = Array.from(list.querySelectorAll('.calendar-event'));
      // Measure from a clean slate every pass — pills visible and the overflow
      // line holding its space — so repeated passes settle on the same answer.
      pills.forEach(pill => { pill.style.display = ''; });
      moreLine.style.display = '';
      moreLine.style.visibility = 'hidden';
      const gap = parseFloat(getComputedStyle(list).rowGap) || 0;
      // Sub-pixel heights are the norm here, so measure with rects and keep a
      // pixel of slack: a cell that grows with its content must never decide
      // its own last pill does not fit.
      const available = list.getBoundingClientRect().height;
      let extra = Number(list.dataset.extra || 0);
      let used = 0;
      let overflowing = false;
      pills.forEach((pill, index) => {
        const needed = pill.getBoundingClientRect().height + (index ? gap : 0);
        if (overflowing || used + needed > available + 1) {
          overflowing = true;
          pill.style.display = 'none';
          extra += 1;
          return;
        }
        used += needed;
      });
      moreLine.textContent = extra ? '+' + extra + ' more' : '';
      if (extra) moreLine.style.visibility = 'visible';
      else moreLine.style.display = 'none';
    });
  }

  // The first measurement can land before the surrounding chrome has settled
  // (the toolbar and lane bar size themselves as the board mounts), so measure
  // again on the next frame.
  function scheduleMonthFit() {
    fitMonthCells();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fitMonthCells);
  }

  // The grid now spans midnight to midnight, so where it opens matters: land on
  // the day's first event. Re-renders within the same day (selecting an event,
  // editing one) keep whatever the reader had scrolled to.
  let timeScroll = { key: null, top: 0 };

  function firstEventHour(days) {
    let earliest = null;
    days.forEach(day => {
      eventsForDate(day).forEach(event => {
        const start = parseLocalIso(event.start);
        const hour = start.getHours() + start.getMinutes() / 60;
        if (earliest === null || hour < earliest) earliest = hour;
      });
      countdownsForDate(day).concat(wellnessForDate(day)).forEach(item => {
        const at = new Date(item.at);
        const hour = at.getHours() + at.getMinutes() / 60;
        if (earliest === null || hour < earliest) earliest = hour;
      });
    });
    return earliest;
  }

  function visibleTimeGridDays() {
    if (state.view === 'day') return [state.selectedDate];
    const weekStart = startOfWeek(state.cursorDate);
    return Array.from({ length: 7 }).map((_, index) => addDays(weekStart, index));
  }

  function syncTimeGridScroll() {
    if (state.view !== 'day' && state.view !== 'week') return;
    const grid = document.querySelector('.calendar-time-grid');
    if (!grid || grid.scrollHeight <= grid.clientHeight) return;
    const key = state.view + ':' + dateKey(state.view === 'day' ? state.selectedDate : startOfWeek(state.cursorDate));
    if (timeScroll.key === key) {
      grid.scrollTop = timeScroll.top;
    } else {
      const hour = firstEventHour(visibleTimeGridDays());
      const target = (hour === null ? DEFAULT_SCROLL_HOUR : hour - 0.5) - HOUR_START;
      grid.scrollTop = Math.max(0, target * ROW_HEIGHT);
      timeScroll = { key, top: grid.scrollTop };
    }
    if (!grid.dataset.scrollBound) {
      grid.dataset.scrollBound = '1';
      grid.addEventListener('scroll', () => {
        timeScroll = { key, top: grid.scrollTop };
      });
    }
  }

  function afterRender() {
    placeCountdownFilterPopover();
    scheduleMonthFit();
    syncTimeGridScroll();
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(syncTimeGridScroll);
  }

  // An agent-owned block shows who owns it and how the run is going, so the
  // calendar reads as work in flight rather than a title and a time.
  function agentBadge(event) {
    const meta = eventMeta(event);
    if (!meta.agentId && !meta.projectId) return '';
    const label = [meta.agentId, meta.projectId].filter(Boolean).join(' · ');
    return '<span class="calendar-agent-badge">' + escapeHtml(label) + '</span>';
  }

  function runStatusBadge(event) {
    const meta = eventMeta(event);
    if (!meta.runStatus) return '';
    return '<span class="calendar-run-badge is-' + escapeHtml(meta.runStatus) + '">' + escapeHtml(runStatusLine(event)) + '</span>';
  }

  function renderEventPill(event, small) {
    const meta = eventStyle(event);
    const start = parseLocalIso(event.start);
    const end = parseLocalIso(event.end);
    const agentMetaFields = eventMeta(event);
    return '<button class="calendar-event' + (small ? ' small' : '') + (state.selectedEventId === event.id ? ' active' : '')
      + (agentMetaFields.runStatus ? ' run-' + escapeHtml(agentMetaFields.runStatus) : '')
      + '" style="background:' + meta.surface + ';border-color:' + meta.border + ';color:' + meta.color + ';" onclick="CAL.selectEvent(\'' + event.id + '\')" title="' + escapeHtml(formatRange(start, end) + ' · ' + event.title) + '">'
      + '<span class="calendar-event-time">' + escapeHtml(small ? formatPillTime(start) : formatTime(start)) + '</span>'
      + '<span class="calendar-event-title">' + escapeHtml(event.title) + '</span>'
      + (!small ? '<span class="calendar-event-meta">' + escapeHtml(formatRange(start, end)) + '</span>' : '')
      + (!small ? agentBadge(event) + runStatusBadge(event) : '')
      + '</button>';
  }

  function renderTimeGrid(days) {
    const totalHeight = (HOUR_END - HOUR_START) * ROW_HEIGHT;
    const head = '<div class="calendar-time-head" style="grid-template-columns:72px repeat(' + days.length + ', minmax(0, 1fr));">'
      + '<div class="calendar-time-head-spacer"></div>'
      + days.map(day => {
        const classes = ['calendar-time-day'];
        if (sameDay(day, state.today)) classes.push('current');
        return '<div class="' + classes.join(' ') + '"><strong>' + escapeHtml(new Intl.DateTimeFormat('en-CA', { weekday: 'short', day: 'numeric' }).format(day)) + '</strong><span>' + (sameDay(day, state.selectedDate) ? 'Selected' : escapeHtml(new Intl.DateTimeFormat('en-CA', { month: 'short' }).format(day))) + '</span></div>';
      }).join('')
      + '</div>';

    const axis = '<div class="calendar-time-axis" style="height:' + totalHeight + 'px;">'
      + Array.from({ length: HOUR_END - HOUR_START + 1 }).map((_, index) => {
        const hour = HOUR_START + index;
        // "8 AM" rather than "8:00 AM": the axis is 72px wide and every label
        // sits on the hour.
        return '<div class="calendar-time-label" style="top:' + (index * ROW_HEIGHT - 6) + 'px;">' + escapeHtml(formatPillTime(withTime(state.selectedDate, hour % 24, 0))) + '</div>';
      }).join('')
      + '</div>';

    const columns = days.map(day => {
      const laidOut = overlapLayout(eventsForDate(day));
      return '<div class="calendar-day-column' + (sameDay(day, state.selectedDate) ? ' selected' : '') + '"><div class="calendar-day-track" style="height:' + totalHeight + 'px;">'
        + Array.from({ length: HOUR_END - HOUR_START }).map((_, index) => {
          const hour = HOUR_START + index;
          return '<div class="calendar-drop-slot" style="top:' + (index * ROW_HEIGHT) + 'px;height:' + ROW_HEIGHT + 'px;" ondragover="CAL.allowTaskDrop(event)" ondrop="CAL.dropTask(event, \'' + dateKey(day) + '\', ' + hour + ')" onclick="CAL.jumpToDate(\'' + dateKey(day) + '\')"></div>';
        }).join('')
        + laidOut.map(item => renderEventBlock(item)).join('')
        + countdownsForDate(day).map(renderCountdownMarker).join('')
        + wellnessForDate(day).map(renderWellnessMarker).join('')
        + '</div></div>';
    }).join('');

    return '<div class="calendar-time-shell">' + head + '<div class="calendar-time-grid" style="grid-template-columns:72px repeat(' + days.length + ', minmax(0, 1fr));">' + axis + columns + '</div></div>';
  }

  function renderEventBlock(layout) {
    const event = layout.event;
    const meta = eventStyle(event);
    const start = parseLocalIso(event.start);
    const end = parseLocalIso(event.end);
    const top = ((start.getHours() + start.getMinutes() / 60) - HOUR_START) * ROW_HEIGHT + 2;
    const height = Math.max(22, durationMinutes(event) / 60 * ROW_HEIGHT - 3);
    const widthPct = 100 / layout.columns;
    const leftPct = widthPct * layout.column;
    const runStatus = eventMeta(event).runStatus;
    // A short block has no room for a stacked time and title, so those keep
    // the time on the same line as the title.
    return '<button class="calendar-event-block' + (height < 42 ? ' is-compact' : '') + (state.selectedEventId === event.id ? ' active' : '')
      + (runStatus ? ' run-' + escapeHtml(runStatus) : '')
      + '" style="top:' + top + 'px;height:' + height + 'px;left:calc(' + leftPct + '% + 6px);width:calc(' + widthPct + '% - 12px);background:' + meta.surface + ';border-color:' + meta.border + ';color:' + meta.color + ';" onclick="CAL.selectEvent(\'' + event.id + '\')">'
      + '<span class="calendar-event-time">' + escapeHtml(formatTime(start)) + '</span>'
      + '<span class="calendar-event-block-title">' + escapeHtml(event.title) + '</span>'
      + agentBadge(event)
      + runStatusBadge(event)
      + '</button>';
  }

  function renderAgendaView() {
    const start = state.selectedDate;
    const grouped = [];
    for (let i = 0; i <= 13; i += 1) {
      const day = addDays(start, i);
      const items = eventsForDate(day);
      const countdownItems = countdownsForDate(day);
      const wellnessItems = wellnessForDate(day);
      if (items.length || countdownItems.length || wellnessItems.length) grouped.push({ day, items, countdownItems, wellnessItems });
    }
    if (!grouped.length) return '<div class="calendar-empty" style="margin:20px;">Nothing is scheduled in this range yet.</div>';
    return '<div class="calendar-agenda">' + grouped.map(group => '<div class="calendar-agenda-group"><div class="calendar-agenda-date">' + escapeHtml(formatLongDate(group.day)) + '</div><div class="calendar-agenda-list">' + group.countdownItems.map(renderCountdownAgendaRow).join('') + group.wellnessItems.map(renderWellnessAgendaRow).join('') + group.items.map(event => {
      const meta = eventStyle(event);
      const startDate = parseLocalIso(event.start);
      const endDate = parseLocalIso(event.end);
      const status = runStatusLine(event);
      return '<button class="calendar-agenda-row" onclick="CAL.selectEvent(\'' + event.id + '\')">'
        + '<div class="calendar-agenda-row-time">' + escapeHtml(formatRange(startDate, endDate)) + '</div>'
        + '<div class="calendar-agenda-row-copy"><strong>' + escapeHtml(event.title) + '</strong>'
        + '<span>' + escapeHtml(status || event.notes || meta.label) + '</span>'
        + agentBadge(event)
        + '</div>'
        + '<span class="calendar-status-chip"><span class="calendar-chip-swatch" style="background:' + meta.dot + '"></span>' + meta.label + '</span>'
        + '</button>';
    }).join('') + '</div></div>').join('') + '</div>';
  }

  function renderMainBoard() {
    if (state.view === 'month') return renderMonthView();
    if (state.view === 'day') return renderTimeGrid([state.selectedDate]);
    if (state.view === 'agenda') return renderAgendaView();
    const weekStart = startOfWeek(state.cursorDate);
    const weekDays = Array.from({ length: 7 }).map((_, index) => addDays(weekStart, index));
    return renderTimeGrid(weekDays);
  }
  // Google events carry a deep link back to the real event; local ones do not.
  function googleLinkButton(event) {
    if (!event || !event.htmlLink) return '';
    return '<a href="' + escapeHtml(event.htmlLink) + '" target="_blank" rel="noopener noreferrer"'
      + ' onclick="event.stopPropagation();"'
      + ' style="background:rgba(99,102,241,0.12);border:1px solid rgba(99,102,241,0.32);color:#a5b4fc;'
      + 'border-radius:6px;padding:2px 8px;font-size:11px;text-decoration:none;">Google &#8599;</a>';
  }

  function renderTodayPanel() {
    const upcoming = nextUpcoming(3);
    if (!upcoming.length) return '<div class="calendar-empty">Your calendar is wide open.</div>';
    return upcoming.map(event => {
      const meta = eventStyle(event);
      const start = parseLocalIso(event.start);
      return '<button class="calendar-next-item" onclick="CAL.selectEvent(\'' + event.id + '\')">'
        + '<div class="calendar-next-time">' + escapeHtml(formatShortDate(start)) + ' / ' + escapeHtml(formatTime(start)) + '</div>'
        + '<div class="calendar-next-title">' + escapeHtml(event.title) + '</div>'
        + '<div class="calendar-next-meta">' + escapeHtml(meta.label + ' / ' + (event.location || event.notes || 'Ready to run')) + '</div>'
        + '<div style="display:flex;justify-content:flex-end;gap:6px;margin-top:4px;">'
        + '<button onclick="event.stopPropagation();CAL.openEventEditor(\'' + event.id + '\')" style="background:rgba(56,189,248,0.10);border:1px solid rgba(56,189,248,0.28);color:#38bdf8;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;">' + escapeHtml(editActionLabel(event)) + '</button>'
        + '<button onclick="event.stopPropagation();CAL.deleteEvent(\'' + event.id + '\')" style="background:rgba(239,68,68,0.1);border:1px solid rgba(239,68,68,0.3);color:#ef4444;border-radius:6px;padding:2px 8px;font-size:11px;cursor:pointer;">' + escapeHtml(deleteActionLabel(event)) + '</button>'
        + googleLinkButton(event)
        + '</div>'
        + '</button>';
    }).join('');
  }

  function renderTasks() {
    const tasks = visibleTasks();
    if (!tasks.length) return '<div class="calendar-empty">All tasks are scheduled.</div>';
    return tasks.map(task => '<div class="calendar-task-card" draggable="true" ondragstart="CAL.dragTaskStart(event, \'' + task.id + '\')">'
      + '<div class="calendar-task-header">'
      + '<div><div class="calendar-task-title">' + escapeHtml(task.title) + '</div><div class="calendar-task-meta">' + task.duration + ' min / due ' + escapeHtml(formatShortDate(parseLocalIso(task.due))) + ' / drag onto the calendar</div></div>'
      + '<span class="calendar-priority ' + task.priority + '">' + escapeHtml(task.priority) + '</span>'
      + '</div>'
      + '<div class="calendar-task-actions">'
      + '<button class="calendar-btn tiny" onclick="CAL.blockTask(\'' + task.id + '\')">Block time</button>'
      + '<button class="calendar-btn tiny ghost" onclick="CAL.markTaskDone(\'' + task.id + '\')">Done</button>'
      + '</div>'
      + '</div>').join('');
  }

  function renderSuggestions() {
    const suggestions = buildSuggestions();
    if (!suggestions.length) return '<div class="calendar-empty">No suggestions at the moment.</div>';
    return suggestions.map(item => '<div class="calendar-suggestion">'
      + '<div class="calendar-suggestion-title">' + escapeHtml(item.title) + '</div>'
      + '<div class="calendar-suggestion-copy">' + escapeHtml(item.copy) + '</div>'
      + '<div class="calendar-action-row"><button class="calendar-btn tiny" onclick="' + item.action + '">' + escapeHtml(item.cta) + '</button></div>'
      + '</div>').join('');
  }

  function eventSeriesId(event) {
    if (!event) return null;
    if (event.seriesId) return event.seriesId;
    const serverMatch = String(event.serverId || event.id || '').match(/^recur_\d{4}-\d{2}-\d{2}_(.+)$/);
    if (serverMatch) return serverMatch[1];
    if (!event.recurring) return null;
    const localMatch = String(event.id || '').match(/^evt_(.+)_-?\d+$/);
    return localMatch ? localMatch[1] : null;
  }

  function isRecurringEvent(event) {
    return Boolean(event && (event.recurring || eventSeriesId(event)));
  }

  function deleteActionLabel(event) {
    return isRecurringEvent(event) ? 'delete series' : 'delete';
  }

  function editActionLabel(event) {
    return isRecurringEvent(event) ? 'edit series' : 'edit event';
  }

  function snoozeActionLabel(event) {
    return isRecurringEvent(event) ? '+15m daily' : 'Snooze 15m';
  }

  function moveActionLabel(event) {
    return isRecurringEvent(event) ? '10:00 daily' : 'Tomorrow 10:00';
  }

  const noteSaveTimers = {};

  function patchTargetPath(event) {
    const seriesId = eventSeriesId(event);
    if (seriesId && isRecurringEvent(event)) {
      return '/api/calendar/series/' + encodeURIComponent(seriesId);
    }
    const serverId = event.serverId || null;
    return serverId ? '/api/calendar/events/' + encodeURIComponent(serverId) : null;
  }

  async function persistEventPatch(event, body) {
    const path = patchTargetPath(event);
    if (!path) return true;
    try {
      const response = await fetch(path, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(body)
      });
      return response.ok;
    } catch (_) {
      return false;
    }
  }

  function applySingleEventPatchLocal(event, body) {
    if (body.title) event.title = body.title;
    if (body.notes !== undefined) event.notes = body.notes;
    if (body.type) event.type = body.type;
    if (body.start) event.start = body.start;
    if (body.end) event.end = body.end;
  }

  function applySeriesEventPatchLocal(seriesId, body) {
    const start = body.start ? parseLocalIso(body.start) : null;
    const end = body.end ? parseLocalIso(body.end) : null;
    state.events.forEach(item => {
      if (eventSeriesId(item) !== seriesId) return;
      if (body.title) item.title = body.title;
      if (body.notes !== undefined) item.notes = body.notes;
      if (body.type) item.type = body.type;
      if (start && end) {
        const day = parseLocalIso(item.start);
        item.start = formatLocalIso(withTime(day, start.getHours(), start.getMinutes()));
        item.end = formatLocalIso(withTime(day, end.getHours(), end.getMinutes()));
      }
    });
  }

  async function updateEventLocallyAndPersist(event, body, options) {
    const isSeries = isRecurringEvent(event) && Boolean(eventSeriesId(event));
    const ok = await persistEventPatch(event, body);
    if (!ok) {
      setFlash((options && options.failureMessage) || 'Update failed. Try again.', 'warn');
      render();
      return false;
    }
    if (isSeries) {
      applySeriesEventPatchLocal(eventSeriesId(event), body);
    } else {
      applySingleEventPatchLocal(event, body);
      if (body.start) {
        state.selectedDate = parseDateKey(dateKey(body.start));
        state.cursorDate = state.selectedDate;
      }
    }
    if (options && options.successMessage) {
      setFlash(options.successMessage, 'info');
    }
    render();
    return true;
  }

  function updateEditField(field, value) {
    if (!state.editDraft) return;
    state.editDraft[field] = value;
  }

  function openEventEditor(id) {
    const event = id ? findEvent(id) : selectedEvent();
    if (!event) return;
    state.selectedEventId = event.id;
    state.selectedDate = parseDateKey(dateKey(event.start));
    if (state.view === 'month') state.cursorDate = state.selectedDate;
    state.editingEventId = event.id;
    state.editDraft = buildEventEditDraft(event);
    render();
  }

  function cancelEventEdit() {
    if (!state.editingEventId) return;
    resetEventEditor();
    render();
  }

  async function saveEventEdit() {
    if (state.creatingEvent) {
      const draft = state.editDraft;
      if (!draft) return;
      const title = String(draft.title || '').trim();
      if (!title) { setFlash('Title is required before saving.', 'warn'); render(); return; }
      const nextStart = combineInputDateTime(draft.date, draft.startTime);
      const nextEnd = combineInputDateTime(draft.date, draft.endTime);
      if (!nextStart || !nextEnd) { setFlash('Choose a valid date and time before saving.', 'warn'); render(); return; }
      if (nextEnd <= nextStart) { setFlash('End time must be after the start time.', 'warn'); render(); return; }
      createEvent({ title, type: draft.type, notes: draft.notes || '', start: formatLocalIso(nextStart), end: formatLocalIso(nextEnd) });
      setFlash('Created ' + title + '.', 'info');
      render();
      return;
    }
    const event = state.editingEventId ? findEvent(state.editingEventId) : selectedEvent();
    const draft = state.editDraft;
    if (!event || !draft) return;

    const title = String(draft.title || '').trim();
    if (!title) {
      setFlash('Title is required before saving.', 'warn');
      render();
      return;
    }

    const baseDate = isRecurringEvent(event) ? dateKey(event.start) : draft.date;
    const nextStart = combineInputDateTime(baseDate, draft.startTime);
    const nextEnd = combineInputDateTime(baseDate, draft.endTime);
    if (!nextStart || !nextEnd) {
      setFlash('Choose a valid date and time before saving.', 'warn');
      render();
      return;
    }
    if (nextEnd <= nextStart) {
      setFlash('End time must be after the start time.', 'warn');
      render();
      return;
    }

    const timerKey = eventSeriesId(event) || event.serverId || event.id;
    if (noteSaveTimers[timerKey]) {
      window.clearTimeout(noteSaveTimers[timerKey]);
      delete noteSaveTimers[timerKey];
    }

    const body = {
      title,
      type: TYPE_META[draft.type] ? draft.type : event.type,
      notes: draft.notes || '',
      start: formatLocalIso(nextStart),
      end: formatLocalIso(nextEnd)
    };

    const ok = await updateEventLocallyAndPersist(event, body, {
      successMessage: isRecurringEvent(event)
        ? 'Updated the recurring series for ' + title + '.'
        : 'Saved changes to ' + title + '.',
      failureMessage: isRecurringEvent(event)
        ? 'Could not save the recurring series. Try again.'
        : 'Could not save the event. Try again.'
    });
    if (!ok) return;

    resetEventEditor();
    render();
  }

  function selectedEvent() {
    ensureSelection();
    return state.selectedEventId ? findEvent(state.selectedEventId) : null;
  }

  function buildEventEditDraft(event) {
    const start = parseLocalIso(event.start);
    const end = parseLocalIso(event.end);
    return {
      title: event.title || '',
      type: TYPE_META[event.type] ? event.type : 'meeting',
      date: dateKey(start),
      startTime: formatTimeInput(start),
      endTime: formatTimeInput(end),
      notes: event.notes || ''
    };
  }

  function isEditingSelectedEvent(event) {
    return Boolean(event && state.editingEventId === event.id && state.editDraft);
  }

  function renderAttachments(event) {
    if (!event.attachments || !event.attachments.length) return '<div class="calendar-empty" style="margin-top:12px;">No attachments yet.</div>';
    return '<div class="calendar-attachment-list">' + event.attachments.map(item => {
      const href = item.href || '#';
      return '<a class="calendar-attachment" href="' + escapeHtml(href) + '" target="_blank">' + escapeHtml(item.label) + '</a>';
    }).join('') + '</div>';
  }

  function renderEventEditor(event) {
    const draft = state.editDraft || buildEventEditDraft(event);
    const recurring = isRecurringEvent(event);
    const typeOptions = Object.keys(TYPE_META).map(key => {
      return '<option value="' + key + '"' + (draft.type === key ? ' selected' : '') + '>' + escapeHtml(TYPE_META[key].label) + '</option>';
    }).join('');
    const scheduleFields = recurring
      ? '<div class="calendar-form-grid calendar-form-grid-split">'
        + '<label class="calendar-form-field"><span class="calendar-form-label">Start time</span><input class="calendar-form-input" type="time" value="' + escapeHtml(draft.startTime || '') + '" onchange="CAL.updateEditField(\'startTime\', this.value)" /></label>'
        + '<label class="calendar-form-field"><span class="calendar-form-label">End time</span><input class="calendar-form-input" type="time" value="' + escapeHtml(draft.endTime || '') + '" onchange="CAL.updateEditField(\'endTime\', this.value)" /></label>'
        + '</div>'
      : '<div class="calendar-form-grid calendar-form-grid-three">'
        + '<label class="calendar-form-field"><span class="calendar-form-label">Date</span><input class="calendar-form-input" type="date" value="' + escapeHtml(draft.date || '') + '" onchange="CAL.updateEditField(\'date\', this.value)" /></label>'
        + '<label class="calendar-form-field"><span class="calendar-form-label">Start time</span><input class="calendar-form-input" type="time" value="' + escapeHtml(draft.startTime || '') + '" onchange="CAL.updateEditField(\'startTime\', this.value)" /></label>'
        + '<label class="calendar-form-field"><span class="calendar-form-label">End time</span><input class="calendar-form-input" type="time" value="' + escapeHtml(draft.endTime || '') + '" onchange="CAL.updateEditField(\'endTime\', this.value)" /></label>'
        + '</div>';

    return '<div class="calendar-edit-form">'
      + '<div class="calendar-edit-hint">' + escapeHtml(recurring ? 'These changes apply to every event in this recurring series.' : 'These changes apply to this event only.') + '</div>'
      + '<div class="calendar-form-grid">'
      + '<label class="calendar-form-field calendar-form-field-full"><span class="calendar-form-label">Title</span><input class="calendar-form-input" type="text" value="' + escapeHtml(draft.title || '') + '" oninput="CAL.updateEditField(\'title\', this.value)" /></label>'
      + '<label class="calendar-form-field"><span class="calendar-form-label">Type</span><select class="calendar-form-select" onchange="CAL.updateEditField(\'type\', this.value)">' + typeOptions + '</select></label>'
      + '<div class="calendar-form-field"><span class="calendar-form-label">Scope</span><div class="calendar-form-static">' + escapeHtml(recurring ? 'Every event in this daily series' : 'This event only') + '</div></div>'
      + '</div>'
      + scheduleFields
      + '<label class="calendar-form-field calendar-form-field-full"><span class="calendar-form-label">Notes</span><textarea class="calendar-note-input calendar-edit-textarea" placeholder="Add notes for this meeting or reminder..." oninput="CAL.updateEditField(\'notes\', this.value)">' + escapeHtml(draft.notes || '') + '</textarea></label>'
      + '<div class="calendar-action-row">'
      + '<button class="calendar-btn primary tiny" onclick="CAL.saveEventEdit()">' + escapeHtml(recurring ? 'Save series' : 'Save changes') + '</button>'
      + '<button class="calendar-btn tiny ghost" onclick="CAL.cancelEventEdit()">Cancel</button>'
      + '</div>'
      + '</div>';
  }

  function renderNewEventForm() {
    const draft = state.editDraft;
    const typeOptions = Object.keys(TYPE_META).map(key => {
      return '<option value="' + key + '"' + (draft.type === key ? ' selected' : '') + '>' + escapeHtml(TYPE_META[key].label) + '</option>';
    }).join('');
    return '<div class="calendar-detail-card">'
      + '<div class="calendar-detail-label">New event</div>'
      + '<div class="calendar-edit-form">'
      + '<div class="calendar-form-grid">'
      + '<label class="calendar-form-field calendar-form-field-full"><span class="calendar-form-label">Title</span><input class="calendar-form-input" type="text" value="' + escapeHtml(draft.title || '') + '" placeholder="Event title" oninput="CAL.updateEditField(\'title\', this.value)" /></label>'
      + '<label class="calendar-form-field"><span class="calendar-form-label">Type</span><select class="calendar-form-select" onchange="CAL.updateEditField(\'type\', this.value)">' + typeOptions + '</select></label>'
      + '</div>'
      + '<div class="calendar-form-grid calendar-form-grid-three">'
      + '<label class="calendar-form-field"><span class="calendar-form-label">Date</span><input class="calendar-form-input" type="date" value="' + escapeHtml(draft.date || '') + '" onchange="CAL.updateEditField(\'date\', this.value)" /></label>'
      + '<label class="calendar-form-field"><span class="calendar-form-label">Start time</span><input class="calendar-form-input" type="time" value="' + escapeHtml(draft.startTime || '') + '" onchange="CAL.updateEditField(\'startTime\', this.value)" /></label>'
      + '<label class="calendar-form-field"><span class="calendar-form-label">End time</span><input class="calendar-form-input" type="time" value="' + escapeHtml(draft.endTime || '') + '" onchange="CAL.updateEditField(\'endTime\', this.value)" /></label>'
      + '</div>'
      + '<label class="calendar-form-field calendar-form-field-full"><span class="calendar-form-label">Notes</span><textarea class="calendar-note-input calendar-edit-textarea" placeholder="Add notes..." oninput="CAL.updateEditField(\'notes\', this.value)">' + escapeHtml(draft.notes || '') + '</textarea></label>'
      + '<div class="calendar-action-row">'
      + '<button class="calendar-btn primary tiny" onclick="CAL.saveEventEdit()">Create event</button>'
      + '<button class="calendar-btn tiny ghost" onclick="CAL.cancelEventEdit()">Cancel</button>'
      + '</div>'
      + '</div>'
      + '</div>';
  }

  // The execution strip for an agent-run block. Deliberately one line of status
  // plus the actions the server will actually honour in this state - a button
  // that cannot work is worse than no button.
  function renderAgentRunPanel(event) {
    const meta = eventMeta(event);
    if (meta.executionMode !== 'agent-run' && meta.eventKind !== 'agent-run') return '';

    const status = meta.runStatus || 'scheduled';
    const stale = isRunStale(meta);
    const headline = [meta.agentId, meta.projectId, runLabel(meta) || 'Scheduled'].filter(Boolean).join(' · ');
    const detail = [];
    if (status === 'scheduled' && meta.executionId) detail.push('Sent to Penny - waiting to be claimed.');
    if (stale) detail.push('No heartbeat for over 20 minutes.');
    if (meta.runProgress && !stale) detail.push(meta.runProgress);
    if (meta.runSummary) detail.push(meta.runSummary);

    const actions = [];
    if (status === 'scheduled' && !meta.executionId) {
      actions.push('<button class="calendar-btn primary tiny" onclick="CAL.dispatchRun(\'' + event.id + '\')">Start now</button>');
    }
    if (status === 'scheduled' && meta.executionId) {
      actions.push('<button class="calendar-btn tiny ghost" onclick="CAL.cancelDispatch(\'' + event.id + '\')">Cancel before start</button>');
    }
    if (status === 'needs_input' && meta.approvalId) {
      actions.push('<button class="calendar-btn primary tiny" onclick="CAL.approveBuild(\'' + event.id + '\')">Approve build</button>');
    }
    if (meta.executionId || meta.pennySessionId) {
      actions.push('<a class="calendar-btn tiny ghost" href="/mission-board.html" target="_blank" rel="noopener noreferrer">View Penny execution</a>');
    }
    if (meta.resultUrl) {
      actions.push('<a class="calendar-btn tiny" href="' + escapeHtml(meta.resultUrl) + '" target="_blank" rel="noopener noreferrer">View result</a>');
    }
    if (status === 'failed') {
      actions.push('<button class="calendar-btn tiny" onclick="CAL.retryRun(\'' + event.id + '\')">Retry failed run</button>');
    }

    return '<div class="calendar-run-panel run-' + escapeHtml(status) + '">'
      + '<div class="calendar-run-headline">' + escapeHtml(headline) + '</div>'
      + (detail.length ? '<div class="calendar-run-detail">' + escapeHtml(detail.join(' · ')) + '</div>' : '')
      + (actions.length ? '<div class="calendar-action-row">' + actions.join('') + '</div>' : '')
      + '</div>';
  }

  function renderDetailCard() {
    if (state.creatingEvent) return renderNewEventForm();
    const event = selectedEvent();
    if (!event) return '<div class="calendar-empty">Select an event to see notes and quick actions.</div>';
    const meta = eventStyle(event);
    const start = parseLocalIso(event.start);
    const end = parseLocalIso(event.end);
    const snoozeLabel = snoozeActionLabel(event);
    const moveLabel = moveActionLabel(event);
    const editing = isEditingSelectedEvent(event);
    return '<div class="calendar-detail-card">'
      + '<div class="calendar-detail-label">' + (event.type === 'meeting' ? 'Meeting intelligence' : 'Selected event') + '</div>'
      + '<div class="calendar-detail-top">'
      + '<div><div class="calendar-detail-title">' + escapeHtml(event.title) + '</div><div class="calendar-detail-meta">' + escapeHtml(formatLongDate(start) + ' / ' + formatRange(start, end)) + (event.location ? ' / ' + escapeHtml(event.location) : '') + '</div></div>'
      + '<span class="calendar-status-chip"><span class="calendar-chip-swatch" style="background:' + meta.dot + '"></span>' + meta.label + '</span>'
      + '</div>'
      + renderAgentRunPanel(event)
      + (editing
        ? renderEventEditor(event)
        : '<textarea class="calendar-note-input" placeholder="Add notes for this meeting or reminder..." oninput="CAL.updateNotes(\'' + event.id + '\', this.value)">' + escapeHtml(event.notes || '') + '</textarea>')
      + renderAttachments(event)
      + (editing
        ? ''
        : '<div class="calendar-action-row">'
        + '<button class="calendar-btn primary tiny" onclick="CAL.openEventEditor(\'' + event.id + '\')">' + escapeHtml(editActionLabel(event)) + '</button>'
        + '<button class="calendar-btn tiny" onclick="CAL.snoozeSelected(15)">' + escapeHtml(snoozeLabel) + '</button>'
        + '<button class="calendar-btn tiny ghost" onclick="CAL.moveSelectedTomorrow()">' + escapeHtml(moveLabel) + '</button>'
        + '<button class="calendar-btn tiny ghost" onclick="CAL.convertSelectedToTask()">Convert to task</button>'
        + '<button class="calendar-btn tiny ghost" onclick="CAL.deleteEvent(\'' + event.id + '\')">' + escapeHtml(deleteActionLabel(event)) + '</button>'
        + (event.type === 'meeting' ? '<button class="calendar-btn tiny" onclick="CAL.prepareBrief()">Prepare brief</button><button class="calendar-btn tiny" onclick="CAL.createRecapFor(\'' + event.id + '\')">Summarize after</button>' : '')
        + '</div>')
      + '</div>';
  }

  function renderRightRail() {
    return '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Today</div></div>'
      + '<div class="calendar-today-list">' + renderTodayPanel() + '</div>'
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Tasks to schedule</div><button class="calendar-section-link" onclick="CAL.blockTopTask()">Use best slot</button></div>'
      + '<div class="calendar-task-list">' + renderTasks() + '</div>'
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Agent suggestions</div></div>'
      + '<div class="calendar-suggestion-list">' + renderSuggestions() + '</div>'
      + '</div>'
      + '<div class="calendar-section">'
      + '<div class="calendar-section-head"><div class="calendar-section-title">Meeting intelligence</div></div>'
      + renderDetailCard()
      + '</div>';
  }

  function renderFlash() {
    if (!state.flash) return '';
    return '<div class="calendar-flash' + (state.flash.tone === 'warn' ? ' warn' : '') + '">' + escapeHtml(state.flash.message) + '</div>';
  }

  function renderTop() {
    return '<div class="calendar-top-row">'
      + '<div>'
      + '<div class="calendar-kicker">Time command</div>'
      + '<div class="calendar-title">Calendar</div>'
      + '<div class="calendar-subtitle">Plan the day, protect focus, and let the agent turn plain language into scheduled actions without leaving the workspace.</div>'
      + '</div>'
      + '<div class="calendar-actions">'
      + '<button class="calendar-btn primary" onclick="CAL.quickAdd(\'event\')">Add event</button>'
      + '<button class="calendar-btn" onclick="CAL.quickAdd(\'reminder\')">Add reminder</button>'
      + '<button class="calendar-btn" onclick="CAL.quickAdd(\'focus\')">Add focus block</button>'
      + '<button class="calendar-btn warm" onclick="CAL.quickAdd(\'workflow\')">Add recurring workflow</button>'
      + '</div>'
      + '</div>'
      + '<div class="calendar-command">'
      + '<div class="calendar-input-wrap">'
      + '<div class="calendar-input-icon">AI</div>'
      + '<div class="calendar-input-group">'
      + '<label class="calendar-input-label" for="calendar-natural-input">Schedule with AI</label>'
      + '<input id="calendar-natural-input" class="calendar-input" type="text" value="' + escapeHtml(state.command) + '" oninput="CAL.updateCommand(this.value)" />'
      + '</div></div>'
      + '<button class="calendar-btn primary" onclick="CAL.scheduleWithAI()">Turn text into event</button>'
      + '</div>'
      + '<div class="calendar-command-examples">' + renderCommandExamples() + '</div>'
      + '<div class="calendar-legend">' + renderLegend() + '</div>';
  }

  function render() {
    const root = document.getElementById('calendar-app');
    if (!root) return;
    ensureSelection();
    syncEventEditor();
    if (!state.gcalFetchStarted) {
      state.gcalFetchStarted = true;
      loadSchedulingPreferences();
      loadGoogleEvents();
    }
    // Independent of Google: a failed or missing connection costs the events,
    // never the countdowns.
    if (state.showCountdowns) loadCountdowns(false);
    // Loaded with the layer off too, so the pause chips know where they stand.
    loadWellness(false);
    root.innerHTML = '<div class="calendar-shell calendar-compact-shell">'
      + '<section class="calendar-stage calendar-compact-stage calendar-view-' + state.view + '">'
      + renderFlash()
      + '<div class="calendar-board calendar-compact-board">'
      + renderToolbar()
      + renderLaneBar()
      + renderCountdownBar()
      + renderCountdownDetail()
      + renderWellnessDetail()
      + renderCalendarStateNotice()
      + renderMainBoard()
      + '</div>'
      + '</section></div>';
    afterRender();
  }

  // Month rows resize with the window, so the pill count has to be recomputed
  // rather than fixed at first paint.
  let refitTimer = null;
  window.addEventListener('resize', () => {
    if (refitTimer) clearTimeout(refitTimer);
    refitTimer = setTimeout(fitMonthCells, 120);
  });
  // Entering or leaving Focus Mode changes the board's height by the topbar,
  // and it fires no resize event. Same refit, different trigger.
  window.addEventListener('ao-focus-change', () => {
    if (refitTimer) clearTimeout(refitTimer);
    refitTimer = setTimeout(fitMonthCells, 160);
  });
  function jumpToDate(value) {
    const date = typeof value === 'string' ? parseDateKey(value) : startOfDay(value);
    state.selectedDate = date;
    state.cursorDate = date;
    if (state.view === 'agenda') state.view = 'day';
    render();
  }

  function goToday() {
    state.selectedDate = state.today;
    state.cursorDate = state.today;
    render();
  }

  function navigate(step) {
    if (state.view === 'month') {
      state.cursorDate = addMonths(state.cursorDate, step);
      state.selectedDate = startOfDay(new Date(state.cursorDate.getFullYear(), state.cursorDate.getMonth(), 1));
    } else if (state.view === 'week') {
      state.cursorDate = addDays(state.cursorDate, step * 7);
      state.selectedDate = addDays(state.selectedDate, step * 7);
    } else {
      state.cursorDate = addDays(state.cursorDate, step);
      state.selectedDate = addDays(state.selectedDate, step);
    }
    render();
  }

  function changeView(view) {
    state.view = view;
    render();
  }

  // Month cells only show the events that fit, so "+N more" has to lead
  // somewhere: the day view lists all of them.
  function openDay(value) {
    const date = typeof value === 'string' ? parseDateKey(value) : startOfDay(value);
    state.selectedDate = date;
    state.cursorDate = date;
    state.view = 'day';
    render();
  }

  function selectEvent(id) {
    const event = findEvent(id);
    if (!event) return;
    if (state.selectedEventId !== id) resetEventEditor();
    state.selectedEventId = id;
    state.selectedDate = parseDateKey(dateKey(event.start));
    if (state.view === 'month') state.cursorDate = state.selectedDate;
    render();
  }

  function setSearch(value) {
    state.search = value;
    render();
  }

  function toggleFilter(type) {
    state.filters[type] = !state.filters[type];
    const activeFilters = Object.keys(state.filters).filter(key => state.filters[key]);
    if (!activeFilters.length) state.filters[type] = true;
    render();
  }

  function updateCommand(value) {
    state.command = value;
  }

  function loadCommand(value) {
    state.command = value;
    render();
  }

  function setFlash(message, tone) {
    state.flash = { message: message, tone: tone || 'info' };
    if (state.flashTimer) window.clearTimeout(state.flashTimer);
    state.flashTimer = window.setTimeout(function () {
      state.flash = null;
      // The host page's view id has changed over time (view-calendar, -v3), so
      // key off the mount point instead - it is the same on every page.
      const root = document.getElementById('calendar-app');
      if (root && root.offsetParent !== null) render();
    }, 3500);
  }

  function parseWeekdayToken(baseDate, token, forceNext) {
    const names = {
      sunday: 0,
      monday: 1,
      tuesday: 2,
      wednesday: 3,
      thursday: 4,
      friday: 5,
      saturday: 6
    };
    const target = names[token];
    if (typeof target !== 'number') return startOfDay(baseDate);
    const current = startOfDay(baseDate);
    let diff = (target - current.getDay() + 7) % 7;
    if (diff === 0 || forceNext) diff += 7;
    return addDays(current, diff);
  }

  function parseTimeToken(text, fallbackHour) {
    const timeMatch = text.match(/at\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)?/i);
    if (!timeMatch) return { hour: fallbackHour, minute: 0 };
    let hour = Number(timeMatch[1]);
    const minute = Number(timeMatch[2] || 0);
    const suffix = (timeMatch[3] || '').toLowerCase();
    if (suffix === 'pm' && hour < 12) hour += 12;
    if (suffix === 'am' && hour === 12) hour = 0;
    if (!suffix && hour < 7) hour += 12;
    return { hour, minute };
  }

  function parseDurationToken(text, fallback) {
    const durationMatch = text.match(/for\s+(\d+)\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)/i);
    if (!durationMatch) return fallback;
    const value = Number(durationMatch[1]);
    const unit = durationMatch[2].toLowerCase();
    return unit.startsWith('h') ? value * 60 : value;
  }

  function parseNaturalText(text) {
    const lower = text.toLowerCase();
    let type = 'meeting';
    if (lower.includes('focus')) type = 'focus';
    else if (lower.includes('remind')) type = 'reminder';
    else if (lower.includes('workflow') || lower.includes('recurring')) type = 'automation';
    else if (lower.includes('deadline')) type = 'deadline';
    else if (lower.includes('task')) type = 'task';

    let date = state.selectedDate;
    if (lower.includes('tomorrow')) date = addDays(state.today, 1);
    else if (lower.includes('today')) date = state.today;
    else {
      const weekdayMatch = lower.match(/(next\s+)?(monday|tuesday|wednesday|thursday|friday|saturday|sunday)/);
      if (weekdayMatch) {
        date = parseWeekdayToken(state.today, weekdayMatch[2], Boolean(weekdayMatch[1]));
      }
    }

    const defaults = {
      meeting: { hour: 14, minutes: 60 },
      focus: { hour: 9, minutes: 90 },
      reminder: { hour: 11, minutes: 20 },
      automation: { hour: 8, minutes: 30 },
      deadline: { hour: 16, minutes: 30 },
      task: { hour: 10, minutes: 60 }
    };
    const time = parseTimeToken(lower, defaults[type].hour);
    const duration = parseDurationToken(lower, defaults[type].minutes);

    const cleaned = text
      .replace(/next\s+(monday|tuesday|wednesday|thursday|friday|saturday|sunday)/ig, '')
      .replace(/\b(today|tomorrow|monday|tuesday|wednesday|thursday|friday|saturday|sunday)\b/ig, '')
      .replace(/at\s+\d{1,2}(?::\d{2})?\s*(am|pm)?/ig, '')
      .replace(/for\s+\d+\s*(m|min|mins|minute|minutes|h|hr|hrs|hour|hours)/ig, '')
      .replace(/^remind me to\s+/i, '')
      .replace(/\s+/g, ' ')
      .trim();

    const title = cleaned
      ? cleaned.charAt(0).toUpperCase() + cleaned.slice(1)
      : TYPE_META[type].label;

    const start = withTime(date, time.hour, time.minute);
    const end = addMinutes(start, duration);
    return { title, type, start, end };
  }

  function createEvent(data) {
    const event = Object.assign({
      id: uid('evt'),
      attachments: [],
      notes: ''
    }, data);
    resetEventEditor();
    state.events.push(event);
    state.events.sort(compareEvents);
    state.selectedEventId = event.id;
    state.selectedDate = parseDateKey(dateKey(event.start));
    state.cursorDate = state.selectedDate;
    // Persist through the server. It routes to Google when connected and keeps
    // using Agent Office storage otherwise.
    if (!data.gcalId) {
      fetch('/api/calendar/events', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: event.title, start: event.start, end: event.end, notes: event.notes || '', type: event.type || 'meeting' })
      }).then(function (response) {
        return response.ok ? response.json() : null;
      }).then(function (payload) {
        if (payload && payload.id) {
          event.serverId = payload.id;
          if (payload.gcalId) event.gcalId = payload.gcalId;
        }
      }).catch(function () {});
    }
    return event;
  }

  async function scheduleWithAI() {
    const input = state.command.trim();
    if (!input) return;

    if (state.gcalConfigured) {
      try {
        const resp = await fetch('/api/calendar/quick-add', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: input })
        });
        if (resp.ok) {
          const gEvent = await resp.json();
          const startRaw = gEvent.start && (gEvent.start.dateTime || gEvent.start.date + 'T00:00');
          const endRaw = gEvent.end && (gEvent.end.dateTime || gEvent.end.date + 'T23:59');
          if (startRaw) {
            const startDate = new Date(startRaw);
            const endDate = new Date(endRaw || startRaw);
            const event = Object.assign({
              id: uid('gcal'),
              attachments: [],
              notes: 'Created from natural language command. Synced to Google Calendar.'
            }, {
              title: gEvent.summary || input,
              type: 'meeting',
              start: formatLocalIso(startDate),
              end: formatLocalIso(endDate),
              gcalId: gEvent.id,
              serverId: 'gcal:' + gEvent.id
            });
            state.events.push(event);
            state.events.sort(compareEvents);
            state.selectedEventId = event.id;
            state.selectedDate = parseDateKey(dateKey(event.start));
            state.cursorDate = state.selectedDate;
            const exactDate = new Intl.DateTimeFormat('en-CA', {
              weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit'
            }).format(startDate);
            setFlash('Scheduled "' + event.title + '" on Google Calendar for ' + exactDate + '.', 'info');
            render();
            return;
          }
        }
      } catch (_) {
        // Fall through to local parse
      }
    }

    // Local parse fallback (no Google Calendar configured or API error)
    const parsed = parseNaturalText(input);
    const created = createEvent({
      title: parsed.title,
      type: parsed.type,
      start: formatLocalIso(parsed.start),
      end: formatLocalIso(parsed.end),
      notes: 'Created from natural language command.'
    });
    const exactDate = new Intl.DateTimeFormat('en-CA', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    }).format(parsed.start);
    setFlash('Scheduled "' + created.title + '" for ' + exactDate + '.', 'info');
    render();
  }
  function quickAdd(kind) {
    const day = state.selectedDate;
    const defaults = {
      event:    { type: 'meeting',    startTime: '14:00', endTime: '14:45' },
      reminder: { type: 'reminder',   startTime: '11:00', endTime: '11:20' },
      focus:    { type: 'focus',      startTime: '09:00', endTime: '10:30' },
      workflow: { type: 'automation', startTime: '08:00', endTime: '08:30' }
    };
    const d = defaults[kind] || defaults.event;
    state.creatingEvent = true;
    state.editDraft = { title: '', type: d.type, date: dateKey(day), startTime: d.startTime, endTime: d.endTime, notes: '' };
    render();
  }

  function bestSlotForTask(task) {
    const candidates = [state.selectedDate, parseDateKey(dateKey(task.due)), addDays(state.today, 1), addDays(state.today, 2)];
    for (let i = 0; i < candidates.length; i += 1) {
      const windows = freeWindows(candidates[i], task.duration);
      if (windows.length) return windows[0].start;
    }
    return withTime(state.selectedDate, 10, 0);
  }

  function blockTask(taskId, explicitDateKey, explicitHour) {
    const task = findTask(taskId);
    if (!task) return;
    let start;
    if (explicitDateKey) {
      const candidateDay = parseDateKey(explicitDateKey);
      start = withTime(candidateDay, Number(explicitHour), 0);
      const windows = freeWindows(candidateDay, task.duration);
      const matching = windows.find(window => window.start <= start && addMinutes(start, task.duration) <= window.end);
      if (!matching && windows.length) start = windows[0].start;
    } else {
      start = bestSlotForTask(task);
    }
    const end = addMinutes(start, task.duration);
    createEvent({
      title: task.title,
      type: task.tags && task.tags.includes('focus') ? 'focus' : 'task',
      start: formatLocalIso(start),
      end: formatLocalIso(end),
      notes: task.notes || 'Scheduled from the task list.'
    });
    state.tasks = state.tasks.filter(item => item.id !== taskId);
    setFlash('Blocked time for ' + task.title + ' on ' + formatShortDate(start) + ' at ' + formatTime(start) + '.', 'info');
    render();
  }

  function blockTopTask() {
    const task = visibleTasks()[0];
    if (!task) {
      setFlash('There are no unscheduled tasks left to block.', 'warn');
      render();
      return;
    }
    blockTask(task.id);
  }

  function markTaskDone(taskId) {
    const task = findTask(taskId);
    if (!task) return;
    task.done = true;
    setFlash('Marked ' + task.title + ' as done.', 'info');
    render();
  }

  function dragTaskStart(evt, taskId) {
    state.draggedTaskId = taskId;
    evt.dataTransfer.setData('text/plain', taskId);
    evt.dataTransfer.effectAllowed = 'move';
  }

  function allowTaskDrop(evt) {
    evt.preventDefault();
    evt.dataTransfer.dropEffect = 'move';
  }

  function dropTask(evt, dateStr, hour) {
    evt.preventDefault();
    const taskId = evt.dataTransfer.getData('text/plain') || state.draggedTaskId;
    if (!taskId) return;
    state.draggedTaskId = null;
    blockTask(taskId, dateStr, hour);
  }

  function updateNotes(eventId, value) {
    const event = findEvent(eventId);
    if (!event) return;
    const seriesId = eventSeriesId(event);
    if (seriesId && isRecurringEvent(event)) {
      applySeriesEventPatchLocal(seriesId, { notes: value });
    } else {
      event.notes = value;
    }
    const timerKey = seriesId || event.serverId || event.id;
    clearTimeout(noteSaveTimers[timerKey]);
    noteSaveTimers[timerKey] = setTimeout(async function () {
      const ok = await persistEventPatch(event, { notes: value });
      if (!ok) {
        setFlash('Could not save notes. Try again.', 'warn');
        render();
      }
    }, 300);
  }

  async function snoozeSelected(minutes) {
    const event = selectedEvent();
    if (!event) return;
    const start = addMinutes(parseLocalIso(event.start), minutes);
    const end = addMinutes(parseLocalIso(event.end), minutes);
    await updateEventLocallyAndPersist(event, {
      start: formatLocalIso(start),
      end: formatLocalIso(end)
    }, {
      successMessage: isRecurringEvent(event)
        ? 'Shifted the recurring series for ' + event.title + ' by ' + minutes + ' minutes.'
        : 'Snoozed ' + event.title + ' by ' + minutes + ' minutes.',
      failureMessage: isRecurringEvent(event)
        ? 'Could not update the recurring series. Try again.'
        : 'Could not update the event. Try again.'
    });
  }

  async function moveSelectedTomorrow() {
    const event = selectedEvent();
    if (!event) return;
    const duration = durationMinutes(event);
    const tomorrow = addDays(state.today, 1);
    const start = withTime(tomorrow, 10, 0);
    await updateEventLocallyAndPersist(event, {
      start: formatLocalIso(start),
      end: formatLocalIso(addMinutes(start, duration))
    }, {
      successMessage: isRecurringEvent(event)
        ? 'Moved the recurring series for ' + event.title + ' to 10:00 daily.'
        : 'Moved ' + event.title + ' to tomorrow at 10:00.',
      failureMessage: isRecurringEvent(event)
        ? 'Could not update the recurring series. Try again.'
        : 'Could not update the event. Try again.'
    });
  }

  function convertSelectedToTask() {
    const event = selectedEvent();
    if (!event || event.type === 'automation') {
      setFlash('Automation routines stay on the calendar. Pick a different event to convert.', 'warn');
      render();
      return;
    }
    state.tasks.push({
      id: uid('tsk'),
      title: event.title,
      duration: durationMinutes(event),
      due: event.start,
      priority: event.type === 'deadline' ? 'urgent' : 'high',
      done: false,
      notes: event.notes || 'Converted from a scheduled event.',
      tags: [event.type]
    });
    state.tasks.sort(compareTasks);
    state.events = state.events.filter(item => item.id !== event.id);
    state.selectedEventId = null;
    resetEventEditor();
    setFlash('Converted ' + event.title + ' into an unscheduled task.', 'info');
    render();
  }

  function prepareBrief() {
    const event = selectedEvent();
    if (!event || event.type !== 'meeting') return;
    const alreadyExists = state.events.some(item => item.title === 'Prepare brief - ' + event.title);
    if (alreadyExists) {
      setFlash('A prep brief already exists for this meeting.', 'warn');
      render();
      return;
    }
    const start = addMinutes(parseLocalIso(event.start), -45);
    createEvent({
      title: 'Prepare brief - ' + event.title,
      type: 'task',
      start: formatLocalIso(start),
      end: formatLocalIso(addMinutes(start, 30)),
      notes: 'Auto-created prep task before the meeting.'
    });
    setFlash('Prep brief added before ' + event.title + '.', 'info');
    render();
  }

  function createRecapFor(eventId) {
    const event = findEvent(eventId);
    if (!event) return;
    const recapTitle = 'Recap - ' + event.title;
    if (state.events.some(item => item.title === recapTitle)) {
      setFlash('A recap task already exists for this meeting.', 'warn');
      render();
      return;
    }
    const start = addMinutes(parseLocalIso(event.end), 15);
    createEvent({
      title: recapTitle,
      type: 'task',
      start: formatLocalIso(start),
      end: formatLocalIso(addMinutes(start, 30)),
      notes: 'Auto-created follow-up task after the meeting.'
    });
    setFlash('Recap task added after ' + event.title + '.', 'info');
    render();
  }

  async function shiftEvent(eventId, minutes) {
    const event = findEvent(eventId);
    if (!event) return;
    state.selectedEventId = eventId;
    const start = addMinutes(parseLocalIso(event.start), minutes);
    const end = addMinutes(parseLocalIso(event.end), minutes);
    await updateEventLocallyAndPersist(event, {
      start: formatLocalIso(start),
      end: formatLocalIso(end)
    }, {
      successMessage: isRecurringEvent(event)
        ? 'Shifted the recurring series for ' + event.title + ' by ' + minutes + ' minutes.'
        : 'Moved ' + event.title + ' by ' + minutes + ' minutes.',
      failureMessage: isRecurringEvent(event)
        ? 'Could not update the recurring series. Try again.'
        : 'Could not update the event. Try again.'
    });
  }

  // -- GOOGLE CALENDAR SYNC ---------------------------------------

  function googleEventToInternal(gEvent) {
    const startRaw = gEvent.start.dateTime || (gEvent.start.date + 'T00:00');
    const endRaw = gEvent.end.dateTime || (gEvent.end.date + 'T23:59');
    const start = formatLocalIso(new Date(startRaw));
    const end = formatLocalIso(new Date(endRaw));
    const summary = (gEvent.summary || '').toLowerCase();
    const meta = gEvent.meta && typeof gEvent.meta === 'object' ? gEvent.meta : {};
    // Explicit Agent Office metadata beats guessing the type from title words;
    // the keyword sniffing below is only the fallback for events created
    // outside Agent Office.
    let type = meta.eventKind || gEvent.type || 'meeting';
    if (!TYPE_META[type]) type = 'meeting';
    if (!meta.eventKind && !gEvent.type) {
      if (summary.includes('focus') || summary.includes('deep work')) type = 'focus';
      else if (summary.includes('deadline') || summary.includes('due')) type = 'deadline';
      else if (summary.includes('remind') || summary.includes('reminder')) type = 'reminder';
      else if (summary.includes('task') || summary.includes('todo')) type = 'task';
    }
    const serverId = gEvent.id || null;
    const seriesId = gEvent.seriesId || eventSeriesId({
      id: serverId,
      recurring: gEvent.recurring || null
    });
    return {
      id: serverId || uid('gcal'),
      serverId: serverId || null,
      title: gEvent.summary || '(No title)',
      type,
      start,
      end,
      notes: gEvent.description || '',
      attachments: [],
      location: gEvent.location || null,
      recurring: gEvent.recurring || (seriesId ? 'Daily' : null),
      seriesId: seriesId || null,
      gcalId: gEvent.gcalId || null,
      htmlLink: gEvent.htmlLink || null,
      wellnessKey: gEvent.wellnessKey || '',
      meta
    };
  }

  // Every failure below used to return silently. With no seeded events left, a
  // silent failure is indistinguishable from an empty calendar, so say what broke.
  // A background refresh that hits the same failure again stays quiet - the
  // sync chip already says so, and a flash every few minutes would not help.
  function reportSyncProblem(message, background) {
    const repeat = background && state.gcalError === message;
    state.gcalError = message;
    if (!repeat) setFlash(message, 'warn');
    render();
  }

  // The server is the authority on sync state; this only mirrors it. Seeded
  // demo events used to fill the gap when the calendar was empty, which made a
  // connected-but-empty account look like a populated one.
  //
  // A background refresh is the same load with two differences: it leaves the
  // user where they are (selection, visible range) instead of jumping to the
  // next upcoming event, and it gives way to anyone mid-edit or mid-typing,
  // since render() rebuilds the board and would throw their input away.
  async function loadGoogleEvents(options) {
    const force = Boolean(options && options.force);
    const background = Boolean(options && options.background);
    if (background && (state.gcalLoading || userIsBusy())) return;
    state.gcalLoading = true;
    state.gcalLoadedAt = Date.now();
    try {
      const statusResp = await fetch('/api/calendar/status');
      if (background && userIsBusy()) return;
      if (!statusResp.ok) {
        state.syncState = 'error';
        state.calendarState = 'sync-error';
        reportSyncProblem('Calendar status check failed (HTTP ' + statusResp.status + ').', background);
        return;
      }
      const status = await statusResp.json();
      state.syncState = status.syncState || (status.connected ? 'healthy' : 'disconnected');
      state.lastSyncedAt = status.lastSyncedAt || null;
      state.gcalConfigured = Boolean(status.connected);

      if (state.syncState === 'auth-error') {
        state.calendarState = 'sync-error';
        reportSyncProblem(status.error || 'The stored Google token is no longer valid. Reconnect Google Calendar.', background);
        return;
      }

      // Even when Google is disconnected the server still returns the blocks
      // Agent Office created locally, so this request runs in every state.
      const resp = await fetch('/api/calendar/events' + (force ? '?refresh=full' : ''));
      if (background && userIsBusy()) return;
      if (!resp.ok) {
        state.syncState = 'error';
        state.calendarState = 'sync-error';
        reportSyncProblem('Loading events failed (HTTP ' + resp.status + ').', background);
        return;
      }
      const data = await resp.json();
      state.calendarState = data.calendarState || (data.events && data.events.length ? 'connected-with-events' : 'connected-empty');
      state.syncState = data.syncState || state.syncState;
      state.lastSyncedAt = data.lastSyncedAt || state.lastSyncedAt;

      if (data.googleError) {
        state.calendarState = 'sync-error';
        reportSyncProblem('Google: ' + data.googleError, background);
        return;
      }
      state.gcalError = null;

      const gEvents = (data.events || []).filter(e => e.start);
      const converted = gEvents.map(googleEventToInternal).sort(compareEvents);
      state.events = converted;

      if (background) {
        // ensureSelection() picks a new event if this one was deleted in Google.
        render();
        return;
      }

      resetEventEditor();
      const now = new Date();
      const upcoming = state.events.find(e => parseLocalIso(e.end) >= now);
      // The next event is picked for the detail card, but the calendar stays on
      // today: moving the selected day to that event's date outlined a day
      // nobody had clicked once the day's last event was over.
      if (upcoming) {
        state.selectedEventId = upcoming.id;
      } else {
        state.selectedEventId = null;
      }
      render();
    } catch (error) {
      state.syncState = 'error';
      state.calendarState = 'sync-error';
      reportSyncProblem('Could not reach the calendar API: ' + (error && error.message ? error.message : error), background);
    } finally {
      state.gcalLoading = false;
    }
  }

  // Editing a block, creating one, or typing into a field on the board.
  function userIsBusy() {
    if (state.editingEventId || state.creatingEvent) return true;
    const active = document.activeElement;
    const root = document.getElementById('calendar-app');
    return Boolean(active && root && root.contains(active)
      && /^(INPUT|TEXTAREA|SELECT)$/.test(active.tagName));
  }

  // Events used to be fetched once per page load, so a tab left open - or the
  // app parked on a phone - never saw anything added in Google afterwards.
  // Pull again whenever the page comes back into view and on a slow timer
  // while it stays in view. The server syncs incrementally, so these are cheap.
  const EVENTS_REFRESH_MS = 2 * 60 * 1000;
  const EVENTS_REFOCUS_MIN_MS = 30 * 1000;
  function refreshEventsInBackground(minAgeMs) {
    if (!state.gcalFetchStarted || document.visibilityState !== 'visible') return;
    if (Date.now() - (state.gcalLoadedAt || 0) < minAgeMs) return;
    loadGoogleEvents({ background: true });
  }
  document.addEventListener('visibilitychange', () => refreshEventsInBackground(EVENTS_REFOCUS_MIN_MS));
  window.addEventListener('pageshow', event => {
    if (event.persisted) refreshEventsInBackground(0);
  });
  window.setInterval(() => refreshEventsInBackground(EVENTS_REFRESH_MS - 1000), EVENTS_REFRESH_MS);

  async function loadSchedulingPreferences() {
    try {
      const resp = await fetch('/api/calendar/preferences');
      if (!resp.ok) return;
      const data = await resp.json();
      state.preferences = data.preferences || null;
      render();
    } catch (error) {
      // Preferences are an enhancement: the calendar still renders without them.
    }
  }

  function setLane(lane) {
    state.lane = lane;
    render();
  }

  function setAgentFilter(agentId) {
    state.agentFilter = state.agentFilter === agentId ? '' : agentId;
    render();
  }

  function setProjectFilter(projectId) {
    state.projectFilter = state.projectFilter === projectId ? '' : projectId;
    render();
  }

  function clearAgentFilters() {
    state.agentFilter = '';
    state.projectFilter = '';
    render();
  }

  function openSyncPanel() {
    if (window.AOCalendarConnection && window.AOCalendarConnection.show) {
      window.AOCalendarConnection.show();
      return;
    }
    loadGoogleEvents({ force: true });
  }

  // Drive one agent-owned block through its run lifecycle.
  async function runAction(eventId, action, payload) {
    const event = findEvent(eventId);
    const serverId = (event && event.serverId) || eventId;
    try {
      const resp = await fetch('/api/calendar/events/' + encodeURIComponent(serverId) + '/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(Object.assign({ action }, payload || {}))
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFlash(data.error || 'Could not update the run.', 'warn');
        render();
        return null;
      }
      if (event) event.meta = data.meta || {};
      setFlash(event ? event.title + ': ' + (data.status || action) : 'Run updated.', 'info');
      render();
      return data;
    } catch (error) {
      setFlash('Network error - the run was not updated.', 'warn');
      render();
      return null;
    }
  }

  // Hand a block to Penny. The block does not become "running" here - the server
  // only writes that when Penny actually claims the work, so the flash says what
  // happened rather than what we hope will happen.
  async function dispatchRun(eventId) {
    const event = findEvent(eventId);
    const serverId = (event && event.serverId) || eventId;
    try {
      const resp = await fetch('/api/calendar/events/' + encodeURIComponent(serverId) + '/dispatch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: '{}'
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFlash(data.error || 'Could not send this block to Penny.', 'warn');
        render();
        return null;
      }
      if (event) event.meta = data.meta || {};
      setFlash('Sent to Penny. It starts when Penny claims it.', 'info');
      render();
      return data;
    } catch (error) {
      setFlash('Network error - the block was not sent to Penny.', 'warn');
      render();
      return null;
    }
  }

  async function cancelDispatch(eventId) {
    const event = findEvent(eventId);
    const serverId = (event && event.serverId) || eventId;
    try {
      const resp = await fetch('/api/calendar/events/' + encodeURIComponent(serverId) + '/dispatch', {
        method: 'DELETE',
        credentials: 'same-origin'
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        setFlash(data.error || 'Could not cancel this run.', 'warn');
        render();
        return null;
      }
      if (event) event.meta = data.meta || {};
      setFlash('Cancelled before it started.', 'info');
      render();
      return data;
    } catch (error) {
      setFlash('Network error - the run was not cancelled.', 'warn');
      render();
      return null;
    }
  }

  // Approval goes through Mission Control's own gate, not a calendar-only one,
  // so the same Penny session resumes with the approved scope.
  async function approveBuild(eventId) {
    const event = findEvent(eventId);
    const meta = event ? eventMeta(event) : {};
    if (!meta.approvalId) {
      setFlash('This block is not waiting for a build approval.', 'warn');
      return null;
    }
    try {
      const resp = await fetch('/api/orchestration/goals/' + encodeURIComponent(meta.approvalId) + '/approve', {
        method: 'POST',
        credentials: 'same-origin'
      });
      if (!resp.ok) {
        const data = await resp.json().catch(() => ({}));
        setFlash(data.error || 'Could not approve this build.', 'warn');
        render();
        return null;
      }
      setFlash('Approved. Penny resumes this run on its next cycle.', 'info');
      render();
      return true;
    } catch (error) {
      setFlash('Network error - the build was not approved.', 'warn');
      render();
      return null;
    }
  }

  // Retry is a fresh execution: clear the finished run first, then dispatch, so
  // the block never carries a stale execution id into a new job.
  async function retryRun(eventId) {
    const reset = await runAction(eventId, 'reset');
    if (!reset) return null;
    return dispatchRun(eventId);
  }

  // --------------------------------------------------------------


  async function deleteEvent(id) {
    const event = findEvent(id);
    if (!event) return;
    const seriesId = eventSeriesId(event);
    const deleteSeries = Boolean(seriesId && isRecurringEvent(event));
    const confirmCopy = deleteSeries
      ? 'Delete every "' + event.title + '" event in this recurring series?'
      : 'Delete this event?';
    if (!confirm(confirmCopy)) return;

    if (deleteSeries || event.serverId) {
      const requestPath = deleteSeries
        ? '/api/calendar/series/' + encodeURIComponent(seriesId)
        : '/api/calendar/events/' + encodeURIComponent(event.serverId);
      try {
        const r = await fetch(requestPath, { method: 'DELETE', credentials: 'same-origin' });
        if (!r.ok) {
          alert(deleteSeries ? 'Delete series failed - try again' : 'Delete failed - try again');
          return;
        }
      } catch (e) {
        alert('Network error - delete failed');
        return;
      }
    }

    state.events = state.events.filter(function (item) {
      return deleteSeries ? eventSeriesId(item) !== seriesId : item.id !== id;
    });
    if (!findEvent(state.selectedEventId)) {
      state.selectedEventId = null;
    }
    syncEventEditor();
    setFlash(deleteSeries ? 'Deleted the recurring series for ' + event.title + '.' : 'Deleted ' + event.title + '.', 'info');
    render();
  }
  window.CAL = {
    render,
    navigate,
    goToday,
    changeView,
    openDay,
    selectEvent,
    deleteEvent,
    toggleFilter,
    setSearch,
    updateCommand,
    loadCommand,
    scheduleWithAI,
    quickAdd,
    jumpToDate,
    blockTask,
    blockTopTask,
    markTaskDone,
    dragTaskStart,
    allowTaskDrop,
    dropTask,
    updateNotes,
    updateEditField,
    openEventEditor,
    cancelEventEdit,
    saveEventEdit,
    snoozeSelected,
    moveSelectedTomorrow,
    convertSelectedToTask,
    prepareBrief,
    createRecapFor,
    shiftEvent,
    loadGoogleEvents,
    // The Countdowns layer. Read-only: its only action is opening the
    // countdown's own page.
    loadCountdowns,
    selectCountdown,
    toggleCountdowns,
    toggleCountdownFilter,
    toggleCountdownCategory,
    showAllCountdownCategories,
    unlockCountdowns,
    getCountdowns: () => visibleCountdowns().slice(),
    getCountdownsForDate: value => countdownsForDate(typeof value === 'string' ? parseDateKey(value) : value),
    countdownLeft,
    // The Wellness layer. Read-only: its only action is opening the app that
    // owns the workout or meal.
    loadWellness,
    selectWellness,
    toggleWellness,
    syncWellnessToGoogle,
    setWellnessSyncPaused,
    getWellnessForDate: value => wellnessForDate(typeof value === 'string' ? parseDateKey(value) : value),
    // Agent Office control surface: lanes, run lifecycle, and the state the
    // Agent Assistant drawer reads.
    setLane,
    setAgentFilter,
    setProjectFilter,
    clearAgentFilters,
    openSyncPanel,
    runAction,
    dispatchRun,
    cancelDispatch,
    approveBuild,
    retryRun,
    freeWindows,
    getState: () => state,
    getEvents: () => state.events.slice(),
    getTasks: () => state.tasks.slice(),
    setFlash,
    findEvent,
    formatRange,
    parseLocalIso,
    TYPE_META,
    CATEGORY_META,
    eventCategory
  };
})();
