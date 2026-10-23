// Heuristic English syllabifier. Ditty's real counter ran server-side and is
// not recoverable from the APK; swap this for a CMUdict-backed one later.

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
  // said as letters even though they contain a vowel letter
  omg: 'O M G', fyi: 'F Y I', wtf: 'W T F', lmk: 'L M K', lmao: 'L M A O',
};

const VOWEL_LETTERS = /[aeiouy]/i;
// Words with no vowel letters that are said, not spelled.
const SAID = new Set(['hmm', 'hm', 'mm', 'mmm', 'shh', 'sh', 'psst', 'pst', 'brr', 'grr', 'tsk', 'pfft', 'hmph', 'zzz', 'nth']);

// Expands one typed token into the words to sing: texting spellings become
// words, and other all-consonant tokens ("omg", "brb") are spelled out.
export function expandToken(token) {
  const key = token.toLowerCase();
  if (TEXTING[key]) return TEXTING[key].split(' ');
  if (key.length > 1 && /^[a-z]+$/.test(key) && !VOWEL_LETTERS.test(key) && !SAID.has(key)) return [...key.toUpperCase()];
  return [token];
}

// Tokenize a message into words with their syllables and phrase-end markers.
export function analyzeText(text) {
  const words = [];
  const re = /([A-Za-z0-9']+)([^A-Za-z0-9']*)/g;
  let m;
  while ((m = re.exec(text)) !== null) {
    const parts = expandToken(m[1]);
    parts.forEach((part, i) => {
      const syllables = syllabifyWord(part);
      if (syllables.length === 0) syllables.push(part.toLowerCase());
      words.push({
        word: part,
        syllables,
        // A comma, period, etc. after the word marks a breath.
        breathMark: i === parts.length - 1 && /[,.;:!?]/.test(m[2]),
      });
    });
  }
  return words;
}
