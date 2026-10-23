import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { loadCmudict } from '../../singers/diffsinger/g2p.js';
import { assignPhonemes } from '../../singers/diffsinger/align.js';
import { resample } from '../../singers/diffsinger/resample.js';
import { midiToHz } from './dsp.js';
import { pitchMarks, psolaAlong, sustainMap, trackPitch } from './psola.js';
import { DURATIONS, patchPiper } from './onnxpatch.js';
import { LEGATO_GAP_SEC, PITCH_STYLES, buildUnits, pitchContour, splitPhrases } from './phrasing.js';

export { PITCH_STYLES, buildUnits, pitchContour, splitPhrases };

// "Speak, then auto-tune" singer: a Piper (VITS) TTS voice speaks each sung
// phrase, then PSOLA tunes it onto the melody. The default voice is Piper's
// en_US LJSpeech (female, trained on the public-domain LJ Speech dataset).
// Ditty's own voice was a licensed Voctro Labs synth; this gives a real human
// timbre with the same tuned delivery.
//
// A phrase (notes with no rest between them) is spoken as one utterance, so
// words connect and are pronounced the way they are in a sentence; spoken
// word by word they came out wrong and sounded cut and pasted. The voice
// model is patched (onnxpatch.js) to report how long each phoneme lasts and
// to take durations back, so vowels on long notes are spoken longer and
// every phoneme's place in the audio is known exactly. One continuous PSOLA
// pass then maps the phrase onto the score: consonants at natural speed just
// before their beat, vowels held to fill their notes.

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_VOICE = join(root, 'singers', 'piper', 'voices', 'en_US-ljspeech-medium.onnx');

export function piperAvailable() {
  const path = process.env.PIPER_VOICE ?? DEFAULT_VOICE;
  return existsSync(path) && existsSync(`${path}.json`);
}

// CMUdict ARPAbet -> the espeak-ng IPA symbols Piper voices are trained on.
const IPA = {
  aa: 'ɑː', ae: 'æ', ah: 'ʌ', ao: 'ɔː', aw: 'aʊ', ax: 'ə', ay: 'aɪ', eh: 'ɛ', er: 'ɜː', ey: 'eɪ', ih: 'ɪ', iy: 'iː',
  ow: 'oʊ', oy: 'ɔɪ', uh: 'ʊ', uw: 'uː',
  b: 'b', ch: 'tʃ', d: 'd', dh: 'ð', f: 'f', g: 'ɡ', hh: 'h', jh: 'dʒ', k: 'k', l: 'l', m: 'm', n: 'n', ng: 'ŋ',
  p: 'p', r: 'ɹ', s: 's', sh: 'ʃ', t: 't', th: 'θ', v: 'v', w: 'w', y: 'j', z: 'z', zh: 'ʒ',
};

// Unstressed vowels the way espeak-ng writes American English: reduced "uh"
// and "er" (ə, ɚ) and a short final "ee" (i, as in "happy"). A syllable sung
// on a long note keeps its full vowel: a held "ə" is a quiet, vague murmur.
function vowelIpa(vowel, stress, final, held) {
  if (stress === 0 && vowel === 'ah' && !held) return 'ə';
  if (stress === 0 && vowel === 'er') return 'ɚ';
  if (stress === 0 && vowel === 'iy' && final && !held) return 'i';
  return IPA[vowel] ?? 'ə';
}

// A syllable sung at least this long counts as held (full vowel, some stress).
const HELD_SEC = 0.35;

// A "t" or "d" between a vowel (or "r") and an unstressed vowel is tapped
// (ɾ), the way Americans say "party", "city" and "lady".
function tapped(syllables, j, ci) {
  const s = syllables[j];
  const c = s.onset[ci];
  if (j === 0 || s.stress !== 0 || (c !== 't' && c !== 'd') || ci !== s.onset.length - 1) return false;
  const before = ci > 0 ? s.onset[ci - 1] : (syllables[j - 1].coda.at(-1) ?? 'vowel');
  return before === 'vowel' || before === 'r';
}

// One entry per IPA symbol of a word: { ch, role, syl, phone }, role being
// 'onset', 'mark' (stress), 'vowel' or 'coda'. Stress follows the
// dictionary (words like "the" stay unstressed, as in a sentence); a word
// it doesn't know stresses its first vowel. `held[j]` marks syllables sung
// on long notes: an unstressed one gets secondary stress, so it's spoken
// out rather than swallowed.
export function wordSymbols(syllables, held = []) {
  const inDict = syllables.some((s) => s.stress != null);
  const out = [];
  const add = (text, role, syl, phone = '') => {
    for (const ch of text) out.push({ ch, role, syl, phone });
  };
  syllables.forEach((s, j) => {
    s.onset.forEach((c, ci) => add(tapped(syllables, j, ci) ? 'ɾ' : IPA[c] ?? '', 'onset', j, c));
    const mark = inDict ? (s.stress === 1 ? 'ˈ' : s.stress === 2 || held[j] ? 'ˌ' : '') : j === 0 ? 'ˈ' : '';
    add(mark, 'mark', j);
    add(vowelIpa(s.vowel, s.stress, j === syllables.length - 1, held[j]), 'vowel', j, s.vowel);
    for (const c of s.coda) add(IPA[c] ?? '', 'coda', j, c);
  });
  return out;
}

export const wordIpa = (syllables) => wordSymbols(syllables).map((s) => s.ch).join('');

// Piper's id layout: BOS, then each phoneme followed by the pad id, then EOS.
export function phonemeIds(idMap, ipa) {
  const ids = [...idMap['^']];
  for (const ch of ipa) {
    const id = idMap[ch];
    if (!id) continue; // unknown symbol: skip rather than fail
    ids.push(...id, ...idMap._);
  }
  ids.push(...idMap.$);
  return ids;
}

let voice;
export async function loadVoice() {
  if (voice) return voice;
  const path = process.env.PIPER_VOICE ?? DEFAULT_VOICE;
  const config = JSON.parse(readFileSync(`${path}.json`, 'utf8'));
  const ort = await import('onnxruntime-node');
  const bytes = readFileSync(path);
  voice = {
    ort,
    // The same voice twice: one reports phoneme durations, one takes them.
    measure: await ort.InferenceSession.create(patchPiper(bytes, 'durations-out')),
    speak: await ort.InferenceSession.create(patchPiper(bytes, 'durations-in')),
    idMap: config.phoneme_id_map,
    sampleRate: config.audio.sample_rate,
    dict: loadCmudict(join(root, 'singers', 'diffsinger', 'data', 'cmudict.dict')),
  };
  return voice;
}

// VITS noise scales: lower = steadier, cleaner vowels (less rasp) to sing on.
// PIPER_NOISE=0 PIPER_NOISE_W=0 makes renders repeatable (for A/B tests).
const PIPER_NOISE = Number(process.env.PIPER_NOISE ?? 0.5);
const PIPER_NOISE_W = Number(process.env.PIPER_NOISE_W ?? 0.5);
// A syllable's onset consonants come just before its beat, within this long
// (and within 45% of the time since the previous beat).
const MAX_ONSET_SEC = 0.15;
// Each phrase is spoken at the pace its notes need, up to this much slower
// than normal. Slow speech keeps consonants and vowels clear (Whisper got
// 63% of sung words at 1.6x, 38% at normal pace); much slower slurs.
// Forcing single vowels longer instead makes the voice fade into breath
// mid-vowel, which the sustain then loops as a stutter.
const MAX_SLOW = 1.6;
// Vowel levels are evened out within this range (a held, unstressed
// syllable is spoken 10 dB or more quieter than its neighbors).
const LEVEL_UP = 10 ** (8 / 20);
const LEVEL_DOWN = 10 ** (-4 / 20);
// A short level bump where each vowel starts (its size is per style).
// Gentle: stronger values made level jumps that read as glitches.
const ACCENT_SEC = 0.08;
// Ease-off before the next attack, for styles with a legato dip.
const RELEASE_SEC = 0.05;
// Unvoiced onset consonants ("p", "s", "t", "k", "h") carry most of what
// makes a sung word understandable but are quiet next to long vowels.
const CONSONANT_GAIN = 10 ** (3.5 / 20);
const UNVOICED = new Set(['p', 't', 'k', 'f', 's', 'sh', 'th', 'hh', 'ch']);
// A phrase's last note dies away over this long instead of stopping dead.
const PHRASE_FADE_SEC = 0.15;
// " and." after each phrase (see phraseSymbols).
const FILLER = ' ənd.';

// How long unit k is sung: until the next unit's beat, or its own note's end.
const sungSec = (units, k) => (units[k + 1] ? units[k + 1].startSec : units[k].endSec) - units[k].startSec;

// A phrase's IPA symbols, tagged with the unit and syllable they belong to:
// words separated by spaces and the phrase ended with a period, the way the
// voice was trained. Each unit's last syllable ends on the unit's coda.
// A throwaway word goes before the period: this voice says the last word of
// a sentence in a creaky fry with no clear pitch, which can't be tuned.
export function phraseSymbols(units) {
  const syms = [];
  for (let k = 0; k < units.length; ) {
    if (k > 0) syms.push({ ch: ' ', role: 'space', unit: -1, syl: -1 });
    const word = [];
    for (let w = k; w < units.length && units[w].wordIndex === units[k].wordIndex; w++) word.push(w);
    const parts = word.flatMap((w) => units[w].syllables.map((s, j) => ({ w, j, s: j === units[w].syllables.length - 1 ? { ...s, coda: units[w].coda } : s })));
    const held = parts.map((part) => sungSec(units, part.w) / units[part.w].syllables.length >= HELD_SEC);
    for (const sym of wordSymbols(parts.map((part) => part.s), held)) syms.push({ ...sym, unit: parts[sym.syl].w, syl: parts[sym.syl].j });
    k = word.at(-1) + 1;
  }
  for (const ch of FILLER) syms.push({ ch, role: 'end', unit: -1, syl: -1 });
  return syms;
}

// Speaks a phrase at the pace its notes need: once to learn its phoneme
// durations, then again with the gaps between words closed, so the words
// run legato. Returns the audio and each symbol's sample range.
export async function speakPhrase(v, units) {
  const sr = v.sampleRate;
  const syms = phraseSymbols(units);
  const ids = [...v.idMap['^']];
  const owner = ids.map(() => -1);
  syms.forEach((s, i) => {
    const id = v.idMap[s.ch];
    if (!id) return;
    ids.push(...id, ...v.idMap._);
    owner.push(...id.map(() => i), ...v.idMap._.map(() => i));
  });
  ids.push(...v.idMap.$);
  owner.push(-1);
  const { ort } = v;
  const feeds = (scale, durations) => {
    const f = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor('float32', Float32Array.of(PIPER_NOISE, scale, PIPER_NOISE_W), [3]),
    };
    // Multi-speaker voices (e.g. LibriTTS-R) take a speaker id: PIPER_SPEAKER.
    if (v.measure.inputNames.includes('sid')) f.sid = new ort.Tensor('int64', BigInt64Array.of(BigInt(process.env.PIPER_SPEAKER ?? 0)), [1]);
    if (durations) f[DURATIONS] = new ort.Tensor('float32', Float32Array.from(durations), [1, 1, ids.length]);
    return f;
  };
  // The pace: how much longer the notes run than the phrase spoken normally
  // (Piper voices make 256 samples per duration frame).
  const normal = Array.from((await v.measure.run(feeds(1)))[DURATIONS].data);
  const spokenSec = (normal.reduce((n, f, i) => n + (syms[owner[i]]?.unit >= 0 ? f : 0), 0) * 256) / sr;
  const sungTotal = units.at(-1).endSec - units[0].startSec;
  const scale = Math.min(MAX_SLOW, Math.max(1, (0.9 * sungTotal) / Math.max(0.1, spokenSec)));
  const natural = scale === 1 ? normal : Array.from((await v.measure.run(feeds(scale)))[DURATIONS].data);
  const frames = natural.map((f, i) => (syms[owner[i]]?.role === 'space' ? 0 : f));
  const audio = Float32Array.from((await v.speak.run(feeds(scale, frames))).output.data);
  const total = frames.reduce((a, b) => a + b, 0);
  const hop = total ? audio.length / total : 256;
  const ranges = syms.map(() => [Infinity, -Infinity]);
  let at = 0;
  frames.forEach((f, i) => {
    const r = ranges[owner[i]];
    if (r && f > 0) {
      r[0] = Math.min(r[0], Math.round(at * hop));
      r[1] = Math.max(r[1], Math.round((at + f) * hop));
    }
    at += f;
  });
  return { audio, syms, ranges };
}

// Evens out the level of y[a, b) toward its median, in 10 ms blocks, by at
// most +-5 dB, easing in and out over the first and last 15 ms.
function flatten(y, a, b, sr) {
  const n = Math.round(0.01 * sr);
  if (b - a < 6 * n) return;
  const blocks = [];
  for (let s = a; s + n <= b; s += n) {
    let e = 0;
    for (let i = s; i < s + n; i++) e += y[i] * y[i];
    blocks.push(Math.sqrt(e / n));
  }
  const target = [...blocks].sort((u, w) => u - w)[blocks.length >> 1];
  if (!(target > 0)) return;
  const g = blocks.map((r) => (r > 0 ? Math.min(1.78, Math.max(0.56, target / r)) : 1));
  const ease = Math.round(0.015 * sr);
  for (let i = a; i < b; i++) {
    const pos = (i - a) / n - 0.5;
    const j = Math.max(0, Math.min(g.length - 1, Math.floor(pos)));
    const f = Math.max(0, Math.min(1, pos - j));
    const gain = g[j] + (g[Math.min(g.length - 1, j + 1)] - g[j]) * f;
    const edge = Math.min(1, (i - a) / ease, (b - 1 - i) / ease);
    y[i] *= 1 + (gain - 1) * edge;
  }
}

// RMS of the loudest half of a stretch's 10 ms frames (a vowel's level,
// not dragged down by its fade into the next sound).
function loudLevel(x, a, b, sr) {
  const n = Math.round(0.01 * sr);
  const frames = [];
  for (let s = Math.max(0, a); s + n <= Math.min(x.length, b); s += n) {
    let e = 0;
    for (let i = s; i < s + n; i++) e += x[i] * x[i];
    frames.push(e / n);
  }
  if (!frames.length) return 0;
  frames.sort((u, w) => w - u);
  const top = frames.slice(0, Math.max(1, frames.length >> 1));
  return Math.sqrt(top.reduce((s, e) => s + e, 0) / top.length);
}

// Pitch track of a spoken phrase, corrected with what each stretch is: the
// detector misses parts of breathy vowels and hears pitch in some "s" and
// "t" sounds, and either way PSOLA then takes grains from the wrong place.
// Vowels are pitched throughout (gaps filled from the vowel's own detected
// pitch, else the nearest in the phrase); unvoiced consonants never are.
function voicing(x, sr, syms, ranges) {
  const track = trackPitch(x, sr);
  const { f0, hop } = track;
  const frames = (i) => [Math.max(0, Math.floor(ranges[i][0] / hop)), Math.min(f0.length, Math.ceil(ranges[i][1] / hop))];
  const nearest = (k, lo, hi) => {
    for (let d = 1; d < f0.length; d++) {
      if (k - d >= lo && f0[k - d] > 0) return f0[k - d];
      if (k + d < hi && f0[k + d] > 0) return f0[k + d];
      if (k - d < lo && k + d >= hi) return 0;
    }
    return 0;
  };
  const filled = Float32Array.from(f0);
  syms.forEach((s, i) => {
    if (!(ranges[i][1] > ranges[i][0])) return;
    const [a, b] = frames(i);
    if (s.role === 'vowel') {
      for (let k = a; k < b; k++) {
        if (f0[k] > 0) continue;
        filled[k] = nearest(k, a, b) || nearest(k, 0, f0.length) || 200;
      }
    } else if ((s.role === 'onset' || s.role === 'coda') && UNVOICED.has(s.phone)) {
      for (let k = a; k < b; k++) filled[k] = 0;
    }
  });
  return { ...track, f0: filled };
}

// Maps a spoken phrase onto the score in one PSOLA pass and shapes its
// level. Returns the sung audio and the sample it starts at.
function singPhrase(spoken, units, contour, S, sr) {
  const { audio: x, syms, ranges } = spoken;
  const span = (pred) => {
    let a = Infinity;
    let b = -Infinity;
    syms.forEach((s, i) => {
      if (pred(s) && ranges[i][1] > ranges[i][0]) {
        a = Math.min(a, ranges[i][0]);
        b = Math.max(b, ranges[i][1]);
      }
    });
    return a < b ? [a, b] : null;
  };
  // Where each unit is in the spoken audio: its first consonant, its (first)
  // vowel, and its end (any later syllables and the coda).
  const src = units.map((u, k) => {
    const all = span((s) => s.unit === k) ?? [0, 1];
    const vowel = span((s) => s.unit === k && s.syl === 0 && s.role === 'vowel') ?? all;
    return { start: all[0], vowelStart: vowel[0], vowelEnd: vowel[1], end: Math.max(all[1], vowel[1]) };
  });
  // Where it goes in the song: the vowel starts on the beat, its onset just
  // before, and it lasts until the next unit's onset (or its note's end).
  const beat = units.map((u) => Math.round(u.startSec * sr));
  const onset = src.map((s, k) => Math.max(0, Math.min(s.vowelStart - s.start, Math.round(MAX_ONSET_SEC * sr), k > 0 ? Math.floor(0.45 * (beat[k] - beat[k - 1])) : Infinity)));
  const outStart = beat.map((b, k) => b - onset[k]);
  const last = units.length - 1;
  const outEnd = units.map((u, k) => (k < last ? outStart[k + 1] : Math.max(beat[k] + 1, Math.round(u.endSec * sr)) + Math.min(src[k].end - src[k].vowelEnd, Math.round(0.12 * sr))));

  const marks = pitchMarks(x, sr, voicing(x, sr, syms, ranges));
  const segs = [];
  const linear = (a, b, from, to) => (t) => from + ((t - a) / Math.max(1, b - a)) * (to - from);
  units.forEach((u, k) => {
    const s = src[k];
    if (onset[k] > 0) segs.push({ a: outStart[k], b: beat[k], map: linear(outStart[k], beat[k], s.start, s.vowelStart), hold: false });
    const body = Math.max(1, outEnd[k] - beat[k]);
    const coda = Math.min(s.end - s.vowelEnd, Math.floor(0.5 * body));
    const vowel = body - coda;
    const sustain = sustainMap(x, marks, s.vowelStart, s.vowelEnd, vowel, sr);
    segs.push({ a: beat[k], b: beat[k] + vowel, map: (t) => sustain(t - beat[k]), hold: true });
    if (coda > 0) segs.push({ a: beat[k] + vowel, b: outEnd[k], map: linear(beat[k] + vowel, outEnd[k], s.vowelEnd, s.end), hold: false });
  });
  const t0 = outStart[0];
  const outLen = Math.max(1, outEnd[last] - t0);
  const segAt = (t) => {
    let lo = 0;
    let hi = segs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (segs[mid].a <= t) lo = mid;
      else hi = mid - 1;
    }
    return segs[lo];
  };
  const y = psolaAlong(x, sr, marks, (ts) => segAt(t0 + ts).map(t0 + ts), outLen, {
    hzAt: (ts) => midiToHz(contour.pitchAt((t0 + ts) / sr)),
    formant: FORMANT,
    hold: (ts) => segAt(t0 + ts).hold,
    repitch: () => true,
  });
  // Held vowels at one level: looping a vowel can still carry a few dB of
  // its own rise and fall, which comes out as a wobble at the loop rate.
  for (const seg of segs) if (seg.hold) flatten(y, seg.a - t0, seg.b - t0, sr);

  // Level. Vowels are evened out, unit by unit (crossfaded over 15 ms):
  // speech drops unstressed syllables 10 dB or more, and on a held note that
  // sounds like the voice cutting out.
  const vowelLevel = src.map((s) => loudLevel(x, s.vowelStart, s.vowelEnd, sr));
  const target = [...vowelLevel].sort((p, q) => p - q)[vowelLevel.length >> 1];
  const unitGain = vowelLevel.map((l) => (l > 0 ? Math.min(LEVEL_UP, Math.max(LEVEL_DOWN, target / l)) : 1));
  const xfade = Math.round(0.015 * sr);
  const levelAt = (t, k) => {
    if (k > 0 && t < outStart[k] + xfade / 2) {
      const f = Math.max(0, (t - (outStart[k] - xfade / 2)) / xfade);
      return unitGain[k - 1] + (unitGain[k] - unitGain[k - 1]) * Math.min(1, f);
    }
    if (k < last && t > outStart[k + 1] - xfade / 2) {
      const f = (t - (outStart[k + 1] - xfade / 2)) / xfade;
      return unitGain[k] + (unitGain[k + 1] - unitGain[k]) * Math.min(1, f);
    }
    return unitGain[k];
  };
  // Unvoiced onset consonants are lifted (smoothly, over ~6 ms).
  const lift = new Uint8Array(x.length);
  syms.forEach((s, i) => {
    if (s.role === 'onset' && UNVOICED.has(s.phone)) for (let n = Math.max(0, ranges[i][0]); n < Math.min(x.length, ranges[i][1]); n++) lift[n] = 1;
  });
  let e = 0;
  let n = 0;
  for (const v of x) {
    if (Math.abs(v) > 1e-3) {
      e += v * v;
      n++;
    }
  }
  const gain = n ? 0.12 / Math.sqrt(e / n) : 0;
  const accentLen = Math.round(ACCENT_SEC * sr);
  const fadeLen = Math.min(Math.round(PHRASE_FADE_SEC * sr), outLen >> 1);
  const smooth = Math.exp(-1 / (0.002 * sr));
  let liftLevel = 1;
  let k = 0;
  for (let i = 0; i < outLen; i++) {
    const t = t0 + i;
    while (k < last && t >= outStart[k + 1]) k++;
    const seg = segAt(t);
    const srcPos = Math.round(seg.map(t));
    const wantLift = !seg.hold && lift[srcPos] ? CONSONANT_GAIN : 1;
    liftLevel = wantLift + (liftLevel - wantLift) * smooth;
    const since = t - beat[k];
    const even = levelAt(t, k);
    const accent = since >= 0 && since < accentLen ? 1 + S.accent * (1 - since / accentLen) : 1;
    // Styles with a legato dip ease off before each next attack.
    const toNext = k < last ? outStart[k + 1] - t : Infinity;
    const dip = S.legatoDip && toNext < RELEASE_SEC * sr ? 1 - S.legatoDip * (1 - toNext / (RELEASE_SEC * sr)) : 1;
    const fadeIn = Math.min(1, i / (0.008 * sr));
    const fadeOut = i > outLen - fadeLen ? 0.5 + 0.5 * Math.cos((Math.PI * (i - (outLen - fadeLen))) / fadeLen) : 1;
    const swell = S.vibratoAm ? 1 + S.vibratoAm * contour.vibratoAt(t / sr) : 1;
    y[i] *= gain * even * liftLevel * accent * dip * fadeIn * fadeOut * swell;
  }
  return { audio: y, start: t0 };
}

// Brighter, younger formants: grains are read slightly faster, which raises
// the vocal tract resonances without changing pitch (VOICE_FORMANT, 1 = off).
const FORMANT = Number(process.env.VOICE_FORMANT ?? 1.08);

// Same signature as the other singers: score in, mono Float32Array out.
export async function singPiper(score, sampleRate) {
  const v = await loadVoice();
  const sr = v.sampleRate;
  const style = process.env.SINGING_STYLE ?? 'natural';
  const S = PITCH_STYLES[style] ?? PITCH_STYLES.natural;
  const units = buildUnits(assignPhonemes(v.dict, score.notes));
  const contour = pitchContour(units.flatMap((u) => u.segments), style);
  const out = new Float32Array(Math.ceil((score.durationSec + 1) * sr));
  for (const phrase of splitPhrases(units)) {
    const { audio, start } = singPhrase(await speakPhrase(v, phrase), phrase, contour, S, sr);
    for (let i = 0; i < audio.length; i++) {
      const at = start + i;
      if (at >= 0 && at < out.length) out[at] += audio[i];
    }
  }
  return resample(out, sr, sampleRate);
}
