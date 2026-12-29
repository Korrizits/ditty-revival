import { filterSection, cascade, limit, blockPower } from './synth/dsp.js';

// ITU-R BS.1770 K weighting. Recalculate the two sections at the render
// rate. The high-pass section has a fixed numerator at every rate.
function weighting(sr) {
  const k = Math.tan(1681.974451 * Math.PI / sr);
  const q = k / .707175237;
  const h = 10 ** (3.999843854 / 20);
  const mid = h ** .499666774;
  const shelf = filterSection(
    h + mid*q + k*k, 2*(k*k - h), h - mid*q + k*k,
    1 + q + k*k, 2*(k*k - 1), 1 - q + k*k,
  );
  const r = Math.tan(38.135471 * Math.PI / sr);
  const c = r / .500327037;
  const norm = 1 + c + r*r;
  const highpass = filterSection(1, -2, 1, 1, 2*(r*r - 1)/norm, (1 - c + r*r)/norm);
  return [shelf, highpass];
}

const energyAt = lufs => 10 ** ((lufs + .691) / 10);
const mean = a => a.reduce((sum, x) => sum + x, 0) / Math.max(1, a.length);

// Keep the 100 ms envelope for the compressor. For the integrated level
// use overlapping 400 ms windows, ignoring silence and very quiet tails.
export function measure(buf, sr) {
  const step = Math.round(sr / 10);
  const weighted = cascade(buf,weighting(sr), new Float64Array(buf.length));
  const blocks = blockPower(weighted,step);
  const windows = [];
  const floor = energyAt(-70);
  for (let i=3; i<blocks.length; i++) {
    const energy = (blocks[i] + blocks[i-1] + blocks[i-2] + blocks[i-3]) / 4;
    if (energy > floor) windows.push(energy);
  }
  const threshold = .1 * mean(windows);
  const power = blocks.length < 4 ? mean(blocks) : mean(windows.filter(x => x > threshold));
  return { power, blocks, step };
}

// Gently even out the vocals and instrumental tail before limiting.
// A broad window preserves attacks and the rhythmic pumping of the band.
export function master(buf, sr) {
  const { power, blocks, step } = measure(buf, sr);
  if (!power) return buf;
  const target = energyAt(-14.25);
  // Drive the first limiter by 1 dB to catch protruding drum transients
  // before matching the measured level across high and low voices.
  const level = 10 ** (1 / 20) * Math.sqrt(target / power);
  const width = 12;
  const amounts = blocks.map((_, i) => {
    let energy = 0, weight = 0;
    for (let j = Math.max(0, i-width); j <= Math.min(blocks.length-1, i+width); j++) {
      const w = .5 + .5 * Math.cos(Math.PI * (i-j) / width);
      energy += blocks[j] * w;
      weight += w;
    }
    const ratio = Math.max(.35, Math.min(2.85, energy / (power * weight)));
    return level * Math.pow(ratio, -.42);
  });
  if (globalThis.__dittyGain && buf instanceof Float32Array) {
    if (!globalThis.__dittyGain(buf,Float64Array.from(amounts),step)) throw Error('Invalid gain envelope');
  } else {
    for (let i = 0; i < buf.length; i++) {
      const t = Math.max(0, Math.min(amounts.length-1, i/step - .5));
      const j = Math.floor(t);
      buf[i] *= amounts[j] + (amounts[Math.ceil(t)]-amounts[j]) * (t-j);
    }
  }
  limit(buf, sr, { ceiling: .71, lookaheadMs: 5, releaseMs: 80 });
  const need = Math.sqrt(target / measure(buf, sr).power);
  // When boosting, allow for the second limiter taking some gain back.
  // Cap compensation for sparse recordings, e.g. isolated voice clips.
  const makeup = need <= 1 ? need : Math.min(1.5, need ** 1.8);
  for (let i = 0; i < buf.length; i++) buf[i] *= makeup;
  return limit(buf, sr, { ceiling: .71, lookaheadMs: 4, releaseMs: 25 });
}
