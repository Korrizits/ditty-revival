import { HOP, RATE } from './lead-timing.js';

function ease(t) {
  return t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
}

// A boundary SP supplies the vocoder with context. There is no previous
// release at the very start and no incoming word at the very end. Opening
// both sides of these rests used to let a stray click precede each phrase.
function rest(audio,start,samples,first,last,natural) {
  const release = Math.min(samples-1,Math.round(.065*RATE));
  const pickup = Math.min(samples-1,Math.round(.046*RATE));
  const floor = first || last ? 0 : natural ? .24 : .025;
  for (let i=0; i<samples; i++) {
    const left = first ? 0 : ease(1-i/release);
    const right = last ? 0 : ease(1-(samples-1-i)/pickup);
    audio[start+i] *= floor+(1-floor)*Math.max(left,right);
  }
}

// Timings are in vocoder frames. A rest group can contain the initial
// consonants of the *next* syllable. Never gate the whole group.
export function shapeDelivery(audio,phrase,lengths,style) {
  let token = 0;
  for (const [index,group] of phrase.groups.entries()) {
    const start = (group.at-phrase.start)*HOP;
    const samples = lengths[token]*HOP;
    token += group.phones.length;
    if (group.phones[0]==='SP') {
      rest(audio,start,samples,index===0,index===phrase.groups.length-1,style==='natural');
      continue;
    }
    const accent = (style==='hardtune' ? .12 : .04) + (group.emphasized ? .26 : 0);
    for (let i=0;i<samples;i++) {
      const attack = Math.min(1,i/(RATE*.012))*Math.max(0,1-i/(RATE*.115));
      audio[start+i] *= 1+accent*attack;
    }
  }
}
