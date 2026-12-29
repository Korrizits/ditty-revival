import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { createApp } from '../src/server.js';
import { findFfmpeg } from '../src/ffmpeg.js';
import { videoTiming } from '../src/video/timing.js';
import { buildScene, drawFrame } from '../src/video/scene.js';
import { createCanvas } from '@napi-rs/canvas';
import { loadSongs } from '../src/songs.js';
import { planRender, toTiming } from '../src/timing.js';

const ffmpeg = findFfmpeg();
const songs = loadSongs(join(import.meta.dirname, '..', 'songs'));

test('all words follow the same deterministic clock in preview and export', () => {
  const plan = planRender(songs.get('textmeback'), 'Bee movie memes were never funny!', '');
  const timing = toTiming(plan);
  const scene = buildScene(timing);
  assert.deepEqual(scene, buildScene(timing));
  assert.deepEqual(scene.cards.map(c => c.label), timing.words.map(w => w.word.toUpperCase()));
  assert.equal(scene.message.at(-1), 'FUNNY!');
  assert.equal(scene.watermark, 'ditty.it');
  const ctx = createCanvas(480, 480).getContext('2d');
  const image = (scene, time) => {
    drawFrame(ctx,scene,time);
    return ctx.getImageData(0,0,480,480).data;
  };
  const frame = image(scene,scene.cards[0].start + .2);
  assert.notDeepEqual(frame,image(scene,scene.ending + 1));
  assert.deepEqual(frame,image(scene,scene.cards[0].start + .2));
  assert.equal(frame[3],255);
  assert.equal(image(buildScene(timing,true),0)[3],0);
});

test('the clip mark stays put through rests and preserves file credits',()=>{
  const plan = planRender(songs.get('textmeback'),'First a rest, then a song.','','natural',
    {bank:'classic',id:'pop',layer:'pop',shift:0});
  const timing = {...videoTiming(plan),watermark:'ditty.it'};
  assert.equal(timing.credit,'voice: Ditty Revival Classic');
  const ctx = createCanvas(480,480).getContext('2d');
  const scene = buildScene(timing,true);
  assert.equal(scene.credit,null);
  drawFrame(ctx,scene,0);
  const alpha = (x,y,w,h)=>ctx.getImageData(x,y,w,h).data.some((v,i)=>i%4===3 && v>128);
  assert.ok(alpha(372,430,99,36));
  assert.equal(alpha(0,430,370,50),false);
  assert.equal(alpha(472,0,8,480),false);
  assert.equal(alpha(0,467,480,13),false);
  const guest = buildScene({...timing,showCredit:true,credit:'Guest'},true);
  assert.equal(guest.credit,'Guest');
  drawFrame(ctx,buildScene({...timing,watermark:''},true),0);
  assert.equal(alpha(0,0,480,480),false);
});

test('ordinary words stay centered over footage and use the same width across typefaces',()=>{
  const ctx = createCanvas(480,480).getContext('2d');
  for (const [label,font] of [['I','bebas'],['MUSIC','montserrat'],['SEVEN','anton'],['SEPTEMBER','archivo']]) {
    const scene = buildScene({text:label,words:[{word:label,startTime:0,endTime:.6}],
      id:'ba1a7ce5',spb:.5,watermark:''},true);
    Object.assign(scene.cards[0],{move:'pop',font,shape:null});
    drawFrame(ctx,scene,.35);
    const pixels = ctx.getImageData(0,0,480,480).data;
    let left=480,right=0,top=480,bottom=0;
    for (let i=0;i<pixels.length;i+=4) {
      if (pixels[i]<200 || pixels[i+3]<180) continue;
      const x = (i/4)%480, y = Math.floor(i/(4*480));
      left=Math.min(left,x);
      right=Math.max(right,x);
      top=Math.min(top,y);
      bottom=Math.max(bottom,y);
    }
    assert.ok(Math.abs((left+right)/2-240)<5 && Math.abs((top+bottom)/2-240)<5,label);
    if (label==='I') assert.ok(bottom-top>153 && bottom-top<179,label);
    else assert.ok(right-left>232 && right-left<285,label);
  }
});

function probe(buf) {
  const ffprobe = ffmpeg.replace(/ffmpeg(\.exe)?$/i, (m, ext) => `ffprobe${ext ?? ''}`);
  const r = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration:format_tags=title,artist,comment', '-of', 'json', '-i', 'pipe:0'], { input: buf });
  return JSON.parse(r.stdout.toString());
}

let server;
let base;
before(async () => {
  server = createApp();
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}`;
});
after(() => server.close());

test('GET song/video.mp4 renders a 480x480 H.264/AAC clip of ~16 s', { skip: !ffmpeg && 'ffmpeg not installed' }, async () => {
  const q = new URLSearchParams({ text: 'Bee movie memes were never funny so stop liking them', song: 'textmeback' });
  const res = await fetch(`${base}/song/video.mp4?${q}`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('content-type'), 'video/mp4');
  const info = probe(Buffer.from(await res.arrayBuffer()));
  const v = info.streams.find((s) => s.codec_name === 'h264');
  assert.deepEqual([v.width, v.height], [480, 480]);
  assert.ok(info.streams.some((s) => s.codec_name === 'aac'));
  assert.equal(info.format.tags.title, 'Text Me Back');
  const dur = Number(info.format.duration);
  assert.ok(dur > 13 && dur < 17, `duration ${dur}`);
});

test('POST song/video.mp4 uses the uploaded background', { skip: !ffmpeg && 'ffmpeg not installed' }, async () => {
  const bg = spawnSync(ffmpeg, ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc=s=320x240:d=2:r=30', '-pix_fmt', 'yuv420p', '-f', 'mp4', '-movflags', 'frag_keyframe+empty_moov', 'pipe:1']).stdout;
  const q = new URLSearchParams({ text: 'hi there', song: 'twinkle' });
  const res = await fetch(`${base}/song/video.mp4?${q}`, { method: 'POST', headers: { 'content-type': 'video/mp4' }, body: bg });
  assert.equal(res.status, 200);
  const info = probe(Buffer.from(await res.arrayBuffer()));
  assert.equal(info.streams.find((s) => s.codec_name === 'h264').width, 480);
});

test('POST rejects unsupported background types', async () => {
  const res = await fetch(`${base}/song/video.mp4?text=hi&song=twinkle`, { method: 'POST', headers: { 'content-type': 'text/plain' }, body: 'x' });
  assert.equal(res.status, 415);
});

test('the GIF preview is seekable, square and one loop long', { skip: !ffmpeg && 'ffmpeg not installed' }, async () => {
  const gif = await readFile(new URL('../../web/gifs/pizza.gif', import.meta.url));
  const res = await fetch(base + '/media/loop.mp4', {method:'POST', headers:{'content-type':'image/gif'}, body:gif});
  assert.equal(res.status, 200);
  const info = probe(Buffer.from(await res.arrayBuffer()));
  assert.deepEqual(info.streams.map(s => s.codec_name), ['h264']);
  assert.deepEqual([info.streams[0].width, info.streams[0].height], [480,480]);
  assert(Math.abs(Number(info.format.duration)-2) < .04);
});

test('camera roll clips lose their audio and take the center square', { skip: !ffmpeg && 'ffmpeg not installed' }, async () => {
  const clip = spawnSync(ffmpeg, ['-loglevel','error','-f','lavfi','-i','testsrc2=s=180x320:d=1:r=24',
    '-f','lavfi','-i','anullsrc=d=1','-c:v','libx264','-c:a','aac','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']).stdout;
  const res = await fetch(base+'/media/loop.mp4', {method:'POST', headers:{'content-type':'video/mp4'}, body:clip});
  assert.equal(res.status,200);
  const info = probe(Buffer.from(await res.arrayBuffer()));
  assert.deepEqual(info.streams.map(s => s.codec_name), ['h264']);
  assert.deepEqual([info.streams[0].width, info.streams[0].height], [480,480]);
  assert(Math.abs(Number(info.format.duration)-1)<.06);
});

test('reject conflicting, empty or damaged backgrounds cleanly', async () => {
  const upload = (path,body,type='image/gif') => fetch(base + path, {method:'POST', body, headers:{'content-type':type}});
  assert.equal((await fetch(base + '/media/loop.mp4')).status, 405);
  assert.equal((await upload('/media/loop.mp4','')).status,400);
  assert.equal((await upload('/media/loop.mp4','123','constructor')).status,415);
  assert.equal((await upload('/song/video.mp4?song=textmeback&text=hello&loop=auto','123')).status,400);
  if (ffmpeg) assert.equal((await upload('/media/loop.mp4','bad file')).status,422);
});

test('video adjustments crop the original frame, trim the loop, and validate coordinates', {skip:!ffmpeg && 'ffmpeg not installed'}, async ()=>{
  const clip = spawnSync(ffmpeg,['-loglevel','error','-f','lavfi','-i',
    'color=red:s=320x160:d=1.7:r=30,drawbox=x=160:y=0:w=160:h=160:t=fill:color=blue',
    '-c:v','libx264','-movflags','frag_keyframe+empty_moov','-f','mp4','pipe:1']).stdout;
  const upload=params=>fetch(base+'/media/loop.mp4?'+params,{method:'POST',body:clip,headers:{'Content-type':'video/mp4'}});
  for(const invalid of ['x=.5%3B','y=2','zoom=-1','start=Infinity','length=21','length=','zoom=NaN']) {
    assert.equal((await upload(invalid)).status,400,invalid);
  }
  const overview=probe(Buffer.from(await (await upload('view=full')).arrayBuffer()));
  assert.equal(overview.streams[0].width/overview.streams[0].height,2);
  for (const x of [0,1]) {
    const out=await upload('zoom=1.7&x='+x+'&start=.6&length=.5');
    assert.equal(out.status,200);
    const data=Buffer.from(await out.arrayBuffer());
    const info=probe(data);
    assert.ok(Math.abs(+info.format.duration-.5)<.05);
    const sample=spawnSync(ffmpeg,['-v','error','-i','pipe:0','-frames:v','1','-vf','scale=8:8',
      '-pix_fmt','rgb24','-f','rawvideo','pipe:1'],{input:data});
    assert.equal(sample.status,0);
    for(let i=0; i<sample.stdout.length; i+=3) {
      assert.ok(sample.stdout[i+2*x]>220);
      assert.ok(sample.stdout[i+2*(1-x)]<35);
    }
  }
});

test('the Home example credits the built-in singer in the exported file', { skip: !ffmpeg }, async () => {
  const { example } = await import('../../web/example.js');
  const info = probe(await readFile(new URL('../../web/featured.mp4', import.meta.url)));
  assert.equal(info.format.tags.title, example.title);
  assert.equal(example.voice,'pop');
  assert.equal(info.format.tags.artist,'Ditty Revival Classic');
  assert.equal(info.format.tags.comment,'voice: Ditty Revival Classic');
});
