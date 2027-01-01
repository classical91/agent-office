# OpenClaw Agents Office

### Market Dashboard news requests

The optional `GET/POST /api/integrations/news-batches/:requestId` bridge accepts
only a dedicated bearer `NEWS_BATCH_SERVICE_TOKEN` of at least 32 characters.
Set the same secret on Market Dashboard; never use `GATEWAY_TOKEN` for intake.
It creates one deterministic `goal-news-<request UUID>` Mission Control goal,
owned by Penny (`oss`), instructing her to assign preview-only Top 10 preparation
to FarmClaw (`commentfarm`). It cannot approve, schedule or publish news, create
arbitrary goals, or access other Agent Office APIs.

Deploy the updated `scripts/openclaw-heartbeat.js` to the OpenClaw host alongside
this server: it sends the claim attempt with each result. News results with a
missing/stale attempt, or after completion, return 409. News claims are never
automatically reclaimed when old: reconcile the existing session/child run and
stable FarmBot batch ID before any manual retry. Integration goals cannot be deleted, edited or moved to reference: their IDs
are retained for idempotency. The dashboard verifies
the structured FarmClaw execution receipt against an independent FarmBot read-back
before showing Preview Ready; an agent completion alone is insufficient.

No schema migration is needed: PostgreSQL uses the existing drops primary key
for idempotent insertion and an atomic conditional result update. The development
file fallback serializes drop operations; production still requires PostgreSQL.
Run `node --test tests/news-batch-integration.test.js tests/orchestration-bridge.test.js
tests/calendar-penny-execution.test.js` and the PostgreSQL tests with a scratch
`DATABASE_URL` before deployment. This change does not authorize deployment or
publication; existing approval boundaries remain in place.

A multi-page web app that acts as the command center for OpenClaw agents, tasks, routes, rollups, memory, planning, and the org chart of Jason's AI team.

## Ownership and command model

**Penny (`oss`) is the sole OpenClaw orchestrator and the owner of Agent Office operations.** Jason gives goals to Penny; Penny selects and dispatches the appropriate specialists, monitors execution, manages approvals and failures, and returns one coherent result. Specialists execute their own domain work and report status/results back to Penny. They do not command one another, change cron schedules, or bypass approval boundaries.

The 3D office is intended to be an operational view of that system, not a decorative simulation. Agent state, workflow stages, blocked items, Mission Control, project assignment, and the activity feed should reflect real OpenClaw data whenever the gateway exposes it. A visual element must be labelled as configured or unavailable when live data/control is not available; the UI must not invent execution, cost, or completion events.

## Features

- **Dropbox / Mission Board** — capture notes, ideas, reminders, and tasks with subject, status, priority, and tags. Tap any note to open it in a full-screen reading view. Every drop is saved under a title no other drop is using — a second "Weekly review notes" is stored as "Weekly review notes (2)" — so no two rows in the list are indistinguishable.
- **Fix Queue** — its own two-field panel on the Dropbox page (what to be reminded about, and when) for things you are putting down for later rather than tasks you are working, reached from the **Fix Queue** item under Planning Tools in the side menu (or the Fix Queue tile on the main dashboard). It comes back when it is due.
- **Phone inbox** — a token-authenticated API for iOS Shortcuts: send a note or reminder to the Dropbox from your phone, and pull back whatever has come due. See [Phone inbox](#phone-inbox--ios-shortcuts).
- **Memory** — per-agent memory entries that agents can reference across sessions.
- **Calendar** — a Google Calendar-backed control surface for the office: agent/project metadata on every block, live run status, an Agent Assistant drawer, agent-timeline filters, and a scored scheduling policy instead of first-available-slot. It opens in **Focus Mode** — the chrome steps aside so the grid gets the whole viewport, and the sidebar is one tap away in the focus rail. See [Focus Mode](#focus-mode).
- **Planning Mode** — the weekly planning checklist you keep by hand, and the list CoachClaw reads before it builds the week. Ticking an item asks CoachClaw to find time for it; it does not mean the item is done, which is a separate state. Unticked items stay on the list and out of the week. **Build my week** places the ticked items in the time that is actually free around your calendar, your work schedule and everything else fixed, and shows the result for review — nothing reaches the calendar until you accept it. Your work schedule can be read off a photo of the rota and corrected before anything is planned around it. See [Planning Mode](#planning-mode).
- **Countdowns** — everything with a clock on it in one page: deadlines, goals, work shifts, weekly routines and trading dates, grouped into Today / This Week / Later alongside what is next on the Google Calendar. Every card carries the time left, the category and the next action. See [Countdowns](#countdowns-1).
- **Streaks** — every day you kept a habit up, plotted on a month grid and a year strip. Each streak carries a type (Health, Deep Work, Avoid, …) and a colour, the calendar can be filtered down to one streak or one type, and a day is marked from the day itself or from the streak's **Mark today** button. See [Streaks](#streaks-1).
- **Org chart** — a visual layout of the agent team.
- **Office view** — a live operational room where clicking an agent opens its task, model, workspace, authority, state, and available controls. Penny opens Mission Control; appearance editing remains available from the inspector. When the OpenClaw gateway cannot be reached, agents read **Unknown**, not Blocked: a lost connection is not evidence that any agent failed.
- **Mission Control** — *your scheduled workflows and latest results*: what Penny/OpenClaw and ChatGPT deliver to Jason, when each is due, and whether it arrived. Upcoming runs, latest results, confirmed failures, and every workflow with its exact schedule. Goals for Penny sit below as a secondary section. See [Mission Control workflows](#mission-control-workflows).
- **Penny execution bridge** — Mission Control goals are claimed by the authenticated desktop relay, run in a dedicated Penny session through the local OpenClaw gateway, delivered to Jason in Telegram, and written back to the Agent Office Outbox. Stale claims recover after 20 minutes; cron is not required for normal execution.
- **Build safeguards** — code, configuration, infrastructure, scheduled-task, and deployment goals pause after read-only inspection. Penny sends the exact proposed scope to Jason and the Outbox shows **Approve build**. Only that authenticated approval requeues the same Penny session. Approved work must fetch current GitHub `main`/`master`, verify repo/remote/branch/dirty state, preserve unrelated work in a clean branch or worktree, test, commit, and push the tested source. Deployment remains separately approval-gated unless it was explicitly included.
- **AI Landscape** (titled **AI Models**) — a tracker page for the AI model/tooling landscape, including a **Skills & Plugins** group for agent skills, plugins, extensions and their marketplaces. The header shows when the catalog was last updated: bump `CATALOG_UPDATED` in `ai-landscape.js` whenever you edit an entry. Tests: `node --test tests/ai-landscape.test.js`.
- **Research Radar** — `/research-radar.html` under Tools & insights. Choose a preset or enter a topic, select search providers and open one or several searches. Each link also works separately if your browser blocks extra tabs. Saved searches and the eight most recent searches stay in this browser. Notes go into the copied brief only. No agent is invoked.
- **Platform Watch** — `/platform-watch.html` (`/intel-radar.html` redirects here) uses the shared Office shell and saved Settings theme, with live YouTube, Apple, OpenClaw, Claude Code, and OpenAI updates from the Office server’s `/api/watch` endpoint. Search presets and recent queries launch web, YouTube, X/Twitter, GitHub, and Apple searches. The feed cache lasts 15 minutes; `?refresh=1` refreshes it, and unavailable sources are reported individually. Cyber Security’s original page remains available.
- **Tools & Commands** — `/tools.html`, linked from **Tools & insights** in the sidebar: the OpenClaw CLI reference, the Prompt Builder and the Market Dashboard bot command sheet, each opening in a new tab.
- **AI handoff** — Audit Log and Platform Watch each have an expandable **AI handoff · Codex / ChatGPT** panel. Filter the audits or enter a research query, edit the request, preview the packet, then **Copy AI prompt** or **Download .md**. Paste into a Codex chat with the relevant repositories connected, or attach the file to ChatGPT for analysis. Audit exports include complete matching records, findings and evidence; Watch exports include the loaded updates, dates, source failures and current search routes. Loading and unavailable feeds are labelled. Packets include repository and source-file context, without reading cookies, browser storage or other Office pages. **Open ChatGPT** opens a new tab; it does not automatically send the packet. No model API key is needed. Changes proposed by a chat still require source access, testing and review; this export does not run updates or deploy them.
- **AI Portal, Apps & Sites and Audit Log** — the three pages that used to live on Main Hub, now in the Agent Office shell and linked from the sidebar (**AI Portal**, **My Websites & Projects**, **Audit Log**). See [Moved from Main Hub](#moved-from-main-hub).
- **Project Rooms** — per-project overview with linked tasks, repo/deploy links, and next actions.
- **Agent Registry** — a directory of configured agents.
- **Resets** — countdown cards for tracked reset times.
- **Settings** — app-level configuration.
- **YouTube packaging** — one command that turns a video idea, or a Studio Director handoff packet, into a complete YouTube package: titles, thumbnail concepts, description, pinned comment, Shorts cutdowns, longform chapters, and a review checklist. Deterministic and offline. This is the workflow the YouTube Claw agent runs. See [YouTube packaging](#youtube-packaging-youtube-claw).

## Workflow verification (shadow mode)

An agent saying "completed" is a report, not a result. Workflow verification
records each completion as an **execution receipt** and checks it against the
authoritative source, read-only, keeping three states apart: what was
**reported**, what was independently **verified**, and whether it was
**delivered**. Verification is `pending`, `verified`, `failed` (the source
contradicts the report) or `unverified` (no evidence, no adapter, no
credential, or the source stayed unavailable). Missing evidence is never
success; missing access is never failure. Mission Control shows it under
**Workflow verification**; a Mission Control goal on the Mission Board shows its
latest verification state.

It is an observer. It never changes a goal, re-runs an agent, or retries a
publish, trade or deployment; Penny keeps every decision about retrying,
escalating or asking Jason. It has no timer: checks run when a receipt
arrives, on the relay heartbeat, once at boot, and on **Re-check**. Retries
back off from 1 minute to 1 hour and give up as `unverified` after 10 checks.

| Module | Role |
| --- | --- |
| `repository-registry.js` | Allowlist of repositories, agents, workflows, required CI checks and dependencies. Adding a repository is one entry. |
| `execution-receipts.js` | Receipt schema, intake validation, file and PostgreSQL stores (`execution_receipts`, append-only `execution_receipt_events`). |
| `workflow-verification.js` | Deterministic rules: GitHub PR/merge + CI, FarmBot read-back + payload re-hash. |
| `verification-adapters/` | `github.js`, `farmbot.js` over `http.js`, which can only send GET to allowlisted HTTPS hosts, with timeouts, no redirects and size caps. |
| `workflow-reconciliation.js` | Intake, receipts from Penny's completions, leased sweep, retention, routes. |

**Configuration** (server-side only):

| Variable | Meaning |
| --- | --- |
| `WORKFLOW_VERIFICATION` | `off` (default) or `shadow`. |
| `GITHUB_VERIFY_TOKEN` | Fine-grained, read-only GitHub token: Pull requests, Checks, Commit statuses, Contents — read only, on the registered repositories. |
| `FARMBOT_NEWS_API_URL`, `FARMBOT_NEWS_READER_TOKEN` | FarmBot API origin and its separate `NEWS_BATCH_READER_TOKEN` (GET only; FarmBot refuses it on every write). |
| `VERIFICATION_RETENTION_DAYS` | Settled receipts kept this long (default 180). Pending work is never pruned. |

**Routes.** `POST /api/verification/receipts` (relay, `X-Gateway-Token`)
submits a receipt; `GET /api/verification[?goal_id=]`,
`GET /api/verification/receipts/:id` and
`POST /api/verification/receipts/:id/recheck` need the owner's session. No
route sets a verification result.

**Receipt contract** (schema version 1). `idempotency_key` is unique: the same
key and content returns the existing receipt (200), different content is 409.

```json
{
  "schema_version": 1,
  "idempotency_key": "goal-001-build",
  "goal_id": "goal-001",
  "run_id": "run-001",
  "workflow": "github-pull-request",
  "repository": "classical91/farm-bot",
  "agent": "codex",
  "reported_status": "completed",
  "delivery_status": "unknown",
  "evidence": { "pull_request": 123, "commit_sha": "abc1234" },
  "telemetry": { "provider": "openai", "input_tokens": 1200, "output_tokens": 300 }
}
```

Workflows: `github-pull-request` (PR in the registered repo, reported commit in
it, CI passed; merge not required), `github-merge` (also merged),
`farmbot-news-batch` (`batch_id` or `client_batch_id`, `revision`,
`payload_hash`), `goal-report`, and planned `deployment`, `paper-trade`,
`newsroom-refresh`, `video-render`, `youtube-publish` (accepted, shown as
unverified). CI: a repository's `required_checks` must each succeed — skipped
does not pass; with none listed, every check on the head commit must pass and
at least one must succeed. Costs appear only from reported telemetry and are
otherwise shown as unknown.

When Penny marks a goal completed, a receipt is created with the key
`goal:<id>:attempt:<n>`. News goals use FarmClaw's structured result and the
`clientBatchId` the request named. Other goals may include a receipt as a
fenced `json` block (or the whole result) with a `workflow`; without one the
receipt is a `goal-report` and stays unverified.

**Rollout.** Deploy with the flag `off`: the two tables are created on boot
(additive, `IF NOT EXISTS`; no change to existing tables). Set the read
credentials, then `WORKFLOW_VERIFICATION=shadow`, and compare receipts with
reality for a while. **Rollback:** set the flag back to `off` — intake stops,
the panel says so, and Penny's flow is untouched either way. The tables can
be dropped (`DROP TABLE execution_receipt_events, execution_receipts`) if the
feature is abandoned.

**Roadmap.** Next adapters, each read-only: TraderClaw (`paper-trade`, from
the authoritative journal), Market Dashboard (`newsroom-refresh`, stored batch
with sources), YouTube Claw (`video-render` artifact validation and
`youtube-publish` visibility), then `deployment` against Railway. After that,
Penny notifications for failed receipts and reliability analytics (verified
completion rate, first-attempt success, report-to-evidence mismatch) once
enough history exists.

## Tech stack

- Multi-page HTML/JS/CSS frontend: every nav item is its own static HTML page sharing one CSS file and one JS bundle (no framework, no build step)
- A design system in `shared.css`: colour, spacing, radius, type and state tokens, plus `.ao-*` component classes (page, card, button, chip, badge, dot, field, well, modal) that the pages compose instead of writing inline styles
- Plain Node.js HTTP server (no Express)
- Postgres for persistence (via `pg`)
- Deployed on Railway

## Project structure

```
agent-office-deploy/
  dist/
    index.html                # Office view, served at "/"
    org-chart.html            # Org Chart page
    memory.html                # Memory page
    planning.html              # Planning Mode page
    calendar.html              # Calendar page
    resets.html                # Resets page
    ai-landscape.html          # AI Landscape page
    streaks.html               # Streaks page
    countdowns.html            # Countdowns page
    mission-board.html         # Mission Board (Dropbox) page
    project-rooms.html         # Project Rooms page
    agent-registry.html        # Agent Registry page
    settings.html               # Settings page
    ai.html                    # AI Portal (moved from Main Hub)
    apps.html                  # Apps & Sites — every project's live site, Railway project and repo
    audits.html                # Audit Log, reading its records from audits-data.js
    audits-summary.js          # Read-only audit summary for Main Hub (/api/integrations/audits/summary)
    month-bill.js              # This month's bill: countdowns page and /api/shortcuts/month-bill
    hub-pages.css              # Styles for the three pages above
    shared.css                 # Design system + shared chrome/nav/view styles for all pages above
    app-shared.js              # Shared JS: agent/office data, office canvas+SVG rendering,
                                #   view-switching, nav helpers, Dropbox/Memory/Settings/Resets logic
    workspace-systems.css      # Extra styles for Mission Board / Project Rooms / Agent Registry
    mission-board.js           # Mission Board-only logic
    streaks.{js,css}           # Streaks-only logic and styles
    countdowns.js              # Countdown arithmetic shared by the API and the roll-up (server-side)
    calendar-countdowns.js     # The Calendar's read-only Countdowns layer (server-side)
    calendar-wellness.js       # The Calendar's Workouts & meals layer, read from the Wellness Tracker and Nutri-Mind (server-side)
    calendar-wellness-sync.js  # Writes those workouts and meals into Google Calendar and keeps them in step (server-side)
    countdowns-page.js         # Countdowns page-only logic
    countdowns.css             # Countdowns-only styles
    project-rooms.js           # Project Rooms-only logic
    agent-registry.js          # Agent Registry-only logic
    calendar-view.{js,css}     # Calendar-only logic
    calendar-view-base.js      # Calendar renderer (states, lanes, agent badges)
    calendar-agent-assistant.js # Agent Assistant drawer
    calendar-agent-meta.js     # Agent Office event metadata + run lifecycle
    calendar-scheduling.js     # Scheduling preferences, slot scoring, NL parsing
    planning.js                # Planning Mode records and the CoachClaw brief (server-side)
    work-schedule.js           # The work schedule record and its scheduler commitments (server-side)
    work-schedule-reader.js    # Reads a photographed rota into draft shifts (server-side)
    planning-week.js           # Places the ticked items in free time; the proposed week (server-side)
    planning-page.js           # Planning Mode page-only logic
    planning.css               # Planning Mode-only styles
    calendar-google-sync.js    # Incremental Google sync (sync tokens, paging, 410 recovery)
    reminder-time.js           # Parses "tomorrow 9am" / "in 2h" into reminder timestamps
    ai-landscape.{js,css}      # AI Landscape-only logic
    visit-tracker.js           # The script you paste on a tracked site
    sharebot-newsroom.js       # Reads Market Dashboard newsroom health server-side
    office-control-center.js   # Agent inspector + Mission Control shell and goals (incl. ShareBot67 health)
    mission-control.js         # Mission Control's workflow view (Upcoming, results, attention, all workflows)
    workflow-dashboard.js      # Workflow rules shared by server and browser: cron, next runs, import, health
    mission-schedules.js       # The earlier manual schedule tracker's validation (legacy route only)
    server.js                  # Node HTTP server
    config-files/              # Placeholder only; local agent files are not deployed
YOUTUBE_PACKAGING.md          # The YouTube packaging playbook (read at runtime)
SMOKE_TEST.md                 # How to smoke-test packaging
scripts/
  package-youtube.mjs         # The packaging command (plain ESM, no dependencies)
  lib/                        # packaging.mjs, playbook.mjs, render.mjs, text.mjs
fixtures/
  youtube-packaging/          # Sample input + committed output (markdown and JSON)
railway.json                  # Railway deployment config
package.json                  # Node dependencies + start script
```

Each page pulls in `shared.css` + `app-shared.js` plus only the extra CSS/JS it needs. Navigating between pages is a real browser navigation (plain `<a href>` links), not client-side view-switching — `switchView()` in `app-shared.js` still does the in-page activation/render work for whichever single view that page contains.

The topbar and sidebar are the same on every page, so they are generated into
each one from `scripts/shell/` rather than maintained by hand:

```bash
npm run sync:shell         # write the shell into every page
npm run sync:shell:check   # fail if any page has drifted
```

Edit `scripts/shell/shell.html` (topbar + sidebar), `scripts/shell/boot.html`
(the pre-paint theme and sidebar-state restore) or
`scripts/shell/stylesheet.html` (the `shared.css` build every page loads), then
re-run it — never the copies inside the pages. Which sidebar row is highlighted
is worked out from the URL by `markActiveNav()`, so no page marks its own.

> **Note:** `agent-office-deploy/dist/` is the canonical frontend served by the application.

## Running locally

```bash
npm install
PORT=3000 npm start
```

Then open <http://localhost:3000>.

Without `DATABASE_URL` the server keeps its data in JSON files under
`agent-office-deploy/data/` (git-ignored), outside the web root in `dist/`.
Set `DATA_DIR` to put them somewhere else, or a single `*_FILE` variable (such
as `DROPS_FILE`) to place one file. Data that an older build wrote into `dist/`
is moved to the data directory the first time the server starts.

## Tests

```bash
npm test
```

`tests/` covers the Google OAuth flow and passphrase gating, the canonical sync
status and calendar states, event metadata round-trips (including through
Google's extended properties), the agent run lifecycle, the scheduling policy
and slot scoring, natural-language plan preview/commit, the incremental
Google sync state machine, reminder-time parsing, the streaks API (the
passphrase gate, how a run is built and broken, repeated marks, day ranges,
rejected dates, and deleting a streak with its days), the countdowns API and
its arithmetic (which occurrence is next, the Today/This Week/Later split,
weekend-skipping for trading and weekday routines, and what the evening
roll-up is allowed to nag about), and the phone inbox
(token auth and throttling, the JSON/form/plain-text/query ways of sending a
drop, the due scopes, done/snooze, and that a reminder set on the phone shows
up in the web Dropbox).

`tests/shell-consistency.test.js` covers the shared app shell: that every page
carries the topbar and sidebar exactly as `scripts/shell/` defines them, that
they all load the same build of `shared.css`, that no page hardcodes its own
active nav row (`markActiveNav()` in `app-shared.js` works that out from the
URL), and that every sidebar row has the `data-icon` the compact rail needs.
Run `npm run sync:shell` when it fails.

`tests/sharebot-newsroom.test.js` covers the ShareBot67 newsroom adapter against
a fake Market Dashboard: that a configured upstream normalizes, that the
dashboard key goes up and never comes back down — including from an upstream
that echoes it in its own error body — that each way the read can fail gets its
own state instead of a hopeful blank, that a redirect is never followed, that no
request parameter can choose the upstream, and that the Office session still
guards it. `tests/sharebot-newsroom-ui.test.js` runs the panel in Chromium
across healthy, running, degraded, failed and unavailable states, checks the
latest error appears, that no report content or credential is on screen, that
the only control is a re-read, and that it fits a 375px phone with nothing
scrolling sideways.

`tests/youtube-packaging.test.js` covers the packaging command: that the
committed fixtures still match freshly generated output, that `--check` reports
drift instead of quietly rewriting the fixture, and that the playbook really is
a runtime dependency — a missing `YOUTUBE_PACKAGING.md`, or one with no review
checklist in it, fails the run instead of emitting an unreviewed package.

`calendar-google-sync.js` takes its HTTP call as an injected function, so
`tests/calendar-google-sync.test.js` drives the whole state machine against a
scripted fake Google: token reuse, delta merges, cancellations, pagination, an
expired (410) token forcing a full resync, and a transient 5xx leaving a good
token alone.

### UI smoke tests

Every test above talks to the server over HTTP. `tests/ui-smoke.test.js` is the
only one that runs the pages, in a real Chromium, against a real server: it
opens every page in `dist/` and fails on an uncaught exception or on any asset
the page asked this server for and did not get, then walks the Dropbox — folder
wall, opening a folder, search across folders, pinning, the list layout, saving
a note, opening one, and the Reminders lane. On its first run it found a page
that could never be unlocked — `memory.html` raised the passphrase gate without
shipping the modal that asks for it, so the gate threw on a null. The
consolidated Office login has since replaced that gate everywhere; the test
that walks a login on a page which is not the Dropbox is what stays behind.

They need a browser:

```bash
npx playwright-core install chromium   # once
npm test
```

Without one they skip, so a checkout with no browser still gets a green suite —
except under `CI=true`, where a missing browser means the install step regressed
and the tests would otherwise vanish silently, so it fails instead. If your
Chromium came from somewhere else — a distro package, a sandbox image — point
`SMOKE_CHROMIUM_PATH` at it.

Outbound requests are blocked during the run, so the suite is hermetic and
offline-safe. That is worth knowing for another reason: `shared.css` opens with
an `@import` of Google Fonts, which sits on the render path of every page. With
the CDN unreachable, `DOMContentLoaded` measured 12.8s per page.

## API

All endpoints return JSON.

| Method | Path                              | Purpose                          |
| ------ | --------------------------------- | -------------------------------- |
| GET    | `/api/session`                    | Get the current session          |
| POST   | `/api/session`                    | Start a session                  |
| DELETE | `/api/session`                    | End the session                  |
| GET    | `/api/drops`                      | List notes                       |
| POST   | `/api/drops`                      | Create a note                    |
| PATCH  | `/api/drops/:id`                  | Update a note                    |
| DELETE | `/api/drops/:id`                  | Delete a note                    |
| GET    | `/api/shortcuts/setup`            | Phone inbox setup state (session-authed) |
| POST   | `/api/shortcuts/drops`            | Send a note/reminder from the phone |
| GET    | `/api/shortcuts/drops`            | Pull drops, by default the due reminders |
| POST   | `/api/shortcuts/drops/:id/done`   | Mark a pulled item done          |
| POST   | `/api/shortcuts/drops/:id/snooze` | Push a reminder out              |
| GET    | `/api/shortcuts/status`           | Due/upcoming counts and the next reminder |
| GET    | `/api/shortcuts/goals`            | Mission Control's outstanding goals, in Penny's order, with their orchestration state (machine-token authenticated) |
| GET    | `/api/shortcuts/countdowns`       | The top countdowns as text, for the evening roll-up |
| GET    | `/api/shortcuts/reset-timers`     | The Countdown Timers on `/resets.html`, as text or JSON |
| GET    | `/api/shortcuts/traderclaw-journal` | The TraderClaw journal roll-up, as text or JSON |
| GET    | `/api/reset-timers`               | The stored Countdown Timers (session-authed) |
| PUT    | `/api/reset-timers`               | Replace the stored Countdown Timers (session-authed) |
| GET    | `/api/planning`                   | The planning checklist and its counts (session-authed) |
| POST   | `/api/planning`                   | Add a planning item (session-authed) |
| PATCH  | `/api/planning/:id`               | Edit, tick, untick or complete a planning item (session-authed) |
| DELETE | `/api/planning/:id`               | Delete a planning item (session-authed) |
| GET    | `/api/planning/brief`             | The ticked items, shaped for the scheduler (session-authed) |
| GET    | `/api/planning/work-schedule`     | The saved work schedule and its days off (session-authed) |
| PUT    | `/api/planning/work-schedule`     | Save the corrected work schedule (session-authed) |
| DELETE | `/api/planning/work-schedule`     | Delete the work schedule (session-authed) |
| POST   | `/api/planning/work-schedule/read`| Read shifts off a photo of a rota — returns a draft, saves nothing (session-authed) |
| POST   | `/api/planning/week`              | The proposed week, built but not written (session-authenticated) |
| GET    | `/api/memories`                   | List memory entries              |
| POST   | `/api/memories`                   | Create a memory entry            |
| PATCH  | `/api/memories/:id`               | Update a memory entry            |
| DELETE | `/api/memories/:id`               | Delete a memory entry            |
| GET    | `/api/streaks`                    | Streaks with their counts, plus the marked days |
| POST   | `/api/streaks`                    | Create a streak                  |
| PATCH  | `/api/streaks/:id`                | Rename, retype, recolour or archive a streak |
| DELETE | `/api/streaks/:id`                | Delete a streak and its days     |
| PUT    | `/api/streaks/:id/days/:day`      | Mark a day as kept               |
| DELETE | `/api/streaks/:id/days/:day`      | Clear a marked day               |
| GET    | `/api/countdowns`                 | Countdowns and upcoming events, grouped Today / This Week / Later (session-authenticated) |
| POST   | `/api/countdowns`                 | Create a countdown               |
| PATCH  | `/api/countdowns/:id`             | Edit, pin or archive a countdown |
| DELETE | `/api/countdowns/:id`             | Delete a countdown               |
| GET    | `/api/countdowns/rollup`          | The top countdowns only, as JSON or `?format=text` (session-authenticated) |
| GET    | `/api/happy-hour`                 | Today's Happy Hour deal, phase and countdown (open) |
| GET    | `/api/widgets/today`              | Today's countdowns and the next one, for the Daily Dashboard (machine token) |
| POST   | `/api/visits/track`               | Record a page view or a still-here ping (public) |
| GET    | `/api/visits/summary`             | Live visitors, totals, top pages and referrers |
| DELETE | `/api/visits`                     | Delete every recorded page view  |
| GET    | `/api/calendar/status`            | Check Google Calendar connection (public: lock state only) |
| GET    | `/api/calendar/oauth/start`        | Start Google OAuth authorization (session-authenticated) |
| GET    | `/api/calendar/oauth/callback`     | Complete Google OAuth (public: Google redirects here) |
| DELETE | `/api/calendar/oauth/connection`   | Disconnect the stored account (session-authenticated) |
| GET    | `/api/calendar/events`            | List calendar events (session-authenticated) |
| POST   | `/api/calendar/events`            | Create an event (session-authenticated) |
| PATCH  | `/api/calendar/events/:id`        | Update an event (session-authenticated) |
| DELETE | `/api/calendar/events/:id`        | Delete an event (session-authenticated) |
| POST   | `/api/calendar/events/:id/run`    | Drive a block's agent run (session-authenticated) |
| GET    | `/api/calendar/wellness`          | Workouts and planned meals for the range on screen, read from the Wellness Tracker and Nutri-Mind (session-authenticated) |
| POST   | `/api/calendar/wellness/sync`     | Write this week's workouts and meals into Google Calendar now (session-authenticated) |
| PUT    | `/api/calendar/wellness/sync/pause` | Pause (take off the calendar from today on) or resume workouts/meals: `{ "workout": bool, "meals": bool }` (session-authenticated) |
| GET    | `/api/calendar/agent-timeline`    | Agent work grouped by agent (session-authenticated) |
| GET    | `/api/calendar/preferences`       | Read scheduling preferences (session-authenticated) |
| PUT    | `/api/calendar/preferences`       | Update scheduling preferences (session-authenticated) |
| POST   | `/api/calendar/schedule/suggest`  | Scored candidate slots (session-authenticated) |
| POST   | `/api/calendar/schedule/plan`     | Preview a natural-language plan (session-authenticated) |
| POST   | `/api/calendar/schedule/commit`   | Create the previewed blocks (session-authenticated) |
| POST   | `/api/calendar/quick-add`         | Natural-language event entry (session-authenticated) |
| GET    | `/api/config-files/:agent`        | Read snapshots only from a private runtime CONFIG_FILES_DIR (session-authenticated) |
| GET    | `/api/orchestration/goals`        | List Penny goals and Outbox results (session-authenticated) |
| POST   | `/api/orchestration/goals`        | Queue a goal for Penny, as a `title` plus a `goal` description (session-authenticated) |
| DELETE | `/api/orchestration/goals/:id`    | Remove a goal from Mission Control; refused while Penny holds a live claim (session-authenticated) |
| POST   | `/api/orchestration/goals/:id/reference` | Move a goal (e.g. a pasted schedule inventory) out of Penny's queue into the archived inventories (session-authenticated) |
| GET    | `/api/workflows`                  | Mission Control's workflow dashboard: workflows, upcoming, results, attention, sources, archived inventories (session-authed) |
| POST   | `/api/workflows`                  | Track a workflow by hand — a dashboard record only (session-authed) |
| PATCH  | `/api/workflows/:id`              | Edit a dashboard record; for a live OpenClaw job only the notes (session-authed) |
| DELETE | `/api/workflows/:id`              | Remove a dashboard record; the automation is untouched (session-authed) |
| POST   | `/api/workflows/import`           | Preview (`dry_run`) or import an inventory, deduplicated by provider and id (session-authed) |
| POST   | `/api/workflows/:id/runs`         | Record a run: execution and delivery status, output link (session-authed) |
| POST   | `/api/workflows/overlaps/acknowledge` | Mark an overlap flag as reviewed (session-authed) |
| POST   | `/api/workflows/archive/:id/restore` | Put an archived inventory back in the goal queue exactly as it was (session-authed) |
| POST   | `/api/shortcuts/workflow-runs`    | Report a workflow result from a Shortcut or script (phone-inbox token) |
| GET    | `/api/sharebot/newsroom-health`   | ShareBot67's live newsroom health, read server-side from Market Dashboard (session-authed) |
| POST   | `/api/orchestration/goals/claim`  | Atomically claim the next goal (gateway-token authenticated) |
| PATCH  | `/api/orchestration/goals/:id`    | Complete/fail a claimed goal (gateway-token authenticated) |

### Mission Control workflows

Mission Control answers one question: **what do Penny and ChatGPT deliver to
Jason, when is it due, and did it arrive?** It opens from Penny in the office
(or `/?panel=mission-control`) as a full-width panel.

**Records.** Each workflow is its own record — provider (`openclaw`,
`chatgpt`, `claude`, `other`) and provider job id, name, purpose, responsible
agent, delivery destination, category, exact schedule and its timezone,
enabled state, full prompt, and where the record came from (`live`,
`imported`, `manual`) with its last sync time. Runs are separate records, and
execution and delivery are separate states: a run can succeed and still fail
to reach Jason. Both live in the `mission_workflows_v1` app setting;
`workflow-dashboard.js` holds every rule and is unit-tested on its own.

**Schedules are kept exactly.** Cron, fixed interval, one-time and
provider-described schedules (ChatGPT's own wording, optionally flagged as
flexible) are all first-class; nothing is forced into daily/weekly/monthly.
`0 8 */2 * *` is stored as written and described as day-of-month stepping —
the dashboard notes that the count restarts each month, so runs are not
always 48 hours apart. Times display in America/Vancouver; the schedule's own
zone is in the details. Every next run says where it came from: **reported**
by the provider, **calculated** from the schedule, or **unknown**.

**Sources.** The OpenClaw cron inventory arrives from the desktop relay
(`scripts/openclaw-heartbeat.js`, `openclaw cron list --all --json`) and is
mirrored live, then kept as a labelled stale snapshot when the relay stops.
OpenClaw owns those jobs' schedules and enabled state; only notes are editable
here. Agent Office cannot read ChatGPT scheduled tasks — there is no
server-side integration for them — so ChatGPT workflows are imported or
tracked by hand, and their results arrive when recorded in the panel or
reported by a Shortcut to `POST /api/shortcuts/workflow-runs` (body:
`workflow` name or `provider_id`, `status`, `delivery_status`, `output_url`,
`output_title`).

**Status is evidence-based.** No run history is *unknown*, never failed.
*Needs attention* lists only confirmed execution failures, confirmed delivery
failures, and a stale OpenClaw connection — the last as one notice, not one
failure per job. Several audit workflows from one provider are flagged for
review; all are kept and nothing is merged.

**Dashboard-only.** No Mission Control control creates, enables, runs,
deletes or reschedules an automation at OpenClaw or ChatGPT, and the controls
are labelled that way (*Mark disabled here*, *Remove from dashboard*).

**Inventories are reference data, never goals.** Penny claims any queued,
Active (urgent) Mission Control goal, so a schedule inventory pasted in as a
goal could be dispatched as work. On start-up the server moves goals titled
*OpenClaw cron jobs* or *ChatGPT task scheduling* out of the queue into
**archived inventories** (once each — one Jason restores stays restored), and
any goal can be moved by hand with **Move to workflow reference**. An archived
goal keeps its text word for word and its previous state, can never be
claimed, and can be imported into workflows or restored exactly as it was.
Imports always preview first, deduplicate by provider and provider id (by
name when an inventory gives no id), update rather than duplicate, and never
remove a workflow missing from the paste. The earlier manual schedule list
(`mission_schedules_v1`) is copied into workflow records once and left in
place.

### The calendar as an agent control surface

The calendar is not only a view of Google Calendar; every block can carry Agent
Office metadata, launch work, report live status, and keep its result.

**Sync status.** `/api/calendar/status` returns one canonical object —
`configured`, `connected`, `lastSyncedAt`, `syncState`, `error`
(the older `googleConfigured` / `tokenValid` keys are still returned for
compatibility). `syncState` is one of `unconfigured`, `disconnected`,
`auth-error`, `healthy`. A caller without an Office session (on a host that
has a passphrase, or any deployed host) gets only
`{ authRequired, authenticated: false, locked: true, syncState: "locked" }` —
no sync time, no Google error text, no redirect URI — and does not cause a
Google token refresh. `/api/calendar/events` adds an explicit
`calendarState`: `disconnected`, `local-only`, `connected-empty`,
`connected-with-events` or `sync-error`, so a connected but empty calendar can
never be confused with a broken sync. The OAuth request asks only for Calendar
event access; Agent Office does not request, store, or return the Google account
email/profile. No demo events are ever seeded.

**Event metadata** (`agent-office-deploy/dist/calendar-agent-meta.js`). Events
accept a `meta` object with `agentId`, `projectId`, `taskId`, `eventKind`,
`priority`, `executionMode`, `movable`, `estimatedDuration`, `prepMinutes`,
`followUpMinutes`, `requiredInputs`, `expectedOutput`, `runStatus` and
`resultUrl`. It is written to Google `extendedProperties.private` (prefixed
`ao*`) and mirrored into a local mapping table keyed by event id; the local
table is authoritative, so a failed Google write cannot lose a run's status.

**Run lifecycle.** `POST /api/calendar/events/:id/run` takes an `action` of
`schedule`, `start`, `progress`, `needs_input`, `complete`, `fail` or `reset`.
Each transition updates the block *and* the agent record (status, current task
and project, heartbeat), enforces the concurrent-run cap, and writes a summary
into agent memory when a run finishes.

**Scheduling policy** (`agent-office-deploy/dist/calendar-scheduling.js`).
Working hours, sleep, commitments, lunch, meeting buffers, minimum focus
length, deep-work windows and the maximum number of concurrent agent runs are
configurable. Candidate slots are scored rather than taken first-fit:

```
slotScore = urgency + preferredTime + projectPriority + dependencyReadiness
          - interruptionCost - contextSwitchCost - conflictRisk
```

Every suggestion returns its own score breakdown, its reasons, and any
warnings.

**Agent Assistant.** One floating button opens a bottom sheet on mobile and a
right-hand drawer on desktop, with "What should I do next?", "Schedule my
highest-priority task", "Protect two hours for Agent Office", "Prepare me for
my next meeting" and "Show conflicts and overdue work", plus a
natural-language field that previews a plan before anything is created.

## Countdowns

**Countdowns** in the side menu is the "how long have I got" page. A calendar
event answers *what is happening at 2pm*; a streak answers *did I keep it up
today*; a countdown answers *how long until the thing, and what do I do next
about it*. That last question is why every card carries a **next action** and
why nothing here has an end time.

**A countdown** is a title, a date and time, a **category**, a **repeat rule**,
a next action and an optional note. Categories come from **Manage categories**
— by default Subscriptions / Bills, AI / Usage resets, Deadlines, Goals, Work,
Personal, Routines, Trading, Holidays and Other — and shared Agent Office
countdowns use the same list as browser ones. The old Work Shift category reads
as Work. The repeat rules
are One-off, Daily, Every 2, 3 or 4 days, Weekdays, Weekly, Every 2 weeks and Monthly — so a weekly
routine like the Instagram download review is entered once and rolls itself
forward, a biweekly routine rolls every 14 days, and a monthly one on the 31st
clamps to the last day of a short month rather than skidding into the next.

**Today / This Week / Later.** Every card lands in one of three sections. Today
is anything due before midnight; This Week is the next seven days, counted from
today rather than to Sunday, so "this week" on a Friday still means a week.
Overdue work is not a fourth section — it sits at the top of Today, in red,
where it cannot be scrolled past. A one-off that has passed stays overdue until
it is dealt with; only a repeating countdown rolls itself forward.

**The calendar half.** When Google Calendar is connected, upcoming events are
drawn as cards in the same three sections, so a work shift on the calendar and a
deadline you typed in are read together. Events are marked with a dashed edge
and link out to the Calendar rather than being editable here, because the
calendar owns them. An event that has started but not finished reads as
*happening now*, not as late. If Google is not connected, or the sync fails,
the page says so and still shows your own countdowns.

**On the Calendar.** The Calendar has a **Countdowns** layer: every countdown
and Countdown Timer drawn on the dates it lands — a dashed pill in the month
grid, a line at the due time in the week and day grids, a row in the agenda —
with the time left on it. The bar under the lanes switches the layer on and off
(remembered per browser) and lists what is next, overdue first. Clicking a
marker shows its due time, time left, category, repeat rule and next action,
and **Open countdown** opens that card on this page (`/countdowns.html?open=<id>`)
to edit it. A repeating countdown is drawn on every date it lands in the range
on screen, using the same stepping rules as its card; a rotating timer shows the
entry for each date ("Read a book · Audiobook").

`GET /api/calendar/countdowns?from=…&to=…` serves it, behind the same session
as the rest of this page. It is a read-only projection worked out in
`calendar-countdowns.js` from the two stores: nothing is copied into the
calendar, so there is still one record per countdown. Reading it never rolls a
timer forward, never sends a notification and never writes to either store,
and it carries no webhook URL and no notes. Markers take no time
(`blocksTime: false`), so free-time windows and scheduling ignore them, and none
of the calendar's event actions — edit, delete, snooze, agent runs — can reach
one. Past occurrences of a repeating countdown are not drawn (today is kept
whole); an overdue one-off stays on its date, in red. Paused and completed
timers are left out unless `?inactive=1` is passed. The layer loads on its own,
so it stays up when Google is disconnected or failing.

**Workouts and meals on the Calendar.** Next to the Countdowns toggle is
**Workouts & meals**: the Wellness Tracker's weekly workout rota and the meals
planned in Nutri-Mind's Daily Meal Planner, drawn on the days they land. Both
apps stay the owners — change the rota or tonight's dinner there and the
calendar follows on its next load (it re-reads when the tab is looked at again,
and every five minutes). Nothing is copied into Google Calendar or into this
app, so there is no second copy to drift.

`GET /api/calendar/wellness?from=…&to=…` serves it, worked out in
`calendar-wellness.js` from `GET /api/weekly-plan` on the Wellness Tracker and
`GET /api/daily-meal-plan?date=` on Nutri-Mind — the same two routes the Main
Hub's Daily Dashboard reads. The rules:

- **Workouts** land on every day from today on, matched by weekday, with the
  day's theme and focus as the title and its exercises listed in the detail.
- **Meals** land on today and the six days after it, one marker per planned
  slot (Morning, Afternoon, Night). Slots turned off or still "Not chosen yet"
  are not drawn. Further out than a week is not drawn either: the planner keeps
  one rolling week keyed by weekday, so a Monday two weeks away would only be
  repeating a plan that will have been replaced by then.
- **Past days are not drawn** — a forecast shown for yesterday would read as a
  record of what was done.
- **Times are nominal.** Neither app says *when* in the day something happens,
  so markers are drawn at 08:00 (Morning), 12:30 (Afternoon), 17:30 (workout)
  and 18:30 (Night). `CALENDAR_WELLNESS_TIMES` moves them, e.g.
  `workout=06:30,night=19:00`. Markers take no time (`blocksTime: false`), so
  free-time windows, scheduling and Build my week ignore them.
- Each source reports its own state (`ok`, `empty`, `not_configured`,
  `auth_error`, `unreachable`, `error`) and the bar says which one is missing
  and why, so "no meals" is never confused with "Nutri-Mind is not set up". A
  failing source never costs the other one.
- Each upstream answer is reused for a minute, so switching between month,
  week and day does not re-ask both apps.

The diet sync code reads the whole meal plan, so it stays on the server: it
travels to Nutri-Mind in an `x-sync-code` header, redirects are not followed,
HTTPS is required on a deployed host, and the browser only ever gets titles
and lines.

**Into Google Calendar.** When Google Calendar is connected, the same workouts
and meals are also written into it as real events, so they show up in the
Google Calendar app and on the phone too. `calendar-wellness-sync.js` runs a
pass every 15 minutes (`CALENDAR_WELLNESS_SYNC_INTERVAL_MS`, `0` turns the
automatic pass off) and **Sync to Google now** on the layer bar runs one
straight away (`POST /api/calendar/wellness/sync`). Each pass covers today and
the six days after it:

- every event it writes carries `aoSource=wellness` and the item's key in
  Google's private extended properties, and only those events are ever listed,
  changed or deleted — nothing else on the calendar is touched;
- an item with no event gets one; an item whose plan changed is rewritten in
  place; an unchanged item is left alone, so moving its event by hand in
  Google sticks until the plan itself changes;
- an event whose item has gone (a meal un-ticked, a dinner cleared) is deleted,
  but only when that app answered — a source that is down, refused or not set
  up deletes nothing;
- a workout runs as long as its items add up to (from "30 min" in each line,
  30 minutes if none say), a meal runs 30 minutes; workouts are Basil green
  with the calendar's default reminder, meals are Banana yellow with no
  reminder, and each description links back to its app;
- days before today are never touched, so past events stay as a record;
- an event deleted by hand in Google comes back on the next pass while the
  plan still has it — change the plan in its app instead.
- **Pause meals** / **Pause workouts** on the layer bar take that source off
  the calendar (`PUT /api/calendar/wellness/sync/pause` with
  `{ "meals": true }`, `{ "workout": false }`, …): its Google events from today
  on are deleted straight away, its previews on this Calendar are hidden, and
  nothing new is written for it while it is paused. Past days are kept as a
  record. **Resume** writes the week back. The buttons show whether or not the
  previews are switched on, and the pause is saved in `app_settings`, so it
  survives restarts and redeploys.

Once an item is in Google it arrives on this Calendar as an ordinary event, and
the layer stops drawing its own marker for it, so nothing is shown twice.

**Weekends and trading.** Trading countdowns never land on a Saturday or a
Sunday — a repeating one skips a closed market and moves to Monday. On the
weekend itself, and for any trading card pointing at one, the card goes quiet:
dimmed, never marked urgent, and left out of the roll-up. It stays on the page,
because knowing it is there is not the same as being pushed to act on it. The
Weekdays repeat rule does the same for Mon–Fri routines.

**The evening roll-up.** For authenticated browser clients,
`GET /api/countdowns/rollup?format=text` returns the top cards as plain text.
`/api/shortcuts/countdowns` serves the same thing behind the phone-inbox token,
so an evening Shortcut can paste them straight into a note:

```
Countdowns — Sat, Aug 8
• Ship the countdowns page (overdue 11 hrs 20 mins ago) → Deploy from the pushed branch
• Instagram download review (20 hrs 39 mins — Sun, Aug 9 8:00 PM) → Clear the downloads folder
• Quarterly tax filing (3 days 17 hrs — Wed, Aug 12 5:00 PM) → Gather receipts
```

The roll-up takes what is due today or this week (plus anything pinned), and
skips the quiet trading cards. `?limit=` sets how many, up to 20.

**Where the numbers come from.** All of it — which occurrence is next, the time
left, the section, whether a card is urgent — is worked out on the server in
`countdowns.js`, so a phone and a browser agree. The page re-counts only the
"time left" label between refreshes so the clock keeps moving.

**Access.** Reading, adding, editing and deleting sit behind the same
`DROPS_PASSPHRASE` as the rest of Agent Office and share its signed session
cookie. The phone roll-up remains available through `/api/shortcuts/countdowns`
with `SHORTCUTS_TOKEN` machine authentication.

### The Daily Dashboard widget

Main Hub's Daily Dashboard shows what is on today and what is next. It used to
read `/api/countdowns` to get that — this page's entire payload, every bucket,
notes and all — which coupled a dashboard card to an internal API.

`GET /api/widgets/today` answers the narrower question instead:

This endpoint contains personal titles and next actions, so callers must use
`SHORTCUTS_TOKEN` machine authentication. Main Hub sends it server-to-server;
the token must never be exposed to dashboard browsers. `/api/happy-hour` stays
public because it contains no personal information.

```json
{
  "now": "2026-09-10T16:00:00.000Z",
  "timezone": "America/Vancouver",
  "date": "2026-09-10",
  "next": {
    "id": "…", "kind": "countdown", "title": "Rent due",
    "categoryLabel": "Deadline", "color": "#ef4444",
    "nextAction": "Send the transfer", "remaining": "5 hrs",
    "remainingMs": 18000000, "occurrenceAt": "2026-09-10T23:00:00.000Z",
    "overdue": false, "urgent": true, "inProgress": false
  },
  "nextIsLater": false,
  "items": [],
  "total": 1,
  "overdue": 0
}
```

`next` follows the two rules this page already follows. **Overdue work leads** —
something past due is the thing to pay attention to. **A quiet weekend trading
card never leads**, the same exclusion `formatRollupText()` makes, because
nudging about a trade on a Saturday is the pressure these pages exist not to
add; it still appears in `items`. When today is empty, `next` looks ahead to the
next thing and sets `nextIsLater`, since "nothing until Thursday" beats a blank.

`items` is today only, capped at 6 (`?limit=`, max 20), while `total` reports the
real count. **`notes` never travels** — it is the free-text field on a countdown,
so the one most likely to hold something personal, and a dashboard row has
nowhere to put it.

The widget also carries the calendar's complete day in two uncapped lists:
`events` for Google/local events and `calendarCountdowns` for countdown and
reset-timer occurrences. The latter uses the same projection as the calendar
day view, including routines that have already passed today. Each marker has
`id`, `title`, `startAt`, `endAt: null`, `allDay: false`, `kind` (`countdown` or
`resetTimer`), `state`, and an owner-relative `url`. Neither notes nor timer
webhooks travel. Day boundaries use the app's timezone, including DST changes.

### Countdown Timers and Pushcut

`/resets.html` is the other half of the page: personal reset timers — usage
windows, backups, a haircut — each with an optional Pushcut webhook that fires
when it lands. They are separate records from the countdowns above and follow a
separate workflow; the two share the screen and nothing else.

```
resets.html  →  /api/reset-timers  →  ┬─ /api/shortcuts/reset-timers  →  iPhone Shortcut
                (persistent store)    └─ server-side timer processor   →  Pushcut  →  iPhone
```

#### Rotating timers

A repeating timer can cycle through a list, set in **Rotate between** on the
card or in Add New Countdown — a reading slot every three days that alternates
`Ebook, Audiobook, Summary` is one timer, not three. The card shows the entry
the coming occurrence is for ("Up next: Audiobook"), and the Pushcut
notification and the Shortcut text name it too. The timer stores the list and
the occurrence its first entry belongs to; which entry is up is counted in
repeat steps from there, in `timer-rotation.js`, which the page and the server
both load — so it stays right whichever of them rolled the timer forward.
Changing the list starts it again from its first entry.

#### Skipping weekends

Tick **Skip weekends** on a card or in Add New Countdown and the countdown
never lands on a Saturday or a Sunday: an occurrence due on one lands on the
Monday after it, at the same time, and the card says so ("Resets Nov 2,
9:00 AM · moved from Sat"). The repeat then restarts from Monday, so a daily
timer runs Monday to Friday and an every-3-days one due on a Saturday comes
round on Monday and then Thursday. Monthly and yearly timers keep their day of
the month instead: a review on the 1st that was moved to Monday the 2nd is back
on the 1st next month. The card stores that as `skipWeekends`, plus
`shiftedFrom` — when the current occurrence was due before the weekend moved
it. The rule lives in `timer-rotation.js`, so the page, the server's Pushcut
processor and the Calendar all move the timer the same way, and a rotation
moves one entry per occurrence that actually lands. Turning the option on or
off on a rotating timer starts its list again from the first entry.

#### This month's bill

A countdown in **Subscriptions / Bills** has a **Cost** field — "Cost per
month" on a monthly card, "Cost per year" on a yearly one — and the card shows
it under its category ("$5.99 / month"). Filtering the page to Subscriptions /
Bills puts the month's bill above the list: the total, what has already gone
out, and the amount **left to pay**, which drops the moment each renewal lands,
with the next one due underneath. A charge counts in the month its renewal
lands in, so a yearly subscription is in its own month only and a weekly one
four or five times. Paused cards are left out, a card marked done counts as
paid, and shared Agent Office countdowns have no cost and are not counted.
The cost is stored on the timer record like any other field, so it syncs
between devices through `/api/reset-timers`. **+ New Countdown** from that view
starts the new card in Subscriptions / Bills, repeating every month.

The arithmetic is in `month-bill.js`, loaded by `countdowns.html` (before
`resets.js`) and by the server. `GET /api/shortcuts/month-bill` — behind the
phone-inbox token like every `/api/shortcuts/*` route — answers with the same
bill from the timers saved on the server: `month`, `month_label`, `left`,
`count`, `unpriced`, `next` and up to 31 `charges`, each only a title, a cost
and when it lands (no webhook URL, no notes). Months are the server's
`APP_TIMEZONE`. Main Hub's System Logs shows it as its bill card, and never
adds up a bill of its own. `countdowns.html?category=subscriptions-bills` opens
the page on this view without changing the saved filter; Main Hub links there.

#### Happy Hour

One card on `/resets.html` is not a timer you set: the Happy Hour countdown
knows the week's deals and rewrites itself as the day moves through the window.

```
2:30 PM  heads-up     3:00 PM  opens     6:00 PM  closes     after 6  tomorrow's deal
   upcoming    →    starting    →      open      →                tomorrow
```

That schedule lives in `happy-hour.js`, which is loaded two ways on purpose:
`resets.html` pulls it in with a `<script>` tag ahead of `resets.js`, and
`server.js` `require()`s it. It used to live inside `resets.js`, where only the
page could reach it — but Main Hub's Daily Dashboard shows the same meal and the
same countdown, and a second copy of the deal table in another repository would
be wrong the first week a deal changed.

`GET /api/happy-hour` serves it:

```json
{
  "now": "2026-09-10T01:05:39.913Z",
  "timezone": "America/Vancouver",
  "phase": "tomorrow",
  "meal": "Fresh Appetizers",
  "deal": "50% off Fresh Appetizers",
  "dayName": "Thursday",
  "targetAt": "2026-09-10T21:30:00.000Z",
  "remainingMs": 73460087
}
```

The route is open, like `/api/countdowns` — this is a grocery flyer, not a
personal record. It reads nothing from the reset-timer store, which stays behind
the passphrase.

**The Pushcut list is what the page opens on.** Every countdown carries a
**Pushcut** tick box, and the **Show** dropdown opens on **Pushcut**: the cards
you keep on the phone are the list, and everything else — reference dates,
holidays, the subscription rows — is one switch to **All timers** away. The tick
is a label on the card and nothing more. It does not decide whether a
notification is sent: that is still the webhook URL and the server's processor,
so a ticked card with no webhook is quiet, and an unticked card with one still
fires. A timer stored before the box existed opens ticked when it has a webhook,
because that is what it already was.

**The notification is the server's job.** It used to be the browser's: the page
fired the webhook itself, which meant nothing arrived unless the page happened
to be open, and `no-cors` meant even then nothing could tell whether Pushcut had
taken it. The server now walks the stored timers every 45 seconds
(`RESET_TIMER_INTERVAL_MS`) and sends what has landed, over an ordinary HTTPS
request whose status code it can read. The page is a client of that service —
it draws the list and keeps the **Test webhook** button, which is still a
browser-side one-off.

**A notification is sent once.** "Sent" is recorded against the reset time it
was sent for (`firedForResetAt`), not as a boolean, so a Railway restart
re-reads the same record and stays quiet. Nothing is marked delivered until
Pushcut answers 2xx: a failure leaves the occurrence armed, records what went
wrong, and is retried on a backoff that starts at five minutes and doubles up
to two hours. A repeating timer advances to its next occurrence only after a
successful send, and is re-armed for it; a one-off stays expired with the send
on its record.

**The webhook URL is a credential.** Its query string is the Pushcut secret, so
it is never in a Shortcuts response, never in a log line — failures are logged
by timer name and webhook host — and never in a stored error message. It lives
in the timer record behind the passphrase, which is where the page needs it.

**Delivery goes to Pushcut and nowhere else.** The webhook URL also decides
where the server makes an outbound request to, so it is checked against an
allowlist of one host — `https://api.pushcut.io` — before a socket is opened.
Anything else (loopback, a private address, a `*.railway.internal` service,
another site, plain `http://`, a non-HTTP scheme) fails with
`Webhook destination is not allowed.` without a request being made: the
occurrence stays armed, the card keeps its URL, and the message names no
destination. The page applies the same rule while the URL is still on screen,
so a webhook the server would refuse cannot be saved. Tests run their own
stand-in server on loopback and have to ask for it —
`RESET_TIMER_ALLOW_LOOPBACK_WEBHOOKS` must carry the acknowledgement verbatim,
it widens delivery to loopback and nothing more, and any deployed host ignores
it and logs that it did.

**Two devices, one list.** Timers carry an `updatedAt`, and the page merges by
id, newest version per record, rather than taking the server's array wholesale.
Both sides keep timers only they have seen, and a deletion is a tombstone that
travels with the record instead of an absence the other side would undo.

## Focus Mode

**Focus Mode** is one behaviour shared by every page: the topbar, the sidebar,
the activity panel and the status bar step aside, the page takes the whole
viewport, and a small **focus rail** appears in the top-left corner with two
controls — ☰ opens the sidebar, ⛶ leaves focus. It is the `ao-focus` class on
`<html>`; `shared.css` owns what it looks like and `app-shared.js` owns when it
is on.

**The sidebar is not gone in focus, it is a drawer.** The ☰ on the rail opens
the same drawer the phone hamburger opens — same markup, same scrim, same
handlers — so there is one navigation system in the app rather than a second
one for focused pages. Tapping a row navigates, tapping the scrim or pressing
Escape closes it.

**Which pages open in focus** is a per-page default plus whatever you last
chose on that page. A page declares its default with `data-focus-default="on"`
on its `<html>` tag; the Calendar is the page that does, because a week grid is
worth every pixel of width it can get. Leaving focus on the Calendar is
remembered for the Calendar and changes nothing anywhere else, and the same the
other way round — the key is `ao-focus:<pathname>` in `localStorage`. The
pre-paint boot script in every page's `<head>` reads both before first paint, so
a focused page never flashes its chrome on the way in.

**On a phone** the sidebar is already a drawer and the topbar is the only chrome
there is, so focus is the difference between a calendar with a title bar over it
and a calendar with the screen. The rail is how you get the menu back either
way.

This replaced the Calendar's own arrangement, which hid the topbar and sidebar
with a stylesheet of its own and had no way of showing them again — that page
was the only one in the app you could not navigate away from without the
browser's Back button.

## Planning Mode

**Planning Mode** is the weekly planning checklist: the list of things you want
to get done in the coming week, kept by hand, and the list CoachClaw reads
before it builds a schedule. It is not the Calendar and it is not a to-do list.

**A tick is a request, not a result.** Ticking an item asks CoachClaw to find
time for it this week. **Done** is a separate control and a separate field:
ticking *Workout* on a Sunday for a session you intend to do on Wednesday must
not tell the app you have already worked out. The two states are stored
separately (`schedule_this_week` and `completed`), and nothing in the app reads
one for the other. Completing an item does clear its scheduling request — the
request has been satisfied — and un-completing it does not put it back; that is
a deliberate tick.

**Unticked items are kept.** An item you do not want in this week stays on the
list under *Kept for later*, out of the schedule and out of the way, until a
week you do want it in. Deleting is the only thing that removes an item.

**What an item can carry.** Adding one takes a title and nothing else, which is
what makes the list usable on a Sunday night. **Edit** opens the rest: how long
it takes, a priority, preferred days, a preferred time (a clock time, or
Morning / Afternoon / Evening) and notes. Everything but the title is optional —
an item with no duration is scheduled as an hour, and the brief says so rather
than pretending it was told.

**The handoff.** `GET /api/planning/brief` is what CoachClaw reads: the ticked,
unfinished items, each with a `request` that
`calendar-scheduling.js`'s `suggestSlots()` takes as-is, plus the preferred days
and the preferred window resolved to clock times. Unticked and completed items
are not in it. The page shows the same brief under *What CoachClaw reads*, so
what the scheduler will be given is visible before it is given.

**Where this sits in the weekly build.** The page lists the whole flow:

1. Work schedule — the days and hours you are at work.
2. This checklist — every ticked item, with its duration, priority and
   preferred times.
3. Existing commitments — calendar events, scheduled tasks, anything fixed.
4. Free time — realistic windows around all of that, not every empty minute.
5. The week — ticked items placed into those windows.
6. Your review — accept it, move something, or send an item back to this list.

### Building the week

**Build my week** on the page is steps 4 and 5. `POST /api/planning/week` takes
the brief, reads your calendar and your scheduling preferences, and returns a
proposal. It writes nothing.

`planning-week.js` does the placing, and leans on `calendar-scheduling.js` for
everything a slot has to respect — sleep, lunch, commutes declared as
commitments, meeting buffers, recovery time, deep-work windows — rather than
deciding any of that again. What it adds is the part a planning item knows and a
calendar request does not:

- **Packing order.** Items are placed hardest-and-most-urgent first, and each
  block is fed back in as a commitment before the next item is placed. The
  second workout cannot land on top of the first, and the gap between two blocks
  is the gap the calendar leaves everywhere else.
- **Preferred days.** Honoured when there is room. When there is not, the item
  is placed on the next best day *and the block says so* — a preference is not a
  reason to drop something.
- **Preferred times.** Scored, not enforced: worth about as much as the
  scheduler's own conflict penalty, so "sometime in the evening" is not answered
  with nine in the morning, and a slot nothing else fits around does not win for
  being at the right hour.
- **Waking hours, seven days.** A personal week is not planned against office
  hours. *Visit grandmother* is a Saturday and *stretching* is half nine at
  night, so the day is widened to your waking hours and the whole week, with
  everything else left exactly as you set it. Pass `respectWorkingHours: true`
  to plan inside working hours instead.
- **Nothing is silently dropped.** An item with nowhere to go comes back under
  `unscheduled`, with the reason.

### Reviewing it

Step 6 is the point of not writing anything. The proposed week is shown day by
day, with what each slot was chosen for, and each block can be:

- **Moved** — re-placed around the rest of the week, which goes back to the
  builder as `pinned` blocks so nothing else shifts, and the slot it is leaving
  is pinned too so "move" cannot hand back the same time.
- **Not this week** — dropped from the proposal. The item stays ticked: it was
  the placement that did not work.
- **Back to list** — dropped *and* unticked, which is the honest record of "not
  this week", and it is on the list for the next one.

**Accept & add to calendar** posts the surviving blocks to
`POST /api/calendar/schedule/commit`, the same endpoint every other scheduled
block goes through. Each committed event keeps `meta.planningItemId`, so a block
on the calendar still knows which intention it came from.

### The work schedule

Step 1. The hours you are at work are the one part of the week that is not
negotiable, so they are a record of their own — a weekly pattern of shifts, not
sixty calendar entries a month — and the week is built around them.

**Photograph the rota, then check it.** *Read a photo of my rota* on the
Planning page sends the picture to `POST /api/planning/work-schedule/read`,
which returns the shifts it can see and **saves nothing**. They land in the same
editable rows a typed schedule uses, under a note saying what the reader was
unsure about, and `PUT /api/planning/work-schedule` stores whatever is on screen
when you press Save. That order is the point: "9" and "8" look alike in a phone
photo of a laser print, and a week planned around a shift that starts an hour
early is worse than no week at all. A read schedule gets no more trust than a
typed one until someone has looked at it.

**Days off are whatever is left.** You do not declare one; you simply are not
rostered that day. `working_days` and `days_off` are derived, so they cannot
disagree with the shifts.

**Night shifts.** A shift that ends earlier than it starts runs past midnight.
Read literally that is an end before its start, which the scheduler drops — and
a dropped shift is not a gap in the record, it is a night the week gets planned
straight over. `toCommitments()` splits one into the evening of the day you
clock on and the morning of the day after.

**Reading photos needs `ANTHROPIC_API_KEY`** on the server; `work-schedule-reader.js`
is the only part of Agent Office that calls a model. Without the key the reader
is off, the page says so, and typing the schedule in works exactly as it does
with it — the photo is a shortcut, never the way in.

```jsonc
// PUT /api/planning/work-schedule
{ "shifts": [{ "label": "Work", "days": [2,3,4,5,6], "start": "12:30", "end": "21:00" }] }
```

`POST /api/planning/week` uses the saved schedule with nothing passed; a caller
can still send a `workSchedule` of its own to plan against a different week.

## Streaks

**Streaks** in the side menu is a calendar that only answers one question:
which days did I keep this up? It is deliberately not the Calendar — nothing
on it is scheduled, nothing has a start or end time, and no agent is attached.
A day is either kept or it is not, and the month grid exists so that a run of
kept days reads as a run.

**A streak** is one thing you are keeping up: a name, a **type**, a colour and
an optional note about what counts. The types are Habit, Health, Deep Work,
Learning, Creative, Money, Avoid (for the ones you are breaking) and Other,
each with its own colour, and **Custom** takes any label you like. A streak can
be archived when you are done with it, which hides it without losing its
history, and deleting one takes its days with it.

**Marking a day.** *Mark today* on a streak's card is the daily button. Tapping
any day on the grid opens that day and lists every streak in view with a check
you can toggle, so a day missed on the phone can be filled in later, with a
note if you want one. Days ahead of today cannot be marked.

**Filtering.** The two dropdowns above the calendar narrow it to one streak or
to one type. With several streaks in view each day carries a coloured dot per
streak kept; with exactly one in view the whole cell takes that streak's colour,
so the run shows as a band. Underneath, a year strip plots the same days a week
per column.

**The counts.** Current run, longest ever, total days and last day are worked
out on the server, so `/api/streaks` gives a phone the same numbers the page
shows. A run is allowed to end on yesterday as well as today: a day you have not
finished is not a day you have missed, so a streak only breaks once a full day
has gone by unmarked.

Streaks sit behind the same `DROPS_PASSPHRASE` as the Dropbox and share its
session cookie, so unlocking either one unlocks the other.

## Visitor tracking API

The Visitors dashboard and its Settings panel have been removed. Existing
`/visitors.html` bookmarks redirect to Office. The tracking API and stored visit
records remain available for sites that already use the tracker.

**How a visit is counted.** `visit-tracker.js` is a small script you paste on a
site. On each page load it posts one row — the page, its title, the page that
linked there, the screen size — to `POST /api/visits/track`, and then pings
every 30 seconds while the tab is visible so the live list can let someone drop
off when they leave. The endpoint is open by necessity (the browsers reporting
in are strangers), returns nothing at all, is capped per address, accepts only
configured site hosts on deployed instances, and has a hard stored-row ceiling.

**What identifies a visitor.** A random id the browser generates about itself
and keeps in that site's own `localStorage`, plus a per-tab session id in
`sessionStorage`. That is the whole mechanism. The id is meaningless outside
the `visits` table, is never matched against anything, and is what makes
*first time* and *been before* possible. A browser with storage switched off,
or with Do Not Track set, is simply not tracked.

**What it deliberately does not do.** No geolocation, no reverse DNS, no
IP-to-company lookup, no third-party requests, no fingerprinting. An IP address
is stored on the row so odd traffic can be told apart from real traffic, and
nothing consults it. Nothing here can put a name to a visitor, and that is the
intended ceiling — not a limitation to be lifted later.

**Adding a site.** Use the tracker snippet with your deployment's host:

```html
<script src="https://your-agent-office-host/visit-tracker.js" defer></script>
```

Paste it before `</body>`. Add every permitted hostname to the comma-separated
`VISITS_ALLOWED_HOSTS` deployment variable first; Agent Office's own public host
is included automatically. Single-page sites are handled — a `pushState` that
changes the URL counts as the next page view.

**Retention.** Page views are kept for 90 days and then deleted on an hourly
sweep. Set `VISITS_RETENTION_DAYS` to change that. Storage is also capped at
100,000 rows; set `VISITS_MAX_STORED_ROWS` to choose a smaller limit. *Delete
all visits* is available through authenticated `DELETE /api/visits`.

Bots are filtered by user agent, though the real filter is that the tracker is
a script — most crawlers never run it.

Summary and deletion endpoints require an authenticated Office session. Only
the tracking endpoint is public.

## Moved from Main Hub

`ai.html`, `apps.html` and `audits.html` were Main Hub pages, and the sidebar
sent you off-site to reach two of them. They are ordinary Agent Office pages
now: they wear the shared shell (they are in `PAGES` in
`scripts/sync-shell.js`), draw from the `shared.css` tokens through
`hub-pages.css`, and sit behind the same login as every other page. Main Hub
redirects its old URLs here, so a bookmark still lands.

- **Apps & Sites** — to add or edit a project, edit the `SECTIONS` list in
  `apps.html`. Leave `live`, `railway` or `github` empty (`""`) when a project
  has none and the card shows that chip greyed out; `github2` adds a second repo.
- **Audit Log** — the records are in `audits-data.js`. Append new weekly
  records there and keep the older entries; the page sorts newest first.
  `/audits.html?project=<name>` opens the log filtered to that project (an
  unknown name is ignored); Main Hub's System Logs links here that way.
  The Railway coverage panel matches records by project and explicit aliases.
  Update the inventory and its date in `audits.html` when Railway projects change.
  Set `coverage` to `app` for a site or repository review, or `scoped` for a
  feature or content review. Keep projects without evidence out of the log.
  If only a dated fix or pull request establishes when a review had happened,
  set `dateBasis` to `documentedBy`, use that date and link the evidence in
  `references`. Omit `findings` when no severity breakdown was published.

### Audit summary for Main Hub

`GET /api/integrations/audits/summary` is a read-only summary of the same
`audits-data.js` the Audit Log page reads, for Main Hub's System Logs
**GitHub Audits** card. There is no second audit history to keep in step: a
record appended to `audits-data.js` and deployed shows up in Main Hub within
its five-minute cache.

- **Credential** — a dedicated bearer `AUDITS_SUMMARY_TOKEN`, at least 32
  characters (`openssl rand -hex 32`). Set the same value on Main Hub as
  `AGENT_OFFICE_AUDITS_TOKEN`. Without it the route answers 503; a wrong or
  missing bearer gets 401. The Office login cookie does not open it, and the
  token opens nothing else. Only `GET`/`HEAD`; anything else is 405.
- **Never executed** — `audits-summary.js` cuts the array out of
  `window.AUDITS = [...]` and reads it with `JSON.parse`, so the file must stay
  plain JSON after the assignment (it is today). A file that is not is reported
  as a 500 and logged, rather than guessed at. Parsed once per file change.
- **What it counts** — `totals.records` (after dropping exact duplicate ids),
  `totals.projects` (one per repository; a FarmBot record that names no
  repository still counts as `classical91/farm-bot` because other FarmBot
  records name it), and per repository its latest audit, with
  critical/high/medium/low counts from that audit only. Older audits are listed
  as history and never added to current counts.
- **Missing is not zero** — each audit has `findingsState`: `reported` (all
  four severity lists present), `unverified` (a findings section in an
  unexpected shape; its counts are not trusted), or `missing` (no findings
  recorded — `counts` is `null`). Historical summary records such as the
  security audit fall in `missing`.
- **What leaves** — ids, project, repository, type, dates, status, note
  (trimmed), up to five top findings (id, severity, summary, classification,
  evidence link), `checks.production`, and up to five references. Links are
  `https` only. Scope essays, recommended fixes and priority rankings stay in
  the Audit Log.

```bash
curl -H "Authorization: Bearer $AUDITS_SUMMARY_TOKEN" \
  https://agent-office.up.railway.app/api/integrations/audits/summary
```

Tests: `node --test tests/audits-summary.test.js`.
- **AI Portal** — the prompt builder and AI website shortcuts still live on
  Main Hub, so those two cards open it in a new tab.

## OpenClaw gateway status

"Is the gateway on my machine running?" has two answers depending on where this
server is, and Settings uses whichever one applies.

**Same machine.** The server asks the gateway directly. It has no CORS rules and
no mixed-content rules, and — the part that matters — it can *read* the reply,
so it can tell OpenClaw apart from anything else on that port. This needs no
setup: point **Local Gateway** at the gateway (default `http://localhost:18789`)
and press **Check Local Gateway**.

**Deployed.** A server in a container cannot reach your desk; `localhost` there
is the container. So the machine reports in instead. Run the heartbeat on the
machine OpenClaw runs on:

```bash
OFFICE_URL=https://your-office.up.railway.app \
GATEWAY_TOKEN=the-same-string-the-server-has \
node scripts/openclaw-heartbeat.js
```

Set `GATEWAY_TOKEN` on the server to the same random string (16+ characters).
The script asks the local gateway what is running, posts it every 30 seconds,
claims queued Mission Control goals, launches Penny through `openclaw agent`,
delivers Penny's response to Jason's Telegram, and writes it to the Outbox. It
stays quiet when the gateway is down — a beat older than 90 seconds reads as
offline, so the light goes red on its own. `HEARTBEAT_ONCE=1` sends one and
exits, which is the quickest way to prove the token works.

Goals run one at a time beside the heartbeat, so a half-hour run does not turn
the light red or hold up calendar blocks that come due. A finished result the
office could not take is sent again for about nine minutes rather than the goal
being run twice. The script lives on the OpenClaw machine: after a change to it
here, copy it over and restart it.

**Why the browser cannot do this.** It used to try, and that was the bug. A
cross-origin `no-cors` probe returns an *opaque* response: it resolves for a
404, for a 500, and for any unrelated server on that port. It could only ever
report "something answered" — so pointing it at Agent Office's own port showed
a confident green. Over HTTPS it is worse than useless, because a page served
from Railway cannot reach a plain-`http` localhost address at all.

**What you get.** A green light means reached-and-identified, amber means
something answered but never claimed to be a gateway, red means nothing is
there. Underneath, an endpoint report lists every path tried with its status
code and body shape, and which one returned the agents — so an unknown gateway
API becomes a configured one by reading it. Agents shown are only ever the ones
the gateway actually reported; an empty list says so rather than inventing rows.

| Method | Path                     | Purpose                                    |
| ------ | ------------------------ | ------------------------------------------ |
| GET    | `/api/gateway/status`    | Probe result, heartbeat state, agents      |
| POST   | `/api/gateway/heartbeat` | The gateway machine reporting in (token)   |

## ShareBot67 newsroom health

ShareBot67's newsroom — the scheduled market/news reports — runs in the
**Market Dashboard**, not here. Agent Office knew nothing about it: the office
feed beside ShareBot67 is scripted context, and "ShareBot67 smoke check passed"
says exactly the same thing on a morning the newsroom failed at 4am.

Clicking ShareBot67 in the office now shows a compact panel of real state:

```
ShareBot67 Newsroom
  Health                  Healthy / Running / Degraded / Failed / No runs yet / Unavailable
  Agent route             Verified / Warning / Failed
  Last successful cycle   timestamp
  Last attempt            status · timestamp
  Next expected cycle     timestamp
  Generation              X / Y sections
  Delivery                X successful · Y failed
  Latest error            when there is one
```

**Why the browser cannot fetch this itself.** Market Dashboard's
`GET /api/newsroom/health` requires an admin key, and a key in page JavaScript
is a published key. So this server reads it — with the key in a header, server
to server — and hands the browser a normalized summary. The key never reaches
the page, and neither does anything else: the normalizer is a whitelist of
operational fields, so no report text can arrive through this panel even if the
upstream response grows a field carrying it.

**Configuration.** Both are needed; with either missing the panel says which:

- `MARKET_DASHBOARD_URL` — the dashboard's base URL, e.g.
  `https://market-dashboard-production-xxxx.up.railway.app`. Any path on it is
  discarded: this names a host, not a route. **A deployed host must use HTTPS**
  (plain HTTP is allowed only against loopback, for running both apps on one
  machine).
- `MARKET_DASHBOARD_ADMIN_API_KEY` — the dashboard's `ADMIN_API_KEY`. On that
  side it opens `/api/newsroom/health` and nothing else: not cycle detail, not
  preflight, and no route that can generate or send anything.
- `MARKET_DASHBOARD_TIMEOUT_MS` — optional, defaults to `6000`, clamped to
  1–20s.

**What it does not do.** It is read-only and has no Run, Retry, Deliver or
Telegram control, because it reports on a service that publishes to real
channels and nothing on this screen should be able to make that happen. It also
never claims health it does not have: a newsroom that is unconfigured, rejecting
this server's key, unreachable, timing out, answering with something that is not
health JSON, or returning a server error each reads as its own state, and the
unavailable panel says in as many words that this is *not* evidence the
newsroom is healthy.

The target comes from server configuration and only from there — no request
parameter picks a host — and redirects are not followed, so a moved endpoint
cannot forward the key to another origin.

Panel polling is 45 seconds, skipped entirely while the tab is hidden, with one
request in flight at a time and a manual **Refresh** for the impatient.

| Method | Path                            | Purpose                                  |
| ------ | ------------------------------- | ---------------------------------------- |
| GET    | `/api/sharebot/newsroom-health` | Normalized newsroom health (session)     |

Covered by `tests/sharebot-newsroom.test.js` (the adapter and its boundary) and
`tests/sharebot-newsroom-ui.test.js` (the panel, including phone width).

### Verifying it in production

Every test above runs against a fake Market Dashboard, so none of it is
evidence about the real one. After deploying, with a logged-in session:

```bash
curl -s "$OFFICE_URL/api/sharebot/newsroom-health" -H "cookie: agent_office_session=…" | jq '.state, .health, .agent_route'
```

- `"state": "ok"` means this server reached the dashboard and was accepted.
- `"not_configured"` names the missing variable.
- `"auth_error"` means `MARKET_DASHBOARD_ADMIN_API_KEY` does not match the
  dashboard's `ADMIN_API_KEY`.
- `"unreachable"` / `"upstream_error"` are about the dashboard, not this app.

Then open the panel and confirm from the browser's network tab that the only
request is to this server's own `/api/sharebot/newsroom-health` — nothing
addressed to the dashboard, and no key in any response body.

`agent_route.verified` stays `false` until `NEWSROOM_AGENT_PREFLIGHT_URL` is
configured on the dashboard. That is honest, not broken: an unverified route is
an unknown one. The dashboard's `docs/newsroom-401-verification.md` carries the
full checklist, including the read-only check for the August 11
`HTTP 401: User not found`.

## Phone inbox / iOS Shortcuts

The Dropbox web UI is behind a passphrase and a session cookie, which a phone
Shortcut cannot hold. `/api/shortcuts/*` is the same Dropbox behind a static
bearer token instead: one endpoint to drop something in from the phone, one to
pull back whatever has come due, and two to clear or push out a reminder.

### Setup

1. Generate a token: `openssl rand -base64 24` (16 characters minimum — the
   server refuses to serve the phone inbox with anything shorter).
2. Set `SHORTCUTS_TOKEN` to it on Railway and redeploy.
3. Open **Settings → Phone Inbox** in the app. It shows whether the inbox is on
   and the exact URLs to paste into Shortcuts. The token itself is never
   displayed there — it lives only in the environment and on your phone.

The token is deliberately separate from `DROPS_PASSPHRASE`: it sits in plain
text on the phone, so losing it should not hand over the web session too.
Rotate it by changing `SHORTCUTS_TOKEN`.

Authenticate with **any** of these — a header is preferred, since a token in a
URL ends up in proxy and server logs:

```
Authorization: Bearer <SHORTCUTS_TOKEN>
X-Shortcuts-Token: <SHORTCUTS_TOKEN>
?token=<SHORTCUTS_TOKEN>
```

### Reminder times

`remind` (aliases: `remind_at`, `when`, `due`) accepts what you would actually
type on a phone. Times are read in the server's timezone (`APP_TIMEZONE`).

| You send                | You get                              |
| ----------------------- | ------------------------------------ |
| `in 90m`, `2h`, `3 days`, `1h 30m` | that far from now         |
| `tomorrow`, `friday`, `next week`  | that day at 9:00am        |
| `tomorrow 9am`, `friday at 17:30`  | that day at that time     |
| `tonight`, `noon`, `evening`       | 8:00pm / 12:00pm / 6:00pm |
| `6pm`, `18:15`                     | the next time it is that  |
| `2026-09-01T12:00:00Z`, `2026-09-01` | exactly that (a bare date is 9:00am local) |
| empty, `none`                      | no reminder — a plain drop |

A drop sent with a time is filed under the **Reminder** subject; one sent
without lands in **Inbox**. Either way it is an ordinary drop, visible and
editable in the web Dropbox.

### Sending from the phone

`POST /api/shortcuts/drops` takes the note as JSON (`text`), as a form field,
as a plain-text body, or as query parameters — whichever is least work in the
Shortcut you are building. Optional fields: `title`, `remind`, `subject`,
`project`, `agent`, `tags`, `priority`, `status`, `url`.

```bash
curl -X POST 'https://your-app.up.railway.app/api/shortcuts/drops' \
  -H 'X-Shortcuts-Token: <token>' \
  -H 'Content-Type: application/json' \
  -d '{"text":"Call the bank about the transfer","remind":"tomorrow 9am"}'
```

**Shortcut: "Drop it"** (add to the share sheet so you can send a link, a
selection, or a photo caption straight in)

1. Shortcut settings → **Show in Share Sheet**, accepts *Text* and *URLs*.
2. **Text** → `Shortcut Input` (so anything shared becomes the note).
3. **Ask for Input** → Text, prompt "Remind me when? (blank = no reminder)".
4. **Get Contents of URL**
   - URL: `https://your-app.up.railway.app/api/shortcuts/drops`
   - Method: `POST`
   - Headers: `X-Shortcuts-Token` = your token
   - Request Body: `JSON` → `text` = the Text from step 2, `remind` = the
     Provided Input from step 3
5. **Show Notification** → `Title` from the response (optional).

Add it to the Home Screen or say "Hey Siri, Drop it" and the note is in the
Dropbox before you have put the phone down.

### Sending into a Fix Queue category

Phone drops go to the Fix Queue. Add `category` with the category's name as it
appears on the Fix Queue screen (`House`, `Work`, …), in any case, and the
reminder is filed under it, including categories made in **Manage categories**.
`Uncategorized` or `none` files it without one. A name that matches no live
category is refused with a 400 that lists the valid ones, so a typo never
starts a stray category.

`GET /api/shortcuts/categories?format=text` returns the current names, one per
line (drop `format=text` for JSON), and `GET /api/shortcuts/drops?category=House`
narrows any pull to one category.

**Shortcut: "Fix it later"** (pick the category from a list)

1. **Get Contents of URL**: `https://your-app.up.railway.app/api/shortcuts/categories?format=text`,
   Method `GET`, header `X-Shortcuts-Token` = your token.
2. **Split Text** by New Lines, then **Choose from List**.
3. **Ask for Input**: Text, prompt "What needs fixing?" (or use `Shortcut Input`
   from the share sheet).
4. **Ask for Input**: Text, prompt "Remind me when? (blank = no reminder)".
5. **Get Contents of URL**: `https://your-app.up.railway.app/api/shortcuts/drops?format=text`,
   Method `POST`, header `X-Shortcuts-Token`, Request Body `JSON`: `text` = step 3,
   `category` = Chosen Item, `remind` = step 4.
6. **Show Notification** with the result, for example `Saved: Fix the gutter → House (in 2h)`.

For one fixed category, skip steps 1 and 2 and type the name into `category`.

**Pulling a category back.** `GET /api/shortcuts/fix-queue?format=text` returns
the whole open Fix Queue grouped by category, in the order the categories are
listed, Uncategorized last:

```
Fix Queue · 4 items

Work (1)
• Send the report

House (2)
• Fix the gutter — 2h overdue
• Paint the fence

Uncategorized (1)
• Loose end
```

`category=House` narrows it to one category, `due=` takes the same scopes as
below (default `any`: everything open), and `limit=` caps it at up to 100.
Without `format=text` it returns JSON: `categories` is a list of
`{ category, count, items }`, with each item in the same shape as
`/api/shortcuts/drops`.

**Shortcut: "What's in the Fix Queue?"** Get the category list as in steps 1–2
above, then **Get Contents of URL** →
`…/api/shortcuts/fix-queue?format=text&category=` + Chosen Item, header
`X-Shortcuts-Token` → **Show Result**. Put a **URL Encode** action on the
Chosen Item first if any category name has a space or an `&` in it. For
everything at once, leave `category` off.

### Pulling it back

`GET /api/shortcuts/drops` returns the due reminders by default. `due=` picks
the scope:

| `due=`     | Returns                                              |
| ---------- | ---------------------------------------------------- |
| `now`      | reminders whose time has arrived (the default)       |
| `today`    | everything due by the end of today                   |
| `upcoming` | reminders still ahead                                |
| `all`      | every open reminder                                  |
| `any`      | the whole open Dropbox, reminders first              |

`limit=` caps the list (default 25, max 100) and `format=text` returns a plain
list instead of JSON, which a Shortcut can show or speak without any parsing:

```
2 items
• Call the bank about the transfer — 40m overdue
• Renew the domain — in 3h
```

**Shortcut: "What did I put down?"**

1. **Get Contents of URL**
   - URL: `https://your-app.up.railway.app/api/shortcuts/drops?due=now&format=text`
   - Method: `GET`
   - Headers: `X-Shortcuts-Token` = your token
2. **Show Result** (or **Speak Text**, or **Show Notification**).

Run it from a Home Screen widget, or attach it to a **Personal Automation** —
"Every day at 8:00am" — and the phone reads out whatever came due overnight.

**Shortcut: the evening roll-up.** `GET /api/shortcuts/countdowns?limit=5` uses
the same token and returns the top countdowns as text, so an evening automation
can append them to whatever roll-up it already builds. `format=json` returns the
same selection as objects. See [Countdowns](#countdowns-1).

**Shortcut: the Countdown Timers.**
`GET /api/shortcuts/reset-timers?limit=5&format=text` returns the timers from
`/resets.html` behind the same token, soonest first:

```
3 active timers
• Claude Usage Reset — 2h 14m
• Codex Usage Reset — 1 Day & 3h
• Haircut — 5 Days
```

`state=` picks which timers (`active`, the default, then `paused`, `expired`,
`completed`, `all`), `limit=` how many. Drop `format=text` for JSON: each item
carries `id`, `title`, `reset_at`, `remaining_ms`, `remaining`, `repeat_days`
and `status`. The Pushcut webhook URL is never among them.

Set the URL up in Shortcuts as **Get Contents of URL** → Method `GET`, one
header `X-Shortcuts-Token` = your token → **Show Result**. The exact URL is on
**Settings → Phone Inbox** as `reset_timers_url`.

**Shortcut: the TraderClaw roll-up.**
`GET /api/shortcuts/traderclaw-journal?limit=5&format=text` returns the journal's
latest entries behind the same token, newest first:

```
12 entries · 4 validated · 2 rejected
• ETHUSDT SHORT — win · 1.8R · validated
• BTCUSDT LONG — loss · -1.0R · rejected
```

Drop `format=text` for JSON: each entry carries `record_id`, `record_type`,
`timestamp_utc`, `asset`, `direction`, `timeframe`, `strategy`, `result_status`,
`r_multiple` and `gate_status`, alongside the journal's `counts` and `synced_at`.

**This is the summary, not the journal.** `/api/traderclaw-journal` stays
session-authenticated, because an entry's substance is its thesis, its
invalidation and the lesson drawn from it — the things you open the journal page
to read. None of those is in this projection. What it carries is what a roll-up
says out loud: which asset, which way, how it went, and whether the promotion
gate let the strategy through. The same split the reset timers make, and for the
same reason: a machine-readable route hands back a view built for the answer,
never the stored record.

There is also a no-Shortcut version: bookmark
`/mission-board.html?reminder=due` on the phone's Home Screen and the Dropbox
opens filtered to what has come due. The same filter is a dropdown on the
Dropbox page ("Due Now" / "Has Reminder"), and "Reminder Time" is a sort
option.

### In the browser

**Fix Queue** — the **Fix Queue** item under Planning Tools in the side menu, or
`/mission-board.html?view=ios` — is its own screen, meant for the phone: two
fields (what to be reminded about, and when) and nothing else. No notes, no
filters, no list; the panel stays open after saving and says when the reminder
is due, because there is no list to watch it land in. It saves an ordinary drop
under the **Reminder** subject, so the phone inbox and the Due Now filter pick
it up. The same panel is available on the Dropbox itself from the toolbar
button of that name.

Opening a note on the Dropbox gives you the note: title, when it was written,
and the text. **Edit** reveals the status control; archive, done and delete sit
at the bottom.

Both capture panels open from their toolbar button. On screens narrower than
768px the new-task form starts closed too, so the Dropbox opens on the list
rather than on a full screen of empty fields; **New Task** toggles it.

For a Shortcut that lets you tick items off, drop `format=text` and work with
the JSON instead: **Get Dictionary Value** `items` → **Repeat with Each** →
show `title` → and on confirmation call
`POST /api/shortcuts/drops/<id>/done` or
`POST /api/shortcuts/drops/<id>/snooze?for=1h`. Every item also carries a
`url` that opens that drop in the web Dropbox.

## YouTube packaging (YouTube Claw)

Turns a raw idea — or a Studio Director handoff packet — into a complete YouTube package:
title options, recommended title, thumbnail concepts, description, pinned comment, Shorts
cutdowns, longform chapters, and the review checklist. Deterministic and offline: no API
keys, no network calls, no publishing.

This is YouTube Claw's workflow, and YouTube Claw is an agent in this office, so the
offline packaging scripts live here. Local agent configuration stays on the OpenClaw host
and is not copied into the deploy artifact.
The separate **youtube-claw** repo is the Next.js Shorts workflow studio — a different
codebase, and not where packaging runs.

```bash
npm run package:youtube -- \
  --idea "A 9-minute video about building OpenClaw specialist agents that turn vague ideas into finished workflows" \
  --format both \
  --audience "solo founders and automation builders" \
  --tone "practical, slightly cinematic, no hype"
```

| Flag | Meaning |
| --- | --- |
| `--idea` | Raw idea or video premise (required, unless supplied via `--input`/`--handoff`). |
| `--format` | `short`, `longform`, or `both` (required). |
| `--audience` | Who the video is for (required). |
| `--tone` | Defaults to `practical, direct, no hype`. |
| `--duration` | Longform target runtime in minutes; drives the chapter grid. |
| `--notes` / `--notes-file` | Source notes or transcript. |
| `--keywords` | Comma-separated search terms. |
| `--input` / `--handoff` / `--stdin` | Request JSON or a Studio Director handoff packet. |
| `--out` / `--out-json` / `--json` | Write markdown / write JSON / print JSON. |
| `--now` / `--check` / `--quiet` | Pin the timestamp / compare against fixtures / silence stdout. |

Full list: `npm run package:youtube -- --help`.

The standard lives in [`YOUTUBE_PACKAGING.md`](./YOUTUBE_PACKAGING.md) — the command reads
the review checklist out of that file at runtime and stamps each package with the playbook's
content hash, so a package can never claim a standard it wasn't built against. If the
playbook is missing, packaging fails instead of emitting an unreviewed package.

The command is plain ESM with no dependencies, so it runs with bare `node` and is
independent of the office server.

Smoke test (one command, no tokens spent):

```bash
npm run package:youtube:smoke
```

The same check runs inside `npm test`. See [`SMOKE_TEST.md`](./SMOKE_TEST.md) for the
fixtures, the Studio Director handoff flow, and current validation status.

## Deployment

Railway runs `node agent-office-deploy/dist/server.js` (see `railway.json`). The server serves the static pages and assets in `dist/` and exposes the `/api/*` endpoints above. Push to `master` to deploy.

Dropbox-related variables:

- `DROPS_PASSPHRASE` / `DROPS_PASSPHRASE_HASH` — gates the web Dropbox and the
  calendar; **required on any deployed host** (see below)
- `SESSION_SECRET` — at least 32 random characters used to sign process-independent
  Office sessions; **required on any deployed host**
- `SHORTCUTS_TOKEN` — enables the phone inbox; 16 characters minimum, and the
  server logs `Phone inbox: on` at startup once it is set
- `AUDITS_SUMMARY_TOKEN` — enables the read-only audit summary Main Hub's
  System Logs reads (`/api/integrations/audits/summary`); 32 characters
  minimum, the same value as Main Hub's `AGENT_OFFICE_AUDITS_TOKEN`
- `APP_TIMEZONE` — the timezone reminder phrases like "tomorrow 9am" are read
  in (defaults to `America/Vancouver`)
- `VISITS_ALLOWED_HOSTS` — comma-separated hostnames allowed to submit public
  visitor beacons; required for external tracked sites on a deployed instance
- `VISITS_MAX_STORED_ROWS` / `VISITS_TRACK_LIMIT` — hard visitor-storage ceiling
  and per-address five-minute intake ceiling (defaults: `100000` / `300`)
- `ANTHROPIC_API_KEY` — lets Planning Mode read a photographed work schedule
  into shifts (`work-schedule-reader.js`, the only part of this app that calls a
  model). Optional: without it the reader is off, the page says so, and the
  schedule is typed in instead. See [the work schedule](#the-work-schedule).
- `RESET_TIMER_INTERVAL_MS` — how often the server checks whether a Countdown
  Timer has landed and needs its Pushcut webhook sent (defaults to `45000`;
  `0` turns server-side delivery off). Nothing else is needed to switch this
  on: the webhook URLs already live on the timers.
- `MARKET_DASHBOARD_URL` / `MARKET_DASHBOARD_ADMIN_API_KEY` — the Market
  Dashboard the ShareBot67 newsroom panel reads, and the key it reads with. Both
  stay on the server; neither reaches the browser. HTTPS is required on a
  deployed host. See [ShareBot67 newsroom health](#sharebot67-newsroom-health).
- `MARKET_DASHBOARD_TIMEOUT_MS` — optional timeout for that read (default
  `6000`, clamped to 1–20s).
- `WORKOUT_TRACKER_BASE_URL` — the Wellness Tracker whose weekly rota the
  Calendar's **Workouts & meals** layer draws. An address and nothing else: the
  rota is published read-only. See [Workouts and meals on the Calendar](#countdowns).
- `DIET_PLAN_BASE_URL` / `DIET_PLAN_SYNC_CODE` — Nutri-Mind and the sync code
  its Daily Meal Planner is connected with, for the same layer's meals. **Treat
  the code as a password** — it reads the whole meal plan. It stays on the
  server; one day's planned meals at a time is all that reaches the browser.
  The same values the Main Hub uses for its Today's Meals card.
- `CALENDAR_WELLNESS_TIMES` — optional nominal times for those markers and
  the Google events written from them, as
  `workout=17:30,morning=08:00,afternoon=12:30,night=18:30` (any subset).
- `CALENDAR_WELLNESS_SYNC_INTERVAL_MS` — how often workouts and meals are
  written into Google Calendar (default `900000`, 15 minutes; minimum one
  minute; `0` turns the automatic pass off and leaves **Sync to Google now**).
- `CLIENT_IP_HEADER` — which forwarding header names the client for the
  login, phone-inbox and visitor throttles (see below). Leave it unset on
  Railway.
- `SHUTDOWN_TIMEOUT_MS` — how long a `SIGTERM` waits for in-flight requests and
  a running timer cycle before exiting anyway (default `8000`). Keep it below
  the deployment's draining time (15s, see below).
- `POSTGRES_CONNECT_TIMEOUT_MS` — how long a request waits for a database
  connection before failing (default `10000`).
- `POSTGRES_QUERY_TIMEOUT_MS` — how long one query may take before the request
  fails with a `503` and the connection is replaced (default `20000`).
- `POSTGRES_STARTUP_WAIT_MS` — how long a deployment keeps trying a database it
  cannot reach at startup before it exits (default `60000`, `0` to exit at once).
  Keep it below the health check timeout.
- `GOOGLE_REQUEST_TIMEOUT_MS` — how long one request to Google may take (default
  `15000`). Reads are retried twice; writes never are.
- `RESET_TIMER_ALLOW_LOOPBACK_WEBHOOKS` — **local testing only.** Set to
  `yes-allow-loopback-webhooks-for-local-tests` it lets the timer processor
  deliver to `127.0.0.1` / `localhost` as well as Pushcut, which is how the test
  suite drives its own stand-in server. Any other value does nothing, and a
  deployed host (`NODE_ENV=production` or any `RAILWAY_*` marker) refuses it and
  says so at startup.

**The passphrase is not optional in a deployment.** Every route holding personal
data — the whole calendar and the config-file reader included — goes through one
default-deny guard. With no passphrase configured it answers `503`, rather than
serving the data, on any host that looks deployed: `NODE_ENV=production`, or any
`RAILWAY_*` marker. Only an undeployed developer machine may run without one,
and it says so at startup (`Agent Office auth: off`). A deployed host with the
passphrase missing logs `Agent Office auth: NOT CONFIGURED` — look for that line
first if the app comes up answering `503` to everything.

**Off means off, on a dev box.** The other half of that policy is that an
undeployed machine with no passphrase is genuinely ungated: no `503`, no lock,
no login panel. Two places used to disagree with it — the Dropbox guard
answered `503` on a dev machine as well as a deployed one, and the page locked
itself behind a login whose password did not exist and whose submit answered
`503` — so a dev box was sealed behind a door with no key while the calendar
beside it worked. `/api/session` now answers `gated`, which is what the page
paints from: false only where there is no passphrase *and* the host does not
look deployed.

**Guessing the passphrase is rate-limited.** Five wrong attempts from one
address buy a five-minute timeout, during which even the correct passphrase is
refused. A successful login clears the count. This is the same treatment the
phone inbox gives a bad token.

**Whose address it is.** The address a throttle counts against is never simply
whatever a request's headers claim. On Railway it is `X-Real-IP`, which the edge
documents as the client's address; `X-Forwarded-For` is ignored there, because
its first entry is the one a caller writes for themselves. Anywhere else no
header is trusted and the socket's peer is used. `CLIENT_IP_HEADER` overrides
that behind some other proxy: `x-real-ip`, `x-forwarded-for` (its *last*
entry — the one the proxy itself appended) or `none`. A missing or malformed
value falls back to the socket address.

**Revoking a session.** Sessions are signed tokens with a 12-hour lifetime and
no server-side record, so logging out clears the browser's cookies but cannot
recall a token that was copied out of one. To end every session at once —
a lost phone, a token pasted somewhere it should not have been — rotate
`SESSION_SECRET` and redeploy: every token signed with the old value stops
working. Changing the passphrase does the same.

**Two cookies, one session.** `agent_office_session` carries a signed,
time-limited token and is `HttpOnly`, so no script can read it — which left a
page with no way to know
whether it was logged in except to ask. It asked on every load, and while it
waited it locked itself and raised the login panel, so opening any page while
already logged in flashed the login screen for the length of a round trip.
`agent_office_signed_in` is set beside it to close that gap: same path, same
lifetime, no `HttpOnly`, and a value of `1` that says only *a session exists*.
The page reads it to paint the gate on the first try. It authorises nothing —
every route still checks the real session — and it is cleared on logout and on
any `401`. Because the token is signed with deployment-stable key material, it
survives restarts and works across multiple server processes. Both cookies use
`Secure` whenever any supported Railway deployment marker is present, not only
when `NODE_ENV=production`.

It carries one more value, `open`, set only on an ungated host: it says *there
is no gate here*, so a dev box does not flash a login panel while it waits to
be told there is nothing to log into. A configured instance never sets it, and
takes it back on the next check if a browser turns up holding one.

### Health checks and shutdown

`GET /healthz` is public and answers only whether this instance can serve:
`200 {"ok":true,"database":"ok"}`, or `503` while it is starting, while it is
shutting down, or when its storage does not answer within two seconds
(`{"ok":false,"database":"unavailable"}`). On PostgreSQL that is one `SELECT 1`;
on file storage there is nothing to check. Point Railway's deploy-time health
check at it (Service → Settings → Healthcheck Path, `/healthz`) so a deployment
that cannot reach its database never takes traffic, and set the draining time
to 15 seconds. `railway.json` carries both, but Railway stopped reading Config
as Code files on 2026-12-01, so set them in the dashboard (or in
`.railway/railway.ts`) as well. Railway does not keep calling the health check
after a deploy is live.

On `SIGTERM` (Railway retiring a deployment) or `SIGINT` the server stops
listening, stops the visitor-prune, Countdown Timer and wellness-sync timers,
answers any request that still arrives on an open connection with `503`, lets
requests already running finish, waits for a timer cycle in progress, closes
the PostgreSQL pool, and exits `0` — or `1` if that took longer than
`SHUTDOWN_TIMEOUT_MS`. A Countdown Timer is recorded as sent only once Pushcut
has answered, and a workflow-verification receipt is claimed under a lease, so
work cut short is picked up again by the next process rather than marked done.

An idle database connection that drops — a Postgres restart is enough — used to
raise an unhandled `error` event on the pool and take the process down with it.
It is now logged once as `PostgreSQL: unavailable — …` (message and error code
only; the connection string and password are redacted), the pool replaces the
connection, and the next successful check logs `PostgreSQL: connection
recovered.` A request that needs the database meanwhile gets a `503`. In
production a database that is unreachable at startup is retried for
`POSTGRES_STARTUP_WAIT_MS`, and then stops the process: it never falls back to
file storage.

### Run exactly one instance

Agent Office is a single-process app. Keep the Railway service at **one
replica**, and leave deployment overlap at its default of zero. Sessions are
signed cookies and survive a second process, but these do not:

- **Countdown Timers.** The processor's "already running" guard is in memory,
  and Pushcut is called before the fired state is written to Postgres. Two
  processes can both see a due timer and both send the notification.
- **Calendar event metadata.** It is cached in memory after the first read and
  written back as one JSON object, so a second process can overwrite edits the
  first one made.
- **Rate limits** (login attempts, visitor tracking) are counted per process, so
  each replica would allow its own full budget.

Running more than one replica would mean claiming each `(timer, resetAt)` pair
atomically in Postgres before sending, storing event metadata as one row per
event, and moving the rate-limit counters into the database.

### Database TLS

The connection's TLS policy is decided per host and announced at startup as
`Dropbox storage TLS: …`:

- `*.railway.internal` — encrypted but not verified. The connection never leaves
  Railway's private network and the certificate is self-signed by design, so
  there is no public CA that could vouch for it.
- anything else — **verified**. A database reachable from the open internet has
  to prove who it is; encryption alone stops a listener but not an impostor.
- `localhost` / `127.0.0.1` — no TLS, as before.

Two escape hatches for a public host that cannot be verified as-is:

- `PGSSLROOTCERT` — path to the CA certificate to verify against. Prefer this.
- `PGSSL_ALLOW_SELF_SIGNED=true` — skip verification. The startup line then says
  `UNVERIFIED`, on purpose.

### Google Calendar OAuth

Enable the Google Calendar API and create a Google OAuth web client. Configure these Railway variables:

- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `PUBLIC_APP_URL` — the deployed app origin, without a trailing slash
- `GOOGLE_REDIRECT_URI` — optional; defaults to `${PUBLIC_APP_URL}/api/calendar/oauth/callback`
- `CALENDAR_TOKEN_ENCRYPTION_KEY` — optional dedicated encryption secret; otherwise the Google client secret derives the encryption key
- `GOOGLE_REFRESH_TOKEN` — optional. Used when no account has been connected from the calendar, or when Google no longer accepts the connected one

Add the callback URL as an exact authorized redirect URI in the Google OAuth client. Calendar v2 then provides the user-facing **Connect Google Calendar** action. Refresh tokens are encrypted before being stored in PostgreSQL; local development falls back to the ignored `dist/.app-settings.json` file.
