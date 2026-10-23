import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { createApp } from '../src/server.js';
import { findFfmpeg } from '../src/ffmpeg.js';
import { buildScene } from '../src/video/scene.js';
import { fonts, fitSize } from '../src/video/style.js';
import { loadSongs } from '../src/songs.js';
import { planRender, toTiming } from '../src/timing.js';

const ffmpeg = findFfmpeg();
const songs = loadSongs(join(import.meta.dirname, '..', 'songs'));

test('font metrics fit words to the frame', () => {
  const f = fonts().bebas;
  const size = fitSize(f, 'PIZZA', 440, 400);
  assert.ok(Math.abs(f.measure('PIZZA') * size - 440) < 2);
  assert.ok(fonts().archivo.measure('W') > fonts().archivo.measure('i'));
});

test('scene is deterministic and covers every sung word', () => {
  const plan = planRender(songs.get('textmeback'), 'Bee movie memes were never funny', '');
  const args = { timing: toTiming(plan), message: plan.messageWords.map((w) => w.word), totalSec: plan.totalSec, hasMedia: false, seed: plan.id };
  const a = buildScene(args);
  assert.equal(a.graph, buildScene(args).graph);
  for (const w of ['BEE', 'MOVIE', 'FUNNY']) assert.ok(a.textFiles.some((t) => t.text === w), w);
  assert.ok(a.textFiles.some((t) => t.text === 'ditty revival'), 'watermark');
  assert.ok(a.graph.trim().endsWith('[vout]'));
});

function probe(buf) {
  const ffprobe = ffmpeg.replace(/ffmpeg(\.exe)?$/i, (m, ext) => `ffprobe${ext ?? ''}`);
  const r = spawnSync(ffprobe, ['-v', 'error', '-show_entries', 'stream=codec_name,width,height:format=duration', '-of', 'json', '-i', 'pipe:0'], { input: buf });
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
