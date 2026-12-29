import { barBeats } from './music.js';
import { subdivisions } from './arrange.js';
import { hasLowercase, singledOut } from './text.js';

// A held note can highlight a stressed vowel. A short unstressed syllable
// normally works better between beats. Keep rests outside of words.
const light = new Set('a an the to of for in on at am is it and or my his her your its with as'.split(' '));
const weakEndings = new Set([...light,...'and but or so that was your i he she we they'.split(' ')]);
function emphasis(syl, mixedCase) {
  if (syl.stress === '0') return 0;
  if (mixedCase && singledOut(syl.word)) return 1.2;
  if (syl.stress === '2' || light.has(syl.word.toLowerCase())) return .35;
  return 1;
}

function metric(beat, meter) {
  const step = Math.round(beat * 4);
  if (step % (meter * 4) === 0) return 1;
  if (meter === 4 && step % 8 === 0) return .7;
  if (step % 4 === 0) return .38;
  return step % 2 === 0 ? 0 : -.15;
}

function cost(s, beat, sec, rest, weight) {
  const { lastInWord, sentenceStart, sentenceEnd, accent } = s;
  let score = metric(beat, weight) * (.45 - .9 * accent - .5 * sentenceStart);
  const min = .14 + .05 * accent;
  if (sec < min) score += 200 * (min - sec) ** 2;
  const max = .31 + .37 * accent + (sentenceEnd ? .55 : 0);
  if (sec > max) score += 5 * (sec - max) + 3 * (sec - max) ** 2;
  if (!lastInWord && sec > .5) score += 8 * (sec - .5);
  if (rest > .23 && s.weakEnding) score += 12;
  if (rest > .075) score += !lastInWord ? 12 + 12 * rest : sentenceEnd ? -5 : 0;
  if (sentenceEnd && sec < .3 && rest < .075) score += 1;
  if (sentenceStart && sec >= .3) score -= .55;
  // A long held repeat can push the next sentence onto a run of 16ths.
  // Prefer durations near each syllable's share of the total vocal time.
  // Halving or doubling a duration carries the same penalty.
  if (s.target) score += 2.65 * Math.log(sec/s.target) ** 2 * (s.repeat ? .64 : 1);
  return score;
}

// Keep rapid passing notes intact. A uniform subdivision limit can force
// four syllables onto an eighth note while a long note only takes four.
// Start with comfortable subdivisions, then give any extra syllable to
// the note that would leave it the most time. Imports have a fixed limit.
function splitCounts(notes, beatSec, count, exact) {
  const seconds = notes.map(note => note.beats * beatSec);
  if (exact) return seconds.map(subdivisions);
  const limit = Math.max(3, Math.ceil(count / notes.length) + 2);
  const splits = seconds.map(t => Math.min(limit, subdivisions(t)));
  let capacity = splits.reduce((sum, n) => sum + n, 0);
  while (capacity < count) {
    let best = 0;
    for (let i=1; i<notes.length; i++) {
      if (seconds[i] / (splits[i]+1) > seconds[best] / (splits[best]+1)) best = i;
    }
    splits[best]++;
    capacity++;
  }
  return splits;
}

// Preserve the sung pickup and the last held note of a refrain. Fit the
// rest as a quick opening run that relaxes into a longer answer. Leave
// these as preferences so a crowded message can still use every note.
function shapeRefrain(notes,syllables,pickup,spb) {
  const pickupNotes = notes.filter(note=>note.startBeat<pickup).length;
  const count = syllables.length;
  if (!pickupNotes || count<pickupNotes+3 || count>notes.length) return 0;
  const seconds = notes.slice(pickupNotes,-1).reduce((sum,n)=>sum+n.beats*spb,0);
  const space = Math.min(2.2*spb,seconds/(count-pickupNotes-1));
  const base = Math.min(space,spb*.54);
  for (const [j,s] of syllables.entries()) {
    if (j<pickupNotes || j===count-1) {
      s.target = (j<pickupNotes ? notes[j] : notes.at(-1)).beats*spb;
      continue;
    }
    const u = (j-pickupNotes)/(count-pickupNotes-1);
    const stretch = u<.37 ? .12 : u<.76 ? .84 : 2.4;
    const stress = .9+.16*s.accent+.33*s.sentenceEnd;
    s.target = Math.min(1.25,base+(space-base)*stretch)*stress;
  }
  return pickupNotes;
}

// Find the least disruptive assignment of the actual sung vowels to the
// song. Each step consumes one or more notes (a held vowel), or subdivides
// one note among several syllables. Instrumental rests stay where written.
export function alignPerformance(template, fitted, sung) {
  const notes = fitted.notes;
  const m = notes.length, n = sung.length;
  const beatSec = 60 / template.tempo, pickup = template.pickup ?? 0;
  const meter = barBeats(template.meter);
  const gaps = notes.map((note,i) => i+1 === m ? 0 : Math.max(0,
    (notes[i+1].startBeat - note.startBeat - note.beats) * beatSec));
  const mixedCase = sung.some(s=>hasLowercase(s.word));
  const syllables = sung.map(s => ({ ...s, accent:emphasis(s,mixedCase) }));
  if (!template.exact) {
    const total = notes.reduce((sum,n)=>sum+n.beats,0);
    const weights = syllables.map(s=>(s.repeat ? .67 : 1)*(.82+.38*s.accent+.17*s.sentenceEnd));
    const share = total / weights.reduce((a,b)=>a+b,0);
    for (let i=0;i<n;i++) {
      syllables[i].target = Math.max(.138,Math.min(.53,share*beatSec*weights[i]));
    }
  }
  // In an extended solo the first vowel can sing through the opening
  // run. Preserve the written breaths and prefer a strong word before
  // each rest, even when the preceding note has been subdivided.
  const solo = template.cut==='extended' && !template.exact;
  if (solo) {
    for (const s of syllables) {
      s.weakEnding = !s.sentenceEnd && weakEndings.has(s.word.toLowerCase());
    }
    syllables[0].target = 1.08;
    syllables[n-1].target = notes.at(-1).beats*beatSec;
  }
  const pickupNotes = template.refrain && !template.exact && !solo ? shapeRefrain(notes,syllables,pickup,beatSec) : 0;
  const table = Array.from({length:m+1}, () => new Float64Array(n+1).fill(Infinity));
  const path = Array.from({length:m+1}, () => new Int16Array(n+1));
  // Short messages can leave an instrumental answer after a sentence.
  // The MIDI/recording importer promises to play every supplied onset.
  const spare = template.exact ? 0 : m - n;
  const maxPause = spare >= 3 ? 3 : spare >= 1 ? 1 : 0;
  // A positive step packs the number of notes sung and the following
  // rest, a negative one counts subdivisions of a single note.
  const stride = m + 1;
  table[0][0] = 0;
  const splitLimit = splitCounts(notes,beatSec,n,template.exact);
  const holdLimit = template.exact ? Math.max(5,Math.ceil(m/n)+1) : 5;
  for (let i = 0; i < m; i++) {
    const note = notes[i], beat = note.startBeat - pickup;
    const splits = splitLimit[i];
    const anchor = solo ? (i<3 || i===m-1) : pickupNotes>0 && (i<pickupNotes || i===m-1);
    for (let j = 0; j < n; j++) {
      const prior = table[i][j];
      if (!Number.isFinite(prior)) continue;
      const s = syllables[j];
      let length = 0, breaks = 0;
      for (let k = 1; k <= Math.min(holdLimit, m-i); k++) {
        // A local performance cannot lose its last notes just because the
        // lyric is short. Re-attack the vowel after a rest as a last resort.
        if (k > 1 && gaps[i+k-2] > .001) {
          if (!template.exact) break;
          breaks += 6 + 7*gaps[i+k-2];
        }
        length += notes[i+k-1].beats * beatSec;
        if (!template.exact && k > 1 && length > (s.sentenceEnd ? 2.1 : 1.55)) break;
        const hold = (k-1) * (.63 - .35*s.accent - .24*s.sentenceEnd - .16*s.sentenceStart);
        const crossesAnchor = k>1 && pickupNotes>0 && (i<pickupNotes || i+k===m);
        const run = pickupNotes>0 && j<.48*n ? 1.15*(k-1) : 0;
        const value = prior + cost(s, beat, length, gaps[i+k-1], meter) + hold + breaks
          + run + (crossesAnchor ? 14 : 0)
          + (solo && j===0 && k<3 ? 11*(3-k) : 0);
        if (value < table[i+k][j+1]) {
          table[i+k][j+1] = value;
          path[i+k][j+1] = k;
        }
        if (solo || i<pickupNotes || !s.sentenceEnd || j+1===n || gaps[i+k-1]>.075) continue;
        // Compare to a vowel held right through to the next phrase. The
        // written rests still have priority. Reward pickup into a strong beat.
        for (let skip=1; skip<=maxPause && i+k+skip<m; skip++) {
          const after = i+k+skip;
          const rest = (notes[after].startBeat-notes[i+k].startBeat)*beatSec;
          if (rest > 1.03) break;
          if (rest < .27 || gaps[after-1] > .075) continue;
          const downbeat = metric(notes[after].startBeat-pickup,meter);
          const restBonus = 2.6 - .64*skip + .44*downbeat - 4*(rest-.46)**2;
          const breathed = value-restBonus;
          if (breathed < table[after][j+1]) {
            table[after][j+1] = breathed;
            path[after][j+1] = k+skip*stride;
          }
        }
      }
      for (let k = 2; k <= Math.min(n-j,splits); k++) {
        const b = note.beats / k;
        let value = prior + (k-1) * (anchor ? 19 : 1.85);
        for (let l = 0; l < k; l++) {
          value += cost(syllables[j+l], beat+l*b, b*beatSec, l+1===k ? gaps[i] : 0, meter);
        }
        if (value < table[i+1][j+k]) {
          table[i+1][j+k] = value;
          path[i+1][j+k] = -k;
        }
      }
    }
  }
  if (!Number.isFinite(table[m][n])) return null;
  const result = [];
  for (let i=m,j=n; i>0 && j>0;) {
    const step = path[i][j];
    const k = step > 0 ? step % stride : step;
    if (step > 0) i -= Math.floor(step/stride);
    if (k > 0) {
      for (let l = 1; l <= k; l++) result.push({ ...notes[i-l], syllable:j-1, hold:l<k });
      i-=k;
      j--;
    } else {
      const base=notes[i-1], beats=base.beats / -k;
      for (let l = 1; l <= -k; l++) result.push({ ...base, beats, startBeat:base.startBeat + (-k-l)*beats, syllable:j-l });
      i--;
      j+=k;
    }
  }
  return { ...fitted, notes:result.reverse() };
}
