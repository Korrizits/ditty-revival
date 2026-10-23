import { autoTranspose, melodyOffsetBeats } from './music.js';

// Builds the sung score for a message: syllables fitted to the song's melody
// template. This stands in for Ditty's pre-authored "Pattern/N" melodies,
// which were never shipped in the APK.

// A phrase ends on a note followed by a rest, a note of 2+ beats, or the
// tune's last note.
export function phraseEnd(template, i) {
  const len = template.notes.length;
  const [, beats] = template.notes[i % len];
  return beats >= 2 || template.notes[(i + 1) % len][0] == null || i % len === len - 1;
}

// Syllable i sings the template's next note with its own rhythm, looping the
// tune when the message is longer than the melody. `[null, beats]` entries
// are rests: they take time but no syllable.
//
// Up to `spare` extra notes become melismas: syllable s may be held over up
// to holds(s) following notes, gliding between their pitches, for at most
// maxBeats(s) beats in all. A hold never runs past the end of a melody
// phrase, so a held sentence-final syllable carries the line to its cadence
// and the next sentence starts a new phrase.
export function fitMelody(template, numSyllables, { spare = 0, holds = () => 0, maxBeats = () => Infinity } = {}) {
  if (!template.notes.some(([midi]) => midi != null)) throw new Error('Melody has no notes');
  const len = template.notes.length;
  const n = Math.max(1, numSyllables);
  const notes = [];
  let at = 0;
  let i = 0;
  let budget = spare;
  for (let s = 0; s < n; i++) {
    const [midi, beats] = template.notes[i % len];
    if (midi == null) {
      at += beats;
      continue;
    }
    notes.push({ midi, startBeat: at, beats, syllable: s });
    at += beats;
    let h = Math.min(budget, holds(s));
    let held = beats;
    while (h > 0 && !phraseEnd(template, i)) {
      const [m, b] = template.notes[(i + 1) % len];
      if (held + b > maxBeats(s)) break;
      i++;
      notes.push({ midi: m, startBeat: at, beats: b, syllable: s, hold: true });
      at += b;
      held += b;
      h--;
      budget--;
    }
    s++;
  }
  const last = notes[notes.length - 1];
  return { tempo: template.tempo, totalBeats: last.startBeat + last.beats, notes };
}

// Who gets the spare notes: every sentence's last syllable first (held up
// to the end of its phrase, like Ditty's long final "BANANA"); then, from
// what's left, the message's first syllable and each sentence's first;
// then one-syllable words. Within a tier the holds are spread evenly over
// the message. Other syllables aren't held: a long note on an unstressed
// syllable ("de-" in "deserve") is what makes a word hard to follow.
const HOLD_TIERS = [
  (s, i) => (i === 0 ? 2 : s.sentenceStart ? 1 : 0),
  (s) => (s.firstInWord && s.lastInWord ? 1 : 0),
];

// Longest a held syllable may last: long holds keep the words hard to
// follow, except a sentence's last syllable, which can ring out.
const MAX_HOLD_SEC = 1;
const MAX_FINAL_HOLD_SEC = 2;

function planHolds(template, sung, spare) {
  const caps = sung.map((s) => (s.sentenceEnd ? 3 : 0));
  const maxBeats = (s) => ((sung[s].sentenceEnd ? MAX_FINAL_HOLD_SEC : MAX_HOLD_SEC) * template.tempo) / 60;
  const fit = () => fitMelody(template, sung.length, { spare, holds: (s) => caps[s], maxBeats });
  let fitted = fit();
  for (const tier of HOLD_TIERS) {
    let left = spare - fitted.notes.filter((n) => n.hold).length;
    if (left <= 0) break;
    const eligible = sung.map((_, i) => i).filter((i) => !caps[i] && tier(sung[i], i) > 0);
    const stride = Math.max(1, eligible.length / left);
    for (let j = 0; j < eligible.length && left > 0; j += stride) {
      const i = eligible[Math.floor(j)];
      caps[i] = Math.min(left, tier(sung[i], i));
      left -= caps[i];
    }
    fitted = fit();
  }
  return fitted;
}

// Attaches syllables to notes and returns the score handed to a singer.
// `target` is how many notes the vocal should fill: notes the syllables
// don't need become melismas. melody.gate (0-1) sings only that fraction of
// each note, for a clipped delivery; melisma notes are always joined.
export function buildScore(song, words, maxSyllables, target = 0) {
  const syllables = [];
  words.forEach((w, wi) => {
    w.syllables.forEach((s, si) => {
      const last = si === w.syllables.length - 1;
      syllables.push({
        text: s,
        word: w.word,
        wordIndex: wi,
        lastInWord: last,
        firstInWord: si === 0,
        sentenceStart: si === 0 && (wi === 0 || words[wi - 1].breathMark),
        sentenceEnd: last && (w.breathMark || wi === words.length - 1),
      });
    });
  });
  const sung = syllables.slice(0, maxSyllables);
  const fitted = planHolds(song.melody, sung, Math.max(0, target - sung.length));
  const spb = 60 / fitted.tempo;
  const gate = song.melody.gate ?? 1;
  const transpose = autoTranspose(song.melody);
  const offset = melodyOffsetBeats(song.melody);

  return {
    tempo: fitted.tempo,
    spb,
    transpose,
    // Downbeat of the melody's first full bar (after intro and pickup).
    downbeatSec: (offset + (song.melody.pickup ?? 0)) * spb,
    durationSec: (offset + fitted.totalBeats) * spb,
    notes: fitted.notes.map((note, i) => {
      const syl = sung[note.syllable];
      const joined = fitted.notes[i + 1]?.hold;
      return {
        midi: note.midi + transpose,
        startBeat: note.startBeat + offset,
        beats: note.beats,
        lyric: syl?.text ?? 'la',
        word: syl?.word ?? 'la',
        wordIndex: syl?.wordIndex ?? -1,
        lastInWord: syl?.lastInWord ?? true,
        hold: note.hold ?? false,
        startSec: (note.startBeat + offset) * spb,
        durationSec: note.beats * spb * (joined ? 1 : gate),
      };
    }),
  };
}
