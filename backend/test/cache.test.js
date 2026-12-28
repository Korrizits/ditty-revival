import { test } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';
import { RenderCache, monitorRender } from '../src/render.js';

const plan = id => ({id,song:{_id:'test-'+id}});

test('idle model cleanup never interrupts a take or discards a finished recording',async t=>{
  const cache = new RenderCache(3,15);
  t.after(()=>cache.close());
  let loads = 0, releases = 0;
  cache.synthesize = async input=>{
    if (!cache.worker) {
      loads++;
      cache.worker = {terminate(){ releases++; }};
    }
    if (input.id==='long') await delay(40);
    return Buffer.from(input.id);
  };
  const clip = await cache.get(plan('first'));
  await cache.get(plan('long'));
  assert.equal(loads,1);
  assert.equal(releases,0);
  await delay(40);
  assert.equal(releases,1);
  assert.equal(cache.worker,null);
  assert.equal(await cache.get(plan('first')),clip);
  assert.equal(loads,1);
  assert.equal(String(await cache.get(plan('next'))),'next');
  assert.equal(loads,2);
});

test('a new request can stop a superseded take between neural stages', async()=>{
  const cache = new RenderCache();
  let release;
  const events = [];
  cache.synthesize = async (input,state)=>{
    const step = monitorRender(state);
    step('timing');
    if (input.id==='slow') await new Promise(resolve=>{release=resolve;});
    step('singing');
    events.push(input.id);
    return Buffer.from(input.id);
  };
  const controller = new AbortController();
  const old = cache.get(plan('slow'),controller.signal);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(cache.phase('slow'),'timing');
  controller.abort();
  await assert.rejects(old,{name:'AbortError'});
  const next = cache.get(plan('new'));
  assert.equal(cache.phase('new'),'queued');
  assert.equal(cache.phase('slow'),null);
  release();
  assert.equal(String(await next),'new');
  assert.deepEqual(events,['new']);
  assert.equal(cache.phase('new'),'ready');
  cache.close();
});

test('leaving a preview does not cancel an export of the same performance',async()=>{
  const cache = new RenderCache();
  let release;
  cache.synthesize = async(input,state)=>{
    const step = monitorRender(state);
    step('vocal');
    if (input.id==='keep') await new Promise(resolve=>{release=resolve;});
    step('mix');
    return Buffer.from(input.id);
  };
  const controller = new AbortController();
  const preview = cache.get(plan('keep'),controller.signal);
  const exporting = cache.get(plan('keep'));
  await new Promise(resolve=>setImmediate(resolve));
  controller.abort();
  await assert.rejects(preview,{name:'AbortError'});
  const next = cache.get(plan('next'));
  assert.equal(cache.phase('keep'),'vocal');
  release();
  assert.equal(String(await exporting),'keep');
  assert.equal(String(await next),'next');
  cache.close();
});

test('skip queued previews after leaving a song, but keep shared exports', async () => {
  const cache = new RenderCache();
  let release;
  const calls=[];
  cache.synthesize = async input => {
    calls.push(input.id);
    if (input.id==='busy') await new Promise(resolve=>{release=resolve;});
    return Buffer.from(input.id);
  };
  const active=cache.get(plan('busy'));
  const signal = new AbortController();
  const discarded = cache.get(plan('old'),signal.signal);
  const preview = cache.get(plan('wanted'),signal.signal);
  const exportJob = cache.get(plan('wanted'));
  const cancelled = Promise.all([discarded,preview].map(job=>assert.rejects(job,{name:'AbortError'})));
  signal.abort();
  await cancelled;
  assert.deepEqual([...cache.pending.keys()],['busy','wanted']);
  release();
  assert.equal(String(await active),'busy');
  assert.equal(String(await exportJob),'wanted');
  assert.deepEqual(calls,['busy','wanted']);
  assert.equal(cache.byId('old'),undefined);
  assert.equal(String(cache.byId('wanted')),'wanted');
  cache.close();
});

test('reselecting a cover after cancellation, deleting a song and replaying cached audio',async () => {
  const cache = new RenderCache(2);
  let release;
  const calls=[];
  cache.synthesize = async input=>{
    calls.push(input.id);
    if (input.id==='A') await new Promise(resolve=>{release=resolve;});
    return Buffer.from(input.id);
  };
  const start=cache.get(plan('A'));
  const cancel = new AbortController();
  const second=cache.get(plan('B'),cancel.signal);
  cancel.abort();
  await assert.rejects(second,{name:'AbortError'});
  const again=cache.get(plan('B'));
  cache.forgetSong('test-A');
  release();
  await start;
  assert.equal(cache.byId('A'),undefined);
  assert.equal(String(await again),'B');
  await cache.get(plan('C'));
  await cache.get(plan('B'));
  await cache.get(plan('D'));
  assert.deepEqual(calls,['A','B','C','D']);
  assert.equal(cache.byId('C'),undefined);
  cache.close();
  await assert.rejects(cache.get(plan('B')),/closed/);
});
