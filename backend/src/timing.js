import { createHash } from 'node:crypto';
import { analyzeLyrics } from './lyrics.js';
import { buildScore } from './melody.js';
import { roleFor } from './voices.js';
import { findTrack, getChords, resolvePattern } from './songs.js';
import { melodyOffsetBeats, transposeChord } from './music.js';
import { FILL_SEC, WORD_SHARE, fillArrangement, fillRefrain, melodyCapacity, exactCapacity } from './arrange.js';

// Ditty clips ended on a ~3.5 s card showing the whole message while the
// backing track played out (REFERENCE_ANALYSIS.md section 3).
export const OUTRO_SEC = Number(process.env.OUTRO_SEC ?? 3.5);

export function renderId(songId, text, cleanText) {
  return createHash('sha1').update(`${songId}\n${text}\n${cleanText ?? ''}`).digest('hex').slice(0, 16);
}

// Use one octave for a complete arrangement so a new message cannot
// change its key or move individual notes across a register break.
export function vocalShift(song,voice,transpose) {
  // Source-pitch imports have already chosen a safe octave for the whole line.
  if (song.melody.pitch === 'source') return 0;
  if (!song.reference && !song.melody.exact) return voice.shift;
  const requested = Math.round(voice.shift/12)*12;
  if (song.melody.exact || !Number.isFinite(voice.register)) return requested;
  const pitches = song.melody.notes.filter(([m])=>m!=null).map(([m])=>m+transpose).sort((a,b)=>a-b);
  if (!pitches.length) return requested;
  const median = pitches[pitches.length>>1];
  const mean = pitches.reduce((a,b)=>a+b,0)/pitches.length;
  const octave = 12*Math.round((voice.register-(median+mean)/2)/12);
  if (pitches.at(-1)+octave>79 || pitches[0]+octave<43) return requested;
  return octave || 0;
}

// Distinguish short syllables from a single vowel held through a run of
// short notes. The latter wants a smooth pitch line, even at high tempo.
export function delivery(score,voice) {
  const lengths = score.notes.map(n => n.durationSec).sort((a,b) => a-b);
  const median = lengths[Math.floor(lengths.length/2)];
  const onsets = score.notes.filter(n => !n.hold);
  if (!onsets.length) return 'natural';
  const rate = onsets.length / (score.durationSec - onsets[0].startSec);
  const short = onsets.filter((n,i) => (onsets[i+1]?.startSec ?? score.durationSec) - n.startSec < .266);
  const melismatic = onsets.length < score.notes.length * .9;
  // Short repeats on an upbeat hook read as stepped speech. A word
  // stretched over the same fast backing still deserves its long glide.
  const hook = voice?.bank==='classic' && ['pop','power'].includes(voice.id)
    && score.tempo>=110 && !score.exact && rate>=2.5;
  const quick = short.length / onsets.length >= .46 && rate >= (melismatic ? 2.65 : 2.1);
  return hook || quick || rate >= 3.1 || median < .216 ? 'hardtune' : 'natural';
}

// Everything one render needs: the parsed text, the sung score and the
// patterns Ditty's rules would have picked.
export function planRender(song, text, cleanText, style = 'auto', voice = roleFor(song)) {
  // The client sends both; the filtered text is what gets sung.
  const sungText = cleanText || text;
  const words = analyzeLyrics(sungText, voice?.language);
  const numSyllables = words.reduce((n, w) => n + w.syllables.length, 0);

  const vocal = findTrack(song, 'SynthVocal');
  const backing = findTrack(song, 'ZyaClip');
  const exact = song.melody.exact && exactCapacity(song.melody);
  const maxSyllables = exact ? exact.limit : Math.max(vocal?.maxSyllables ?? 48, Math.min(90, numSyllables));
  // The count-in eats into the fill time so clips stay ~16 s.
  const introSec = (melodyOffsetBeats(song.melody) * 60) / song.melody.tempo;
  const cut = song.melody.cut;
  // Extended solo arrangements use the whole written score. Short
  // clips can stretch to fit dense messages without changing the tempo.
  const extended = cut==='extended';
  const whole = extended || song.melody.exact;
  const short = cut==='micro' || cut==='short';
  const fillSec = short ? Math.max(cut === 'micro' ? 6 : 9, Math.min(FILL_SEC, introSec + .2 * numSyllables)) : FILL_SEC;
  // Some original clips ran close to 20 seconds. Use that headroom for
  // dense lyrics instead of packing words into their shortest ornaments.
  const target = whole ? song.melody.notes.filter(([m]) => m != null).length
    : melodyCapacity(song.melody, Math.max(4, fillSec - introSec), Math.min(numSyllables,90), 16.3 - introSec);
  // Adding repetitions to an already fast passage makes the original
  // words harder to hear. Cap added words, never the typed message.
  const repeatTarget = exact ? exact.repeatTarget : Math.min(maxSyllables, Math.floor((fillSec-introSec)*2.85));
  // A written refrain specifies its target syllable count. An imported
  // grid always keeps its own note limits and explicit rests.
  const refrain = !song.melody.exact && song.melody.refrain;
  const sungWords = refrain ? fillRefrain(words,Math.min(refrain,target,maxSyllables),extended ? 32 : 12)
    : fillArrangement(words, Math.min(repeatTarget,Math.round(target * WORD_SHARE)));
  const score = buildScore(song, sungWords, maxSyllables, target);

  // A very short line on a slow tune may hit the hold limits early.
  // Sustain the last word through the cadence without adding another pass.
  if (!whole && words.length && score.durationSec < fillSec - 1.5) {
    const gap = fillSec - score.durationSec;
    const tail = score.notes.at(-1);
    tail.durationSec += Math.min(gap, 1.2);
    score.durationSec += Math.min(gap, 1.2);
  }
  // A held opening should keep its scoop even when the verse is fast.
  const pickup = refrain && numSyllables<=target;
  score.style = style === 'auto'
    ? (process.env.SINGING_STYLE ?? voice?.style ?? (pickup ? 'natural' : delivery(score,voice))) : style;
  score.voice = voice;
  if (voice) {
    // Keep a catalog song in its listed key across singer auditions.
    const shift = vocalShift(song,voice,score.transpose);
    score.vocalShift = shift;
    score.transpose += shift;
    for (const note of score.notes) {
      note.midi += shift;
      if (score.style === 'rap' && note.lastInWord && !note.hold) note.durationSec *= .81;
    }
  }

  // Keep the seed for the band and animation fixed between auditions.
  const take = voice || style !== 'auto'
    ? createHash('sha1').update([voice?.bank,voice?.layer,voice?.id,score.style].join('/')).digest('hex').slice(0, 8)
    : '';

  return {
    id: renderId(song._id, text, cleanText) + take,
    song,
    sungText,
    // The message as typed, and the words actually sung (with repeats).
    messageWords: words,
    words: sungWords,
    numSyllables,
    capacity:exact ? exact.limit : 90,
    score,
    totalSec: score.durationSec + (extended ? 1.58 : cut === 'micro' ? 2 : cut === 'short' ? 2.8 : OUTRO_SEC),
    patterns: {
      vocal: vocal ? resolvePattern(vocal, numSyllables) : null,
      backing: backing ? resolvePattern(backing, numSyllables) : null,
    },
    gains: {
      vocal: Number(vocal?.gain ?? 0.9),
      backing: Number(backing?.gain ?? 0.4),
    },
  };
}

// Same JSON shape as Ditty.ServiceAccessLayer.Mux.DataObjects.Timing.
export function toTiming(plan) {
  const { score, song } = plan;

  const words = plan.words
    .map((w, wi) => {
      const notes = score.notes.filter((n) => n.wordIndex === wi);
      if (notes.length === 0) return null; // cut off by maxSyllables
      const first = notes[0];
      const last = notes[notes.length - 1];
      return {
        word: w.word,
        ...(w.display ? {display:w.display} : {}),
        pos: 'NN', // placeholder: no part-of-speech tagger yet
        breathMark: w.breathMark,
        isEnd: false,
        startTime: round(first.startSec),
        endTime: round(last.startSec + last.durationSec),
        noteLength: round(first.durationSec),
      };
    })
    .filter(Boolean);
  if (words.length > 0) words[words.length - 1].isEnd = true;

  // Loop the progression through the vocal and the end-card outro, in the
  // key the melody was transposed to. Each pass of the progression is locked
  // to one pass of the melody (scaled to its length), so harmony and tune
  // stay in sync however many times the melody loops.
  const progression = getChords(song);
  const chordBeats = progression.reduce((s, c) => s + c.beats, 0);
  const melodyBeats = song.melody.notes.reduce((s, [, beats]) => s + beats, 0);
  const scale = chordBeats > 0 ? melodyBeats / chordBeats : 1;
  const chords = [];
  // The count-in (and any pickup notes) sits on the home chord; the
  // progression starts on the melody's first downbeat.
  let t = Math.min(score.downbeatSec, plan.totalSec);
  if (t > 0 && progression.length) chords.push({ chord: transposeChord(progression[0].chord, score.transpose), startTime: 0, endTime: round(t) });
  for (let i = 0; progression.length > 0 && t < plan.totalSec - 1e-9; i++) {
    const c = progression[i % progression.length];
    const end = Math.min(t + c.beats * scale * score.spb, plan.totalSec);
    chords.push({ chord: transposeChord(c.chord, score.transpose), startTime: round(t), endTime: round(end) });
    t = end;
  }

  return {
    tempo: score.tempo,
    spb: round(score.spb),
    id: plan.id,
    title: song.Song.title,
    voice: score.voice?.id,
    style: score.style,
    chords,
    text: plan.sungText,
    mood: song.Song.mood ?? '',
    words,
    // Not in the original Timing object; clients that don't know it ignore it.
    duration: round(plan.totalSec),
  };
}

function round(x) {
  return Math.round(x * 1000) / 1000;
}
