import { spawn } from 'node:child_process';
import { singUtau, voiceCredit } from './utau.js';
import { decodeWav } from '../audio.js';
import { neuralBank } from './lead.js';
import { singClassic } from './classic.js';

export function singerName(voice) {
  if (process.env.SINGER_CMD) return 'external';
  if (!process.env.UTAU_VOICE && voice?.bank==='classic') return 'classic';
  if (process.env.UTAU_VOICE || !neuralBank(voice)) return 'utau';
  return 'diffsinger';
}

export function singerCredit(voice) {
  switch (singerName(voice)) {
    case 'classic': return 'voice: Ditty Revival Classic';
    case 'diffsinger': return neuralBank(voice).credit;
    case 'utau': return voiceCredit(voice);
    default: return null;
  }
}

export function recordingTags(title, voice) {
  const credit = singerCredit(voice);
  if (!credit) return { title };
  const comment = singerName(voice)==='diffsinger' ? credit+' · '+neuralBank(voice).terms
    : credit;
  return { title, artist:credit.replace(/^voice: /,''), comment };
}

export async function sing(score, sampleRate, progress) {
  if (process.env.SINGER_CMD) return singExternal(process.env.SINGER_CMD, score, sampleRate);
  if (singerName(score.voice)==='classic') return singClassic(score,sampleRate,progress);
  if (singerName(score.voice)==='diffsinger') {
    const {singDiffSinger} = await import('./diffsinger.js');
    return singDiffSinger(score,sampleRate,progress);
  }
  return singUtau(score, sampleRate);
}

function singExternal(cmd, score, sampleRate) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, { shell: true, windowsHide:true, stdio: ['pipe', 'pipe', 'inherit'] });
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
