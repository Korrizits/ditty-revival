// Ditty stretched short messages to fill the song by repeating words. In the
// reference renders the word that ends each sentence is sung again and again
// ("...THE BANANA BANANA BANANA. ANGRY CAT NO BANANA BANANA BANANA BANANA",
// "BEE BEE BEE"), and the rest of the time goes to held, melismatic notes
// (melody.js). Very short messages get the whole phrase again.
export const FILL_SEC = Number(process.env.FILL_SEC ?? 12.2);

// Share of the melody's notes that sung words (with repeats) may take. The
// rest are held notes, so the singing breathes instead of rattling off one
// syllable per note.
export const WORD_SHARE = 0.85;

// Imported clips have fixed note times. Reserve at least 98 ms for each
// subdivision and keep the overall delivery under 7.5 syllables/second.
export const subdivisions = seconds => Math.max(1,Math.floor(seconds/.098));
export function exactCapacity(melody) {
  let seconds = 0, slots = 0;
  for (const [midi,beats] of melody.notes) {
    if (midi == null) continue;
    const duration = beats * 60 / melody.tempo;
    seconds += duration;
    slots += subdivisions(duration);
  }
  const limit = Math.max(1, Math.min(90,slots, Math.floor(7.5*seconds)));
  return {limit, repeatTarget:Math.min(limit, Math.round(4*seconds))};
}

// Words not worth repeating when they happen to end a sentence: Ditty
// repeated the content word ("BANANA", "BEE"), not "the" or "them".
const FILLER = new Set([
  'a', 'an', 'the', 'and', 'or', 'but', 'to', 'of', 'in', 'on', 'at', 'for', 'with', 'from', 'by', 'as', 'if', 'so', 'too', 'much', 'very',
  'is', 'are', 'was', 'were', 'be', 'am', 'do', 'does',
  'i', 'me', 'my', 'you', 'your', 'he', 'him', 'his', 'she', 'her', 'it', 'its', 'we', 'us', 'our', 'they', 'them', 'their', 'this', 'that',
]);

const syllableCount = (words, reps) => words.reduce((n, w, i) => n + w.syllables.length * reps[i], 0);

// Count the notes in a clip. When the written rests leave too little
// singing time, let a long message take a few more notes at the same
// tempo. Never extend a score just to fit added repetitions.
export function melodyCapacity(melody, seconds, required = 0, latest = seconds) {
  const spb = 60 / melody.tempo;
  let t = 0;
  let count = 0, slots = 0;
  for (let i = 0; t < seconds || slots < required; i = (i + 1) % melody.notes.length) {
    const [midi, beats] = melody.notes[i];
    if (t >= seconds && t + beats * spb > latest) break;
    if (midi != null) {
      count++;
      slots += subdivisions(beats * spb);
    }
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
    while (k > start && words[k].reading !== 'a.m.' && FILLER.has(words[k].word.toLowerCase())) k--;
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
  // For a short message, lead with the complete thought. A second
  // pass can emphasize its last word without crowding the first one.
  const originalCount = words.reduce((sum,w)=>sum+w.syllables.length,0);
  const fullCount = syllableCount(words,reps);
  if (words.length >= 4 && fullCount < target * .7 && fullCount + originalCount <= target * 1.12) {
    const verse = words.map((w,i) => ({...w, breathMark:w.breathMark||i===words.length-1}));
    return verse.concat(once.map(w=>({...w,repeat:true})));
  }
  const out = [...once];
  let used = fullCount;
  // Very short messages: the whole (repeated) phrase again, while it fits
  // (a little over is fine: there are just fewer held notes), with a breath
  // between the passes.
  const phrase = fullCount;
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

// Some fast hooks answer the opening line with a complete closing phrase.
// Prefer punctuation, then a conjunction or the start of a clause. A
// repeated word keeps its original reading and display spelling.
const conjunctions = new Set('and but so now because when then if while plus or y pero porque cuando entonces si'.split(' '));
const subjects = new Set('i you he she we they it my your our his her yo tú él ella mi su'.split(' '));
const lineLength = words=>words.reduce((n,w)=>n+w.syllables.length,0);

export function fillRefrain(words,capacity,minimum=12) {
  const length = lineLength(words);
  if (!length || length>=capacity*.85) return words;
  const out = [...words];
  let used = length;
  function answer(start,breath=true) {
    if (breath) out[out.length-1] = {...out.at(-1),breathMark:true};
    const line = words.slice(start);
    out.push(...line.map(w=>({...w,repeat:true})));
    used += lineLength(line);
  }

  // One or two words get short groups of about four syllables. Leave
  // the remaining notes for sustains and an instrumental response.
  const limit = Math.min(capacity,Math.max(minimum,3*length));
  if (length<=4) {
    const group = Math.max(1,Math.round(4/length));
    for (let pass=1; used+length<=limit; pass++) answer(0,pass%group===0);
    return out;
  }
  while (used+length<=limit && used<limit*.72) answer(0);
  if (used>=limit*.85) return out;

  // Find a complete ending that fits once, twice or three times. A
  // natural break is worth leaving a few extra notes to the last word.
  let best = Infinity, at = 0, copies = 0, count = 0;
  for (let i=words.length-1; i>0; i--) {
    count += words[i].syllables.length;
    if (count>limit-used) break;
    const word = words[i].word.toLowerCase();
    const boundary = words[i-1].breathMark ? 0 : conjunctions.has(word) ? .78 : subjects.has(word) ? 2.6 : 3.8;
    const lengthCost = count<3 ? 3.4 : .37*Math.max(0,count-10);
    for (let k=1; k<=3 && used+k*count<=limit; k++) {
      const slack = limit-used-k*count;
      const value = .57*slack + boundary + .72*(k-1) + lengthCost;
      if (value<best) { best=value; at=i; copies=k; }
    }
  }
  for (let i=0; i<copies; i++) answer(at);
  return out;
}
