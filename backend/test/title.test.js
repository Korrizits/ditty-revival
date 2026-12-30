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

test('each performance keeps its typeface and the message fades over the last word',()=>{
  const words = 'The cat is singing and the dog is on the telephone'.split(' ');
  const timing = {id:'441fe0ca',text:words.join(' '),spb:.5,duration:14.5,
    words:words.map((word,i)=>({word,startTime:i,endTime:i+.9}))};
  const scene = buildScene(timing,true);
  for (const card of scene.cards) {
    assert.ok(card.font===scene.body || card.font===scene.accent);
    assert.equal(card.shape,null);
  }
  assert.equal(scene.cards.at(-1).end,scene.ending);
  assert.ok(scene.ending>timing.words.at(-1).endTime+.5);
  assert.ok(timing.duration-scene.ending>2);
  const ctx = createCanvas(480,480).getContext('2d');
  const frame = time=>{
    drawFrame(ctx,scene,time);
    return ctx.getImageData(0,0,480,480).data;
  };
  const before=frame(scene.ending), after=frame(scene.ending+.2), during=frame(scene.ending+.08);
  assert.notDeepEqual(before,during);
  assert.notDeepEqual(during,after);
  assert.deepEqual(after,frame(timing.duration));
  assert.deepEqual(before,frame(scene.ending));
});

test('vary the size of a full line instead of isolating the final word',()=>{
  const scene = make('Please bring the cookies I left at home');
  const ctx = createCanvas(480,480).getContext('2d');
  const runs = layoutTitle(ctx,scene);
  const sizes = new Set(runs.map(r=>r.size));
  assert.ok(sizes.size>1);
  assert.ok(runs.at(-1).size < 2*runs[0].size);
  assert.ok(runs.some(run=>run.y===runs.at(-1).y && run!==runs.at(-1)));
});

test('plain footage cuts immediately to each full-size word, including short beats',()=>{
  const text='I see the lights turn GREEN';
  const timing={text,id:'1982a81b',spb:.5,watermark:'',
    words:text.split(' ').map((word,i)=>({word,startTime:i/5,endTime:(i+1)/5}))};
  const scene=buildScene(timing,true);
  const ctx=createCanvas(480,480).getContext('2d');
  const frame=time=>{
    drawFrame(ctx,scene,time);
    return Buffer.from(ctx.getImageData(0,0,480,480).data.buffer);
  };
  let previous=frame(-1);
  for (const card of scene.cards.slice(0,-1)) {
    const first=frame(card.start);
    assert.ok(!first.equals(previous));
    assert.ok(first.equals(frame(card.end-1/30)),card.label);
    previous=first;
  }
  assert.equal(scene.cards.at(-1).move,'loud');
  assert.ok(buildScene({...timing,id:'441fe0ca'},true).cards.slice(0,-1).some(c=>c.move!=='cut'));
});

test('footage grid keeps nine words in place as the colors change on the lyric clock',()=>{
  const ctx=createCanvas(480,480).getContext('2d');
  const scene=buildScene({id:'1982a81b',text:'SO MY',spb:.5,watermark:'',
    words:[{word:'SO',startTime:0,endTime:2/3},{word:'MY',startTime:2/3,endTime:1}]},true);
  Object.assign(scene.cards[0],{move:'grid',font:'montserrat'});
  const paint = frame=>{
    drawFrame(ctx,scene,frame/30);
    const pixels=ctx.getImageData(0,0,480,480).data;
    const cells=Array.from({length:9},()=>({x0:160,y0:160,x1:0,y1:0,green:0}));
    for (let y=0;y<480;y++) for (let x=0;x<480;x++) {
      const i=4*(y*480+x);
      if (pixels[i+3]<250) continue;
      const cell=cells[Math.floor(y/160)*3+Math.floor(x/160)];
      cell.x0=Math.min(cell.x0,x%160);
      cell.x1=Math.max(cell.x1,x%160);
      cell.y0=Math.min(cell.y0,y%160);
      cell.y1=Math.max(cell.y1,y%160);
      cell.green=Math.max(cell.green,pixels[i+1]);
    }
    for (const {x0,x1,y0,y1} of cells) {
      assert.ok(Math.abs(x0+x1-160)<8 && Math.abs(y0+y1-160)<8);
      assert.ok(x1-x0>=117 && x1-x0<=132 && y1-y0>=59 && y1-y0<=71);
    }
    return cells.map(c=>c.green<20 ? '.' : c.green<80 ? 'R' : c.green<115 ? 'O' : 'G').join('');
  };
  for (const frame of [0,1,2,10,11,19,2,0]) {
    // Dark ink, red-orange, orange and gold.
    assert.equal(paint(frame),frame<2 ? 'O...ROO..' : frame<11 ? '.O.OO..R.' : '.GRGORR.G');
  }
});

test('footage effects resolve to a readable word and can be sought in either direction',()=>{
  const ctx=createCanvas(480,480).getContext('2d');
  const scene=buildScene({id:'1982a81b',text:'HELLO',spb:.5,watermark:'',
    words:[{word:'HELLO',startTime:0,endTime:1}]},true);
  const card = scene.cards[0];
  card.font = 'archivo';
  const paint = (move,time)=>{
    card.move = move;
    drawFrame(ctx,scene,time);
    return ctx.getImageData(0,0,480,480).data;
  };
  const steady = paint('pop',.55);
  for (const move of ['poster','trail','expand']) {
    const entrance = paint(move,.07);
    assert.notDeepEqual(entrance,steady);
    assert.deepEqual(paint(move,.55),steady);
    assert.deepEqual(paint(move,.07),entrance);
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
