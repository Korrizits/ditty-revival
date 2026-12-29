import { biquad } from './dsp.js';

// A long, diffuse vocal return. Eight unequal, damped delays feed
// each other through a lossless Householder reflection. Only the delay
// gain and the low-pass filters remove energy from the feedback loop.
export function hall(samples,sr,send,length=samples.length) {
  if (!(send>0 && send<=1)) return samples;
  const low = biquad('highpass',195,.7,sr);
  const high = biquad('lowpass',5080,.74,sr);
  const delay = n=>new Float32Array(Math.max(1,Math.round(n*sr/44100)));
  const scatter = [137,269,401,587].map(delay);
  const delays = [1361,1579,1759,1987,2267,2539,3011,3457].map(delay);
  const pos = new Int32Array(8);
  const offset = new Int32Array(4);
  const echo = new Float64Array(8);
  // The low band loses 60 dB in just under four seconds. Treble
  // dies away faster on each trip through the network.
  const gains = delays.map(d=>10**(-3*d.length/(sr*3.83)));
  const levels = gains.map(g=>Math.sqrt((1-g*g)/8));
  const damping = .268**(44100/sr);
  const signs = [1,-1,1,1,-1,1,-1,-1];
  // The score includes space for the return. Keep the final card and
  // the WAV on the same clock, including for a short guest recording.
  const out = new Float32Array(length);
  const fade = Math.round(.125*sr);
  const diffusion = .64;
  if (globalThis.__dittyHall && length) {
    // Process the complete tail, including zero input beyond the dry
    // recording. JavaScriptCore can pass the same buffer back in place.
    const wet = new Float64Array(length);
    wet.set(samples.subarray(0,length));
    high.process(low.process(wet));
    const sizes = Float64Array.from([...scatter,...delays],line=>line.length);
    if (!globalThis.__dittyHall(wet,sizes,Float64Array.from(gains),Float64Array.from(levels),
                                Float64Array.from(signs),damping,diffusion)) {
      throw Error('Invalid hall delays');
    }
    out.set(samples.subarray(0,length));
    for (let i=0; i<length; i++) out[i] += send*wet[i]*Math.min(1,(length-1-i)/fade);
    return out;
  }
  for (let i=0; i<length; i++) {
    const dry = i<samples.length ? samples[i] : 0;
    let input = high(low(dry));
    for (let k=0; k<4; k++) {
      const line = scatter[k];
      const at = offset[k];
      const y = line[at]-diffusion*input;
      line[at] = input+diffusion*y;
      input = y;
      offset[k] = at+1===line.length ? 0 : at+1;
    }
    let sum = 0, wet = 0;
    for (let k=0; k<8; k++) {
      const x = delays[k][pos[k]];
      echo[k] = x+(echo[k]-x)*damping;
      sum += echo[k];
      wet += x*signs[k];
    }
    for (let k=0; k<8; k++) {
      const line = delays[k];
      const at = pos[k];
      line[at] = input*levels[k]+gains[k]*(sum*.25-echo[k]);
      pos[k] = at+1===line.length ? 0 : at+1;
    }
    out[i] = dry+send*wet*Math.min(1,(length-1-i)/fade);
  }
  return out;
}
