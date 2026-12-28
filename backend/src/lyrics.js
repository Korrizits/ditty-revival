import { readFileSync } from 'node:fs';
import { analyzeText } from './syllables.js';
import { spanishWords } from './spanish.js';
import { customWords, isVowel, spellingToPhonemes } from './synth/g2p.js';

// The timing process only needs vowel stresses. Leave the full phoneme
// dictionary in the audio worker.
let stresses;
function loadStresses() {
  const raw = readFileSync(new URL('../assets/english/cmudict.dict', import.meta.url), 'utf8');
  const entries = new Map();
  for (const line of raw.split('\n')) {
    const end = line.indexOf(' ');
    if (end < 1) continue;
    const word = line.slice(0,end);
    if (entries.has(word)) continue;
    const pattern = line.slice(end).split('#')[0].match(/[012]/g);
    if (pattern) entries.set(word,pattern.join(''));
  }
  for (const [word,entry] of customWords) entries.set(word,entry.stress.join(''));
  return entries;
}

// Local context distinguishes common readings in short messages. Never
// carry a clue such as "please" across a phrase break. The original word
// stays on screen and the chosen CMUdict key travels with any repeats.
function readingFor(token, i, words) {
  if (token.reading) return token.reading;
  const word = token.word.toLowerCase();
  const before = words[i-1];
  const prev = before?.breathMark ? '' : before?.word.toLowerCase() ?? '';
  const next = token.breathMark ? '' : words[i+1]?.word.toLowerCase() ?? '';
  const modifier = /^(a|the|this|that|my|your|his|her|their|its|our|some|new|old|favorite|last|first|best)$/;
  let alternate = false;
  switch (word) {
    case 'live':
      alternate = !/^(music|band|show|stream|concert|video|performance|tv|recording|from|wire|audience|radio)$/.test(next)
        && (/^(i|we|you|they|to|can|will|would|could|still|not|never|long|people|wanna|just|always|must)$/.test(prev)
          || /^(here|there|forever|together|alone|without|near|with|happily)$/.test(next));
      break;
    case 'lives': alternate = modifier.test(prev) || /^(two|three|nine|many|saved|saving|cats)$/.test(prev); break;
    case 'bass': alternate = !/^(catch|caught|sea|striped|largemouth|smallmouth|fishing)$/.test(prev) && !/^(fishing|fish)$/.test(next); break;
    case 'lead': alternate = !/^(pencil|heavy|molten)$/.test(prev) && !/^(poisoning|paint|pipes|pipe|metal)$/.test(next); break;
    case 'record': alternate = modifier.test(prev) || /^(world|broken|vinyl|gold|platinum)$/.test(prev) || /^(player|label|deal|store|shop)$/.test(next); break;
    case 'read':
      alternate = !/^(have|has|had|already|just|never|finally|finished|yesterday|last|i've|you've|we've)$/.test(prev)
        && !/^(yesterday|last)$/.test(next)
        && (/^(to|can|should|would|could|will|please|must|let's|don't|gonna|wanna|and|always|usually|every|i'll|you'll)$/.test(prev) || !prev);
      break;
    case 'use': alternate = !modifier.test(prev) && !/^(no|good|bad|any|of)$/.test(prev) && next !== 'of'; break;
    case 'close': alternate = /^(the|a|this|that|your|my|his|her|their|our|it|them|up)$/.test(next) && !/^(too|so|very|really|quite)$/.test(prev); break;
    case 'perfect': alternate = !/^(to|will|must|can|should|could)$/.test(prev); break;
    case 'wind': alternate = !/^(up|down|around|it|me|back)$/.test(next); break;
    case 'tears': alternate = !/^(up|apart|through|down|it|me)$/.test(next); break;
    case 'tear': alternate = modifier.test(prev) || /^(shed|single|one|cry)$/.test(prev); break;
    case 'ai': alternate = true; break;
  }
  return alternate ? word+'(2)' : word;
}

// Some text messages extend a vowel ("soooo"). Only collapse a run if the
// result is a dictionary word. The timing text still shows the typed word.
export function pronunciation(word) {
  stresses ??= loadStresses();
  const key = word.toLowerCase();
  const choices = [key, key.replace(/'/g,''), key.replace(/([a-z])\1{2,}/g,'$1'), key.replace(/([a-z])\1{2,}/g,'$1$1')];
  for (const reading of choices) {
    const pattern = stresses.get(reading);
    if (pattern) return { reading, pattern };
  }
  const count = spellingToPhonemes(choices[1]).filter(isVowel).length;
  return { reading:key, pattern:'1' + '0'.repeat(Math.max(0,count-1)) };
}

function fitSpelling(parts, count) {
  const out = [...parts];
  // Most disagreements are silent endings such as games, danced or memes.
  while (out.length > count) out.splice(-2,2,out.slice(-2).join(''));
  while (out.length < count) {
    let index = 0;
    for (let i=1; i<out.length; i++) if (out[i].length>out[index].length) index=i;
    const word = out[index];
    if (word.length < 2) {
      // Single letters such as W can still occupy several notes.
      out.push(word);
      continue;
    }
    const cut = Math.ceil(word.length/2);
    out.splice(index,1,word.slice(0,cut),word.slice(cut));
  }
  return out;
}

// Plan one primary note per actual sung vowel. A visual word remains one
// timing event even when its spelling, pronunciation and beat count differ.
export function analyzeLyrics(text, language = 'en') {
  if (language === 'es') return spanishWords(text).map(token => ({
    ...token, syllables:fitSpelling([token.word.toLowerCase()],token.stress.length),
  }));
  return analyzeText(text).map((token,i,words) => {
    const { reading, pattern } = pronunciation(readingFor(token,i,words));
    return { ...token, reading, stress:pattern, syllables: fitSpelling(token.syllables, pattern.length) };
  });
}
