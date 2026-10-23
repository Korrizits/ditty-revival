import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findFfmpeg } from './ffmpeg.js';

export function mix(tracks, length) {
  const out = new Float32Array(length);
  for (const { samples, gain } of tracks) {
    for (let i = 0; i < Math.min(length, samples.length); i++) out[i] += samples[i] * gain;
  }
  // Normalize to avoid clipping.
  let peak = 0;
  for (const s of out) peak = Math.max(peak, Math.abs(s));
  if (peak > 0.95) for (let i = 0; i < out.length; i++) out[i] *= 0.95 / peak;
  return out;
}

// 16-bit PCM mono WAV.
export function encodeWav(samples, sampleRate) {
  const data = Buffer.alloc(samples.length * 2);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    data.writeInt16LE(Math.round(s * 32767), i * 2);
  }
  const header = Buffer.alloc(44);
  header.write('RIFF', 0);
  header.writeUInt32LE(36 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write('data', 36);
  header.writeUInt32LE(data.length, 40);
  return Buffer.concat([header, data]);
}

// Reads 16-bit PCM WAV (any channel count) into mono float samples.
export function decodeWav(buf) {
  if (buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WAVE') {
    throw new Error('Not a WAV file');
  }
  let offset = 12;
  let fmt = null;
  while (offset + 8 <= buf.length) {
    const id = buf.toString('ascii', offset, offset + 4);
    const size = buf.readUInt32LE(offset + 4);
    const body = offset + 8;
    if (id === 'fmt ') {
      fmt = {
        format: buf.readUInt16LE(body),
        channels: buf.readUInt16LE(body + 2),
        sampleRate: buf.readUInt32LE(body + 4),
        bits: buf.readUInt16LE(body + 14),
      };
    } else if (id === 'data') {
      if (!fmt || fmt.format !== 1 || fmt.bits !== 16) throw new Error('Only 16-bit PCM WAV is supported');
      const frames = Math.floor(size / (2 * fmt.channels));
      const samples = new Float32Array(frames);
      for (let f = 0; f < frames; f++) {
        let s = 0;
        for (let c = 0; c < fmt.channels; c++) s += buf.readInt16LE(body + (f * fmt.channels + c) * 2);
        samples[f] = s / fmt.channels / 32768;
      }
      return { sampleRate: fmt.sampleRate, samples };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV has no data chunk');
}

const FFMPEG_ARGS = {
  // AAC in an MP4 container, which is what the original client requested.
  mp4: ['-c:a', 'aac', '-b:a', '128k', '-f', 'mp4', '-movflags', '+faststart'],
  // Raw ADTS AAC, which the client requested on Google Pixel devices.
  aac: ['-c:a', 'aac', '-b:a', '128k', '-f', 'adts'],
};

export const CONTENT_TYPES = { wav: 'audio/wav', mp4: 'audio/mp4', aac: 'audio/aac' };

// Converts WAV to mp4/aac with ffmpeg (see findFfmpeg).
// mp4 needs a seekable output, so this goes through temp files.
export async function transcode(wav, format) {
  if (format === 'wav') return wav;
  const args = FFMPEG_ARGS[format];
  if (!args) throw new Error(`Unsupported format: ${format}`);

  const dir = await mkdtemp(join(tmpdir(), 'ditty-'));
  try {
    const input = join(dir, 'in.wav');
    const output = join(dir, `out.${format}`);
    await writeFile(input, wav);
    const ffmpeg = findFfmpeg();
    if (!ffmpeg) throw new FfmpegMissingError();
    await runFfmpeg(ffmpeg, ['-y', '-loglevel', 'error', '-i', input, ...args, output]);
    return await readFile(output);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export function runFfmpeg(cmd, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'ignore', 'pipe'], ...options });
    let stderr = '';
    child.stderr.on('data', (c) => (stderr += c));
    child.on('error', (err) => {
      err.code === 'ENOENT' ? reject(new FfmpegMissingError()) : reject(err);
    });
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`ffmpeg failed: ${stderr.trim()}`))));
  });
}

export class FfmpegMissingError extends Error {
  constructor() {
    super('ffmpeg not found; install it or set FFMPEG_PATH to serve mp4/aac. Use song/play.wav meanwhile.');
  }
}
