'use strict';

// Which files under dist/ the static handler may hand to a browser.
//
// dist/ is both the web root and the server's own directory. The server's
// modules live here, and with no DATABASE_URL the file-storage fallback writes
// its data here too: drops.json, memories.json, .app-settings.json (which can
// hold encrypted Google Calendar secrets), visits.json and the rest. The static
// handler used to serve any file that existed, so all of that was downloadable
// without signing in. It now serves only what a page needs: markup,
// stylesheets, browser scripts, and images and fonts under assets/.

const path = require('path');

// Extensions served from anywhere under dist/.
const PAGE_EXTENSIONS = new Set(['.html', '.css', '.js']);

// Extensions served only from under assets/.
const ASSET_EXTENSIONS = new Set([
  '.png', '.jpg', '.jpeg', '.gif', '.svg', '.webp', '.ico',
  '.woff', '.woff2', '.ttf', '.otf',
]);

// Modules only the server loads. Browsers never fetch these, and some carry
// details of how the server checks tokens, stores data and calls out. A module
// the browser also loads (happy-hour.js, month-bill.js, timer-rotation.js,
// workflow-dashboard.js, ...) is shared and stays servable.
// tests/static-assets.test.js fails when server.js requires a module that is
// neither listed here nor loaded by a page, so a new one gets classified.
const SERVER_ONLY_MODULES = new Set([
  'server.js',
  'static-files.js',
  'audits-summary.js',
  'calendar-agent-meta.js',
  'calendar-countdowns.js',
  'calendar-google-sync.js',
  'calendar-scheduling.js',
  'calendar-study.js',
  'calendar-wellness-sync.js',
  'calendar-wellness.js',
  'countdowns.js',
  'execution-receipts.js',
  'intel-radar-watch.js',
  'mission-schedules.js',
  'news-batch-integration.js',
  'planning-week.js',
  'planning.js',
  'reminder-time.js',
  'repository-registry.js',
  'reset-timers.js',
  'sharebot-newsroom.js',
  'work-schedule-reader.js',
  'work-schedule.js',
  'workflow-reconciliation.js',
  'workflow-verification.js',
]);

// Directories whose contents are server-only, whatever the extension.
const SERVER_ONLY_DIRECTORIES = new Set([
  'verification-adapters',
  'node_modules',
  'config-files',
]);

// relativePath: a path under dist/, '/'-separated, no leading slash, already
// normalized (no '.' or '..' segments).
function isServableStaticPath(relativePath) {
  const segments = String(relativePath || '').split(/[\\/]+/).filter(Boolean);
  if (!segments.length) return false;

  // Dotfiles and dot-directories: .app-settings.json, .env, .git, .gitignore.
  if (segments.some(segment => segment.startsWith('.'))) return false;
  if (SERVER_ONLY_DIRECTORIES.has(segments[0].toLowerCase())) return false;

  const ext = path.extname(segments[segments.length - 1]).toLowerCase();
  if (segments.length === 1 && SERVER_ONLY_MODULES.has(segments[0].toLowerCase())) return false;
  if (PAGE_EXTENSIONS.has(ext)) return true;
  if (segments[0] === 'assets' && ASSET_EXTENSIONS.has(ext)) return true;
  return false;
}

module.exports = {
  isServableStaticPath,
  SERVER_ONLY_MODULES,
  SERVER_ONLY_DIRECTORIES,
};
