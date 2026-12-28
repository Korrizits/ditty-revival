// The spelling on the final card stays intact. The singer and lyric
// planner need the same sequence of spoken words, including number suffixes.
const small = 'zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
const tens = 'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ');
const special = {
  one:'first',two:'second',three:'third',five:'fifth',eight:'eighth',
  nine:'ninth',twelve:'twelfth',
};
const digits = str => [...str].map(c=>small[c]);
function cardinal(n) {
  if (n<20) return [small[n]];
  const part = n<100 ? 10 : n<1000 ? 100 : 1000;
  const prefix = Math.floor(n/part);
  const head = part===10 ? [tens[prefix-2]] : [small[prefix],part===100 ? 'hundred' : 'thousand'];
  return n%part ? head.concat(cardinal(n%part)) : head;
}

export function readNumber(token) {
  if (token.length>4 || /^0\d/.test(token)) return digits(token);
  const n = Number(token);
  if (n>=1900 && n<2000 || n>=2010 && n<2100) {
    const end = n%100;
    return [n<2000 ? 'nineteen' : 'twenty',
      ...(!end ? ['hundred'] : end<10 ? ['oh',small[end]] : cardinal(end))];
  }
  return cardinal(n);
}

export function expandNumbers(text) {
  return text.replace(/\b(\d{1,4})(?:st|nd|rd|th)\b/gi,(_,value)=>{
    const words = cardinal(Number(value));
    const last = words.pop();
    words.push(special[last] ?? last.replace(/y$/,'ie')+'th');
    return words.join(' ');
  }).replace(/\$(\d{1,4})(?:\.(\d{2}))?(?!\d)/g,(_,whole,fraction)=>{
    const cost = Number(whole), change = Number(fraction)||0;
    const dollars = cost || !change ? cardinal(cost).join(' ')+(cost===1?' dollar':' dollars') : '';
    const cents = change ? cardinal(change).join(' ')+(change===1?' cent':' cents') : '';
    return ' '+[dollars,cents].filter(Boolean).join(' and ')+' ';
  }).replace(/\b([01]?\d|2[0-3])(?::([0-5]\d)(?:[ \t]*([ap]m))?|[ \t]*([ap]m))\b/gi,(_,h,min,marked,plain)=>{
    const suffix = marked || plain;
    const words = cardinal(Number(h));
    if (Number(min)>0) {
      if (min[0]==='0') words.push('oh');
      words.push(...cardinal(Number(min)));
    } else if (!suffix) words.push("o'clock");
    if (suffix) words.push(suffix[0].toUpperCase()+'.M.');
    return words.join(' ');
  }).replace(/\b(\d+)\.(\d+)\b/g,(_,whole,fraction)=>[...readNumber(whole),'point',...digits(fraction)].join(' '));
}
