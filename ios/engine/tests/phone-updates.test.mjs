import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source = readFileSync(new URL('../../phone.js', import.meta.url),'utf8');
const tick = () => new Promise(resolve=>setImmediate(resolve));
const ipa = version => 'Ditty-Revival-'+version+'-iPhone-unsigned.ipa';
const latest = version => ({tag_name:'v'+version,draft:false,prerelease:false,
  assets:[{name:ipa(version),state:'uploaded',size:100}]});

function phone(release,storage = new Map(),version = '0.4.0') {
  const events = {}, calls = [], elements = [];
  const document = {
    addEventListener:(name,fn)=>{ events[name]=fn; },
    createElement:tag=>({tag, textContent:'', style:{}, append(){}, setAttribute(){}, removeAttribute(k){delete this[k];}}),
  };
  const window = {webkit:{messageHandlers:{ditty:{postMessage:async ({action})=>{
    calls.push(action);
    if (action==='version') return version;
    if (action!=='release' || !release) throw Error('offline');
    return release;
  }}}}};
  const localStorage = {getItem:k=>storage.get(k), setItem:(k,v)=>storage.set(k,String(v))};
  runInNewContext(source,{location:{protocol:'ditty:', hostname:'app', pathname:'/'},window,document,crypto,localStorage});
  window.dittyPhone.bindUpdates({append:(...nodes)=>elements.push(...nodes)});
  events.DOMContentLoaded();
  return {calls,events,find:tag=>elements.find(e=>e.tag===tag),elements};
}

test('on launch, offer only the fixed GitHub IPA and explain signing',async()=>{
  const storage = new Map();
  const app = phone(latest('0.10.0'),storage);
  await tick();
  assert.equal(app.find('a').href,'https://github.com/Korrizits/ditty-revival/releases/download/v0.10.0/'+ipa('0.10.0'));
  assert.match(app.find('p').textContent,/Sideloadly/);
  const again = phone(null,storage);
  await tick();
  assert.ok(!again.calls.includes('release'));
  assert.equal(again.find('a').href,app.find('a').href);
  const updated = phone(latest('0.10.0'),storage,'0.10.0');
  await tick();
  assert.ok(!updated.find('a').href);
});

test('same, older, malformed, missing, draft or prerelease assets provide no link', async()=>{
  for (const item of [latest('0.4.0'),latest('0.3.10'),latest('0.5.0-beta'),latest('0.5.0/abc'),
    {...latest('0.5.0'),draft:true},{...latest('0.5.0'),prerelease:true},{...latest('0.5.0'),assets:[]}]) {
    const app=phone(item);
    await tick();
    assert.ok(!app.find('a').href);
  }
});

test('offline checks fail quietly and allow an explicit retry',async()=>{
  const app=phone(null);
  await tick();
  assert.match(app.find('p').textContent,/Couldn/);
  const retry = app.elements.find(e=>e.textContent==='Check for updates');
  await retry.onclick();
  assert.equal(app.calls.filter(action=>action==='release').length,2);
});

test('opt-out survives relaunch and manual checks still work', async()=>{
  const storage = new Map();
  const app = phone(latest('0.8.0'),storage);
  await tick();
  app.find('button').onclick();
  const again = phone(latest('0.9.0'),storage);
  await tick();
  assert.deepEqual(again.calls,[]);
  await again.elements.find(e=>e.textContent==='Check for updates').onclick();
  assert.equal(again.calls.filter(a=>a==='release').length,1);
  assert.match(again.find('a').href,/v0\.9\.0/);
});

test('a day-old cache refreshes once across concurrent resume events',async()=>{
  const storage = new Map([['phone.release.0.4.0',(Date.now()-86400001)+':0.5.0']]);
  const app = phone(latest('0.6.0'),storage);
  app.events.visibilitychange();
  await tick();
  assert.match(app.find('a').href,/v0\.6\.0/);
  assert.equal(app.calls.filter(a=>a==='release').length,1);
});
