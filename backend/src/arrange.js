// Ditty stretched short messages to fill the song by repeating words. In the
// reference renders the word that ends each sentence is sung again and again
// ("...THE BANANA BANANA BANANA. ANGRY CAT NO BANANA BANANA BANANA BANANA",
// "BEE BEE BEE"), and the rest of the time goes to held, melismatic notes
// (melody.js). Very short messages get the whole phrase again.
export const FILL_SEC = Number(process.env.FILL_SEC ?? 12);

// Share of the melody's notes that sung words (with repeats) may take. The
// rest are held notes, so the singing breathes instead of rattling off one
// syllable per note.
export const WORD_SHARE = 0.75;

// Words not worth repeating when they happen to end a sentence: Ditty
// repeated the content word ("BANANA", "BEE"), not "the" or "them".
const FILLER = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'from', 'by', 'as', 'if', 'so', 'too', 'much', 'very',
  'is', 'are', 'was', 'were', 'be', 'am', 'do', 'does',
  'i', 'me', 'my', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it', 'its', 'we', 'us', 'our', 'they', 'them', 'their', 'this', 'that',
]);

const syllableCount = (words, reps) => words.reduce((n, w, i) => n + w.syllables.length * reps[i], 0);

// How many syllables the melody can hold within `seconds`, looping the tune.
export function melodyCapacity(melody, seconds) {
  const spb = 60 / melody.tempo;
  let t = 0;
  let count = 0;
  for (let i = 0; t < seconds; i = (i + 1) % melody.notes.length) {
    const [midi, beats] = melody.notes[i];
    if (midi != null) count++;
    t += beats * spb;
  }
  return count;
}

// Sentences (runs of word indices ending at a breath mark), and the word of
// each that gets repeated: its last word, or the last one that isn't filler.
export function keyWords(words) {
  const keys = [];
  let start = 0;
  words.forEach((w, i) => {
    if (!w.breathMark && i < words.length - 1) return;
    let k = i;
    while (k > start && FILLER.has(words[k].word.toLowerCase())) k--;
    keys.push(k);
    start = i + 1;
  });
  return keys;
}

// Returns the words to sing, with repeats, using at most `target` syllables.
// Messages already at or over the target are returned unchanged.
export function fillArrangement(words, target) {
  if (!words.length || syllableCount(words, words.map(() => 1)) >= target) return words;

  const reps = words.map(() => 1);
  const add = (i, n) => {
    reps[i] += n;
    if (syllableCount(words, reps) > target) {
      reps[i] -= n;
      return false;
    }
    return true;
  };

  // Each sentence's key word three times, the last one four.
  const keys = keyWords(words);
  for (const k of keys) add(k, 2);
  add(keys.at(-1), 1);

  const once = expand(words, reps);
  const out = [...once];
  let used = syllableCount(words, reps);
  // Very short messages: the whole (repeated) phrase again, while it fits
  // (a little over is fine: there are just fewer held notes), with a breath
  // between the passes.
  const phrase = syllableCount(words, reps);
  while (used < target * 0.6 && used + phrase <= target * 1.15) {
    out[out.length - 1] = { ...out[out.length - 1], breathMark: true };
    out.push(...once.map((w) => ({ ...w, repeat: true })));
    used += phrase;
  }
  return out;
}

function expand(words, reps) {
  return words.flatMap((w, i) =>
    Array.from({ length: reps[i] }, (_, k) => ({
      ...w,
      repeat: k > 0,
      breathMark: k === reps[i] - 1 ? w.breathMark : false,
    })),
  );
}
