import FFT from 'fft.js';

// TD-PSOLA pitch/time modification for the tuned singing sound: every voiced
// grain is re-spaced to the target pitch line (glides and vibrato come from
// the caller), the vowel is sustained or squeezed to fill the note, and
// consonants (unvoiced edges) keep their natural speed. Formants are kept,
// so the voice stays a voice rather than a chipmunk.
//
// Buzz-free details that matter: grains are full two-period Hann windows
// (never truncated), marks advance steadily by the smoothed period and only
// snap a little to the waveform, and the overlap-add is normalized by the
// summed window so shifting up doesn't cause an amplitude ripple.

// For long analysis frames, get every YIN difference from one
// cross-correlation and two running energies. Zero-padding to win + lag
// keeps all lags we use free of wraparound.
function differences(win, maxLag) {
  const n = 2 ** Math.ceil(Math.log2(win + maxLag + 1));
  const fft = new FFT(n);
  const a = new Float64Array(n);
  const b = new Float64Array(n);
  const A = new Float64Array(2 * n);
  const B = new Float64Array(2 * n);
  const corr = new Float64Array(2 * n);
  return (x, offset, energy, d) => {
    a.set(x.subarray(offset, offset + win));
    b.set(x.subarray(offset, offset + win + maxLag + 1));
    fft.realTransform(A, a);
    fft.realTransform(B, b);
    // conj(A) * B, followed by the inverse transform.
    for (let k = 0; k <= n; k += 2) {
      const re = A[k] * B[k] + A[k + 1] * B[k + 1];
      const im = A[k] * B[k + 1] - A[k + 1] * B[k];
      A[k] = re;
      A[k + 1] = im;
    }
    fft.completeSpectrum(A);
    fft.inverseTransform(corr, A);
    let shifted = energy;
    for (let lag = 1; lag <= maxLag + 1; lag++) {
      shifted += b[lag + win - 1] ** 2 - b[lag - 1] ** 2;
      d[lag] = Math.max(0, energy + shifted - 2 * corr[2 * lag]);
    }
  };
}

// YIN pitch per hop. Returns { hop, f0: Float32Array (0 = unvoiced), level }.
export function trackPitch(x, sr, { minHz = 70, maxHz = 500, hopSec = 0.005 } = {}) {
  const hop = Math.max(1, Math.round(hopSec * sr));
  const minLag = Math.floor(sr / maxHz);
  const maxLag = Math.ceil(sr / minHz);
  const win = maxLag * 2;
  const n = Math.max(1, Math.ceil(x.length / hop));
  const f0 = new Float32Array(n);
  const level = new Float32Array(n);
  const d = new Float64Array(maxLag + 2);
  const frames = Math.max(0, Math.floor((x.length - win - maxLag) / hop));
  const fill = differences(win, maxLag);
  for (let fi = 0; fi < frames; fi++) {
    const s = fi * hop;
    let e = 0;
    for (let i = 0; i < win; i++) e += x[s + i] * x[s + i];
    level[fi] = Math.sqrt(e / win);
    if (!e) continue;
    fill(x, s, e, d);
    // A loud second or third harmonic can make part of a cycle look
    // periodic. Prefer the first trough unless a later one repeats the
    // waveform much more closely. Ignore small gains from measuring two
    // or three periods of an already clean tone at an integer lag.
    let run = 0, period = 0, best = .2;
    for (let lag = 1; lag <= maxLag; lag++) {
      run += d[lag];
      if (lag < minLag || !run || d[lag] > d[lag-1] || (lag < maxLag && d[lag] > d[lag+1])) continue;
      const cm = d[lag]*lag/run;
      if (cm >= (period ? best*.35 : best)) continue;
      period = lag;
      best = cm;
      if (best < .025) break;
    }
    if (period) {
      // Parabolic interpolation for a sub-sample period.
      const a = d[period - 1], b = d[period], c = d[period + 1];
      const shift = a + c - 2 * b ? (0.5 * (a - c)) / (a + c - 2 * b) : 0;
      f0[fi] = sr / (period + Math.max(-0.5, Math.min(0.5, shift)));
    }
  }
  // Frames past the analysable end inherit the last value.
  for (let fi = frames; fi < n; fi++) {
    f0[fi] = frames ? f0[frames - 1] : 0;
    level[fi] = frames ? level[frames - 1] : 0;
  }
  // Drop near-silent "voiced" frames and lone blips.
  let peak = 0;
  for (const l of level) peak = Math.max(peak, l);
  for (let i = 0; i < n; i++) if (level[i] < peak * 0.04) f0[i] = 0;
  for (let i = 1; i < n - 1; i++) if (f0[i] && !f0[i - 1] && !f0[i + 1]) f0[i] = 0;
  return { hop, f0: smoothF0(f0), level };
}

// Median filter over voiced frames (kills octave errors), and fill tiny
// unvoiced holes inside a vowel.
function smoothF0(f0) {
  const out = Float32Array.from(f0);
  for (let i = 0; i < f0.length; i++) {
    if (!f0[i]) continue;
    const win = [];
    for (let k = i - 3; k <= i + 3; k++) if (f0[k] > 0) win.push(f0[k]);
    win.sort((a, b) => a - b);
    out[i] = win[win.length >> 1];
  }
  for (let i = 1; i < out.length - 2; i++) {
    if (!out[i] && out[i - 1] && (out[i + 1] || out[i + 2])) out[i] = out[i - 1];
  }
  // Octave errors (a frame suddenly reading half or double pitch) put pitch
  // marks in the wrong place and come out as clicks and rattles. Pull any
  // frame that strays > 30% from its wider neighborhood back to it.
  const fixed = Float32Array.from(out);
  for (let i = 0; i < out.length; i++) {
    if (!out[i]) continue;
    const win = [];
    for (let k = i - 12; k <= i + 12; k++) if (out[k] > 0) win.push(out[k]);
    if (win.length < 5) continue;
    win.sort((a, b) => a - b);
    const med = win[win.length >> 1];
    if (Math.abs(out[i] / med - 1) > 0.3) fixed[i] = med;
  }
  return fixed;
}

// Analysis pitch marks. In voiced runs they advance by the local period and
// snap only to the nearest positive peak within +-1/6 period (consistent
// polarity, no jitter). Unvoiced spans get marks every 5 ms.
export function pitchMarks(x, sr, track) {
  const marks = [];
  const step = Math.round(0.005 * sr);
  const f0At = (t) => track.f0[Math.min(track.f0.length - 1, Math.max(0, Math.floor(t / track.hop)))];
  let t = 0;
  let prevVoiced = false;
  while (t < x.length) {
    const f = f0At(t);
    if (f > 0) {
      const period = sr / f;
      const r = Math.max(1, Math.round(period / 6));
      let best = Math.round(t);
      if (!prevVoiced) {
        // Entering a vowel: lock onto the biggest positive peak in one period.
        for (let i = best; i < Math.min(x.length, best + period); i++) if (x[i] > x[best]) best = i;
      } else {
        for (let i = Math.max(0, best - r); i <= Math.min(x.length - 1, best + r); i++) if (x[i] > x[best]) best = i;
      }
      // Sub-sample peak position (parabolic), so marks don't jitter by a
      // fraction of a sample from period to period.
      let at = best;
      if (best > 0 && best < x.length - 1) {
        const a = x[best - 1], b = x[best], c = x[best + 1];
        const den = a - 2 * b + c;
        if (den < 0) at = best + Math.max(-0.5, Math.min(0.5, (0.5 * (a - c)) / den));
      }
      marks.push({ at, period, voiced: true });
      t = at + period;
      prevVoiced = true;
    } else {
      marks.push({ at: Math.round(t), period: step, voiced: false });
      t += step;
      prevVoiced = false;
    }
  }
  return marks;
}

// Where the vowel starts and ends in a clip (samples), for placing the
// consonant onset before the beat.
export function voicedSpan(x, sr) {
  const track = trackPitch(x, sr);
  let a = -1;
  let b = -1;
  for (let i = 0; i < track.f0.length; i++) {
    if (track.f0[i] > 0) {
      if (a < 0) a = i;
      b = i;
    }
  }
  if (a < 0) return { start: 0, end: x.length, track };
  return { start: a * track.hop, end: Math.min(x.length, (b + 1) * track.hop), track };
}

// Above this stretch a vowel is sustained rather than slowed down.
const SUSTAIN_FROM = 1.3;
// Source speed while sustaining (1 = natural).
const SUSTAIN_SPEED = 0.45;
// The held stretch must stay within this level of the vowel's typical
// loud level (0.5 = -6 dB).
const VOWEL_LEVEL = 0.5;
// A held window spans at least this many periods (when the vowel has them).
const MIN_WINDOW = 6;

function periodRms(x, at, period) {
  const a = Math.round(at - period / 2);
  const n = Math.max(1, Math.round(period));
  let e = 0;
  for (let k = 0; k < n; k++) e += (x[a + k] ?? 0) ** 2;
  return Math.sqrt(e / n);
}

// Maps output time in a vowel of `outLen` samples to source time in
// [vStart, vEnd). Mild stretches are linear. Long notes play the vowel's
// attack and release at natural speed and sustain on its steadiest stretch
// (where neighboring periods look most alike), read slowly back and forth:
// slowing the whole vowel drags its transitions out like slow-motion
// speech, and holding one grain sounds frozen.
export function sustainMap(x, marks, vStart, vEnd, outLen, sr) {
  const L = Math.max(1, vEnd - vStart);
  const linear = (t) => vStart + (t / outLen) * L;
  if (outLen < L * SUSTAIN_FROM) return linear;
  let A = Math.min(0.3 * L, 0.06 * sr);
  let R = Math.min(0.25 * L, 0.05 * sr);
  let core = marks.filter((m) => m.voiced && m.at >= vStart + A && m.at < vEnd - R);
  if (core.length < 4) {
    // A short vowel: hold its loudest few periods rather than play it in
    // slow motion (an 18x slowed "ry" is no longer a syllable).
    const voiced = marks.filter((m) => m.voiced && m.at >= vStart && m.at < vEnd);
    if (voiced.length < 3) return linear;
    const lv = voiced.map((m) => periodRms(x, m.at, m.period));
    const peak = lv.indexOf(Math.max(...lv));
    const from = Math.max(0, Math.min(voiced.length - 4, peak - 1));
    core = voiced.slice(from, from + 4);
    A = core[0].at - vStart;
    R = Math.max(0, vEnd - core.at(-1).at);
  }
  const c0 = vStart + A;
  const c1 = vEnd - R;

  // How much the timbre moves around each period: the log harmonic spectrum
  // (loudness removed) compared with the one a few periods on.
  const LAG = 3;
  const spectra = core.map((m) => harmonicShape(x, m.at, m.period));
  const change = spectra.map((s, i) => {
    const t = spectra[Math.min(spectra.length - 1, i + LAG)];
    let d = 0;
    for (let h = 0; h < s.length; h++) d += Math.abs(s[h] - t[h]);
    return d / s.length;
  });
  // Only the loud part is the vowel itself. A voiced consonant next to it
  // ("n", "m", "ng", "l", "v") or the vowel's fading end can be just as
  // steady, and holding that sings "nnnnnight" or "blessi-ngngng". "Loud" is
  // judged against the vowel's typical loud level, not its single loudest
  // period: against a peak, a peaky vowel left a window of one or two
  // periods, which looped 30-40 times a second and buzzed.
  const level = core.map((m) => periodRms(x, m.at, m.period));
  const loudest = [...level].sort((p, q) => p - q)[Math.floor(0.8 * (level.length - 1))];
  // The longest run of loud periods; the window fits inside it (a vowel
  // that fades into breath must not be looped across its quiet end, which
  // came out as a level dip every pass: a stutter).
  let runStart = 0;
  let runLen = 0;
  for (let j = 0, start = 0; j <= core.length; j++) {
    if (j < core.length && level[j] >= VOWEL_LEVEL * loudest) continue;
    if (j - start > runLen) {
      runStart = start;
      runLen = j - start;
    }
    start = j + 1;
  }
  // Steadiest window in that run: about 60% of the core, at most 90 ms, at
  // least 3 periods.
  const span = Math.max(Math.min(MIN_WINDOW, core.length), Math.min(runLen, core.length, Math.round(core.length * 0.6), Math.round((0.09 * sr) / core[0].period)));
  const lo = Math.max(0, Math.min(runStart, core.length - span));
  const hi = Math.max(lo, Math.min(runStart + runLen, core.length) - span);
  let best = lo;
  let bestCost = Infinity;
  for (let j = lo; j <= hi; j++) {
    let cost = 0;
    for (let k = j; k < j + span; k++) cost += change[k];
    if (cost < bestCost) {
      bestCost = cost;
      best = j;
    }
  }
  const w0 = core[best].at;
  const w1 = core[best + span - 1].at;
  const W = w1 - w0;
  const d1 = w0 - c0;
  const d3 = c1 - w1;
  const d2 = outLen - A - R - d1 - d3;
  if (W <= 0 || d2 < W) return linear;
  // An odd number of passes, so the last one ends at w1 and the release follows.
  const passes = Math.max(1, 2 * Math.round((Math.max(1, (SUSTAIN_SPEED * d2) / W) - 1) / 2) + 1);
  return (t) => {
    if (t < A) return vStart + t;
    t -= A;
    if (t < d1) return c0 + t;
    t -= d1;
    if (t < d2) {
      // Eases into and out of each turn rather than bouncing off the ends.
      const u = (t / d2) * passes;
      const j = Math.floor(u);
      const s = (1 - Math.cos(Math.PI * (u - j))) / 2;
      return j % 2 === 0 ? w0 + s * W : w1 - s * W;
    }
    t -= d2;
    if (t < d3) return w1 + t;
    return c1 + (t - d3);
  };
}

// Log amplitudes of the first harmonics over a two-period Hann window at
// `at`, minus their mean (so only the spectral shape counts, not loudness).
function harmonicShape(x, at, period, harmonics = 12) {
  const n = Math.max(4, Math.round(2 * period));
  const a = Math.round(at - n / 2);
  const out = new Float64Array(harmonics);
  // A windowed Goertzel pass per harmonic. It gives the same DFT
  // magnitudes without sin/cos calls at every sample of every partial.
  const windowed = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    windowed[k] = (x[a + k] ?? 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * k) / n));
  }
  let mean = 0;
  for (let h = 1; h <= harmonics; h++) {
    const c = 2 * Math.cos(2 * Math.PI * h / period);
    let p = 0, q = 0;
    for (let k = 0; k < n; k++) {
      const v = windowed[k] + c * p - q;
      q = p;
      p = v;
    }
    const amplitude = Math.sqrt(Math.max(0, p * p + q * q - c * p * q));
    out[h - 1] = Math.log(1e-6 + amplitude);
    mean += out[h - 1] / harmonics;
  }
  for (let h = 0; h < harmonics; h++) out[h] -= mean;
  return out;
}

// Re-synthesizes `x` at `targetHz` with output length `outLen` samples.
// `targetHz` may also be a function of the output sample index, for a
// syllable held across several notes. The unvoiced head/tail (consonants)
// play at natural speed: `head` samples of onset and `tail` of coda (default:
// up to maxConsonant each), the voiced middle fills the rest (see sustainMap).
//   formant: >1 reads each voiced grain faster (resampled), raising the
//            formants for a younger, brighter timbre; 1 leaves them as is.
//   vary:    when a vowel is stretched, cycle through neighboring grains
//            instead of repeating one (repeating one sounds frozen/robotic).
export function tuneToNote(x, sr, targetHz, outLen, { maxConsonant = 0.08, head: headOverride, tail: tailOverride, formant = 1, vary = false } = {}) {
  if (outLen <= 0 || x.length === 0) return new Float32Array(Math.max(0, outLen));
  const span = voicedSpan(x, sr);
  const marks = pitchMarks(x, sr, span.track);
  if (!marks.length) return new Float32Array(outLen);

  const vStart = span.start;
  const vEnd = span.end;
  const head = Math.max(0, Math.min(headOverride ?? vStart, vStart, Math.round(maxConsonant * sr), Math.floor(outLen * 0.4)));
  const tail = Math.max(0, Math.min(tailOverride ?? x.length - vEnd, x.length - vEnd, Math.round(maxConsonant * sr), Math.floor(outLen * 0.25)));
  const headSrc = vStart - head;
  const bodyOut = Math.max(1, outLen - head - tail);
  const body = sustainMap(x, marks, vStart, vEnd, bodyOut, sr);

  const mapTime = (ts) => {
    if (ts < head) return headSrc + ts;
    if (ts >= head + bodyOut) return vEnd + (ts - head - bodyOut);
    return body(ts - head);
  };
  // How much the vowel is stretched; above ~1.3x, wander over nearby grains.
  const stretch = bodyOut / Math.max(1, vEnd - vStart);
  const inBody = (ts) => ts >= head && ts < head + bodyOut;
  const out = psolaAlong(x, sr, marks, mapTime, outLen, {
    hzAt: typeof targetHz === 'function' ? targetHz : () => targetHz,
    formant,
    hold: inBody,
    wander: vary && stretch > 1.3 ? [0, 1, 2, 1, 0, -1, -2, -1] : [0],
  });
  const fade = Math.min(Math.round(0.006 * sr), outLen >> 2);
  for (let i = 0; i < fade; i++) {
    out[i] *= i / fade;
    out[outLen - 1 - i] *= i / fade;
  }
  return out;
}

// The same vowel can arrive from two different recordings with their
// pulses out of phase. Only intervene for substantial cancellation in
// the center of a crossfade. Shift the pulse train, never the lyric timing.
export function joinVowel(out, at, incoming, fade, period, synthesize) {
  if (fade < 4 * period || incoming.length < fade || at + fade > out.length) return incoming;
  const edge = Math.floor(.2 * fade);
  const correlation = (samples, lag) => {
    let xx = 0, yy = 0, xy = 0;
    for (let i = edge; i < fade - edge; i += 4) {
      const x = out[at + i], y = samples[i + lag];
      xx += x * x;
      yy += y * y;
      xy += x * y;
    }
    return xy / Math.sqrt(1e-8 + xx * yy);
  };
  // At equal levels, -0.5 means a dip of at least 3 dB at the midpoint.
  if (correlation(incoming, 0) > -.5) return incoming;
  const radius = Math.floor(period / 2);
  let best = .2, lag = 0;
  for (let k = -radius; k <= radius; k++) {
    const fit = correlation(incoming, k);
    if (fit > best) { best = fit; lag = k; }
  }
  if (!lag) return incoming;
  const aligned = synthesize(-lag);
  const fit = correlation(aligned, 0);
  if (fit < .1) return incoming;
  // Equal-power fades assume uncorrelated signals. Compensate for the
  // additional power now that the two vowels move together.
  for (let i = 0; i < fade; i++) {
    const gain = 1 / Math.sqrt(1 + fit * Math.sin(Math.PI * i / fade));
    out[at + i] *= gain;
    aligned[i] *= gain;
  }
  return aligned;
}

// TD-PSOLA along a time map: the grain for output sample ts comes from
// around source sample mapTime(ts). Voiced grains are re-spaced to hzAt(ts)
// (read `formant` times faster to raise the formants); unvoiced ones keep
// their natural spacing. Where hold(ts) is true (a sustained vowel) only
// voiced grains are used, optionally wandering over neighbors. Voiced
// grains are re-pitched where repitch(ts) is true (default: where held).
// phase shifts the first grain's center by a fraction of a period in samples.
export function psolaAlong(x, sr, marks, mapTime, outLen, { hzAt, formant = 1, hold = () => false, repitch = hold, wander = [0], phase = 0 } = {}) {
  const out = new Float32Array(Math.max(0, outLen));
  if (outLen <= 0 || !marks.length) return out;
  const nearestIndex = (ta, voicedOnly) => {
    let lo = 0;
    let hi = marks.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (marks[mid].at < ta) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && Math.abs(marks[lo - 1].at - ta) < Math.abs(marks[lo].at - ta)) lo--;
    if (voicedOnly && !marks[lo].voiced) {
      for (let k = 1; k < marks.length; k++) {
        if (marks[lo - k]?.voiced) return lo - k;
        if (marks[lo + k]?.voiced) return lo + k;
      }
    }
    return lo;
  };

  const weight = new Float32Array(out.length);
  let ts = phase;
  let grain = 0;
  while (ts < outLen) {
    const held = hold(ts);
    let idx = nearestIndex(mapTime(Math.max(0, ts)), held);
    if (held && wander.length > 1) {
      const j = idx + wander[grain++ % wander.length];
      if (marks[j]?.voiced) idx = j;
    }
    const m = marks[idx];
    const voiced = m.voiced && repitch(ts);
    const fs = voiced ? formant : 1;
    const half = Math.max(2, m.period / fs); // full two-period grain (in output samples)
    // Grains sit at fractional output positions: rounding them to whole
    // samples jitters the period and smears energy between the harmonics
    // (heard as hiss/rasp).
    const lo = Math.max(0, Math.ceil(ts - half));
    const hi = Math.min(outLen - 1, Math.floor(ts + half));
    for (let dst = lo; dst <= hi; dst++) {
      const k = dst - ts;
      const pos = m.at + k * fs;
      const i0 = Math.floor(pos);
      if (i0 < 0 || i0 + 1 >= x.length) continue;
      const frac = pos - i0;
      const w = 0.5 + 0.5 * Math.cos((Math.PI * k) / half);
      out[dst] += (x[i0] * (1 - frac) + x[i0 + 1] * frac) * w;
      weight[dst] += w;
    }
    ts += voiced ? sr / hzAt(ts) : m.period;
  }
  for (let i = 0; i < out.length; i++) if (weight[i] > 1) out[i] /= weight[i];
  return out;
}
