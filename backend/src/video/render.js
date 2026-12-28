import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { promisify } from 'node:util';
import { pipeline } from 'node:stream/promises';
import { createCanvas, GlobalFonts, Path2D } from '@napi-rs/canvas';
import { FfmpegMissingError } from '../audio.js';
import { findFfmpeg } from '../ffmpeg.js';
import { toTiming } from '../timing.js';
import { FONT_FILES } from './style.js';
import { FPS, SIZE, buildScene, drawFrame } from './scene.js';
import { videoFilter } from './filters.js';
import { recordingTags, singerCredit } from '../synth/index.js';

export const FONTS_DIR = join(import.meta.dirname, '../../assets/fonts');
for (const [name, file] of Object.entries(FONT_FILES)) {
  if (!GlobalFonts.registerFromPath(join(FONTS_DIR, file), name)) throw Error('Missing font: ' + file);
}

export function videoTiming(plan) {
  return { ...toTiming(plan), loop: plan.loop, credit: singerCredit(plan.score.voice), watermark: process.env.WATERMARK ?? 'ditty.it' };
}

const run = promisify(execFile);
const formats = { jpg:'image2', png:'image2', webp:'image2', gif:'gif', mov:'mov', mp4:'mov', webm:'matroska' };
// Positions are fractions of the space outside the square, after zooming.
// Parse all numbers before building an FFmpeg filter. No user strings are
// inserted into the filter graph.
export function framing(params) {
  const frame = {};
  for (const [name,fallback,min,max] of [
    ['x',.5,0,1],['y',.5,0,1],['zoom',1,1,3],['start',0,0,86400],['length',20,.03,20],
  ]) {
    const param = params.get(name);
    const value = param === null ? fallback : Number(param);
    if (param === '' || !Number.isFinite(value) || value<min || value>max) return null;
    frame[name] = value;
  }
  frame.overview = params.get('view') === 'full';
  return frame;
}

function cropFilter({x=.5,y=.5,zoom=1,overview=false} = {}) {
  const transform = overview ? 'scale=960:960:force_original_aspect_ratio=decrease:force_divisible_by=2'
    : "crop=w='max(1,min(iw,ih)/"+zoom+")':h=ow:x=(iw-ow)*"+x+":y=(ih-oh)*"+y+":exact=1,scale=480:480";
  return 'setpts=PTS-STARTPTS,fps=30,'+transform+',setsar=1';
}

function backgroundInput(ext, repeat) {
  const still = ['jpg','png','webp'].includes(ext);
  const loop = !repeat ? [] : still ? ['-loop','1'] : ['-stream_loop','-1'];
  return ['-protocol_whitelist','file','-threads','2','-f',formats[ext],...loop,'-i','background.'+ext];
}

// A browser cannot seek an <img> GIF or reliably loop a WebM without a
// duration. Turn moving backgrounds into a short, silent, seekable loop.
// Reuse that exact clip when rendering the final MP4.
export async function prepareBackground({ ext, data }, signal, crop = {}) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) throw new FfmpegMissingError();
  const dir = await mkdtemp(join(tmpdir(), 'ditty-loop-'));
  try {
    await writeFile(join(dir, 'background.' + ext), data);
    await run(ffmpeg, [
      '-nostdin','-y','-loglevel','error', ...backgroundInput(ext, false),
      '-map','0:v:0','-map_metadata','-1','-an','-sn','-dn','-ss',String(crop.start ?? 0),
      '-t',String(crop.length ?? 20),'-vf',cropFilter(crop),
      '-c:v','libx264','-threads','2','-preset','veryfast','-crf','15','-maxrate','8M',
      '-bufsize','16M','-pix_fmt','yuv420p','-movflags','+faststart','loop.mp4',
    ], { cwd:dir, timeout:40000, signal });
    const output = await readFile(join(dir, 'loop.mp4'));
    if (output.length < 800) throw Error('Empty background');
    return output;
  } catch (error) {
    if (signal?.aborted) throw error;
    throw new Error('ffmpeg failed to prepare the background', { cause:error });
  } finally {
    await rm(dir, { recursive:true, force:true });
  }
}

async function* frames(timing, hasMedia) {
  const scene = buildScene(timing, hasMedia);
  const canvas = createCanvas(SIZE, SIZE);
  const ctx = canvas.getContext('2d');
  for (let i = 0; i < Math.ceil(timing.duration * FPS); i++) {
    drawFrame(ctx, scene, i / FPS, Path2D);
    // Copy the current frame before the canvas is reused. Straight alpha is
    // required for compositing the words over footage.
    yield hasMedia ? Buffer.from(ctx.getImageData(0, 0, SIZE, SIZE).data.buffer) : Buffer.from(canvas.data());
  }
}

// Stream frames with backpressure. Only the compressed video, soundtrack
// and optional media file go to disk, in a private per-render directory.
export async function renderVideo(plan, wav, { background, signal } = {}) {
  const ffmpeg = findFfmpeg();
  if (!ffmpeg) throw new FfmpegMissingError();
  const dir = await mkdtemp(join(tmpdir(), 'ditty-video-'));
  try {
    await writeFile(join(dir, 'audio.wav'), wav);
    const timing = videoTiming(plan);
    const tags = recordingTags(timing.title, plan.score.voice);
    const inputs = ['-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', SIZE + 'x' + SIZE, '-r', String(FPS), '-i', 'pipe:0', '-i', 'audio.wav'];
    const look = videoFilter(plan.look);
    let video = ['-map','0:v', ...(look?['-vf',look]:[])];
    if (background) {
      const name = 'background.' + background.ext;
      await writeFile(join(dir, name), background.data);
      inputs.push(...backgroundInput(background.ext, true));
      video = ['-filter_complex', '[2:v]'+cropFilter()+'[bg];[bg][0:v]overlay=shortest=1'+(look?','+look:'')+'[out]', '-map', '[out]'];
    }
    const proc = spawn(ffmpeg, [
      '-nostdin', '-y', '-loglevel', 'error', ...inputs, ...video, '-map', '1:a',
      '-map_metadata', '-1', ...Object.entries(tags).flatMap(([k,v])=>['-metadata', k+'='+v]),
      '-t', plan.totalSec.toFixed(3), '-r', String(FPS),
      '-c:v', 'libx264', '-threads', '3', '-preset', 'veryfast', '-crf', '19', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-ar', '44100', '-movflags', '+faststart', 'out.mp4',
    ], { cwd: dir, stdio: ['pipe', 'ignore', 'pipe'], timeout: 120000, signal });
    let err = '';
    proc.stderr.on('data', chunk => { if (err.length < 2048) err += chunk; });
    const closed = new Promise((resolve, reject) => {
      proc.on('error', reject);
      proc.on('close', code => code === 0 ? resolve() : reject(new Error('ffmpeg failed: ' + err)));
    });
    const feed = pipeline(frames(timing, Boolean(background)), proc.stdin);
    const [exit, input] = await Promise.allSettled([closed, feed]);
    if (exit.status === 'rejected') throw exit.reason;
    if (input.status === 'rejected') throw input.reason;
    return await readFile(join(dir, 'out.mp4'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
