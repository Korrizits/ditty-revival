import { test } from 'node:test';
import assert from 'node:assert/strict';
import { webUpdates } from '../src/web-updates.js';

function release(version = '0.10.0', overrides = {}) {
  return Response.json({
    tag_name:'v'+version, draft:false, prerelease:false,
    assets:[{name:'Ditty-Revival-'+version+'-Web.zip',state:'uploaded',size:123}],
    ...overrides,
  });
}

test('checks only the fixed public release and shares one daily request across tabs', async () => {
  let calls = 0, now = 0;
  const check = webUpdates('0.9.9', async (url,options) => {
    calls++;
    assert.equal(url,'https://api.github.com/repos/Korrizits/ditty-revival/releases/latest');
    assert.equal(options.redirect,'error');
    assert.equal(options.headers,undefined);
    return release();
  },()=>now);
  assert.deepEqual(await Promise.all([check(),check()]),['0.10.0','0.10.0']);
  now += 86400000-1;
  assert.equal(await check(),'0.10.0');
  assert.equal(calls,1);
  now++;
  await check();
  assert.equal(calls,2);
});

test('rejects older, equal, malformed, draft and incomplete web releases',async () => {
  for (const response of [
    release('0.9.99'),release('0.10.0'),release('0.11.0-beta'),release('1.0.0/other'),
    release('1.0.0',{draft:true}),release('1.0.0',{prerelease:true}),release('1.0.0',{assets:[]}),
    release('1.0.0',{assets:[{name:'Ditty-Revival-1.0.0-Web.zip',state:'starter',size:0}]}),
    new Response('offline',{status:503}), new Response('invalid'),
  ]) {
    assert.equal(await webUpdates('0.10.0',async ()=>response)(),null);
  }
});

test('stays usable offline and retries after a shorter cooldown',async () => {
  let calls = 0, now = 0;
  const check = webUpdates('0.4.0',async ()=>{
    if (++calls===1) throw Error('offline');
    return release();
  },()=>now);
  assert.equal(await check(),null);
  assert.equal(await check(),null);
  assert.equal(calls,1);
  now += 3600000;
  assert.equal(await check(),'0.10.0');
});
