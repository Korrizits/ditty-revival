import { createHash } from 'node:crypto';
import { analyzeText } from './syllables.js';
import { buildScore } from './melody.js';
import { findTrack, getChords, resolvePattern } from './songs.js';
import { melodyOffsetBeats, transposeChord } from './music.js';
import { FILL_SEC, WORD_SHARE, fillArrangement, melodyCapacity } from './arrange.js';

// Ditty clips ended on a ~3.5 s card showing the whole message while the
// backing track played out (REFERENCE_ANALYSIS.md section 3).
export const OUTRO_SEC = Number(process.env.OUTRO_SEC ?? 3.5);

export function renderId(songId, text, cleanText) {
  return createHash('sha1').update(`${songId}\n${text}\n${cleanText ?? ''}`).digest('hex').slice(0, 16);
}

// Everything one render needs: the parsed text, the sung score and the
// patterns Ditty's rules would have picked.
export function planRender(song, text, cleanText) {
  // The client sends both; the filtered text is what gets sung.
  const sungText = cleanText || text;
  const words = analyzeText(sungText);
  const numSyllables = words.reduce((n, w) => n + w.syllables.length, 0);

  const vocal = findTrack(song, 'SynthVocal');
  const backing = findTrack(song, 'ZyaClip');
  const maxSyllables = vocal?.maxSyllables ?? numSyllables;
  // The count-in eats into the fill time so clips stay ~16 s.
  const introSec = (melodyOffsetBeats(song.melody) * 60) / song.melody.tempo;
  // Notes to fill; repeated words take up to WORD_SHARE of them and held
  // (melisma) notes the rest. Holds are capped in length, so when they
  // can't use their share, more words are repeated instead.
  const target = melodyCapacity(song.melody, Math.max(4, FILL_SEC - introSec));
  let sungWords;
  let score;
  for (const share of [WORD_SHARE, 0.85, 0.95, 1]) {
    sungWords = fillArrangement(words, Math.min(maxSyllables, Math.round(target * share)));
    score = buildScore(song, sungWords, maxSyllables, target);
    if (score.notes.length >= 0.9 * target) break;
  }

  return {
    id: renderId(song._id, text, cleanText),
    song,
    sungText,
    // The message as typed, and the words actually sung (with repeats).
    messageWords: words,
    words: sungWords,
    numSyllables,
    score,
    totalSec: score.durationSec + OUTRO_SEC,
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
