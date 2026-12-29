import { HOP, RATE } from './lead-timing.js';

function ease(t) {
  return t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);
}

// Use a second mode of the same performer on vowel bodies. Switching the
// entire phrase into a belt tends to swallow /h/ and short stop releases.
// The length predictor always gets the original mode and frame budget.
const pop = {layer:'Power',share:.29,tension:1.25,air:-.85,color:.38,speed:.115};
const tenor = {layer:'clear',share:.4,tension:.72,air:0,color:.2,speed:.1};
const rap = {layer:'clear',share:.24,tension:.6,air:0,color:0,speed:.02};
const modes = {pop,spanish:pop,tenor,tenores:tenor,rap,lowrap:rap};

export function performanceControls(phrase,lengths,voice,style) {
  const mode = modes[voice.id];
  const {frames,groups} = phrase;
  const velocity = new Float32Array(frames).fill(voice.velocity ?? 1);
  const color = new Float32Array(frames).fill(voice.color ?? 0);
  const pressure = new Float32Array(frames).fill(voice.tension ?? 0);
  const air = new Float32Array(frames).fill(voice.air ?? 0);
  const mix = new Float32Array(frames);
  let token = 0;
  for (const group of groups) {
    const onset = group.at-phrase.start;
    const vowel = lengths[token];
    token += group.phones.length;
    if (group.phones[0]==='SP') continue;
    const strength = style==='natural' ? .53 : 1;
    const accent = group.emphasized ? 1.3 : 0;
    // Build up and release over two model frames. Short vowels must
    // still reach the requested mix before the next consonant.
    const slope = Math.min(2.5,vowel/2);
    for (let j=0;j<vowel;j++) {
      const i = onset+j;
      const shape = ease(Math.min(j+.5,vowel-j-.5)/slope);
      pressure[i] += shape*accent;
      if (!mode) continue;
      const amount = shape*strength;
      mix[i] = amount*mode.share;
      color[i] += amount*mode.color;
      pressure[i] += amount*mode.tension;
      air[i] += amount*mode.air;
      velocity[i] += amount*mode.speed;
    }
  }
  return {layer:mode?.layer,mix,velocity,color,pressure,air};
}

// The variance model can keep singing straight through an English /h/
// between vowels, making "hate" sound like "ate". Open an air gap using
// the singer's own breath controls. A lone /p/ after a rest needs a much
// shorter release. Keep the silence at the front of the stop intact.
export function shapeAspiration(groups,lengths,voicing,breathiness) {
  let at = 0, token = 0;
  for (const {phones} of groups) {
    for (const phone of phones) {
      const len = lengths[token++];
      const h = phone==='hh';
      const p = phone==='p' && phones.length===2 && phones[0]==='SP';
      if ((h || p) && len>=3) {
        for (let i=0;i<len;i++) {
          const j = at+i;
          const edge = h ? Math.min(1,(len-i)/1.8,(i+1)/2.1)
            : Math.max(0,Math.min(1,i+4.5-len));
          // Leave the quiet start of a naturally airy /h/ alone.
          const strength = h ? edge*ease((voicing[j]+53)/19) : edge;
          voicing[j] -= strength*.96*Math.max(0,voicing[j]+39);
          breathiness[j] += strength*Math.max(0,(h ? -38 : -40)-breathiness[j]);
        }
      }
      at += len;
    }
  }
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
