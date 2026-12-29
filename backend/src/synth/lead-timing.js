import { join } from 'node:path';
import { loadCmudict } from './g2p.js';
import { assignPhonemes } from './phonemes.js';
import { buildUnits, clipRap, IMPORT_GAP_SEC, pitchContour, rapContour, rearticulate } from './phrasing.js';

export const RATE = 44100;
export const HOP = 512;
const frame = seconds => Math.round(seconds * RATE / HOP);
let dictionary;

// Public timings are word onsets. The singer aims the vowel at the beat,
// preparing its consonants at the end of the preceding frame budget.
// A rest has its own budget so the previous word never fills a long gap.
export function leadPhrases(score) {
  if (!score.notes.length) return [];
  dictionary ??= loadCmudict(join(import.meta.dirname,'../../assets/english/cmudict.dict'));
  const rap = score.style === 'rap';
  const spanishPhones = score.voice?.language==='es' && score.voice?.bank!=='classic';
  const sung = buildUnits(assignPhonemes(dictionary,score.notes,spanishPhones));
  const connected = score.exact ? rearticulate(sung) : sung;
  const units = rap ? clipRap(connected) : connected;
  const contour = rap ? rapContour(units,score.voice)
    : pitchContour(units.flatMap(u=>u.segments),score.style,0,score.voice?.expression);
  const gap = score.exact ? IMPORT_GAP_SEC : .18;
  const phrases = [];
  let first = 0;
  for (let i=0; i<units.length; i++) {
    const next = units[i+1];
    // Leave long instrumental breaks out of the neural render. Short
    // rests stay in context for cross-word consonants and phrase rhythm.
    if (next && next.startSec - units[i].endSec < .65) continue;
    const groups = vowelGroups(units.slice(first,i+1),gap);
    const start = groups[0].at;
    const frames = groups.at(-1).at - start + groups.at(-1).length;
    const midi = Float32Array.from({length:frames},(_,j)=>contour.pitchAt((start+j+.5)*HOP/RATE));
    phrases.push({start,frames,groups,midi});
    first = i+1;
  }
  return phrases;
}

function vowelGroups(units,gap) {
  const groups = [];
  const add = (seconds,phones,midi,unit) => groups.push({
    at:frame(seconds), phones, midi:Math.round(midi),
    emphasized:Boolean(unit?.emphatic),
  });
  add(units[0].startSec-.32,['SP'],units[0].segments[0].midi);
  for (const [i,u] of units.entries()) {
    const next = units[i+1];
    const pause = !next || next.startSec-u.endSec >= gap;
    const end = pause ? u.endSec : next.startSec;
    for (const [j,syllable] of u.syllables.entries()) {
      const {onset,vowel,stress} = syllable;
      const coda = j===u.syllables.length-1 ? u.coda : syllable.coda;
      const prev = groups.at(-1);
      const nucleus = vowel==='ah' && stress===0 ? 'ax' : vowel;
      const span = (end-u.startSec)/u.syllables.length;
      let start = u.startSec + span*j;
      // Re-attack adjoining identical vowels. On repeated words like
      // "up up", separate the first release from the next vowel so it
      // doesn't sound like "up pup". Leave fast clusters and holds alone.
      if (!onset.length && prev.phones[0]===nucleus) {
        const repeated = !j && units[i-1]?.wordIndex!==u.wordIndex &&
          prev.phones.length===1+coda.length && coda.every((p,k)=>p===prev.phones[k+1]);
        if (prev.phones.length===1 || (repeated && frame(start)-prev.at>=frame(.22))) prev.phones.push('gs');
      }
      prev.phones.push(...onset);
      // Imported music can start at sample zero with no pickup. Give the
      // first consonant a little space inside that note instead of losing it.
      if (!i && !j && onset.length) start += Math.min(.45*span, Math.max(0,.045*onset.length+.028-start));
      add(start,[nucleus,...coda],u.segments[0].midi,u);
    }
    if (pause) add(end,['SP'],u.segments.at(-1).midi);
  }

  // Quantize absolute boundaries once. Reserve a frame per phone in
  // both directions, even on a dense pickup, without accumulating delay.
  let end = groups.at(-1).at + frame(.21);
  const count = groups.reduce((n,g)=>n+g.phones.length,0);
  end = Math.max(end, groups[0].at+count);
  let latest = end;
  for (let i=groups.length-1; i>=0; i--) {
    latest -= groups[i].phones.length;
    groups[i].at = Math.min(groups[i].at,latest);
  }
  for (let i=0; i<groups.length; i++) {
    const g = groups[i], next = groups[i+1];
    if (next) next.at = Math.max(next.at,g.at+g.phones.length);
    g.length = (next?.at ?? end)-g.at;
  }
  return groups;
}

// The duration network predicts relative lengths. Fit them back to
// the exact melody timeline by rounding cumulative phone boundaries.
export function phoneLengths(groups, prediction) {
  const result = [];
  for (const [index,{phones,length}] of groups.entries()) {
    const weights = phones.map((_,i)=>Math.max(.01, prediction[result.length+i]));
    const sum = weights.reduce((a,b)=>a+b,0);
    if (!Number.isFinite(sum)) throw Error('Invalid phoneme duration prediction');
    let used = 0, cumulative = 0;
    for (const [j,weight] of weights.entries()) {
      cumulative += weight;
      const remaining = phones.length-1-j;
      const end = Math.max(used+1, Math.min(length-remaining,Math.round(length*cumulative/sum)));
      result.push(end-used);
      used = end;
    }
    // A very short final nasal can disappear into the trailing rest
    // ("phone" loses the n). Take a little from the sustained vowel.
    // At a phrase start give unvoiced stops time to open before the beat.
    // Never borrow frames from an adjacent syllable or a consonant cluster.
    if (phones.length===2) {
      const nasal = ['m','n','ng'].includes(phones[1]) && groups[index+1]?.phones[0]==='SP';
      const stop = phones[0]==='SP' && ['p','t','k'].includes(phones[1]);
      const min = stop ? Math.min(8,Math.floor(length*.4))
        : nasal ? Math.min(7,Math.floor(length*.24)) : 0;
      const extra = Math.max(0,min-result.at(-1));
      result[result.length-2] -= extra;
      result[result.length-1] += extra;
    }
  }
  return result;
}
