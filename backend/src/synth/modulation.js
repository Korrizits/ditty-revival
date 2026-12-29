import { noise } from './dsp.js';
import { isVowel } from './g2p.js';
import { FRAME_RATE } from './pulse.js';

// Widths in semitones. In the supplied recordings the opera singer carries a
// pronounced 5–6 Hz vibrato even through strings of very short notes. The pop
// voices are steadier and have a second, slower vibrato on long notes.
const high = {rate:5.84, width:.045, variation:.027, attack:.028, drift:.045};
const low = {rate:5.65, width:.155, variation:.045, attack:.06, drift:.10};
const opera = {rate:5.42, width:.79, variation:.055, attack:.06, drift:.23};
const soprano = {rate:6.075, width:.357, variation:.078, attack:.064, drift:.162};
const shapes = {
  pop:high, light:high, soul:high, tenor:{...low,width:.083,variation:.027}, opera,
  force:{...high,width:.27,variation:.053},
  alto:{...high,width:.116,variation:.034,attack:.046,drift:.103},
  indie:{...low,width:.12,variation:.034},
  belt:{...low,width:.18,variation:.032},
  brass:{...low,width:.105,variation:.029},
};

// Apply a small, repeatable fluctuation on the acoustic clock. The oscillator
// runs through consonants, rests and changes of pitch inside a syllable.
// Only its depth ramps back up when a new vowel begins.
export function modulatePitch(frequency,segments,voice,style,seed) {
  if (style!=='natural') return;
  const shape = voice.expression==='opera' ? opera :
    voice.expression==='soprano' ? soprano : shapes[voice.layer] ?? high;
  const random = noise(seed);
  const step = 2*Math.PI*shape.rate/FRAME_RATE;
  let slow = .01, fast = 0, phase = seed*2.81;
  for (const {phone,start,stop} of segments) {
    const vowel = isVowel(phone);
    const attack = shape.attack*random();
    const drift = shape.drift*random();
    for (let i=start; i<stop; i++) {
      const t = i/FRAME_RATE;
      phase += step*(1+.072*Math.sin(t*5.97+seed)+.049*Math.sin(t*3.71+.5*seed));
      slow = .906*slow+.62*random();
      fast = .52*fast+1.17*random();
      const u = (i-start+.5)/(stop-start);
      const depth = vowel ? Math.min(1,(i-start+6)/14) : .65;
      const amplitude = shape.width*depth*(.92+.16*Math.sin(4.36*t+seed));
      const vibrato = amplitude*(Math.sin(phase)+.06*Math.sin(2*phase+.7));
      const local = attack*Math.exp(-(i-start)/6)+(u-.5)*drift;
      frequency[i] *= 2**((vibrato+shape.variation*(slow+.82*fast)+local)/12);
    }
  }
}
