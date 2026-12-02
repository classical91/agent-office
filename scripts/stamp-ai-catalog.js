#!/usr/bin/env node
'use strict';

// Stamps the AI Models page with the time its model data last changed.
//
// The page (agent-office-deploy/dist/ai-landscape.js) shows "Models last
// changed <time>". That time is CATALOG_UPDATED, and it moves only when the
// `ais` catalog array in the source changes — not when the page is loaded or
// redeployed, and not when unrelated code in the file is edited. The script
// keeps a fingerprint of the catalog next to the timestamp; when the catalog
// no longer matches it, the timestamp is set to now and the fingerprint is
// refreshed. tests/ai-landscape.test.js fails when the two drift.
//
//   node scripts/stamp-ai-catalog.js          restamp if the models changed
//   node scripts/stamp-ai-catalog.js --check  exit 1 if a restamp is needed

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const FILE = path.join(__dirname, '..', 'agent-office-deploy', 'dist', 'ai-landscape.js');

// The text of the `ais = [ ... ];` array, which holds every model entry.
function catalogBlock(source) {
  const start = source.indexOf('const ais = [');
  const end = source.indexOf('\n  ];\n', start);
  if (start < 0 || end < 0) throw new Error('could not find the ais catalog array in ai-landscape.js');
  return source.slice(start, end);
}

function fingerprint(source) {
  // Line endings are normalised so a checkout with CRLF does not restamp.
  const block = catalogBlock(source).replace(/\r\n/g, '\n');
  return crypto.createHash('sha256').update(block).digest('hex').slice(0, 16);
}

function readStamp(source) {
  const updated = source.match(/const CATALOG_UPDATED = "([^"]+)";/);
  const hash = source.match(/const CATALOG_FINGERPRINT = "([^"]+)";/);
  if (!updated || !hash) throw new Error('CATALOG_UPDATED / CATALOG_FINGERPRINT not found in ai-landscape.js');
  return { updated: updated[1], hash: hash[1] };
}

function main() {
  const check = process.argv.includes('--check');
  const source = fs.readFileSync(FILE, 'utf8');
  const current = fingerprint(source);
  const stamp = readStamp(source);

  if (stamp.hash === current) {
    if (!check) console.log(`models unchanged; still stamped ${stamp.updated}`);
    return;
  }
  if (check) {
    console.error('AI Models catalog changed without a new timestamp. Run: npm run stamp:ai');
    process.exit(1);
  }

  const now = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const next = source
    .replace(/const CATALOG_UPDATED = "[^"]+";/, `const CATALOG_UPDATED = "${now}";`)
    .replace(/const CATALOG_FINGERPRINT = "[^"]+";/, `const CATALOG_FINGERPRINT = "${current}";`);
  fs.writeFileSync(FILE, next);
  console.log(`models changed; stamped ${now}`);
}

module.exports = { fingerprint, readStamp };

if (require.main === module) main();
