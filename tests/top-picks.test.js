'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {createRankings} = require('../agent-office-deploy/dist/top-picks-feed.js');

test('rankings share a fetch and ignore invalid lists and names',async()=>{
  let requests=0;
  const read=createRankings(async url=>{
    requests++;
    assert.match(url,/github.com\/search\/repositories/);
    return {ok:true,json:async()=>({items:[
      {full_name:'../../bad',stargazers_count:10},
      {full_name:'owner/repo',stargazers_count:5}
    ]})};
  });
  assert.equal(await read('__proto__'),null);
  const [a,b]=await Promise.all([read('github'),read('github')]);
  assert.equal(a,b);
  assert.equal(a.items.length,1);
  assert.equal(a.items[0].url,'https://github.com/owner/repo');
  assert.equal(await read('github'),a);
  assert.equal(requests,1);
});

test('model downloads, space likes and upstream errors are independent',async()=>{
  const read=createRankings(async url=>({ok:!url.includes('github.com'),json:async()=>[{id:'owner/name',likes:12,downloads:44}]}));
  assert.equal((await read('models')).items[0].score,44);
  const space=(await read('spaces')).items[0];
  assert.equal(space.score,12);
  assert.equal(space.url,'https://huggingface.co/spaces/owner/name');
  assert.deepEqual((await read('github')).items,[]);
});
