import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decodeWav } from '../audio.js';
import { loadCmudict } from '../../singers/diffsinger/g2p.js';
import { assignPhonemes } from '../../singers/diffsinger/align.js';
import { resample } from '../../singers/diffsinger/resample.js';
import { midiToHz } from './dsp.js';
import { pitchMarks, psolaAlong, sustainMap, trackPitch } from './psola.js';
import { PITCH_STYLES, buildUnits, pitchContour, splitPhrases } from './phrasing.js';

// UTAU-voicebank singer for English ARPAsing banks: real recorded singing.
// The default bank is "Milk - English -" (see singers/utau/README.md for its
// terms: the bank's name must be credited with published work, commercial
// use needs the author's approval).
//
// A bank is a set of recorded transitions ("aliases") named in ARPAbet:
// "- k" (silence into k), "k ae" (k into ae), "ae t", "t -", "ay er"... Each
// one's oto.ini entry says where it sits in its WAV (offset), how much of
// its start is fixed consonant, where it ends (cutoff), which point lands on
// the beat (preutterance) and how much of its start crossfades with the
// sound before it (overlap). Like UTAU, each sung syllable is a chain of
// these: the consonants lead in just before the beat, the vowel lands on it
// and is held (stretched) until the next syllable's consonants, and every
// recording is pitched onto the melody's pitch line.

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
export const DEFAULT_BANK = join(root, 'singers', 'utau', 'voices', 'milk-en', 'Milk - English -');
const bankDir = () => process.env.UTAU_VOICE ?? DEFAULT_BANK;

// "voice: <bank name>" from the bank's character.txt: its terms require the
// bank's name on published work, written exactly as given.
export function voiceCredit() {
  const dir = bankDir();
  const file = join(dir, 'character.txt');
  const name = existsSync(file) ? readFileSync(file, 'latin1').match(/^name=(.*)$/m)?.[1]?.trim() : null;
  return `voice: ${name || dir.split(/[\\/]/).pop()}`;
}

export function utauAvailable() {
  const dir = bankDir();
  return existsSync(join(dir, 'prefix.map')) || existsSync(join(dir, 'oto.ini'));
}

const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function noteMidi(name) {
  const m = String(name).match(/^([A-G])(#|b)?(-?\d)$/);
  if (!m) return null;
  return 12 * (Number(m[3]) + 1) + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

// An alias without its take number ("k ae2" and "- k4" are second takes of
// "k ae" and "- k").
export const aliasKey = (alias) => alias.trim().replace(/\d+$/, '');

// oto.ini: file.wav=alias,offset,consonant,cutoff,preutterance,overlap (ms).
export function parseOto(text, folder, suffix = '') {
  const index = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([^=]+)=([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*)/);
    if (!m) continue;
    let alias = m[2].trim();
    if (suffix && alias.endsWith(suffix)) alias = alias.slice(0, -suffix.length);
    const key = aliasKey(alias);
    if (!key) continue;
    const entry = {
      file: join(folder, m[1].trim()),
      alias,
      offset: Number(m[3]) || 0,
      consonant: Number(m[4]) || 0,
      cutoff: Number(m[5]) || 0,
      pre: Number(m[6]) || 0,
      overlap: Number(m[7]) || 0,
    };
    if (!index.has(key)) index.set(key, []);
    index.get(key).push(entry);
  }
  return index;
}

// prefix.map: note, prefix, suffix per line; here the suffix names the
// pitch folder ("F#4") that the note is sung from.
function parsePrefixMap(text) {
  const map = [];
  for (const line of text.split(/\r?\n/)) {
    const [note, , suffix] = line.split('\t');
    const midi = noteMidi(note?.trim());
    if (midi != null && suffix?.trim()) map.push([midi, suffix.trim()]);
  }
  return map;
}

let bank;
export function loadBank(dir = bankDir()) {
  if (bank?.dir === dir) return bank;
  const pmPath = join(dir, 'prefix.map');
  const pm = existsSync(pmPath) ? parsePrefixMap(readFileSync(pmPath, 'latin1')) : [];
  const suffixes = [...new Set(pm.map(([, s]) => s))];
  const pitches = {};
  for (const s of suffixes) {
    const folder = join(dir, s);
    const oto = join(folder, 'oto.ini');
    if (existsSync(oto)) pitches[s] = { index: parseOto(readFileSync(oto, 'latin1'), folder, s), midi: noteMidi(s) };
  }
  if (!suffixes.length) pitches[''] = { index: parseOto(readFileSync(join(dir, 'oto.ini'), 'latin1'), dir), midi: 66 };
  const byMidi = new Map(pm.filter(([, s]) => pitches[s]));
  bank = {
    dir,
    pitches,
    // The pitch folder a note is sung from: the one recorded nearest to it
    // (ties go to the higher one), so pitch shifts stay small. The bank's
    // prefix.map sends F4 and below to A3, a shift of up to 8 semitones,
    // which PSOLA thins out; it only decides for banks without named pitches.
    folderFor(midi) {
      const names = Object.keys(pitches).filter((s) => pitches[s].midi != null);
      if (!names.length) return byMidi.get(Math.round(midi)) ?? Object.keys(pitches)[0];
      return names.reduce((best, s) => {
        const d = Math.abs(pitches[s].midi - midi);
        const db = Math.abs(pitches[best].midi - midi);
        return d < db || (d === db && pitches[s].midi > pitches[best].midi) ? s : best;
      }, names[0]);
    },
    dict: null,
    wavs: new Map(),
    segments: new Map(),
  };
  return bank;
}

// The first take of an alias in a pitch folder, or null.
function find(b, folder, key) {
  return b.pitches[folder]?.index.get(key)?.[0] ?? null;
}

// Rendering runs at 44.1 kHz; recordings at other rates are converted.
const SR = 44100;

function wav(b, file) {
  if (!b.wavs.has(file)) {
    const { samples, sampleRate } = decodeWav(readFileSync(file));
    b.wavs.set(file, sampleRate === SR ? samples : resample(samples, sampleRate, SR));
  }
  return b.wavs.get(file);
}

// An alias's audio (with a little margin either side for PSOLA grains) and
// its pitch marks, cached.
const MARGIN_SEC = 0.02;
function segment(b, entry, folder) {
  const id = `${entry.file}|${entry.offset}|${entry.cutoff}`;
  if (b.segments.has(id)) return b.segments.get(id);
  const x = wav(b, entry.file);
  const sr = SR;
  const off = Math.round((entry.offset / 1000) * sr);
  const len = entry.cutoff < 0 ? Math.round((-entry.cutoff / 1000) * sr) : Math.max(1, x.length - off - Math.round((entry.cutoff / 1000) * sr));
  const margin = Math.round(MARGIN_SEC * sr);
  const a = Math.max(0, off - margin);
  const end = Math.min(x.length, off + len + margin);
  const audio = x.subarray(a, end);
  // Pitch is searched around the folder's own note (an octave either way).
  const hz = midiToHz(b.pitches[folder]?.midi ?? 66);
  const track = trackPitch(audio, sr, { minHz: Math.max(60, hz / 2), maxHz: Math.min(1100, hz * 2) });
  const seg = { audio, start: off - a, length: Math.min(len, end - off), marks: pitchMarks(audio, sr, track) };
  b.segments.set(id, seg);
  return seg;
}

const VOWELS = new Set(['aa', 'ae', 'ah', 'ao', 'aw', 'ax', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw']);

// A tapped "t"/"d" (dx), between a vowel or "r" and an unstressed vowel, as
// in "party" or "city", when the bank has it.
function tap(syllables, j, ci, b, folder) {
  const s = syllables[j];
  const c = s.onset[ci];
  if (j === 0 || s.stress !== 0 || (c !== 't' && c !== 'd') || ci !== s.onset.length - 1) return c;
  const before = ci > 0 ? s.onset[ci - 1] : (syllables[j - 1].coda.at(-1) ?? 'vowel');
  return (before === 'vowel' || before === 'r') && find(b, folder, `dx ${s.vowel}`) ? 'dx' : c;
}

// The syllables of a phrase, one per vowel, with their beats (a unit sung
// on one note with several syllables shares the note evenly).
export function phraseSyllables(units, b) {
  const out = [];
  units.forEach((u, k) => {
    const end = units[k + 1] ? units[k + 1].startSec : u.endSec;
    const n = u.syllables.length;
    u.syllables.forEach((s, j) => {
      const beat = u.startSec + ((end - u.startSec) * j) / n;
      const last = j === n - 1;
      out.push({
        ...s,
        coda: last ? u.coda : s.coda,
        beat,
        end: last ? u.endSec : u.startSec + ((end - u.startSec) * (j + 1)) / n,
        folder: b.folderFor(u.segments[Math.min(u.segments.length - 1, Math.floor((j * u.segments.length) / n))].midi),
        wordIndex: u.wordIndex,
      });
    });
  });
  // Taps, decided per word in context.
  for (let i = 0; i < out.length; i++) {
    const word = out.filter((s) => s.wordIndex === out[i].wordIndex);
    const j = word.indexOf(out[i]);
    out[i].onset = out[i].onset.map((c, ci) => tap(word, j, ci, b, out[i].folder));
  }
  return out;
}

// The chain of aliases for a phrase: [{ entry, folder, beat (sec, the point
// that lands on the beat), kind, syl }]. Missing aliases fall back to
// simpler ones ("ae t" -> "ae -", "k ae" -> "- ae", "s t" -> "s -" + "- t").
export function aliasChain(syls, b) {
  const chain = [];
  const add = (key, folder, kind, syl, alts = []) => {
    for (const k of [key, ...alts]) {
      const e = find(b, folder, k);
      if (e) {
        chain.push({ entry: e, folder, kind, syl, key: k });
        return true;
      }
    }
    return false;
  };
  const consonants = (list, folder, syl) => {
    for (let j = 0; j + 1 < list.length; j++) {
      if (!add(`${list[j]} ${list[j + 1]}`, folder, 'cc', syl)) {
        add(`${list[j]} -`, folder, 'cc', syl);
        add(`- ${list[j + 1]}`, folder, 'cc', syl);
      }
    }
  };
  const first = syls[0];
  if (first.onset.length) {
    add(`- ${first.onset[0]}`, first.folder, 'start', 0);
    consonants(first.onset, first.folder, 0);
    add(`${first.onset.at(-1)} ${first.vowel}`, first.folder, 'cv', 0, [`- ${first.vowel}`]);
  } else add(`- ${first.vowel}`, first.folder, 'cv', 0, [first.vowel]);
  for (let i = 0; i + 1 < syls.length; i++) {
    const a = syls[i];
    const z = syls[i + 1];
    const between = [...a.coda, ...z.onset];
    if (!between.length) {
      add(`${a.vowel} ${z.vowel}`, z.folder, 'cv', i + 1, [`q ${z.vowel}`, `- ${z.vowel}`]);
      continue;
    }
    add(`${a.vowel} ${between[0]}`, a.folder, 'vc', i, [`${a.vowel} -`]);
    consonants(between, z.folder, i + 1);
    add(`${between.at(-1)} ${z.vowel}`, z.folder, 'cv', i + 1, [`- ${z.vowel}`]);
  }
  const last = syls.at(-1);
  if (last.coda.length) {
    add(`${last.vowel} ${last.coda[0]}`, last.folder, 'vc', syls.length - 1, [`${last.vowel} -`]);
    consonants(last.coda, last.folder, syls.length - 1);
    add(`${last.coda.at(-1)} -`, last.folder, 'end', syls.length - 1);
  } else add(`${last.vowel} -`, last.folder, 'end', syls.length - 1);
  return chain;
}

// Consonants before a vowel are squeezed (never stretched) when they don't
// fit in this share of the time since the previous vowel.
const MAX_LEAD_SHARE = 0.5;
// The first consonants of a phrase may start at most this early.
const MAX_LEAD_SEC = 0.25;

// When each alias's beat point falls. A vowel (cv) lands on its syllable's
// beat; the consonant aliases before it are chained back from there, each
// one's beat point where the next one's recording starts; the phrase's
// last vowel ends with its note and its closing aliases follow.
export function placeChain(chain, syls) {
  const ms = (e) => e.entry.pre / 1000;
  // Backwards from each vowel.
  let i = chain.length - 1;
  // Ending: forward from the last note's end.
  const lastSyl = syls.at(-1);
  let endStart = chain.length;
  while (endStart > 0 && chain[endStart - 1].kind !== 'cv') endStart--;
  let t = lastSyl.end;
  for (let k = endStart; k < chain.length; k++) {
    chain[k].beat = t;
    if (chain[k + 1]) t += ms(chain[k + 1]);
  }
  i = endStart - 1;
  while (i >= 0) {
    const e = chain[i];
    if (e.kind === 'cv') {
      e.beat = syls[e.syl].beat;
      // The consonant aliases leading into this vowel.
      let k = i - 1;
      const lead = [];
      while (k >= 0 && chain[k].kind !== 'cv') lead.unshift(chain[k--]);
      // Their total length, squeezed to fit after the previous vowel.
      const room = e.syl > 0 ? (syls[e.syl].beat - syls[e.syl - 1].beat) * MAX_LEAD_SHARE : MAX_LEAD_SEC;
      const natural = [...lead.slice(1), e].reduce((s, x) => s + ms(x), 0);
      const squeeze = natural > room ? room / natural : 1;
      let at = e.beat;
      for (let j = lead.length - 1; j >= 0; j--) {
        at -= ms(lead[j + 1] ?? e) * squeeze;
        lead[j].beat = at;
        lead[j].squeeze = squeeze;
      }
      e.squeeze = squeeze;
      i = k;
    } else i--;
  }
  return chain;
}

// Renders a placed chain into one buffer at the bank's rate. Each alias
// plays from (beat - preutterance) until the next one's start plus its
// overlap, where the two crossfade (equal power). Its fixed consonant part
// plays at natural speed (squeezed if the chain was), the rest is held
// (PSOLA sustain) or shortened to fit, and everything is pitched onto the
// melody's pitch line.
function renderChain(chain, b, contour, S) {
  const sr = SR;
  const parts = chain.map((c) => ({ ...c, seg: segment(b, c.entry, c.folder) }));
  for (const p of parts) p.startSec = p.beat - (p.entry.pre / 1000) * (p.squeeze ?? 1);
  const t0 = Math.min(...parts.map((p) => p.startSec));
  const endOf = (k) => (parts[k + 1] ? Math.max(parts[k].startSec + 0.01, parts[k + 1].startSec + parts[k + 1].entry.overlap / 1000) : parts[k].startSec + parts[k].seg.length / sr);
  const tEnd = Math.max(...parts.map((_, k) => endOf(k)));
  const out = new Float32Array(Math.ceil((tEnd - t0) * sr) + 1);
  parts.forEach((p, k) => {
    const next = parts[k + 1];
    const startSec = p.startSec;
    const outLen = Math.max(1, Math.round((endOf(k) - startSec) * sr));
    const { audio, start, length, marks } = p.seg;
    const squeeze = p.squeeze ?? 1;
    const fixed = Math.min(length, Math.round((p.entry.consonant / 1000) * sr));
    const fixedOut = Math.round(fixed * squeeze);
    const body = Math.max(1, length - fixed);
    const bodyOut = Math.max(1, outLen - fixedOut);
    // A vowel held longer than it was recorded sustains on its steadiest
    // stretch; anything shorter plays at natural speed and is cut, as UTAU
    // does; transitions stretched a little are slowed.
    const sustained = p.kind === 'cv' && bodyOut > body * 1.05;
    const sustain = sustained ? sustainMap(audio, marks, start + fixed, start + length, bodyOut, sr) : null;
    const mapTime = (ts) => {
      if (ts < fixedOut) return start + ts / squeeze;
      const u = ts - fixedOut;
      if (sustain) return sustain(u);
      if (bodyOut <= body) return start + fixed + u;
      return start + fixed + (u / bodyOut) * body;
    };
    const y = psolaAlong(audio, sr, marks, mapTime, outLen, {
      hzAt: (ts) => midiToHz(contour.pitchAt(startSec + ts / sr)),
      hold: (ts) => sustained && ts >= fixedOut,
      repitch: () => true,
    });
    // Crossfades: in over this alias's overlap, out over the next one's.
    const fadeIn = k > 0 ? Math.round((p.entry.overlap / 1000) * sr) : Math.round(0.005 * sr);
    const fadeOut = next ? Math.round((next.entry.overlap / 1000) * sr) : Math.round(0.03 * sr);
    const at = Math.round((startSec - t0) * sr);
    for (let i = 0; i < y.length && at + i < out.length; i++) {
      if (at + i < 0) continue;
      let g = 1;
      if (i < fadeIn) g *= Math.sin((Math.PI / 2) * (i / Math.max(1, fadeIn)));
      if (i > y.length - fadeOut) g *= Math.sin((Math.PI / 2) * ((y.length - i) / Math.max(1, fadeOut)));
      const swell = S.vibratoAm ? 1 + S.vibratoAm * contour.vibratoAt(startSec + i / sr) : 1;
      out[at + i] += y[i] * g * swell;
    }
  });
  return { audio: out, startSec: t0 };
}

// Same signature as the other singers: score in, mono Float32Array out.
export async function singUtau(score, sampleRate) {
  const b = loadBank();
  b.dict ??= loadCmudict(join(root, 'singers', 'diffsinger', 'data', 'cmudict.dict'));
  const style = process.env.SINGING_STYLE ?? 'natural';
  const S = PITCH_STYLES[style] ?? PITCH_STYLES.natural;
  const units = buildUnits(assignPhonemes(b.dict, score.notes));
  const contour = pitchContour(units.flatMap((u) => u.segments), style);
  const sr = SR;
  const out = new Float32Array(Math.ceil((score.durationSec + 1.5) * sr));
  for (const phrase of splitPhrases(units)) {
    const syls = phraseSyllables(phrase, b);
    if (!syls.length) continue;
    const chain = placeChain(aliasChain(syls, b), syls);
    if (!chain.length) continue;
    const { audio, startSec } = renderChain(chain, b, contour, S);
    const a = Math.round(startSec * sr);
    for (let i = 0; i < audio.length; i++) if (a + i >= 0 && a + i < out.length) out[a + i] += audio[i];
  }
  return sampleRate === sr ? out : resample(out, sr, sampleRate);
}

export { VOWELS };
