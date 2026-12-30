// Shared by the singers: sung units (syllables with their held notes),
// phrases (units with no rest between them) and the pitch line with its
// glides, scoops and vibrato.
import { hasLowercase, singledOut } from '../text.js';

// Notes closer than this are sung legato; a longer gap is a rest, which
// ends the phrase.
export const LEGATO_GAP_SEC = 0.3;
export const IMPORT_GAP_SEC = 0.14;

// Groups assigned notes into sung units: one per syllable group, with any
// held notes attached and the consonants it ends on.
export function buildUnits(assigned) {
  const units = [];
  const mixedCase = assigned.some(({note})=>hasLowercase(note.word || ''));
  for (let i = 0; i < assigned.length; i++) {
    const { note, syllables } = assigned[i];
    if (!syllables.length) continue;
    const segments = [{ startSec: note.startSec, endSec: note.startSec + note.durationSec, midi: note.midi }];
    // A held syllable's coda waits for its last note.
    let coda = syllables.at(-1).coda;
    while (assigned[i + 1]?.hold) {
      const { note: h, hold } = assigned[++i];
      segments.push({ startSec: h.startSec, endSec: h.startSec + h.durationSec, midi: h.midi });
      if (hold.coda.length) coda = hold.coda;
    }
    const emphatic = mixedCase && singledOut(note.word);
    units.push({ wordIndex: note.wordIndex, boundary:note.boundary, emphatic, syllables, coda, segments,
      startSec: segments[0].startSec, endSec: segments.at(-1).endSec });
  }
  return units;
}

// Short messages can hold one vowel across several separated notes on an
// imported score. Release it for the written rest and re-enter without
// repeating the word's consonants. Keep its coda on the final note only.
export function rearticulate(units, gap = IMPORT_GAP_SEC) {
  return units.flatMap(unit => {
    const parts = [];
    let start = 0;
    for (let i = 1; i <= unit.segments.length; i++) {
      const next = unit.segments[i], prev = unit.segments[i-1];
      if (next && next.startSec - prev.endSec < gap) continue;
      if (!next && !start) return unit;
      const segments = unit.segments.slice(start,i);
      const syllables = start ? [{...unit.syllables.at(-1),onset:[],coda:[]}] : unit.syllables;
      parts.push({...unit,segments,syllables,startSec:segments[0].startSec,endSec:prev.endSec,
        coda:next ? [] : unit.coda, boundary:!next && unit.boundary});
      start = i;
    }
    return parts;
  });
}

export function splitPhrases(units, gap = LEGATO_GAP_SEC) {
  const phrases = [];
  units.forEach((u, i) => {
    if (i === 0 || u.startSec - units[i - 1].endSec >= gap) phrases.push([]);
    phrases.at(-1).push(u);
  });
  return phrases;
}

// A clipped word can leave a rest before the next beat. Keep the actual
// consonant release, and never insert that rest in the middle of a word.
export function clipRap(units) {
  return units.map((u,i) => {
    const next = units[i+1];
    if (next && (u.wordIndex === next.wordIndex || next.startSec - u.startSec <= .43)) return u;
    return {...u, endSec: Math.min(u.endSec,u.startSec+.205)};
  });
}

// A spoken attack rises quickly, then falls through the vowel. Preserve
// the note onsets and some melodic motion around the middle of the part.
export function rapContour(units, voice) {
  const upper = (voice?.shift ?? 0) > -6;
  const pitches = units.map(u => u.segments[0].midi).sort((a,b) => a-b);
  const middle = pitches[Math.floor(pitches.length/2)] ?? 60;
  const center = upper ? Math.max(59, Math.min(68,middle)) : Math.max(47,Math.min(56,middle));
  const attacks = units.map((u,i) => {
    const next = units[i+1];
    const span = next ? Math.max(.025, Math.min(.33, next.startSec - u.startSec)) : .33;
    const weight = u.emphatic ? 2.2 : u.syllables[0]?.stress === 1 ? 1.25 : 0;
    const root = u.segments[0].midi;
    const pitch = center + (root - center)*.42 + weight - (voice?.id === 'lowrap' ? 1.47 : .47);
    return { at:u.startSec, pitch, span, drop:u.boundary ? 4.3 : weight ? 2.7 : 1.75 };
  });
  return {
    pitchAt(t) {
      if (!attacks.length) return center;
      let lo = 0, hi = attacks.length - 1;
      while (lo < hi) {
        const mid = (lo+hi+1)>>1;
        if (attacks[mid].at - .05 <= t) lo = mid;
        else hi = mid - 1;
      }
      const { at, pitch, span, drop } = attacks[lo];
      const p = Math.max(-.15,Math.min(1,(t-at)/span));
      return pitch + .85 * Math.exp(-((p-.12)**2)/.029) - drop * p * (.8 + .2*p);
    },
    vibratoAt: () => 0,
  };
}

// How the voice moves between and within notes. SINGING_STYLE picks one.
export const PITCH_STYLES = {
  // 'natural' (default), fitted to an original Ditty render
  // (REFERENCE_ANALYSIS.md section 7): notes sit flat on pitch, joined by
  // 44-140 ms S-curve glides with a slight overshoot; each phrase scoops up
  // into its first note; notes near 0.6 s or longer get a vibrato that
  // starts ~0.47 s in, at ~6 Hz and about a semitone peak to peak, widening as
  // it goes, with a matching swell in level.
  natural: {
    glideSec: .044, glidePerSemi: .013, maxGlideSec: .14, overshoot: .084,
    scoopSemis: 2, scoopSec: .13,
    vibratoDepth: .53, vibratoGrow: .2, vibratoHz: 6, vibratoDelay: .47, vibratoRamp: .19, minVibratoNote: .58, vibratoAm: .08,
    accent: 0.15, legatoDip: 0,
  },
  // 'hardtune': the flat, stepped auto-tune and clipped notes of Ditty's
  // faster songs.
  hardtune: {
    glideSec: 0.02, glidePerSemi: 0, maxGlideSec: 0.02, overshoot: 0,
    scoopSemis: 0, scoopSec: 0,
    vibratoDepth: 0, vibratoGrow: 0, vibratoHz: 0, vibratoDelay: 0, vibratoRamp: 1, minVibratoNote: Infinity, vibratoAm: 0,
    accent: 0.3, legatoDip: 0.4,
  },
};

const smoothstep = (p) => p * p * (3 - 2 * p);

// The singer shapes the transitions while the delivery switch controls
// whether notes step or glide. Hard-tuned takes always stay on pitch.
const inflections = {
  // A long entrance in the high voice of the 2018 recordings climbs
  // almost linearly, reaching the plateau around 180 ms. Short notes
  // get a proportionally smaller approach. See docs/voices.md.
  classic: {
    glideSec:.026, glidePerSemi:.012, maxGlideSec:.132, overshoot:.023,
    scoopSemis:7.9, scoopSec:.191, scoopPower:1.13, scoopLength:.55,
    vibratoHz:5.9, vibratoDepth:.115, vibratoGrow:.14, vibratoDelay:.183,
    minVibratoNote:.31, vibratoRamp:.066, vibratoAm:.02,
  },
  light: {
    glideSec:.018, glidePerSemi:.006, maxGlideSec:.089, overshoot:.026,
    scoopSemis:1.5, scoopSec:.082, vibratoDepth:.08, vibratoDelay:.32,
    vibratoHz:5.8, vibratoRamp:.11, minVibratoNote:.46,
  },
  tenor: {
    glideSec:.084, glidePerSemi:.009, maxGlideSec:.143, overshoot:.039,
    scoopSemis:3.4, scoopSec:.13, scoopPower:1.39,
    vibratoDepth:.046, vibratoDelay:.37, vibratoHz:4.46, vibratoRamp:.13,
  },
  indie: {
    glideSec:.082, glidePerSemi:.012, maxGlideSec:.155,
    scoopSemis:2.25, scoopSec:.158, vibratoDepth:.25, vibratoDelay:.35,
  },
  alto: {
    glideSec:.021, glidePerSemi:.005, maxGlideSec:.077, overshoot:.022,
    scoopSemis:1.56, scoopSec:.073, scoopPower:1.4,
    vibratoDepth:.15, vibratoDelay:.225, vibratoHz:6.29, vibratoRamp:.126, minVibratoNote:.37,
  },
  // Both opera voices have a continuous pitch cycle in modulation.js.
  opera: { vibratoDepth:0, scoopSemis:2 },
  soprano: {
    glideSec:.023, glidePerSemi:.007, maxGlideSec:.094, overshoot:.019,
    vibratoDepth:0, scoopSemis:2.4, scoopSec:.113, scoopPower:1.18,
  },
  soul: { glideSec: .095, maxGlideSec: .175, scoopSec: .18, scoopSemis: 2.3, vibratoDepth: .39, vibratoDelay: .32 },
  haunt: { vibratoHz: 3.1, vibratoDepth: .53, vibratoDelay: .16, minVibratoNote: .3, glideSec: .11, maxGlideSec: .2 },
  twang: { glideSec: .045, maxGlideSec: .09, overshoot: .17, scoopSemis: 2.5, scoopSec: .095, vibratoHz: 6.2, vibratoDepth: .28 },
};

// One pitch line for the whole vocal, so syllables hand over without jumps.
// `notes` are the sung notes in time order ({ startSec, endSec, midi }, held
// notes included); a note joins the one before unless a rest of
// LEGATO_GAP_SEC or more separates them. Returns pitchAt(t) in fractional
// MIDI and vibratoAt(t), the vibrato's current swing (-1..1).
export function pitchContour(notes, style = 'natural', seed = 0, expression, layer) {
  const S = style === 'hardtune' ? PITCH_STYLES.hardtune : { ...PITCH_STYLES.natural, ...inflections[expression] };
  const N = notes.map((n, i) => {
    const prev = notes[i - 1];
    const next = notes[i + 1];
    const joined = prev != null && n.startSec - prev.endSec < LEGATO_GAP_SEC;
    const sungEnd = next && next.startSec - n.endSec < LEGATO_GAP_SEC ? next.startSec : n.endSec;
    // Only the higher R&B singer was measured on ascending whole steps.
    const budget = joined ? .5 * Math.min(n.startSec - prev.startSec, sungEnd - n.startSec) : 0;
    const soulRise = budget > .07 && layer === 'soul' && expression === 'soul'
      && style === 'natural' && n.midi - prev.midi === 2;
    // Blend the measured 180 ms rise into the sustained curve. Leave
    // runs under 140 ms alone so the previous note has room to settle.
    const amount = soulRise ? smoothstep(Math.min(1, (budget - .07) / .02)) : 0;
    const sustained = smoothstep(Math.max(0, Math.min(1, (budget - .09) / .042)));
    const bend = amount * (.60 - .17 * sustained);
    // Solve p - bend*p*(1-p) = .5 so the pitch midpoint stays on the beat.
    const midpoint = 1 / (1 - bend + Math.sqrt(1 + bend*bend));
    const glide = joined
      ? Math.min(budget * (1 + .2 * amount), S.maxGlideSec, soulRise ? .132 : S.glideSec + S.glidePerSemi * Math.abs(n.midi - prev.midi))
      : 0;
    return { onset: n.startSec - glide * midpoint, bend, start: n.startSec, sungEnd, midi: n.midi, from: joined ? prev.midi : null, glide, rate: S.vibratoHz * (1 + 0.04 * Math.sin(seed + i * 2.3)) };
  });
  // Each note controls pitch from the beginning of its incoming glide.
  const noteAt = (t) => {
    let lo = 0;
    let hi = N.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (N[mid].onset <= t) lo = mid;
      else hi = mid - 1;
    }
    return lo;
  };
  // Vibrato swing and growth for note k at time t (0 outside the vibrato).
  const vibrato = (k, t) => {
    const n = N[k];
    const len = n.sungEnd - n.start;
    if (len < S.minVibratoNote) return { swing: 0, grow: 1 };
    // Shorter notes get less of the tail. Moving the vibrato earlier
    // makes even a single short vowel wobble before it settles.
    const into = t - n.start - S.vibratoDelay;
    if (into <= 0) return { swing: 0, grow: 1 };
    // Settle before the glide into the next note.
    const next = N[k + 1];
    const stop = (next?.from != null ? next.onset : n.sungEnd) - 0.03;
    const fade = Math.max(0, Math.min(1, into / S.vibratoRamp, (stop - t) / 0.06));
    return { swing: fade * Math.sin(2 * Math.PI * n.rate * into), grow: 1 + S.vibratoGrow * Math.min(1, into / 0.6) };
  };
  return {
    pitchAt(t) {
      if (!N.length) return 60;
      const k = noteAt(t);
      const n = N[k];
      let m = n.midi;
      if (n.from != null) {
        const p = Math.max(0, (t - n.onset) / n.glide);
        if (p < 1) {
          m = n.from + (n.midi - n.from) * smoothstep(p - n.bend * p * (1 - p));
        } else if (S.overshoot) {
          // Lands a touch past the note and settles back.
          const u = (t - n.onset - n.glide) / .022;
          // Fade the remaining overshoot before the following glide takes over.
          const next = N[k + 1];
          const settle = next?.from != null ? smoothstep(Math.min(1, (next.onset - t) / .015)) : 1;
          m += settle * Math.max(-.22, Math.min(.22, (n.midi - n.from) * S.overshoot)) * u * Math.exp(1 - u);
        }
      } else if (S.scoopSemis) {
        const len = n.sungEnd - n.start;
        const p = Math.max(0, t - n.start) / Math.min(S.scoopSec, 0.4 * len);
        if (p < 1) m -= S.scoopSemis * Math.min(1,len/(S.scoopLength ?? .3)) * (1-p)**(S.scoopPower ?? 2);
      }
      const v = vibrato(k, t);
      return m + S.vibratoDepth * v.grow * v.swing;
    },
    vibratoAt: (t) => (N.length ? vibrato(noteAt(t), t).swing : 0),
  };
}

