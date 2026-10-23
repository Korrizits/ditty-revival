import { spawn } from 'node:child_process';
import { singPlaceholder } from './placeholder.js';
import { piperAvailable, singPiper } from './piper.js';
import { singUtau, utauAvailable, voiceCredit } from './utau.js';
import { decodeWav } from '../audio.js';

// Picks the singing backend:
//   SINGER_CMD set       -> external synth (README has the stdin/stdout contract)
//   SINGER=placeholder   -> the built-in tone synth (SINGER=piper / utau force those)
//   otherwise            -> the UTAU voicebank (real recorded singing) when
//                           installed, else the Piper voice, else the tone synth
export function singerName() {
  if (process.env.SINGER_CMD) return 'external';
  const want = process.env.SINGER;
  if (want === 'placeholder') return 'placeholder';
  if (want !== 'piper' && utauAvailable()) return 'utau';
  if (want !== 'utau' && piperAvailable()) return 'piper';
  return 'placeholder';
}

// The credit a voice's terms ask for on published work, or null.
export function singerCredit() {
  return singerName() === 'utau' ? voiceCredit() : null;
}

export async function sing(score, sampleRate) {
  const name = singerName();
  if (name === 'external') return singExternal(process.env.SINGER_CMD, score, sampleRate);
  if (name === 'utau') return singUtau(score, sampleRate);
  if (name === 'piper') return singPiper(score, sampleRate);
  return singPlaceholder(score, sampleRate);
}

function singExternal(cmd, score, sampleRate) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, { shell: true, stdio: ['pipe', 'pipe', 'inherit'] });
    const chunks = [];
    child.stdout.on('data', (c) => chunks.push(c));
    child.on('error', reject);
    child.on('close', (code) => {
      if (code !== 0) return reject(new Error(`SINGER_CMD exited with code ${code}`));
      try {
        const wav = decodeWav(Buffer.concat(chunks));
        if (wav.sampleRate !== sampleRate) {
          return reject(new Error(`SINGER_CMD returned ${wav.sampleRate} Hz, expected ${sampleRate} Hz`));
        }
        resolve(wav.samples);
      } catch (err) {
        reject(err);
      }
    });
    child.stdin.end(
      JSON.stringify({
        sampleRate,
        tempo: score.tempo,
        notes: score.notes.map(({ lyric, word, wordIndex, lastInWord, hold, midi, startSec, durationSec }) => ({
          lyric,
          word,
          wordIndex,
          lastInWord,
          hold,
          midi,
          startSec,
          durationSec,
        })),
      }),
    );
  });
}
