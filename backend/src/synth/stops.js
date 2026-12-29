import { noise } from './dsp.js';
import { isVowel } from './g2p.js';
import { SAMPLE_RATE, sampleAt } from './pulse.js';

// In the high voice a voiced stop often opens in under 2 ms. A 5 ms
// acoustic frame and a 23 ms noise window smear that transient into the
// following vowel. Shape only the closure and release at sample rate.
// Entries give centre frequency, time before the vowel and decay in ms,
// then level and the amount of broadband noise.
const stops = {
  b:[1370,16,1.21,.184,.72],
  d:[3530,14,2.15,.107,.40],
  g:[2550,20,2.0,.112,.37],
};

export function releaseStops(samples,segments,seed) {
  const random = noise(seed);
  for (const [i,{phone,start,stop}] of segments.entries()) {
    const settings = stops[phone];
    if (!settings) continue;
    const next = segments[i+1]?.phone;
    if (next===phone) continue;
    const [hz,lead,decay,level,air] = settings;
    const first = sampleAt(start), end = sampleAt(stop);
    const length = Math.min(Math.round(.43*(end-first)),Math.round(lead*SAMPLE_RATE/1000));
    const onset = end-length;
    const attack = isVowel(next) || next==='r' || next==='l' || next==='w';
    const amplitude = attack ? level : .55*level;
    for (let j=first; j<end; j++) {
      const open = Math.max(0,(j-onset)/length);
      const fade = Math.min(1,(j-first)/390);
      samples[j] *= 1-.409*fade*(1-open**3);
    }
    // A brief pressure impulse excites a damped resonance. The vowels
    // that follow it keep their original clock, envelope and phase.
    const coefficient = 2*Math.cos(2*Math.PI*hz/SAMPLE_RATE)*.953;
    const fall = 1000/(decay*SAMPLE_RATE);
    let previous = 0, older = 0, wide = 0;
    for (let j=0; j<length; j++) {
      const x = random();
      const y = x+(j===0 ? 2.65 : 0)+coefficient*previous-.953**2*older;
      const resonant = (y-older)*.411;
      older = previous;
      previous = y;
      wide = .72*x+.28*wide;
      const envelope = Math.min(1,(j+4)/13)*Math.exp(-j*fall)*Math.min(1,(length-j)/32);
      samples[onset+j] += amplitude*envelope*(resonant+wide*air);
    }
  }
}
