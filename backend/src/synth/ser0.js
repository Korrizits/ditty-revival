// Ser0's CVVC recordings use a custom alphabet and a separate Spanish
// directory at each pitch. Map aliases in memory, leaving the bank intact.
const vowels = { aa:'a', eh:'e', iy:'i', ow:'o', uw:'u' };
const consonants = 'b ch dd f g k l m n ny p rr s tt vw w x y yy'.split(' ');
const basic = { dd:'d', tt:'t', vw:'b', dx:'r', rr:'r', ny:'n', yy:'y', x:'h' };

export function spanishIndex(raw) {
  const index = new Map();
  function add(key,...aliases) {
    const name = aliases.find(a => raw.has(a));
    if (!name) return;
    index.set(key, raw.get(name).map(entry=>({
      ...entry,
      // Some CV samples have negative overlap and carry the attack at
      // the very start of the recording. Give those a short fade.
      overlap: Math.max(3,Math.min(entry.overlap,entry.pre*.7)),
    })));
  }
  const letters = Object.fromEntries(consonants.map(c=>[c,c]));
  letters.dx = '4';
  for (const [a,v] of Object.entries(vowels)) {
    add('- '+a,'-'+v,v);
    add(a+' -',v+'-');
    for (const [b,u] of Object.entries(vowels)) add(a+' '+b,v+' '+u,'-'+u,u);
    for (const [c,k] of Object.entries(letters)) {
      const f = basic[c] ?? k;
      add(a+' '+c,v+k,v+f);
      add(c+' '+a,k+v,f+v);
    }
  }
  for (const [a,c] of Object.entries(letters)) {
    const x = basic[a] ?? c;
    add('- '+a,'-'+c,'-'+x);
    add(a+' -',c+'-',x+'-');
    for (const [b,d] of Object.entries(letters)) {
      const y = basic[b] ?? d;
      // A consonant before a glide uses the matching vowel's attack,
      // e.g. "ki" into "ye" for the first syllable of "quiero".
      const into = b === 'w' ? 'u' : b === 'y' ? 'i' : 'a';
      add(a+' '+b,c+d,x+y,c+into,x+into);
    }
  }
  return index;
}
