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
    // Preserve numbered alternatives such as live(2). The planner
    // chooses the reading before arranging repetitions of a word.
    const m = line.match(/^(\S+)\s+(.+?)(?:\s+#.*)?$/);
    if (m && !dict.has(m[1])) {
      dict.set(m[1], m[2].toLowerCase().replace(/\d/g, '').split(/\s+/));
      dict.stress.set(m[1], [...m[2].matchAll(/\d/g)].map((d) => Number(d[0])));
    }
  }
  for (const [word, entry] of customWords) {
    dict.set(word,entry.phones);
    dict.stress.set(word,entry.stress.map(Number));
  }
  return dict;
}

// Shared by the timing planner and the phoneme dictionary. Keep stress
// marks on the vowels so that both agree on the syllables of a new word.
export const customWords = new Map();
for (const [word, sounds] of Object.entries({
  memes:'m iy1 m z', bae:'b ey1', roblox:'r ow1 b l aa2 k s',
  uwu:'uw1 w uw2', skibidi:'s k ih1 b ih0 d iy0',
  youtuber:'y uw1 t uw2 b er0', youtubers:'y uw1 t uw2 b er0 z',
  gif:'g ih1 f', gifs:'g ih1 f s', lolz:'l ao1 l z',
  tiktok:'t ih1 k t aa2 k', tiktoks:'t ih1 k t aa2 k s', yeet:'y iy1 t',
  boi:'b oy1', bruh:'b r ah1', oof:'uw1 f', noob:'n uw1 b', noobs:'n uw1 b z',
  emoji:'ih0 m ow1 jh iy0', emojis:'ih0 m ow1 jh iy0 z', luv:'l ah1 v',
  vibing:'v ay1 b ih0 ng', lofi:'l ow1 f ay2', livestream:'l ay1 v s t r iy2 m',
  dittys:'d ih1 t iy0 z', remix:'r iy1 m ih2 k s',
  vlog:'v l aa1 g', vlogs:'v l aa1 g z', vlogger:'v l aa1 g er0', bestie:'b eh1 s t iy0',
  bffs:'b iy1 eh2 f eh2 f z', dms:'d iy1 eh2 m z',
  irl:'ay2 aa2 r eh1 l', pov:'p iy2 ow2 v iy1', diy:'d iy2 ay2 w ay1',
  asmr:'ey2 eh2 s eh2 m aa1 r', xoxo:'eh2 k s ow2 eh2 k s ow1',
  afk:'ey2 eh2 f k ey1', aka:'ey2 k ey2 ey1',
})) {
  customWords.set(word,{phones:sounds.replace(/\d/g,'').split(' '),stress:sounds.match(/\d/g)});
}

export function wordToPhonemes(dict, word) {
  const full = word.toLowerCase();
  if (dict.has(full)) return dict.get(full);
  if (full==='a.m.' || full==='p.m.') return full==='a.m.'?['ey','eh','m']:['p','iy','eh','m'];
  const w = full.replace(/[^a-z']/g, '');
  const hit = dict.get(w) ?? dict.get(w.replace(/'/g, '')) ?? customWords.get(w)?.phones;
  if (hit) return hit;
  const phones = spellingToPhonemes(w.replace(/'/g, ''));
  return phones.length ? phones : ['ah'];
}

// Rough English letter-to-sound rules for words the dictionary lacks
// ("rizz", for example): common spellings first, then single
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
