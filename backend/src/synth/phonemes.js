import { splitSyllables, wordToPhonemes } from './g2p.js';
import { approximateSpanish } from '../spanish.js';

// Groups the score's notes by word and gives each note its phonemes.
// Melisma notes (note.hold) carry on the syllable before them. Over the
// other notes: when a word has more dictionary syllables than notes, the
// extra syllables share the last note; with fewer, the vowel is held across
// the extra notes. A held syllable's coda moves to the last note it spans.
// Syllables carry the dictionary stress (0-2) when known.
export function assignPhonemes(dict, notes, spanishBank = false) {
  const byWord = new Map();
  for (const n of notes) {
    if (!byWord.has(n.wordIndex)) byWord.set(n.wordIndex, []);
    byWord.get(n.wordIndex).push(n);
  }
  const assigned = [];
  for (const wordNotes of byWord.values()) {
    const word = wordNotes[0].reading ?? wordNotes[0].word ?? wordNotes[0].lyric;
    const direct = wordNotes[0].phones;
    const stress = direct ? wordNotes.filter(n => !n.hold).map(n=>Number(n.stress)) : wordStress(dict, word);
    const phones = direct ? (spanishBank ? direct : approximateSpanish(direct)) : wordToPhonemes(dict, word);
    const syllables = splitSyllables(phones).map((s, j) => (stress?.[j] != null ? { ...s, stress: stress[j] } : s));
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
  if (dict.stress?.has(word)) return dict.stress.get(word);
  const w = String(word).toLowerCase().replace(/[^a-z']/g, '');
  return dict.stress?.get(w) ?? dict.stress?.get(w.replace(/'/g, ''));
}
