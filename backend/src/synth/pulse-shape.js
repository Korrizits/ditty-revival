import { noise } from './dsp.js';

// A time shift of the pulse changes phase by the harmonic number times
// the shift. The relative phase phi(a) + phi(b) - phi(a+b) cancels it.
// Fit those relationships on vowels, then tune the spread and drift
// against held notes. Columns are minimum-phase weight, offsets for the
// first three harmonics, asymptote, spread and drift per 5 ms (radians).
const shapes = {
  pop:   [.71, 2.26, 1.28, .91, .62, 1.19, .037],
  force: [.88, 1.31,  .08, .42, .19, 1.12, .030],
  light: [.63, 2.03,  .67, .29,-.04, 1.09, .050],
  soul:  [.57,  .78,  .54, .37, .19, 1.04, .024],
  alto:  [.66, 1.28, -.08,-.05,-.31, 1.14, .034],
  tenor: [.80, 1.68,  .57, .40, .14,  .65, .028],
  opera: [.72, 1.60,  .70, .45, .21, 1.06, .025],
  indie: [.86, 1.47,  .49, .15,-.16, 1.57, .037],
  belt:  [.78, 1.51,  .69, .23,-.08, 1.61, .026],
  brass: [.81, 1.20,  .49, .25, .03, 1.90, .040],
};

// Keep the source independent of the noise sequence for breaths and
// consonants. Each new sound draws a target. Approach it over several
// periods instead of resetting the oscillator at a phoneme boundary.
export function pulseShape({id,order},count,segments,seed) {
  const [phaseScale,first,second,third,tail,spread,drift] = shapes[id];
  const random = noise(seed^214583), jitter = noise(seed^8555);
  const offsets = new Float32Array(order*count);
  const bias = Float32Array.from({length:order},(_,i)=>
    i===0 ? first : i===1 ? second : tail+(third-tail)*(3/(i+1))**1.65);
  const state = Float32Array.from({length:order},()=>.6*random());
  const target = new Float32Array(order);
  let frame = 0;
  // The amplitude smoother extends a couple of frames into a rest.
  // Hold phase there, including at the beginning and end of a phrase.
  function hold(stop) {
    for (; frame<stop; frame++) {
      for (let j=0; j<order; j++) offsets[frame*order+j] = bias[j]+state[j]*Math.min(1,.26+.34*j);
    }
  }
  for (const {start,stop,phone} of segments) {
    if (phone==='sp' || phone==='gs') continue;
    hold(start);
    // Indie has less phase locking between H1 and H2. Vary the H2 target
    // per sound, keeping the pitch oscillator and its drift unchanged.
    for (let j=0; j<order; j++) {
      target[j] = spread*random()*(id==='indie' && j===1 ? 2.5 : 1);
    }
    for (; frame<stop; frame++) {
      for (let j=0; j<order; j++) {
        // Limit jitter on the fundamental so it doesn't pull the pitch.
        offsets[frame*order+j] = bias[j]+state[j]*Math.min(1,.26+.34*j);
        state[j] += .107*(target[j]-state[j])+drift*jitter();
      }
    }
  }
  hold(count);
  return {phaseScale,offsets};
}
