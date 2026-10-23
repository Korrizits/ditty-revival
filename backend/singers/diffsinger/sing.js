#!/usr/bin/env node
// SINGER_CMD wrapper for DiffSinger voicebanks (OpenUtau format), run
// directly with ONNX Runtime. Reads the backend's score JSON on stdin and
// writes a 16-bit PCM WAV at the requested sample rate to stdout.
//
//   DS_VOICEBANK  folder containing dsconfig.yaml (required)
//   DS_VOCODER    folder containing vocoder.yaml, if not inside the voicebank
//   DS_SPEAKER    speaker name for multi-speaker voicebanks
//   DS_LANGUAGE   language code for multilingual voicebanks (default en)
//   DS_STEPS      diffusion steps (default 20)
//   DS_DEPTH      shallow diffusion depth 0..1 (default 0.6)

import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadCmudict } from './g2p.js';
import { PAD_SEC, assignPhonemes, buildF0, buildSegments, toFrames } from './align.js';
import { loadVoicebank, tokenFor } from './voicebank.js';
import { resample } from './resample.js';
import { encodeWav } from '../../src/audio.js';

const here = dirname(fileURLToPath(import.meta.url));

export function prepareInputs(vb, dict, score, language = 'en') {
  const segs = buildSegments(assignPhonemes(dict, score.notes));
  const { durations, totalFrames } = toFrames(segs, vb.frameSec);
  return {
    segs,
    tokens: segs.map((s) => tokenFor(vb, s.ph, language)),
    durations,
    totalFrames,
    f0: buildF0(score.notes, totalFrames, vb.frameSec, {
      glideSec: Number(process.env.DS_GLIDE_MS ?? 20) / 1000,
      vibrato: process.env.DS_VIBRATO === '1',
    }),
  };
}

// Builds feeds for whatever inputs this acoustic model declares; DiffSinger
// exports differ by version and by which embeddings the voicebank enabled.
export function acousticFeeds(ort, inputNames, vb, inputs, opts) {
  const { tokens, durations, totalFrames, f0 } = inputs;
  const n = tokens.length;
  const frames = (value) => new ort.Tensor('float32', new Float32Array(totalFrames).fill(value), [1, totalFrames]);
  const feeds = {};
  for (const name of inputNames) {
    switch (name) {
      case 'tokens':
        feeds.tokens = new ort.Tensor('int64', BigInt64Array.from(tokens, BigInt), [1, n]);
        break;
      case 'durations':
        feeds.durations = new ort.Tensor('int64', BigInt64Array.from(durations, BigInt), [1, n]);
        break;
      case 'languages':
        feeds.languages = new ort.Tensor('int64', new BigInt64Array(n).fill(BigInt(vb.languageId ?? 0)), [1, n]);
        break;
      case 'f0':
        feeds.f0 = new ort.Tensor('float32', f0, [1, totalFrames]);
        break;
      case 'depth':
        // Variable-depth models take a float depth; older ones an int64 one.
        feeds.depth = vb.config.use_variable_depth
          ? new ort.Tensor('float32', Float32Array.of(Math.min(opts.depth, Number(vb.config.max_depth ?? 1))), [])
          : new ort.Tensor('int64', BigInt64Array.of(BigInt(Math.round(opts.depth * 1000))), []);
        break;
      case 'steps':
        feeds.steps = new ort.Tensor('int64', BigInt64Array.of(BigInt(opts.steps)), []);
        break;
      case 'speedup':
        feeds.speedup = new ort.Tensor('int64', BigInt64Array.of(BigInt(Math.max(1, Math.round(1000 / opts.steps)))), []);
        break;
      case 'gender':
        feeds.gender = frames(0); // key-shift embedding, neutral
        break;
      case 'velocity':
        feeds.velocity = frames(1); // speed embedding, neutral
        break;
      case 'spk_embed': {
        if (!vb.speakerEmbed) throw new Error('Model needs a speaker embedding but the voicebank lists no speakers');
        const h = vb.speakerEmbed.length;
        const data = new Float32Array(totalFrames * h);
        for (let f = 0; f < totalFrames; f++) data.set(vb.speakerEmbed, f * h);
        feeds.spk_embed = new ort.Tensor('float32', data, [1, totalFrames, h]);
        break;
      }
      // Variance curves. A variance model would predict these; without one,
      // flat mid-range values keep the voice neutral.
      case 'energy':
        feeds.energy = frames(Number(process.env.DS_ENERGY ?? -25));
        break;
      case 'breathiness':
        feeds.breathiness = frames(Number(process.env.DS_BREATHINESS ?? -60));
        break;
      case 'voicing':
        feeds.voicing = frames(Number(process.env.DS_VOICING ?? -20));
        break;
      case 'tension':
        feeds.tension = frames(Number(process.env.DS_TENSION ?? 0));
        break;
      default:
        throw new Error(`Acoustic model input "${name}" is not supported yet`);
    }
  }
  return feeds;
}

export async function singDiffSinger(score, sampleRate, env = process.env) {
  if (!env.DS_VOICEBANK) throw new Error('Set DS_VOICEBANK to a DiffSinger voicebank folder');
  const ort = await import('onnxruntime-node');
  const language = env.DS_LANGUAGE ?? 'en';
  const vb = loadVoicebank(env.DS_VOICEBANK, { vocoderDir: env.DS_VOCODER, speaker: env.DS_SPEAKER, language });
  const dict = loadCmudict(join(here, 'data', 'cmudict.dict'));
  const inputs = prepareInputs(vb, dict, score, language);

  const acoustic = await ort.InferenceSession.create(vb.acousticPath);
  const opts = { steps: Number(env.DS_STEPS ?? 20), depth: Number(env.DS_DEPTH ?? 0.6) };
  const { mel } = await acoustic.run(acousticFeeds(ort, acoustic.inputNames, vb, inputs, opts));

  const vocoder = await ort.InferenceSession.create(vb.vocoderPath);
  const { waveform } = await vocoder.run({ mel, f0: new ort.Tensor('float32', inputs.f0, [1, inputs.totalFrames]) });

  // Drop the lead padding so the vocal lines up with the score.
  const wave = Float32Array.from(waveform.data);
  const aligned = wave.subarray(Math.round(PAD_SEC * vb.sampleRate));
  return resample(aligned, vb.sampleRate, sampleRate);
}

async function main() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const score = JSON.parse(Buffer.concat(chunks).toString('utf8'));
  const samples = await singDiffSinger(score, score.sampleRate);
  process.stdout.write(encodeWav(samples, score.sampleRate));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((err) => {
    console.error(`diffsinger: ${err.message}`);
    process.exit(1);
  });
}
