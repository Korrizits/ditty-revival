import { spokenInput } from './text.js';

// Spanish spelling to the five steady vowels and consonants used by the
// Spanish recording set. Preserve written accents in both stress and text.
const nuclei = { a:'aa', e:'eh', i:'iy', o:'ow', u:'uw' };
const plain = c => c.normalize('NFD').replace(/\p{M}/gu,'');
const strong = c => /[aeoáéíóú]/.test(c);
const vowel = c => c != null && /[aeiouáéíóúü]/.test(c);
const glide = c => c === 'i' ? 'y' : 'w';

export function spanishReading(word) {
  const chars = word.toLowerCase().normalize('NFC').replace(/y$/, 'i');
  const phones = [];
  let count = 0, stress = -1;
  for (let i=0; i<chars.length; i++) {
    const c = chars[i], next = chars[i+1], pair = c + next;
    if (vowel(c)) {
      if (vowel(next) && !strong(c) && plain(next) !== plain(c)) {
        phones.push(glide(c));
        continue;
      }
      if (/[áéíóú]/.test(c)) stress = count;
      phones.push(nuclei[plain(c)]);
      count++;
      if (vowel(next) && !strong(next) && strong(c) && plain(next) !== plain(c)) {
        phones.push(glide(next));
        i++;
      }
      continue;
    }
    const front = ['e','é','i','í'].includes(next);
    if (pair === 'ch' || pair === 'll' || pair === 'rr') {
      phones.push(pair === 'll' ? 'yy' : pair);
      i++;
    } else if (pair === 'qu' || (pair === 'gu' && ['e','é','i','í'].includes(chars[i+2]))) {
      phones.push(c === 'q' ? 'k' : 'g');
      i++;
    } else if (c === 'g') phones.push(front ? 'x' : 'g');
    else if (c === 'c') phones.push(front ? 's' : 'k');
    else if (c === 'z' || c === 's') phones.push('s');
    else if (c === 'r') phones.push(i === 0 || /[lns]/.test(chars[i-1]) ? 'rr' : 'dx');
    else if (c === 'ñ') phones.push('ny');
    else if (c === 'x') phones.push('k', 's');
    else if (c === 'y') phones.push('yy');
    else if (c === 'b' || c === 'v') phones.push(i === 0 || /[mn]/.test(chars[i-1]) ? 'b' : 'vw');
    else if (c === 'j') phones.push('x');
    else if (c === 'd' || c === 't') phones.push(c+c);
    else if (/[fklmnpw]/.test(c)) phones.push(c);
  }
  if (!count) { phones.push('eh'); count = 1; }
  if (stress < 0) stress = Math.max(0,count - (/[aeiouns]$/.test(chars) && !word.toLowerCase().endsWith('y') ? 2 : 1));
  return { phones, pattern:'0'.repeat(stress) + '1' + '0'.repeat(count - stress - 1) };
}

// The bundled English recordings can also articulate the line locally,
// though their nearest phone for a tap or trill is a plain English r.
const equivalent = { dx:['r'], rr:['r'], ny:['n','y'], x:['hh'], yy:['y'], dd:['d'], tt:['t'], vw:['b'] };
export const approximateSpanish = phones => phones.flatMap(c => equivalent[c] ?? c);

const small = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciséis diecisiete dieciocho diecinueve veinte veintiuno veintidós veintitrés veinticuatro veinticinco veintiséis veintisiete veintiocho veintinueve'.split(' ');
const tens = 'treinta cuarenta cincuenta sesenta setenta ochenta noventa'.split(' ');
function number(token) {
  if (token.length>2 || token[0]==='0') return [...token].map(d=>small[Number(d)]);
  const n = Number(token);
  if (n<30) return [small[n]];
  const ten = tens[Math.floor(n/10)-3];
  return n%10 === 0 ? [ten] : [ten,'y',small[n%10]];
}

export function spanishWords(text) {
  const words = [];
  const re = /([a-záéíóúñü]+|[0-9]+)([^a-záéíóúñü0-9]*)/gi;
  const input = spokenInput(text,'es');
  for (const match of input.matchAll(re)) {
    const [,token,after] = match, prefix=input[match.index-1];
    const parts = /^\d/.test(token) ? number(token) : [token];
    parts.forEach((word,i) => {
      const { phones, pattern } = spanishReading(word);
      const breathMark = i === parts.length - 1 && /[,.;:!?\n]/.test(after);
      const display = !i && (prefix==='#' || prefix==='@') ? prefix+word : undefined;
      words.push({ word, reading:word, stress:pattern, phones, breathMark, display });
    });
  }
  return words;
}
