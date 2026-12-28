import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCanvas } from '@napi-rs/canvas';
import '../src/video/render.js';
import { buildScene, drawFrame } from '../src/video/scene.js';
import { layoutTitle, measure, wrapRun } from '../src/video/title.js';

function make(text, mood='happy', id='57b9de18') {
  const words = text.split(' ').map((word,i)=>({word,startTime:i,endTime:i+1}));
  return buildScene({text, words, mood, id, spb:.5});
}

test('explicit emphasis survives the end card, while whole messages in caps retain varied effects', () => {
  const scene = make('I actually HATE video games. Like. Comment. Subscribe.');
  assert.equal(scene.emphasis,2);
  assert.equal(scene.cards.filter(c=>c.move==='loud').length,1);
  const ctx=createCanvas(480,480).getContext('2d');
  const layout = layoutTitle(ctx,scene);
  assert.equal(layout.find(run=>run.text==='HATE').font,scene.accent);
  assert.equal(layout.at(-1).text,'SUBSCRIBE.');
  assert.ok(make('HAPPY HOLIDAYS TO ALL MY FRIENDS').cards.every(card=>card.move!=='loud'));
  assert.deepEqual(wrapRun('👩‍🚀'.repeat(4),2),['👩‍🚀👩‍🚀','👩‍🚀👩‍🚀']);
});

test('short, long, accented and unspaced messages keep all ink above the watermark', () => {
  const ctx=createCanvas(480,480).getContext('2d');
  ctx.textAlign='center';
  const texts = [
    'MALAVIDA!!!', '#kitten videos are trending!', 'HOW can I do that? No way!',
    'The smaller the beat the bigger the heart. '.repeat(3).trim(),
    'M'.repeat(140), 'I '.repeat(70).trim(), 'Qué bonito CORAZÓN, hoy cantamos juntos',
    'my favorite word is antidisestablishmentarianism', 'Coffee ☕ and 🍕 for 🎂',
    '🤷‍♂️'.repeat(28), '💜'.repeat(70), ('wow! '.repeat(25)+'🫶').trim(),
  ];
  for(const mood of ['happy','christmas','halloween','sad','stpatricksday']) {
    for (const [i,text] of texts.entries()) {
      const scene=make(text,mood,(i*71892431).toString(16));
      const runs=layoutTitle(ctx,scene);
      const compact = s => s.replace(/\s/g,'').toUpperCase();
      assert.equal(compact(runs.map(run=>run.text).join('')),compact(text));
      for (const {font,size,x,y,text:word} of runs) {
        const m=measure(ctx,word,font,size);
        assert.ok(x-m.width/2>=30 && x+m.width/2<=450,mood+' left/right '+text);
        assert.ok(y-m.height/2>=22 && y+m.height/2<=438,mood+' top/bottom '+text);
      }
      drawFrame(ctx,scene,scene.ending+.45);
    }
  }
});

test('all transitions can be sought out of order without retaining pixels', () => {
  const ctx = createCanvas(96,96).getContext('2d');
  ctx.scale(.2,.2);
  const moves = new Set(), shapes = new Set();
  for(let i=1;i<=25;i++) {
    const scene = make('We have that SWEET sweet music if you let us play a little longer','happy',(27364347*i).toString(16));
    for (const card of scene.cards) {
      moves.add(card.move);
      if(card.shape) shapes.add(card.shape);
      drawFrame(ctx,scene,card.start+.034);
      drawFrame(ctx,scene,card.start+.57);
    }
  }
  assert.ok(moves.size>=18);
  assert.ok(shapes.size>=12);
});
