// Small DSP toolkit for the backing-track synth.

export function midiToHz(midi) {
  return 440 * 2 ** ((midi - 69) / 12);
}

// Seeded white noise, so the same render always sounds the same.
export function noise(seed = 1) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return ((s >>> 0) / 4294967296) * 2 - 1;
  };
}

// RBJ biquad filter. type: lowpass | highpass | bandpass | peaking | highshelf
// (`gainDb` is used by peaking and highshelf).
export function biquad(type, freq, q, sampleRate, gainDb = 0) {
  const w = (2 * Math.PI * Math.min(freq, sampleRate * 0.45)) / sampleRate;
  const cos = Math.cos(w);
  const alpha = Math.sin(w) / (2 * q);
  const A = 10 ** (gainDb / 40);
  let b0, b1, b2;
  let a0 = 1 + alpha;
  let a1 = -2 * cos;
  let a2 = 1 - alpha;
  if (type === 'lowpass') [b0, b1, b2] = [(1 - cos) / 2, 1 - cos, (1 - cos) / 2];
  else if (type === 'highpass') [b0, b1, b2] = [(1 + cos) / 2, -(1 + cos), (1 + cos) / 2];
  else if (type === 'peaking') {
    [b0, b1, b2] = [1 + alpha * A, -2 * cos, 1 - alpha * A];
    [a0, a1, a2] = [1 + alpha / A, -2 * cos, 1 - alpha / A];
  } else if (type === 'highshelf') {
    const s = 2 * Math.sqrt(A) * alpha;
    [b0, b1, b2] = [A * (A + 1 + (A - 1) * cos + s), -2 * A * (A - 1 + (A + 1) * cos), A * (A + 1 + (A - 1) * cos - s)];
    [a0, a1, a2] = [A + 1 - (A - 1) * cos + s, 2 * (A - 1 - (A + 1) * cos), A + 1 - (A - 1) * cos - s];
  } else [b0, b1, b2] = [alpha, 0, -alpha];
  return filterSection(b0, b1, b2, a0, a1, a2);
}

// Also used with the prescribed coefficients for loudness measurement.
export function filterSection(b0, b1, b2, a0, a1, a2) {
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const step = (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
  // Bulk processing keeps the filter state local to the loop. The
  // transfer function and histories are identical to single-sample use.
  step.process = (buffer, count = buffer.length) => {
    if (globalThis.__dittySection && count &&
        (buffer instanceof Float32Array || buffer instanceof Float64Array)) {
      const state = Float64Array.of(b0,b1,b2,a0,a1,a2,x1,x2,y1,y2);
      if (!globalThis.__dittySection(buffer,count,buffer instanceof Float64Array,state)) {
        throw Error('Invalid filter buffer');
      }
      x1 = state[6]; x2 = state[7]; y1 = state[8]; y2 = state[9];
      return buffer;
    }
    let u1=x1, u2=x2, v1=y1, v2=y2;
    for (let i=0; i<count; i++) {
      const value=buffer[i];
      const result=(b0*value+b1*u1+b2*u2-a1*v1-a2*v2)/a0;
      buffer[i]=result;
      u2=u1; u1=value;
      v2=v1; v1=result;
    }
    x1=u1; x2=u2;
    y1=v1; y2=v2;
    return buffer;
  };
  return step;
}

// Apply successive filters at full precision before rounding to the
// destination sample format.
export function cascade(input, filters, out=input) {
  const frame = new Float64Array(4096);
  for (let i=0; i<input.length; i+=frame.length) {
    const end = Math.min(input.length,i+frame.length);
    frame.set(input.subarray(i,end));
    for (const filter of filters) filter.process(frame,end-i);
    out.set(frame.subarray(0,end-i),i);
  }
  return out;
}

// Band-limited-ish sawtooth via PolyBLEP.
export function saw(phase, dt) {
  let v = 2 * phase - 1;
  if (phase < dt) {
    const t = phase / dt;
    v -= t + t - t * t - 1;
  } else if (phase > 1 - dt) {
    const t = (phase - 1) / dt;
    v -= t * t + t + t + 1;
  }
  return v;
}

// Adds `src` at sample `at` with optional destination-aligned gain automation.
export function mixInto(dst, src, at, gain = 1, curve = null) {
  const start = Math.max(0, at);
  const end = Math.min(dst.length, at + src.length);
  if (end <= start) return;
  if (curve && curve.length < end) throw RangeError('Short mix envelope');
  if (globalThis.__dittySum && at === 0 && dst instanceof Float32Array && src instanceof Float32Array) {
    if (!globalThis.__dittySum(dst,src,gain,curve)) throw Error('Invalid mixer input');
    return;
  }
  if (curve) {
    for (let i = start; i < end; i++) dst[i] += src[i - at] * gain * curve[i];
  } else {
    for (let i = start; i < end; i++) dst[i] += src[i - at] * gain;
  }
}

// Mean square over full, non-overlapping blocks. Both the instrument
// balance and the K-weighted loudness meter discard the final partial one.
export function blockPower(samples, step) {
  if (!Number.isInteger(step) || step <= 0) throw RangeError('Invalid meter window');
  if (samples.length < step) return [];
  if (globalThis.__dittyPower && (samples instanceof Float32Array || samples instanceof Float64Array)) {
    const blocks = globalThis.__dittyPower(samples,step,samples instanceof Float64Array);
    if (blocks?.length !== Math.floor(samples.length/step)) throw Error('Invalid meter output');
    return Array.from(blocks);
  }
  const blocks = [];
  for (let i = 0; i + step <= samples.length; i += step) {
    let energy = 0;
    for (let k = i; k < i + step; k++) energy += samples[k] * samples[k];
    blocks.push(energy / step);
  }
  return blocks;
}

// Index PCM directly. In interpreted JavaScriptCore an iterator can
// allocate a separate result object for each of a million samples.
export function samplePeak(buf) {
  let peak = 0;
  for (let i = 0; i < buf.length; i++) peak = Math.max(peak, Math.abs(buf[i]));
  return peak;
}

export function rms(buf, from = 0, to = buf.length) {
  let s = 0;
  for (let i = from; i < to; i++) s += buf[i] * buf[i];
  return Math.sqrt(s / Math.max(1, to - from));
}

// Clean look-ahead peak limiter: no waveshaping (so no added distortion),
// just gain that dips ahead of peaks and recovers smoothly.
// The gain curve is the minimum required gain over +-lookahead, averaged over
// the same span: that guarantees the gain is already at or below what each
// peak needs (so nothing is ever clipped) while ramping smoothly into it,
// then it recovers with an exponential release.
export function limit(buf, sampleRate, { ceiling = 0.84, lookaheadMs = 5, releaseMs = 120 } = {}) {
  const n = buf.length;
  const look = Math.max(1, Math.round((lookaheadMs / 1000) * sampleRate));
  const rel = 1 - Math.exp(-1 / ((releaseMs / 1000) * sampleRate));
  if (globalThis.__dittyLimit && n && buf instanceof Float32Array) {
    if (!globalThis.__dittyLimit(buf,look,ceiling,rel)) throw Error('Invalid limiter buffer');
    return buf;
  }
  const need = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a = Math.abs(buf[i]);
    need[i] = a > ceiling ? ceiling / a : 1;
  }
  const gmin = slidingMin(need, look);
  // Moving average over +-look (prefix sums).
  const prefix = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) prefix[i + 1] = prefix[i] + gmin[i];
  let g = 1;
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - look);
    const b = Math.min(n, i + look + 1);
    const smooth = (prefix[b] - prefix[a]) / (b - a);
    // Attack follows the smoothed curve instantly; release recovers slowly.
    g = smooth < g ? smooth : g + (smooth - g) * rel;
    buf[i] *= Math.min(g, need[i]);
  }
  return buf;
}

// Minimum over a centered window of +-r samples (monotonic deque, O(n)).
function slidingMin(x, r) {
  const n = x.length;
  const out = new Float32Array(n);
  const dq = new Int32Array(n);
  let head = 0;
  let tail = 0;
  let next = 0;
  for (let i = 0; i < n; i++) {
    const hiEdge = Math.min(n - 1, i + r);
    while (next <= hiEdge) {
      while (tail > head && x[dq[tail - 1]] >= x[next]) tail--;
      dq[tail++] = next++;
    }
    while (dq[head] < i - r) head++;
    out[i] = x[dq[head]];
  }
  return out;
}
