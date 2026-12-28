import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas, Path2D } from '@napi-rs/canvas';
import { readFile } from 'node:fs/promises';
import { createLoops, matchSubject, searchSubjects, subjects } from '../src/video/loops.js';
import { buildScene } from '../src/video/scene.js';
import { spokenInput } from '../src/text.js';

test('GIFs follow words in order and never match accidental substrings', () => {
  assert.equal(matchSubject('My cat just stole my PIZZA!'), 'cat');
  assert.equal(matchSubject('the #party came first then the puppy'), 'disco');
  assert.equal(matchSubject('🤩 🐕 and pizza'), 'dog');
  assert.equal(matchSubject('café y pastel'), 'coffee');
  assert.equal(matchSubject('has been a category of cheats'), undefined);
  assert.equal(matchSubject('beat'), 'vinyl');
  assert.equal(matchSubject('heartbreak'), 'toast');
  assert.deepEqual(searchSubjects('#Kitte'), ['cat']);
  assert.deepEqual(searchSubjects('🎮'), ['game']);
  assert.deepEqual(searchSubjects('Cat dog'), ['cat','dog']);
  assert.deepEqual(searchSubjects('café'), ['coffee']);
  assert.equal(searchSubjects('').length, Object.keys(subjects).length);
  const text = 'My cat just stole my PIZZA again';
  const words = text.split(' ').map((word,i)=>({word,startTime:i,endTime:i+1}));
  const scene = buildScene({loop:'auto',text,words,spb:.5});
  assert.deepEqual(scene.cards.map(card=>card.loop),['cat','cat','cat','cat','cat','pizza','pizza']);
});

test('emoji drive singing and GIFs in both languages', () => {
  for(const [emoji,id] of [['🐱','cat'],['🐶','dog'],['🎂','cake'],['🌈','rainbow'],['🔥','fire'],['🍔','burger'],
    ['👻','ghost'],['🎮','game'],['🚗','car'],['☕','coffee'],['🎤','vinyl'],['☃️','snow'],['😂','laughing']]) {
    for(const lang of ['en','es']) assert.equal(matchSubject(spokenInput(emoji,lang)),id,emoji+' '+lang);
  }
});

test('all selectable backgrounds have a GIF preview and repeat cleanly in sync',async () => {
  const canvas=createCanvas(96,96),ctx=canvas.getContext('2d');
  ctx.scale(.2,.2);
  const drawLoop = createLoops(ctx,Path2D);
  function pixels(id,phase) {
    ctx.clearRect(0,0,480,480);
    drawLoop(id,phase);
    return Buffer.from(canvas.data());
  }
  for (const name of Object.keys(subjects)) {
    const file=await readFile(new URL('../../web/gifs/'+name+'.gif', import.meta.url));
    assert.equal(file.toString('ascii',0,3),'GIF',name);
    const first=pixels(name,0);
    assert.ok(!first.equals(pixels(name,.125)),name+' should move');
    assert.ok(first.equals(pixels(name,1)),name+' should loop');
    assert.ok(first.every((v,i)=>i%4!==3 || v===255),name+' should cover the background');
  }
});
