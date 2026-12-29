import { planRender } from './timing.js';
import { subjects } from './video/loops.js';
import { lookById } from './video/filters.js';
import { singerName } from './synth/index.js';
import { missingSinger, roleFor } from './voices.js';

const MAX_TEXT_LENGTH = 500;

// The web server and the iPhone engine accept the same lyric and song
// parameters. Keep their validation, aliases and timing limits together.
export function planFromQuery(url, lookup, res) {
  const text = url.searchParams.get('text') ?? '';
  const cleanText = url.searchParams.get('cleantext') ?? '';
  const songId = url.searchParams.get('song') ?? '';

  if (!text.trim()) return { status: 400, error: 'Missing text' };
  if (Math.max(text.length, cleanText.length) > MAX_TEXT_LENGTH) return { status: 400, error: `text longer than ${MAX_TEXT_LENGTH} characters` };
  const found = lookup(songId);
  if (!found) return { status: 404, error: `Unknown song: ${songId}` };
  const song = found.song;
  if (found.via !== 'exact') res?.setHeader('x-song-resolved', `${songId} (${found.via})`);

  const style = url.searchParams.get('style') || 'auto';
  if (!['auto', 'natural', 'hardtune', 'rap'].includes(style)) return { status: 400, error: 'Unknown singing style' };
  const selected = url.searchParams.get('voice') || 'auto';
  const voice = roleFor(song, selected);
  if (!voice && selected === 'auto' && singerName() === 'diffsinger') return {status:503,error:missingSinger(song)};
  if (!voice && selected !== 'auto') return { status: 400, error: 'Unknown or unavailable singer' };
  const plan = planRender(song, text, cleanText, style, voice);
  const loop = url.searchParams.get('loop');
  if (loop && loop !== 'auto' && !Object.hasOwn(subjects, loop)) return { status: 400, error: 'Unknown GIF' };
  plan.loop = loop;
  plan.look = url.searchParams.get('look') || 'fresh';
  if (!lookById(plan.look)) return {status:400,error:'Unknown video filter'};
  if (plan.numSyllables > 90) return { status: 400, error: 'Too many syllables. Shorten the message to fit the song.' };
  if (plan.numSyllables > plan.capacity) {
    const limit = plan.capacity+' syllable'+(plan.capacity===1?'':'s');
    return {status:400,error:'This clip fits '+limit+'. Shorten the message or choose a longer section.'};
  }
  if (plan.numSyllables === 0) return { status: 400, error: 'Text has nothing singable' };
  return plan;
}
