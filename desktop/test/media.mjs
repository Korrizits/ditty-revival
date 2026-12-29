import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';
import { decodeRecording } from '../../backend/src/import/recording.js';
import { encodeWav, transcode } from '../../backend/src/audio.js';
import { findFfmpeg } from '../../backend/src/ffmpeg.js';
import { prepareBackground, renderVideo } from '../../backend/src/video/render.js';
import { planRender } from '../../backend/src/timing.js';
import { loadSongs } from '../../backend/src/songs.js';

if (!process.argv[2]) throw Error('Pass the path of the bundled ffmpeg executable.');
const root = fileURLToPath(new URL('../../',import.meta.url));
process.env.FFMPEG_PATH = resolve(process.argv[2]);
assert.equal(findFfmpeg(),process.env.FFMPEG_PATH);
const config = execFileSync(findFfmpeg(), ['-version'], {encoding:'utf8'});
assert.match(config, /--disable-network/);
assert.match(config, /--enable-libx264/);
const tone = Float32Array.from({length:44100}, (_,i)=>.2*Math.sin(i*2*Math.PI*220/44100));
const wav = encodeWav(tone,44100);

for (const format of ['wav','aac','mp4']) {
  const data = await transcode(wav,format);
  const samples = await decodeRecording(new File([data], 'tone.'+format), 0, .95, 16000);
  assert.ok(samples.length > 12000 && samples.length < 17000);
  assert.ok(Math.max(...samples) > .1);
  console.log('Decoded',format,samples.length);
}
const song = loadSongs(join(root,'backend/songs')).get('textmeback');
const plan = planRender(song,'Message received.','', 'hardtune', {id:'pop',bank:'nishiren',layer:'Standard',shift:0});
plan.totalSec = 1;
plan.look = 'honey';
const preview = await prepareBackground({ext:'gif',data:await readFile(join(root,'web/gifs/bee.gif'))},undefined,{length:.5});
assert.equal(preview.toString('ascii',4,8),'ftyp');
for (const source of ['none','cat.jpg','app-512.png','covers/1.webp','loop.mp4']) {
  const data = source==='none' ? null : source==='loop.mp4' ? preview : await readFile(join(root,'web',source));
  const background = data ? {ext:source.split('.').at(-1),data} : undefined;
  const movie = await renderVideo(plan,wav,{background});
  assert.equal(movie.toString('ascii',4,8),'ftyp');
  assert.ok(movie.includes(Buffer.from('avc1')) && movie.includes(Buffer.from('mp4a')));
  console.log('Rendered',source,movie.length);
}
