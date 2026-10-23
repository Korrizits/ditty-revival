import { splitSyllables, wordToPhonemes } from './g2p.js';

// Lead/tail silence around the vocal. Leading consonants borrow time from it.
export const PAD_SEC = 0.3;
// Ditty's delivery is clipped (0.1-0.25 s notes), so consonants stay short.
const CONSONANT_SEC = 0.035;

// Groups the score's notes by word and gives each note its phonemes.
// Melisma notes (note.hold) carry on the syllable before them. Over the
// other notes: when a word has more dictionary syllables than notes, the
// extra syllables share the last note; with fewer, the vowel is held across
// the extra notes. A held syllable's coda moves to the last note it spans.
// Syllables carry the dictionary stress (0-2) when known.
export function assignPhonemes(dict, notes) {
  const byWord = new Map();
  for (const n of notes) {
    if (!byWord.has(n.wordIndex)) byWord.set(n.wordIndex, []);
    byWord.get(n.wordIndex).push(n);
  }
  const assigned = [];
  for (const wordNotes of byWord.values()) {
    const word = wordNotes[0].word ?? wordNotes[0].lyric;
    const stress = wordStress(dict, word);
    const syllables = splitSyllables(wordToPhonemes(dict, word)).map((s, j) => (stress?.[j] != null ? { ...s, stress: stress[j] } : s));
    const groups = [];
    for (const note of wordNotes) {
      if (note.hold && groups.length) groups.at(-1).push(note);
      else groups.push([note]);
    }
    const m = groups.length;
    const k = syllables.length;
    const spans = [];
    if (k >= m) {
      // Syllables [from, to) start on group i; the last group takes the rest.
      groups.forEach((g, i) => {
        const from = Math.floor((i * k) / m);
        const to = i === m - 1 ? k : Math.floor(((i + 1) * k) / m);
        spans.push({ syls: syllables.slice(from, to), notes: g });
      });
    } else {
      // Syllable j starts on group first[j] and holds through the groups
      // before the next syllable's.
      const first = syllables.map((_, j) => Math.floor((j * m) / k));
      syllables.forEach((syl, j) => spans.push({ syls: [syl], notes: groups.slice(first[j], j === k - 1 ? m : first[j + 1]).flat() }));
    }
    for (const { syls, notes: ns } of spans) {
      const last = syls[syls.length - 1];
      if (ns.length === 1) {
        assigned.push({ note: ns[0], syllables: syls });
        continue;
      }
      assigned.push({ note: ns[0], syllables: [...syls.slice(0, -1), { ...last, coda: [] }] });
      ns.slice(1).forEach((note, i) => assigned.push({ note, syllables: [], hold: { coda: i === ns.length - 2 ? last.coda : [] } }));
    }
  }
  return assigned;
}

function wordStress(dict, word) {
  const w = String(word).toLowerCase().replace(/[^a-z']/g, '');
  return dict.stress?.get(w) ?? dict.stress?.get(w.replace(/'/g, ''));
}

// Builds contiguous phoneme segments, in seconds from the start of the
// padded audio: SP, then each note's phonemes, then SP.
export function buildSegments(assigned) {
  const segs = [];
  const push = (ph, start, end) => {
    if (end - start <= 1e-6) return;
    const last = segs[segs.length - 1];
    if (last && last.ph === ph && ph === 'SP' && Math.abs(last.end - start) < 1e-6) last.end = end;
    else segs.push({ ph, start, end });
  };

  let cursor = 0;
  let lastEnd = PAD_SEC;
  for (const { note, syllables, hold } of assigned) {
    const noteStart = PAD_SEC + note.startSec;
    const noteEnd = noteStart + note.durationSec;

    // Silence up to this note's start (and before the very first note).
    if (noteStart > cursor + 1e-6 && (segs.length === 0 || noteStart - lastEnd > 1e-6)) {
      push('SP', cursor, noteStart);
      cursor = noteStart;
    }

    if (hold) {
      // Melisma: the previous vowel carries on, then any held-back coda.
      const coda = hold.coda;
      const codaDur = Math.min(CONSONANT_SEC, (0.3 * note.durationSec) / Math.max(1, coda.length));
      const prev = segs[segs.length - 1];
      let t = noteEnd - coda.length * codaDur;
      if (prev) prev.end = t;
      for (const c of coda) {
        push(c, t, t + codaDur);
        t += codaDur;
      }
      cursor = lastEnd = noteEnd;
      continue;
    }

    // Each syllable gets an equal share of the note.
    const share = (noteEnd - noteStart) / syllables.length;
    syllables.forEach((syl, si) => {
      const sylStart = noteStart + si * share;
      const sylEnd = sylStart + share;

      // Onset consonants sit before the vowel, borrowing from what came before.
      const onsetDur = Math.min(CONSONANT_SEC, (0.4 * share) / Math.max(1, syl.onset.length));
      let t = sylStart - syl.onset.length * onsetDur;
      if (si === 0 && segs.length > 0) {
        // Shorten the previous phoneme to make room.
        const prev = segs[segs.length - 1];
        const room = Math.max(prev.start + 0.02, t);
        t = Math.min(sylStart, room);
        prev.end = t;
      }
      const onsetEach = syl.onset.length ? (sylStart - t) / syl.onset.length : 0;
      for (const c of syl.onset) {
        push(c, t, t + onsetEach);
        t += onsetEach;
      }

      const codaDur = Math.min(CONSONANT_SEC, (0.3 * share) / Math.max(1, syl.coda.length));
      const vowelEnd = sylEnd - syl.coda.length * codaDur;
      push(syl.vowel, sylStart, vowelEnd);
      let c0 = vowelEnd;
      for (const c of syl.coda) {
        push(c, c0, c0 + codaDur);
        c0 += codaDur;
      }
    });
    cursor = lastEnd = noteEnd;
  }
  push('SP', cursor, cursor + PAD_SEC);
  return segs;
}

// Converts segments to frame counts whose sum matches the total frame count
// exactly (rounding the cumulative boundaries, not each duration).
export function toFrames(segs, frameSec) {
  const durations = [];
  let prev = 0;
  for (const s of segs) {
    const boundary = Math.round(s.end / frameSec);
    durations.push(Math.max(1, boundary - prev));
    prev += durations[durations.length - 1];
  }
  return { durations, totalFrames: prev };
}

// Per-frame f0 (Hz) following the notes. Ditty's voice was hard-tuned: flat
// notes, near-instant steps (~20 ms) and no vibrato, so those are the
// defaults. Silence holds the neighboring pitch, since the acoustic model
// needs a continuous curve.
export function buildF0(notes, totalFrames, frameSec, { glideSec = 0.02, vibrato = false } = {}) {
  const midi = new Float64Array(totalFrames);
  const firstMidi = notes[0]?.midi ?? 60;
  midi.fill(firstMidi);
  for (const n of notes) {
    const a = Math.max(0, Math.floor((PAD_SEC + n.startSec) / frameSec));
    const b = Math.min(totalFrames, Math.ceil((PAD_SEC + n.startSec + n.durationSec) / frameSec));
    for (let f = a; f < b; f++) midi[f] = n.midi;
    for (let f = b; f < totalFrames; f++) midi[f] = n.midi; // hold into the tail
  }

  // Glide: moving average over glideSec in the semitone domain.
  const w = Math.max(0, Math.round(glideSec / 2 / frameSec));
  const smooth = new Float64Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) {
    let sum = 0;
    let cnt = 0;
    for (let j = f - w; j <= f + w; j++) {
      if (j >= 0 && j < totalFrames) {
        sum += midi[j];
        cnt++;
      }
    }
    smooth[f] = sum / cnt;
  }

  for (const n of vibrato ? notes : []) {
    if (n.durationSec < 0.4) continue;
    const a = Math.floor((PAD_SEC + n.startSec + 0.25) / frameSec);
    const b = Math.min(totalFrames, Math.floor((PAD_SEC + n.startSec + n.durationSec) / frameSec));
    for (let f = a; f < b; f++) {
      const t = (f - a) * frameSec;
      const depth = 0.25 * Math.min(1, t / 0.3);
      smooth[f] += depth * Math.sin(2 * Math.PI * 5.5 * t);
    }
  }

  const f0 = new Float32Array(totalFrames);
  for (let f = 0; f < totalFrames; f++) f0[f] = 440 * 2 ** ((smooth[f] - 69) / 12);
  return f0;
}
