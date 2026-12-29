import { join } from 'node:path';
import { decodeWav } from '../../src/audio.js';
import { mixPerformance, renderVocal } from '../../src/render.js';
import { loadSongs } from '../../src/songs.js';
import { planRender } from '../../src/timing.js';
import { videoTiming } from '../../src/video/render.js';
import { installedVoices, voiceList } from '../../src/voices.js';

// Compare a complete line, from the pickup through the rest before its
// first repeat. Both masters start on the same sample. Raw PCM avoids
// variable delay when switching between singers or muting the backing.
const offset = 0;
const en = 'Hey you why did you leave me on read I thought I was your best friend';
const es = 'Ey tú no me dejes en visto que soy tu amigo';
function excerpt(wav, seconds) {
  const { samples, sampleRate } = decodeWav(wav);
  const first = Math.round(sampleRate * offset);
  const count = Math.round(sampleRate * seconds);
  if (first + count > samples.length) throw Error('The take is too short for the player.');
  const bytes = Buffer.alloc(count * 2);
  for (let i=0; i<count; i++) bytes.writeInt16LE(samples[first+i] * 32768, i*2);
  return bytes.toString('base64');
}

export async function recordTakes() {
  const song = loadSongs(join(import.meta.dirname, '../../songs')).get('readreceipt');
  const solo = { ...song, backing:{ ...song.backing, acappella:true } };
  const len = 13 * 60 / song.melody.tempo;
  const voices = installedVoices();
  const choices = voiceList();
  const takes = [];
  const accompaniment = new Map();
  if (!choices.length) throw Error('Disable external voice overrides to record the built-in singers.');
  for (const choice of choices) {
    console.log('Recording %d of %d · %s', takes.length+1, choices.length, choice.name);
    const voice = voices.find(v => v.id===choice.id);
    const spanish = choice.language==='es';
    const text = spanish ? es : en;
    const plan = planRender(song, text, '', 'auto', voice);
    const timing = videoTiming(plan);
    const [first, ...words] = timing.words;
    const again = words.find(w => w.word===first.word);
    if (!again || Math.abs(again.startTime-len)>.001) {
      throw Error('Check the first repeat for '+choice.name);
    }
    // The first consonant of the next line can arrive 100 ms before its
    // beat. Let the last syllable and echo decay into the loop point.
    const notes = plan.score.notes.filter(note=>note.startSec<len-.001);
    const vocal = await renderVocal({...plan, score:{...plan.score, notes}});
    const mix = excerpt(mixPerformance(plan, vocal, accompaniment), len);
    const isolated = excerpt(mixPerformance({ ...plan, song:solo }, vocal), len);
    takes.push({ ...choice, es:spanish, plan:timing, offset, len, mix, isolated });
  }
  return takes;
}
