import { spokenInput } from './text.js';
import { expandNumbers, readNumber } from './numbers.js';

// Split the spelling into display fragments first. The delivery planner in
// lyrics.js then reconciles those fragments with the singer's pronunciation.

const VOWELS = 'aeiouy';

function isVowel(ch) {
  return VOWELS.includes(ch);
}

// Split one word into singable chunks, e.g. "twinkle" -> ["twin", "kle"].
export function syllabifyWord(word) {
  const w = word.toLowerCase().replace(/[^a-z']/g, '');
  if (!w) return [];

  // Consonant + "le" ending ("little", "twinkle") is its own syllable, and a
  // trailing silent "e" ("cake") is not a vowel.
  const leEnding = w.length > 2 && w.endsWith('le') && !isVowel(w[w.length - 3]);
  const silentE = !leEnding && w.length > 2 && w.endsWith('e') && !isVowel(w[w.length - 2]);
  const body = leEnding ? w.slice(0, -2) : silentE ? w.slice(0, -1) : w;

  const nuclei = [];
  for (let i = 0; i < body.length; i++) {
    if (isVowel(body[i]) && (i === 0 || !isVowel(body[i - 1]))) nuclei.push(i);
  }
  if (leEnding) nuclei.push(w.length - 2);
  if (nuclei.length <= 1) return [w];

  // Cut between nuclei: keep one consonant with the following syllable.
  const parts = [];
  let start = 0;
  for (let k = 1; k < nuclei.length; k++) {
    let end = nuclei[k];
    while (end > nuclei[k - 1] + 1 && !isVowel(w[end - 1])) end--;
    const consonants = nuclei[k] - end;
    const cut = consonants > 1 ? end + 1 : end;
    parts.push(w.slice(start, cut));
    start = cut;
  }
  parts.push(w.slice(start));
  return parts.filter(Boolean);
}

export function countSyllables(word) {
  return Math.max(1, syllabifyWord(word).length);
}

// Texting spellings, sung as the words they stand for. Contractions typed
// without the apostrophe aren't in the pronouncing dictionary ("youre" came
// out "ee-ah-uh-reh"), and "im" is a real but different word there.
const TEXTING = {
  dont: "don't", cant: "can't", wont: "won't", im: "I'm", ive: "I've", youre: "you're", youve: "you've", youll: "you'll",
  theyre: "they're", theyve: "they've", theyll: "they'll", thats: "that's", whats: "what's", wheres: "where's", whos: "who's",
  hows: "how's", theres: "there's", heres: "here's", isnt: "isn't", arent: "aren't", wasnt: "wasn't", werent: "weren't",
  didnt: "didn't", doesnt: "doesn't", hasnt: "hasn't", havent: "haven't", hadnt: "hadn't", couldnt: "couldn't",
  wouldnt: "wouldn't", shouldnt: "shouldn't", aint: "ain't", hes: "he's", shes: "she's", yall: "y'all", ima: "I'm gonna",
  u: 'you', ur: 'your', r: 'are', ya: 'you', pls: 'please', plz: 'please', thx: 'thanks', ty: 'thank you', bc: 'because',
  cuz: 'because', bday: 'birthday', ppl: 'people', tho: 'though', thru: 'through', rn: 'right now', idk: "I don't know",
  ily: 'I love you', ilysm: 'I love you so much', bf: 'boyfriend', gf: 'girlfriend', nvm: 'never mind',
  cya: 'see ya', ikr: 'I know right', omw: 'on my way', hbd: 'happy birthday', btw: 'by the way',
  tbh: 'to be honest', ngl: 'not gonna lie', ttyl: 'talk to you later', wyd: 'what are you doing',
  idc: "I don't care", tysm: 'thank you so much', txt: 'text', sry: 'sorry', msg: 'message',
  imma: "I'm gonna", tmrw: 'tomorrow', abt: 'about', bcuz: 'because', ofc: 'of course',
  // said as letters even though they contain a vowel letter
  omg: 'O M G', fyi: 'F Y I', wtf: 'W T F', lmk: 'L M K', lmao: 'L M A O',
};

const VOWEL_LETTERS = /[aeiouy]/i;
// Words with no vowel letters that are said, not spelled.
const SAID = new Set(['hmm', 'hm', 'mm', 'mmm', 'shh', 'sh', 'psst', 'pst', 'brr', 'grr', 'tsk', 'pfft', 'hmph', 'zzz', 'nth', 'bffs', 'dms']);
const TITLES = new Map([['mr','mister'],['mrs','missus'],['ms','miss'],['dr','doctor'],['prof','professor']]);

// Expands one typed token into the words to sing: texting spellings become
// words, and other all-consonant tokens ("omg", "brb") are spelled out.
export function expandToken(token) {
  const key = token.toLowerCase();
  if (/^\d+$/.test(token)) return readNumber(token);
  if (Object.hasOwn(TEXTING, key)) {
    const phrase = token.length > 1 && token === token.toUpperCase() ? TEXTING[key].toUpperCase() : TEXTING[key];
    return phrase.split(' ');
  }
  if (key.length > 1 && /^[a-z]+$/.test(key) && !VOWEL_LETTERS.test(key) && !SAID.has(key)) return [...key.toUpperCase()];
  return [token];
}

// Tokenize a message into words with their syllables and phrase-end markers.
export function analyzeText(text) {
  const words = [];
  text = spokenInput(expandNumbers(text));
  const re = /([AP]\.M\.|[A-Za-z]+(?:'[A-Za-z]+)*|[0-9]+)([^A-Za-z0-9]*)/gi;
  let m;
  while ((m = re.exec(text)) !== null) {
    // A time marker is one word with two sung vowels. Repeating its
    // second initial on its own loses the sense of the phrase.
    const time = m[1].includes('.');
    const title = /^\.?[ \t]+$/.test(m[2]) && /[a-z]/i.test(text[re.lastIndex] || '') && TITLES.get(m[1].toLowerCase());
    const parts = title ? [m[1]] : time ? [m[1].replaceAll('.','').toUpperCase()] : expandToken(m[1]);
    const prefix = text[m.index-1];
    const letters = parts.length>1 && parts.every(w=>/^[A-Z]$/.test(w));
    parts.forEach((part, i) => {
      const syllables = syllabifyWord(part);
      if (syllables.length === 0) syllables.push(part.toLowerCase());
      words.push({
        word: part,
        ...(title ? {reading:title} : time ? {reading:m[1].toLowerCase()} : {}),
        ...(!i && (prefix==='#' || prefix==='@') ? {display:prefix+part} : {}),
        ...(letters && part==='A' ? {reading:'ay'} : {}),
        syllables,
        // A comma, period, etc. after the word marks a breath.
        breathMark: !title && i === parts.length - 1 && /[,.;:!?\n]/.test(m[2]),
      });
    });
  }
  return words;
}
