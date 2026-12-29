import { join } from 'node:path';
import { decodeWav } from '../../src/audio.js';
import { mixPerformance, renderVocal } from '../../src/render.js';
import { loadSongs } from '../../src/songs.js';
import { planRender } from '../../src/timing.js';
import { videoTiming } from '../../src/video/render.js';
import { installedVoices, voiceList } from '../../src/voices.js';

// A four-bar excerpt of the project's original song. Both tracks start at
// the same sample. Store 16-bit PCM so there is no per-track codec delay.
const offset = .51;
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
  const song = loadSongs(join(import.meta.dirname, '../../songs')).get('textmeback');
  const solo = { ...song, backing:{ ...song.backing, acappella:true } };
  const len = 16 * 60 / song.melody.tempo;
  const voices = installedVoices();
  const choices = voiceList();
  const takes = [];
  const accompaniment = new Map();
  if (!choices.length) throw Error('Install the standard singers and disable external voice overrides.');
  for (const choice of choices) {
    console.log('Recording %d of %d · %s', takes.length+1, choices.length, choice.name);
    const voice = voices.find(v => v.id===choice.id);
    const es = choice.language==='es';
    const text = es ? 'Qué bonito día para cantar. La niña baila con el perro.'
      : 'We sing. We laugh. We play. We fall. Come on. Get up!';
    const style = es ? 'natural' : ['pop','bright','tenor'].includes(voice.id) ? 'hardtune' : 'auto';
    const plan = planRender(song, text, '', style, voice);
    const vocal = await renderVocal(plan);
    const mix = excerpt(mixPerformance(plan, vocal, accompaniment), len);
    const isolated = excerpt(mixPerformance({ ...plan, song:solo }, vocal), len);
    takes.push({ ...choice, es, plan:videoTiming(plan), offset, len, mix, isolated });
  }
  return takes;
}
