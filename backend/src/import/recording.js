import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { tmpdir } from 'node:os';
import { findFfmpeg } from '../ffmpeg.js';
import { FfmpegMissingError } from '../audio.js';
import { trackPitch } from '../synth/psola.js';

const run = promisify(execFile);
const formats = { '.wav':'wav', '.mp3':'mp3', '.m4a':'mov', '.mp4':'mov', '.flac':'flac', '.ogg':'ogg', '.webm':'matroska', '.aac':'aac' };

// Decode a single section. Force an audio container and a local file
// protocol. FFmpeg never receives the user's filename or a remote URL.
export async function decodeRecording(file, start, seconds, rate, signal) {
  const format = formats[extname(file.name).toLowerCase()];
  if (!format) throw Error('Choose a WAV, MP3, M4A, AAC, FLAC, OGG, WebM or MP4 recording.');
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) throw new FfmpegMissingError();
  const dir = await mkdtemp(join(tmpdir(),'ditty-song-'));
  try {
    await writeFile(join(dir,'input'), new Uint8Array(await file.arrayBuffer()));
    await run(ffmpeg, [
      '-nostdin','-loglevel','error','-protocol_whitelist','file','-threads','2',
      '-ss', start.toFixed(6), '-f',format,'-i','input','-map','0:a:0','-vn','-sn','-dn',
      '-t',seconds.toFixed(6),'-ar',String(rate),'-ac','1','-f','f32le','audio.raw',
    ], {cwd:dir,timeout:20000,signal,windowsHide:true});
    const bytes = await readFile(join(dir,'audio.raw'));
    const audio = new Float32Array(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length));
    if (audio.length < rate/4 || !audio.every(Number.isFinite)) throw Error('Invalid recording.');
    return audio;
  } catch (error) {
    if (signal?.aborted) throw error;
    throw Error('Could not read audio at this start time. Check the file and the start time.');
  } finally {
    await rm(dir,{recursive:true,force:true});
  }
}

// Turn a single sung, hummed, or played tune into notes. Require a persistent
// pitch change so a little vibrato does not split every sustained vowel.
export function recordedNotes(x, rate) {
  const { f0, level, hop } = trackPitch(x, rate, {minHz:65, maxHz:1000, hopSec:.01});
  let peak = 0;
  for (const v of level) peak = Math.max(peak,v);
  const floor = Math.max(.001, peak * .075);
  const notes = [];
  let active = [], pending = [];
  const finish = () => {
    if (active.length >= 6) {
      const centroids = active.map(f=>f.pitch).sort((a,b)=>a-b);
      const midi = Math.round(centroids[centroids.length >> 1]);
      const start = active[0].at;
      const end = Math.min(x.length/rate,active.at(-1).at + hop/rate);
      if (end-start > .05) notes.push({midi,start,end});
    }
    active = [];
    pending = [];
  };
  for (let i=0;i<f0.length;i++) {
    const at = (i*hop)/rate;
    if (!(f0[i] > 0 && level[i] >= floor)) {
      if (active.length && at-active.at(-1).at > .055) finish();
      continue;
    }
    const frame = {pitch:69 + 12*Math.log2(f0[i]/440),at};
    if (!active.length || Math.abs(frame.pitch - active[active.length>>1].pitch) < .78) {
      active.push(frame);
      pending = [];
    } else {
      if (pending.length && Math.abs(pending.at(-1).pitch-frame.pitch) > .72) pending = [];
      pending.push(frame);
      if (pending.length >= 5) {
        const next = pending;
        finish();
        active = next;
      }
    }
  }
  finish();
  if (notes.length < 2) throw Error('Could not hear a clear tune. Try a solo voice, whistle or instrument, or choose a MIDI file.');
  return notes;
}
