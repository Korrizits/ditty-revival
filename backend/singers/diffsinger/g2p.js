import { readFileSync } from 'node:fs';

// English grapheme-to-phoneme via CMUdict (ARPAbet, stress digits dropped;
// dict.stress keeps each word's vowel stresses), with a crude letter-based
// fallback for words the dictionary lacks.

const VOWELS = new Set(['aa', 'ae', 'ah', 'ao', 'aw', 'ax', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw']);

export function isVowel(ph) {
  return VOWELS.has(ph);
}

export function loadCmudict(path) {
  const dict = new Map();
  dict.stress = new Map();
  for (const line of readFileSync(path, 'utf8').split('\n')) {
    const m = line.match(/^([^\s(]+)(?:\(\d+\))?\s+(.+?)(?:\s+#.*)?$/);
    // Keep the first (most common) pronunciation of each word.
    if (m && !dict.has(m[1])) {
      dict.set(m[1], m[2].toLowerCase().replace(/\d/g, '').split(/\s+/));
      dict.stress.set(m[1], [...m[2].matchAll(/\d/g)].map((d) => Number(d[0])));
    }
  }
  return dict;
}

// Dictionary entries that are wrong ("memes" is listed as "mems").
const OVERRIDES = { memes: ['m', 'iy', 'm', 'z'] };

export function wordToPhonemes(dict, word) {
  const w = word.toLowerCase().replace(/[^a-z']/g, '');
  const hit = OVERRIDES[w] ?? dict.get(w) ?? dict.get(w.replace(/'/g, ''));
  if (hit) return hit;
  const phones = spellingToPhonemes(w.replace(/'/g, ''));
  return phones.length ? phones : ['ah'];
}

// Rough English letter-to-sound rules for words the dictionary lacks
// ("bestie", "tiktok", "rizz"): common spellings first, then single
// letters. Much better than one sound per letter, which sang "bestie" as
// "bes-ti-eh".
const SPELLINGS = [
  ['tion', 'sh ah n'], ['sion', 'zh ah n'], ['ture', 'ch er'], ['ough', 'ow'], ['augh', 'ao'], ['eigh', 'ey'],
  ['igh', 'ay'], ['tch', 'ch'], ['dge', 'jh'], ['air', 'eh r'], ['ear', 'ih r'],
  ['ch', 'ch'], ['sh', 'sh'], ['th', 'th'], ['ph', 'f'], ['wh', 'w'], ['ck', 'k'], ['ng', 'ng'], ['qu', 'k w'],
  ['ee', 'iy'], ['ea', 'iy'], ['oo', 'uw'], ['ou', 'aw'], ['oa', 'ow'], ['oi', 'oy'], ['oy', 'oy'], ['ai', 'ey'],
  ['ay', 'ey'], ['au', 'ao'], ['aw', 'ao'], ['ew', 'uw'], ['ei', 'ey'], ['ui', 'uw'],
  ['ar', 'aa r'], ['or', 'ao r'], ['er', 'er'], ['ir', 'er'], ['ur', 'er'],
];
const SHORT = { a: 'ae', e: 'eh', i: 'ih', o: 'aa', u: 'ah' };
const LONG = { a: 'ey', e: 'iy', i: 'ay', o: 'ow', u: 'uw' };
const CONSONANT = { b: 'b', d: 'd', f: 'f', h: 'hh', j: 'jh', k: 'k', l: 'l', m: 'm', n: 'n', p: 'p', q: 'k', r: 'r', s: 's', t: 't', v: 'v', w: 'w', z: 'z' };
const isV = (ch) => 'aeiou'.includes(ch);

export function spellingToPhonemes(w) {
  const out = [];
  let i = 0;
  if (/^kn/.test(w) || /^wr/.test(w)) i = 1;
  while (i < w.length) {
    const rest = w.slice(i);
    const end = w.length - i;
    // ey / ie / ue / ow at the very end
    if (end === 2 && (rest === 'ey' || rest === 'ie')) { out.push('iy'); break; }
    if (end === 2 && rest === 'ue') { out.push('uw'); break; }
    if (end === 2 && rest === 'ow') { out.push('ow'); break; }
    const sp = SPELLINGS.find(([s]) => rest.startsWith(s));
    if (sp) {
      out.push(...sp[1].split(' '));
      i += sp[0].length;
      continue;
    }
    const ch = w[i];
    const next = w[i + 1];
    if (isV(ch)) {
      // Magic e: "vibe", "cute" (vowel, one consonant, final e).
      if (next && !isV(next) && next !== 'w' && next !== 'x' && w[i + 2] === 'e' && i + 3 === w.length) {
        out.push(LONG[ch], ...(next === 'c' ? ['s'] : next === 'g' ? ['jh'] : [CONSONANT[next] ?? next]));
        break;
      }
      // A final e after a consonant is silent.
      if (ch === 'e' && i === w.length - 1 && out.length) break;
      out.push(SHORT[ch]);
    } else if (ch === 'y') {
      if (i === 0 && next && isV(next)) out.push('y');
      else if (i === w.length - 1) out.push(out.some((p) => isVowel(p)) ? 'iy' : 'ay');
      else out.push('ih');
    } else if (ch === 'h' && i === w.length - 1 && out.length) {
      // silent final h ("bruh")
    } else if (ch === 'c') out.push(next && 'eiy'.includes(next) ? 's' : 'k');
    else if (ch === 'g') out.push(next && 'eiy'.includes(next) ? 'jh' : 'g');
    else if (ch === 'x') out.push('k', 's');
    else if (CONSONANT[ch]) out.push(CONSONANT[ch]);
    // A doubled consonant is one sound ("rizz").
    i += next === ch && !isV(ch) ? 2 : 1;
  }
  return out;
}

// Splits a word's phonemes into syllables of { onset, vowel, coda }.
// Consonants between vowels become the next syllable's onset; consonants
// after the last vowel are the final syllable's coda.
export function splitSyllables(phonemes) {
  const syllables = [];
  let pending = [];
  for (const ph of phonemes) {
    if (isVowel(ph)) {
      syllables.push({ onset: pending, vowel: ph, coda: [] });
      pending = [];
    } else {
      pending.push(ph);
    }
  }
  if (syllables.length === 0) return [{ onset: [], vowel: 'ah', coda: pending }];
  syllables[syllables.length - 1].coda = pending;
  return syllables;
}
