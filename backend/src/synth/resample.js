// Windowed-sinc resampler, good enough for 44.1 kHz <-> 22.05 kHz.
export function resample(input, fromRate, toRate) {
  if (fromRate === toRate) return input;
  const ratio = toRate / fromRate;
  const out = new Float32Array(Math.floor(input.length * ratio));
  const cutoff = Math.min(1, ratio); // low-pass when downsampling
  const half = 16;
  for (let i = 0; i < out.length; i++) {
    const center = i / ratio;
    const lo = Math.ceil(center - half / cutoff);
    const hi = Math.floor(center + half / cutoff);
    let sum = 0;
    for (let j = lo; j <= hi; j++) {
      if (j < 0 || j >= input.length) continue;
      const x = (j - center) * cutoff;
      const sinc = x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x);
      const win = 0.5 + 0.5 * Math.cos((Math.PI * (j - center) * cutoff) / half);
      sum += input[j] * sinc * win * cutoff;
    }
    out[i] = sum;
  }
  return out;
}
