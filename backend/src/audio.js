import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { findFfmpeg } from './ffmpeg.js';
import { samplePeak } from './synth/dsp.js';

export function mix(tracks, length) {
  const out = new Float32Array(length);
  for (const { samples, gain } of tracks) {
    const end = Math.min(length, samples.length);
    for (let i = 0; i < end; i++) out[i] += samples[i] * gain;
  }
  // Normalize to avoid clipping.
  const peak = samplePeak(out);
  if (peak > 0.95) for (let i = 0; i < out.length; i++) out[i] *= 0.95 / peak;
  return out;
}

// RIFF INFO keeps the credit attached when exporting the song alone. Chunk
// lengths exclude their padding. Text lengths include their trailing NUL.
function infoChunk(tags) {
  const entries = [];
  for (const [key,value] of [['INAM',tags?.title],['IART',tags?.artist],['ICMT',tags?.comment]]) {
    if (!value) continue;
    const text = Buffer.from(value.replaceAll('\0','')+'\0');
    const entry = Buffer.alloc(8 + text.length + text.length%2);
    entry.write(key);
    entry.writeUInt32LE(text.length,4);
    text.copy(entry,8);
    entries.push(entry);
  }
  if (!entries.length) return Buffer.alloc(0);
  const header = Buffer.from('LIST    INFO');
  header.writeUInt32LE(entries.reduce((n,x)=>n+x.length,4),4);
  return Buffer.concat([header,...entries]);
}

// 16-bit PCM mono WAV.
export function encodeWav(samples, sampleRate, tags) {
  const data = Buffer.alloc(samples.length * 2);
  const pcm = new DataView(data.buffer, data.byteOffset, data.byteLength);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    pcm.setInt16(i * 2, Math.round(s * 32767), true);
  }
  const metadata = infoChunk(tags);
  const header = Buffer.alloc(44 + metadata.length);
  header.write('RIFF', 0);
  header.writeUInt32LE(header.length-8 + data.length, 4);
  header.write('WAVE', 8);
  header.write('fmt ', 12);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20); // PCM
  header.writeUInt16LE(1, 22); // mono
  header.writeUInt32LE(sampleRate, 24);
  header.writeUInt32LE(sampleRate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  metadata.copy(header,36);
  header.write('data', header.length-8);
  header.writeUInt32LE(data.length, header.length-4);
  return Buffer.concat([header, data]);
}

// Walk RIFF chunks so a credited WAV can be decoded like a plain one.
function wavPayload(buf) {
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
      if (!fmt?.channels || !fmt.sampleRate) throw new Error('Missing WAV format');
      return { ...fmt, data: buf.subarray(body, body + size) };
    }
    offset = body + size + (size % 2);
  }
  throw new Error('WAV has no data chunk');
}

// Reads 16-bit PCM WAV (any channel count) into mono float samples.
export function decodeWav(buf) {
  const { format, bits, channels, sampleRate, data } = wavPayload(buf);
  if (format !== 1 || bits !== 16) throw new Error('Only 16-bit PCM WAV is supported');
  const frames = Math.floor(data.length / (2 * channels));
  const samples = new Float32Array(frames);
  for (let f = 0; f < frames; f++) {
    let s = 0;
    for (let c = 0; c < channels; c++) s += data.readInt16LE((f * channels + c) * 2);
    samples[f] = s / channels / 32768;
  }
  return { sampleRate, samples };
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
    const child = spawn(cmd, args, { windowsHide:true, stdio: ['ignore', 'ignore', 'pipe'], ...options });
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
