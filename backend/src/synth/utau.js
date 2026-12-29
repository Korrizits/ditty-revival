import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decodeWav } from '../audio.js';
import { loadCmudict } from './g2p.js';
import { assignPhonemes } from './phonemes.js';
import { resample } from './resample.js';
import { midiToHz } from './dsp.js';
import { joinVowel, pitchMarks, psolaAlong, sustainMap, trackPitch } from './psola.js';
import { IMPORT_GAP_SEC, PITCH_STYLES, buildUnits, clipRap, pitchContour, rapContour, rearticulate, splitPhrases } from './phrasing.js';
import { spanishIndex } from './ser0.js';
import { singersDir } from './paths.js';

// UTAU-voicebank singer for English ARPAsing banks: real recorded singing.
// Optional guest banks have
// individual usage and credit terms, documented in singers/utau/README.md.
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
export const CANARY_BANK = join(singersDir, 'utau', 'voices', 'canary', 'Canary Arpasing 1.0');
export const SER0_BANK = join(singersDir, 'utau', 'voices', 'ser0', 'Ser0');
export const JLYN_BANK = join(singersDir, 'utau', 'voices', 'jlyn', 'J-LYN');
const dirs = { canary:CANARY_BANK, ser0:SER0_BANK, jlyn:JLYN_BANK };
const bankDir = (role) => process.env.UTAU_VOICE ?? dirs[role?.bank];

// "voice: <bank name>" from the bank's character.txt: its terms require the
// bank's name on published work, written exactly as given.
export function voiceCredit(role) {
  const dir = bankDir(role);
  if (!dir) return null;
  const file = join(dir, 'character.txt');
  const name = existsSync(file) ? readFileSync(file, 'latin1').match(/^name=(.*)$/m)?.[1]?.trim() : null;
  return `voice: ${name || dir.split(/[\\/]/).pop()}`;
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
export function parseOto(text, folder, suffix = '', keyFor = aliasKey) {
  const index = new Map();
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^([^=]+)=([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*)/);
    if (!m) continue;
    let alias = m[2].trim();
    if (suffix && alias.endsWith(suffix)) alias = alias.slice(0, -suffix.length);
    const key = keyFor(alias);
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

const banks = new Map();
let dictionary;
export function loadBank(dir = bankDir()) {
  if (!dir) throw Error('No UTAU voice selected.');
  if (banks.has(dir)) return banks.get(dir);
  const pmPath = join(dir, 'prefix.map');
  const pm = existsSync(pmPath) ? parsePrefixMap(readFileSync(pmPath, 'latin1')) : [];
  const pitches = {};
  function addPitch(s, suffix, midi) {
    const folder = join(dir, s);
    const oto = join(folder, 'oto.ini');
    if (!existsSync(oto)) return;
    const index = parseOto(readFileSync(oto, 'latin1'), folder, suffix);
    // The low register has longer lead-ins. Favor shorter consonant
    // takes there so clusters can sound before the next vowel.
    if (dir === CANARY_BANK || dir === JLYN_BANK) {
      for (const choices of index.values()) {
        // Canary's overlap usually consumes all but 10 ms of the
        // consonant. Keep a shorter blend on fast passages.
        if (dir === CANARY_BANK) for (const take of choices) take.overlap *= .29;
        choices.sort((a,b) => a.pre - b.pre);
        const take = Math.floor(choices.length / 2);
        [choices[0], choices[take]] = [choices[take], choices[0]];
      }
    }
    pitches[s] = { index, midi };
  }
  if (dir === SER0_BANK) {
    for (const name of ['A3','C4','A4']) {
      const raw = new Map();
      for (const sub of [name, name+' S']) {
        const root = join(dir,sub);
        const data = readFileSync(join(root,'oto.ini'),'latin1');
        // "4" is the tapped r, not a take number.
        const entries = parseOto(data, root, name === 'C4' ? '' : '_'+name, alias => alias);
        for (const [k,v] of entries) raw.set(k,v);
      }
      pitches[name] = {index:spanishIndex(raw),midi:noteMidi(name)};
    }
  } else if (dir === CANARY_BANK) {
    addPitch('', '', 50);
  } else if (dir === JLYN_BANK) {
    // Its A#3 takes are labeled "A3" inside the original alias map.
    addPitch('F3','F3',53);
    addPitch('A#3','A3',58);
  } else {
    for (const s of new Set(pm.map(([, suffix]) => suffix))) addPitch(s, s, noteMidi(s));
    if (!Object.keys(pitches).length) addPitch('', '', 66);
  }
  if (!Object.keys(pitches).length) throw Error('No recordings found in the selected singing bank.');
  const byMidi = new Map(pm.filter(([, s]) => pitches[s]));
  const bank = {
    dir,
    low: dir === CANARY_BANK || dir === SER0_BANK || dir === JLYN_BANK,
    pitches,
    folderFor(midi) {
      const names = Object.keys(pitches).filter((s) => pitches[s].midi != null);
      if (!names.length) return byMidi.get(Math.round(midi)) ?? Object.keys(pitches)[0];
      return names.reduce((best, s) => {
        const d = Math.abs(pitches[s].midi - midi);
        const db = Math.abs(pitches[best].midi - midi);
        return d < db || (d === db && pitches[s].midi > pitches[best].midi) ? s : best;
      }, names[0]);
    },
    wavs: new Map(),
    segments: new Map(),
  };
  banks.set(dir, bank);
  if (banks.size > 2) banks.delete(banks.keys().next().value);
  return bank;
}

// The first take of an alias in a pitch folder, or null.
function find(b, folder, key) {
  return b.pitches[folder]?.index.get(key)?.[0] ?? null;
}

// Rendering runs at 44.1 kHz; recordings at other rates are converted.
const SR = 44100;

// Recordings in the low register can sit 15 dB below the neighboring
// vowels. Match the level of each in memory using its louder 20 ms frames
// so silence and consonants do not set the gain for a sustained vowel.
function matchRecording(x, sr) {
  const n = Math.round(.020 * sr);
  const power = [];
  for (let start = 0; start + n <= x.length; start += n) {
    let sum = 0;
    for (let j = start; j < start + n; j++) sum += x[j] * x[j];
    power.push(sum / n);
  }
  const level = Math.sqrt(power.sort((a,b) => a-b)[Math.floor(.9 * power.length)]);
  if (!(level > .002)) return;
  const gain = Math.max(.36, Math.min(8, .17 / level));
  for (let j = 0; j < x.length; j++) x[j] *= gain;
}

function wav(b, file) {
  if (!b.wavs.has(file)) {
    const bytes = readFileSync(file);
    const { samples, sampleRate } = decodeWav(bytes);
    if (b.dir === SER0_BANK) matchRecording(samples, sampleRate);
    b.wavs.set(file, sampleRate === SR ? samples : resample(samples, sampleRate, SR));
    if (b.wavs.size > 14) b.wavs.delete(b.wavs.keys().next().value);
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
  // A subarray would retain the whole recording for each cached diphone.
  const audio = x.slice(a, end);
  const hz = midiToHz(b.pitches[folder]?.midi ?? 66);
  const track = trackPitch(audio, sr, { minHz: Math.max(60, hz / 2), maxHz: Math.min(1100, hz * 2) });
  const seg = { audio, start: off - a, length: Math.min(len, end - off), marks: pitchMarks(audio, sr, track) };
  b.segments.set(id, seg);
  if (b.segments.size > 420) b.segments.delete(b.segments.keys().next().value);
  return seg;
}

const VOWELS = new Set(['aa', 'ae', 'ah', 'ao', 'aw', 'ax', 'ay', 'eh', 'er', 'ey', 'ih', 'iy', 'ow', 'oy', 'uh', 'uw']);
const PURE_VOWELS = new Set(['aa', 'ae', 'ah', 'ao', 'ax', 'eh', 'ih', 'iy', 'uh', 'uw']);
const STOPS = new Set(['p', 't', 'k', 'b', 'd', 'g']);
const SEPARATE_AFTER_STOP = new Set(['l', 'r', 'w', 'y', 'dh', 'th', 'jh', 'ch']);

// A tapped "t"/"d" (dx), between a vowel or "r" and an unstressed vowel, as
// in "party" or "city", when the bank has it.
function tap(syllables, j, ci, b, folder) {
  const s = syllables[j];
  const c = s.onset[ci];
  if (j === 0 || s.stress !== 0 || (c !== 't' && c !== 'd') || ci !== s.onset.length - 1) return c;
  // A tap after a held vowel can sound like an R ("video").
  if (c === 'd' && s.beat - syllables[j - 1].beat > .3) return c;
  const before = ci > 0 ? s.onset[ci - 1] : (syllables[j - 1].coda.at(-1) ?? 'vowel');
  return (before === 'vowel' || before === 'r') && find(b, folder, `dx ${s.vowel}`) ? 'dx' : c;
}

// The syllables of a phrase, one per vowel, with their beats (a unit sung
// on one note with several syllables shares the note evenly).
export function phraseSyllables(units, b, layer, language = 'en') {
  const out = [];
  units.forEach((u, k) => {
    const end = units[k + 1] ? units[k + 1].startSec : u.endSec;
    const n = u.syllables.length;
    u.syllables.forEach((s, j) => {
      const beat = u.startSec + ((end - u.startSec) * j) / n;
      const last = j === n - 1;
      const segment = u.segments[Math.min(u.segments.length - 1, Math.floor((j * u.segments.length) / n))];
      out.push({
        ...s,
        coda: last ? u.coda : s.coda,
        beat,
        end: last ? u.endSec : u.startSec + ((end - u.startSec) * (j + 1)) / n,
        folder: layer || b.folderFor(segment.midi),
        wordIndex: u.wordIndex,
        emphatic: u.emphatic,
        boundary: last && u.boundary,
      });
    });
  });
  // Spanish already specifies its taps, even when sung by an English
  // bank. Applying English flapping here turns the t in bonito into r.
  if (language === 'es') return out;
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
    const cluster = [...a.coda, ...z.onset];
    // Adjacent identical closures can share a transition ("big game").
    const between = b.low ? cluster.filter((c,j) => c !== cluster[j-1]) : cluster;
    if (!between.length) {
      const vowels = `${a.vowel} ${z.vowel}`;
      // If there is no continuous recording, ease from "ee" or "oo"
      // into the next vowel without a glottal stop inside the word.
      const glide = a.vowel === 'iy' ? 'y' : a.vowel === 'uw' ? 'w' : null;
      if (glide && a.wordIndex === z.wordIndex && !find(b, z.folder, vowels) &&
          find(b, a.folder, `${a.vowel} ${glide}`) && find(b, z.folder, `${glide} ${z.vowel}`)) {
        add(`${a.vowel} ${glide}`, a.folder, 'vc', i);
        add(`${glide} ${z.vowel}`, z.folder, 'cv', i + 1);
      } else add(vowels, z.folder, 'cv', i + 1, [`q ${z.vowel}`, `- ${z.vowel}`]);
      continue;
    }
    add(`${a.vowel} ${between[0]}`, a.folder, 'vc', i, [`${a.vowel} -`]);
    // Across a word boundary a single "k l" sounds like the start of
    // "click" in "like like". Use the release and attack independently.
    const stop = a.coda.at(-1), onset = z.onset[0];
    if (a.wordIndex !== z.wordIndex && STOPS.has(stop) && SEPARATE_AFTER_STOP.has(onset) &&
        find(b, a.folder, `${stop} -`) && find(b, z.folder, `- ${onset}`)) {
      consonants(a.coda, a.folder, i);
      add(`${stop} -`, a.folder, 'cc', i);
      add(`- ${onset}`, z.folder, 'cc', i + 1);
      consonants(z.onset, z.folder, i + 1);
    } else consonants(between, z.folder, i + 1);
    // In "sing along", a sustained /ŋ/ can bleed into the unstressed
    // vowel and sound like another nasal syllable. Release the ending
    // before the new word where both recordings exist. Leave connections
    // inside a word ("singer") and the vowel's beat unchanged.
    if (a.wordIndex !== z.wordIndex && !z.onset.length && a.coda.at(-1) === 'ng' &&
        find(b, a.folder, 'ng -') && find(b, z.folder, '- ' + z.vowel)) {
      add('ng -', a.folder, 'cc', i);
      add('- ' + z.vowel, z.folder, 'cv', i + 1);
      continue;
    }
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
export function placeChain(chain, syls, leadShare = MAX_LEAD_SHARE) {
  const ms = (e) => e.entry.pre / 1000;
  // A transition starts *before* its beat. Leave at least the first
  // quarter of a short vowel, or 60 ms of a sustained one, to its attack.
  const afterVowel = gap => Math.max(0, gap - Math.min(.06, gap * .25));
  // Backwards from each vowel.
  let i = chain.length - 1;
  // Ending: forward from the last note's end.
  const lastSyl = syls.at(-1);
  let endStart = chain.length;
  while (endStart > 0 && chain[endStart - 1].kind !== 'cv') endStart--;
  let t = lastSyl.end;
  if (chain[endStart] && endStart > 0 && ms(chain[endStart]) > 0) {
    const release = chain[endStart];
    release.squeeze = Math.min(1, afterVowel(t - lastSyl.beat) / ms(release));
  }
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
      const room = e.syl > 0 ? (syls[e.syl].beat - syls[e.syl - 1].beat) * leadShare : MAX_LEAD_SEC;
      const natural = [...lead.slice(1), e].reduce((s, x) => s + ms(x), 0);
      let squeeze = natural > room ? room / natural : 1;
      if (e.syl > 0 && lead.length) {
        // A long vowel-to-consonant recording can extend into the *previous*
        // syllable, even with the beat in the right place.
        const gap = syls[e.syl].beat - syls[e.syl-1].beat;
        squeeze = Math.min(squeeze, afterVowel(gap) / Math.max(.001, natural + ms(lead[0])));
      }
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
  // Crossfades finish before the next recording starts. Overlapping
  // three at once smears a stop consonant across two different vowels.
  for (const part of chain) part.startSec = part.beat - ms(part) * (part.squeeze ?? 1);
  for (let k = 0; k < chain.length; k++) {
    const part = chain[k];
    const room = chain[k + 1] ? Math.max(0, chain[k + 1].startSec - part.startSec) : Infinity;
    const scaled = part.entry.overlap / 1000 * (.1 + .9 * (part.squeeze ?? 1));
    part.fadeSec = Math.min(room, k === 0 ? .005 : Math.max(.003, scaled));
  }
  return chain;
}

// Renders a placed chain into one buffer at the bank's rate. Each alias
// plays up to the end of the next recording's fade-in. The consonant part
// plays at natural speed (squeezed if the chain was), the rest is held
// (PSOLA sustain) or shortened to fit. Pitch follows the melody.
function renderChain(chain, b, contour, S, formant = 1) {
  const sr = SR;
  // End a simple vowel by releasing the held sound itself. Changing
  // recordings here can sound like a final consonant. Diphthongs such as
  // "sky" still need the recorded change of vowel at the end.
  const tail = chain.at(-1);
  const open = tail.kind === 'end' && chain.at(-2)?.kind === 'cv' && PURE_VOWELS.has(tail.key.split(' ')[0]);
  const parts = (open ? chain.slice(0, -1) : chain).map(c => ({ ...c, seg: segment(b, c.entry, c.folder) }));
  const t0 = Math.min(...parts.map(p => p.startSec));
  const endOf = k => {
    const next = parts[k + 1];
    if (next) return next.startSec + next.fadeSec;
    return open ? tail.beat + .012 : parts[k].startSec + parts[k].seg.length / sr;
  };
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
    const synthesize = phase => psolaAlong(audio, sr, marks, mapTime, outLen, {
      phase,
      hzAt: (ts) => midiToHz(contour.pitchAt(startSec + ts / sr)),
      formant,
      hold: (ts) => sustained && ts >= fixedOut,
      repitch: () => true,
    });
    let y = synthesize(0);
    // Crossfades: in over this alias's overlap, out over the next one's.
    const fadeIn = Math.round(p.fadeSec * sr);
    const release = open ? Math.min(.4 * y.length / sr, S.legatoDip ? .034 : .072) : .03;
    const fadeOut = Math.round((next?.fadeSec ?? release) * sr);
    const at = Math.round((startSec - t0) * sr);
    const prev = parts[k - 1];
    if (prev?.kind === 'cv' && p.kind === 'vc' && prev.syl === p.syl) {
      const period = sr / midiToHz(contour.pitchAt(startSec + p.fadeSec / 2));
      y = joinVowel(out, at, y, fadeIn, period, synthesize);
    }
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

// Shorten the vowel, leaving its consonant release and the next word's
// attack intact. Placing a volume dip at the *note* boundary would swallow
// the first consonant because the vowel already lands on that boundary.
export function articulate(audio, start, syls, chain, style, rap = false, sr = SR) {
  const closures = new Map();
  for (const c of chain) if (c.kind === 'vc') closures.set(c.syl,c.beat);
  const shape = (at, rise, fall, amount, hold = 0) => {
    const from = Math.max(0, Math.floor((at - rise - start) * sr));
    const to = Math.min(audio.length, Math.ceil((at + hold + fall - start) * sr));
    for (let i=from; i<to; i++) {
      const t = start + i / sr - at;
      const x = Math.max(0, 1 - (t < 0 ? -t / rise : Math.max(0,t-hold) / fall));
      audio[i] *= 1 + amount * x*x*(3-2*x);
    }
  };
  for (let i=0; i<syls.length; i++) {
    const s = syls[i], next = syls[i+1];
    const end = next ? Math.min(next.beat, closures.get(i) ?? next.beat - .012) : s.end;
    const length = end - s.beat;
    if (length < .042) continue;
    const strong = s.stress === 1;
    const accent = (s.emphatic ? .44 : 0) + (rap ? .43 : style.accent) * (strong ? 1 : s.stress === 0 ? .18 : .6);
    shape(s.beat + .015, .045, Math.min(length * .8, .14), accent);
    if (s.emphatic) shape(s.beat + length*.45, length*.55, length*.62, .28);
    if (!next) continue;
    const same = s.wordIndex === next.wordIndex;
    // Put a breath before the next sentence, even on a melody that
    // doesn't provide a rest. Keep the release of the final consonant.
    const breath = s.boundary && !same;
    const dip = breath ? .97 : (rap ? .88 : style.legatoDip) * (same ? .5 : 1);
    if (!dip || length < .065) continue;
    const cut = breath ? Math.min(.058, length * .32) : Math.min(rap ? .095 : .053, length * (rap ? .42 : .3));
    const hold = breath ? Math.max(0, Math.min(.105, length * .51 - .06))
      : rap ? Math.max(0,length - (same ? .34 : .235)) * .83 : 0;
    shape(end - cut*.52 - hold, cut, cut*.61, -dip, hold);
  }
}

// Same signature as the other singers: score in, mono Float32Array out.
export async function singUtau(score, sampleRate) {
  const voice = score.voice;
  const b = loadBank(bankDir(voice));
  if (voice?.language !== 'es') dictionary ??= loadCmudict(join(root, 'assets', 'english', 'cmudict.dict'));
  const style = score.style ?? process.env.SINGING_STYLE ?? 'natural';
  const rap = style === 'rap';
  const S = rap ? PITCH_STYLES.hardtune : PITCH_STYLES[style] ?? PITCH_STYLES.natural;
  const connected = buildUnits(assignPhonemes(dictionary ?? new Map(), score.notes, b.dir === SER0_BANK));
  const units = score.exact ? rearticulate(connected) : connected;
  const contour = rap ? rapContour(units,voice) : pitchContour(units.flatMap((u) => u.segments), style, 0, voice?.expression);
  const sr = SR;
  const out = new Float32Array(Math.ceil((score.durationSec + 1.5) * sr));
  for (const phrase of splitPhrases(rap ? clipRap(units) : units, score.exact ? IMPORT_GAP_SEC : undefined)) {
    const syls = phraseSyllables(phrase, b, voice?.layer, voice?.language);
    if (!syls.length) continue;
    const chain = placeChain(aliasChain(syls, b), syls, voice?.lead ?? (b.low ? .6 : MAX_LEAD_SHARE));
    if (!chain.length) continue;
    const { audio, startSec } = renderChain(chain, b, contour, S, voice?.formant);
    articulate(audio, startSec, syls, chain, S, rap);
    const a = Math.round(startSec * sr);
    for (let i = 0; i < audio.length; i++) if (a + i >= 0 && a + i < out.length) out[a + i] += audio[i];
  }
  return sampleRate === sr ? out : resample(out, sr, sampleRate);
}

export { VOWELS };
