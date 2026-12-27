'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const dist = path.join(__dirname,'../agent-office-deploy/dist');
const context = {window:{}};
vm.runInNewContext(fs.readFileSync(path.join(dist,'top-picks-catalog.js'),'utf8'),context);
const {lists,templates} = context.window.officePicks;

test('catalogue entries have unique bookmark identities and HTTPS links or copyable templates',()=>{
  const seen = new Set();
  for (const [id,list] of Object.entries(lists)) {
    const rows=list[5];
    assert.equal(rows.length,['windows','ios'].includes(id)?20:10);
    for (const [name,tag,info,url] of rows) {
      assert.ok(name && tag && info);
      assert.ok(!seen.has(url||name));
      seen.add(url||name);
      if (url) assert.equal(new URL(url).protocol,'https:');
      else assert.ok(templates.get(name).text.includes(info));
    }
  }
  assert.equal(seen.size,120);
  assert.equal(templates.size,40);
});

test('OpenClaw templates have five cron fields and an explicit timezone',()=>{
  for (const [name,schedule] of lists['openclaw-cron'][5]) {
    assert.equal(schedule.split(' ').length,5);
    assert.match(templates.get(name).text,/America\/Vancouver/);
  }
});
