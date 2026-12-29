import { biquad, noise } from './dsp.js';
import { masterBacking } from './backing.js';
import { chordToMidi, melodyOffsetBeats } from '../music.js';
import { bassRoot, chordVoicing, fifthOf, guitarVoicing, placeIn } from './voicings.js';
import { ARRANGEMENTS } from './arrangements.js';
import { findPreset, loadSoundfont, renderEvents } from './soundfont.js';
import { reverb } from './vocalfx.js';

// Real-instrument backing tracks: the song's chords played by a small band
// of sampled instruments (soundfont.js) instead of the synthesized parts in
// backing.js, so the voice sings over a band the way the original Ditty sang
// over produced instrumentals. Takes the same chord timeline as backingTrack.
//
// Each style lists its parts, as a General MIDI [bank, program], a level
// (RMS while playing), an optional high-pass and how far ahead of the beat
// the part plays to make up for a slow attack. It writes one bar at a time:
// - pop: four-on-the-floor kick, snare and clap on 2 and 4, open hats on the
//   "and"s, octave-pumping bass, offbeat piano stabs and held strings.
// - chill: a soft syncopated kick, laid-back side stick, electric piano
//   chords and a nylon guitar arpeggio.
// - anthem: big drums with tom fills, driving bass, strings, brass and
//   timpani on the chord changes, and a high piano arpeggio.
// - country: a two-step groove, boom-chick bass walking into chord changes,
//   strummed steel guitar and banjo forward rolls.
// - waltz (3/4): oom-pah-pah, with the bass on one, piano on two and three,
//   and strings.
// - jig (6/8): kick on both pulses, a guitar strummed in eighths, accordion.
// Every style fills into each 4-bar phrase and crashes where the voice comes
// in and where the end card starts. Christmas songs add sleigh bells and a
// glockenspiel.
export const BAND_STYLES = {
  ...ARRANGEMENTS,
  pop: {
    parts: {
      drums: { gm: [128, 0], level: 0.16 },
      bass: { gm: [0, 33], level: 0.09, ahead: 0.008 },
      piano: { gm: [0, 0], level: 0.06, highpass: 150 },
      strings: { gm: [0, 48], level: 0.045, highpass: 180, ahead: 0.04 },
    },
    reverb: 0.1,
    sidechain: 0.3,
    crash: 96,
    bar: popBar,
  },
  chill: {
    parts: {
      drums: { gm: [128, 32], level: 0.12 },
      bass: { gm: [0, 33], level: 0.08, ahead: 0.008 },
      keys: { gm: [0, 4], level: 0.065, highpass: 250 },
      guitar: { gm: [0, 24], level: 0.05, highpass: 180, ahead: 0.015 },
    },
    reverb: 0.16,
    crash: 64,
    bar: chillBar,
  },
  anthem: {
    parts: {
      drums: { gm: [128, 16], level: 0.16 },
      bass: { gm: [0, 34], level: 0.09, ahead: 0.015 },
      strings: { gm: [0, 48], level: 0.06, highpass: 120, ahead: 0.04 },
      brass: { gm: [0, 61], level: 0.05, highpass: 150, ahead: 0.02 },
      timpani: { gm: [0, 47], level: 0.05 },
      piano: { gm: [0, 0], level: 0.035, highpass: 250 },
    },
    reverb: 0.16,
    sidechain: 0.15,
    crash: 110,
    bar: anthemBar,
  },
  country: {
    // The upright bass swells in (peak ~60 ms), so it plays a touch ahead;
    // guitar and banjo are high-passed to keep the low end clear for it.
    parts: {
      drums: { gm: [128, 0], level: 0.15 },
      bass: { gm: [0, 32], level: 0.09, ahead: 0.012 },
      guitar: { gm: [0, 25], level: 0.07, highpass: 140 },
      banjo: { gm: [0, 105], level: 0.045, highpass: 250 },
    },
    reverb: 0.12,
    crash: 96,
    bar: countryBar,
  },
  waltz: {
    beats: 3,
    parts: {
      drums: { gm: [128, 40], level: 0.1 },
      bass: { gm: [0, 32], level: 0.09, ahead: 0.015 },
      piano: { gm: [0, 0], level: 0.055, highpass: 200 },
      strings: { gm: [0, 48], level: 0.045, highpass: 180, ahead: 0.04 },
    },
    reverb: 0.14,
    crash: 70,
    bar: waltzBar,
  },
  jig: {
    beats: 3,
    parts: {
      drums: { gm: [128, 0], level: 0.13 },
      bass: { gm: [0, 32], level: 0.09, ahead: 0.015 },
      guitar: { gm: [0, 25], level: 0.075, highpass: 140, ahead: 0.008 },
      accordion: { gm: [0, 21], level: 0.04, highpass: 160, ahead: 0.02 },
    },
    reverb: 0.1,
    crash: 80,
    bar: jigBar,
  },
};

// Sleigh bells (a shaken sample, slow to speak) and a glockenspiel.
const CHRISTMAS = {
  bells: { gm: [128, 0], level: 0.022, highpass: 2000, ahead: 0.04 },
  glock: { gm: [0, 9], level: 0.025 },
};

const KICK = 36;
const STICK = 37;
const SNARE = 38;
const CLAP = 39;
const HAT = 42;
const OPEN_HAT = 46;
const CRASH = 49;
const SHAKER = 82;
const BELLS = 83;
const TOMS = [50, 48, 47, 45]; // high to low

// A different instrument takes the written tune during the count-in and
// final card. Leave the lead to the singer for the whole sung section.
const SOLO = {
  pop:2, chill:11, country:25, anthem:60, jig:21, waltz:46,
  nighttrain:4,
  orchestra:48,
  dance:80, bounce:5, breakbeat:5, swing:66, march:56, organ:19, chamber:40,
  ranchera:56, habanera:23, island:12, lullaby:8, ballad:0, sabbath:71, klezmer:71, tango:23,
};

export function instrumentalLine(line, transpose, outroStart, duration) {
  const beat = 60/line.tempo;
  const first = Math.max(0, melodyOffsetBeats(line)*beat);
  const melody = line.notes.filter(([midi])=>midi!=null).map(([midi])=>midi+transpose).sort((a,b)=>a-b);
  if (!melody.length || line.exact) return [];
  const shift = transpose + 12*Math.round((71 - melody[Math.floor(melody.length/2)])/12);
  const events = [];
  function phrase(origin, start, end, velocity) {
    let t = origin;
    for (let i=0; t < end-.035; i++) {
      const [pitch,beats] = line.notes[i%line.notes.length];
      const next = t+beats*beat;
      if (!(next>t)) break;
      const at = Math.max(t,start);
      const dur = Math.min(next,end) - at;
      if (pitch != null && dur >= .055) {
        events.push({ key:pitch+shift, start:at, dur:dur*.91, velocity:velocity+(i%4===0 ? 7 : 0) });
      }
      t = next;
    }
  }
  if (first > .42) phrase(0,0,first-.09,59);
  if (outroStart != null) phrase(first,outroStart+.055,duration,82);
  return events;
}

export function bandTrack(chords, durationSec, sampleRate, { tempo, style = 'pop', outroStart = null, downbeat = null, mood = '', seed = 1, line, transpose=0 } = {}) {
  const S = BAND_STYLES[style] ?? BAND_STYLES.pop;
  const spec = { ...S.parts, ...(mood === 'christmas' ? CHRISTMAS : {}) };
  const solo = line ? instrumentalLine(line,transpose,outroStart,durationSec) : [];
  if (solo.length) spec.solo = {gm:[0,SOLO[style.replace(/3$/,'')] ?? 0],level:.038,highpass:180};
  const sf = loadSoundfont();
  const preset = Object.fromEntries(Object.entries(spec).map(([part, { gm }]) => [part, findPreset(sf, ...gm)]));
  const events = Object.fromEntries(Object.keys(spec).map((part) => [part, []]));
  const barBeats = S.beats ?? 4;
  const spb = 60 / tempo;
  const barLen = barBeats * spb;
  const vocalBar = Math.ceil((downbeat ?? barLen) / barLen - 1e-7);
  const barZero = (downbeat ?? barLen) - vocalBar * barLen;
  const rand = noise(seed);
  // What a bar's writer gets: the chords, a player's feel (a few ms of
  // timing drift, some velocity spread) and ways to play notes and strums.
  const c = {
    chords,
    durationSec,
    spb,
    barBeats,
    sustain: (...args) => sustain(c,...args),
    chordAt: (t) => (t<0 ? chords[0] : chords.find((ch) => t >= ch.startTime - 1e-6 && t < ch.endTime - 1e-6) ?? chords[chords.length - 1]).chord,
    feel: (t, ms = 4) => t + (rand() * ms) / 1000,
    vel: (v, spread = 5) => Math.max(1, Math.min(127, Math.round(v + rand() * spread))),
    note: (part, key, v, start, dur) => start >= -.025 && events[part].push({ preset: preset[part], key, vel: v, start: Math.max(0, start - (spec[part].ahead ?? 0)), dur }),
    strum: (part, keys, at, v, dur, down = true) => {
      (down ? keys : [...keys].reverse()).forEach((k, i) => c.note(part, k, c.vel(v - 2 * i, 3), at + i * (down ? 0.009 : 0.006), dur));
    },
  };
  for (let b = 0; barZero + b * barLen < durationSec; b++) {
    c.b = b;
    c.pickup = b<vocalBar && !!line?.pickup;
    c.t0 = barZero + b * barLen;
    c.beat = (n) => c.t0 + n * spb;
    // The bar before each new 4-bar phrase (and the count-in) ends in a fill.
    c.fill = (b + 1 - vocalBar) % 4 === 0;
    S.bar(c);
    if (mood === 'christmas') christmasBar(c);
  }
  const crash = (t) => S.crash && c.note('drums', CRASH, c.vel(S.crash), t, 1.5);
  if (barZero + vocalBar * barLen < durationSec) crash(barZero + vocalBar * barLen);
  // Where the voice stops and the end card starts, on the beat.
  if (outroStart != null) crash(barZero + Math.ceil((outroStart - barZero) / spb - 0.1) * spb);
  for (const event of solo) c.note('solo',event.key,event.velocity,event.start,event.dur);

  // Render each part, balance them by level while playing, pump the
  // non-drum parts off the kick if the style asks, add a little room, master.
  const totalSec = durationSec + 0.6;
  const total = Math.ceil(totalSec * sampleRate);
  const duck = S.sidechain ? kickDuck(events.drums, S.sidechain, total, sampleRate) : null;
  const out = new Float32Array(total);
  for (const [part, list] of Object.entries(events)) {
    const buf = renderEvents(sf, list, totalSec, sampleRate);
    const { level, highpass } = spec[part];
    if (highpass) {
      biquad('highpass', highpass, .707, sampleRate).process(buf);
    }
    const k = level / Math.max(1e-6, playingRms(buf, sampleRate));
    const pump = part !== 'drums' && part !== 'bells' ? duck : null;
    for (let i = 0; i < total; i++) out[i] += buf[i] * k * (pump ? pump[i] : 1);
  }
  const room = reverb(out, sampleRate, S.reverb).subarray(0, total);
  return masterBacking(Float32Array.from(room), durationSec, sampleRate);
}

// --- the styles, one bar at a time ---

function popBar(c) {
  const { beat, note, feel, vel } = c;
  for (let n = 0; n < 4; n++) note('drums', KICK, vel(n % 2 ? 94 : 102), feel(beat(n), 2), 0.3);
  backbeat(c, 1, 80);
  if (c.fill) snareFill(c, 3);
  else backbeat(c, 3, 82);
  // Closed hats on the beat, open ones on the "and"s (each closed one chokes
  // the open one before it).
  for (let n = 0; n < (c.fill ? 3 : 4); n++) {
    note('drums', HAT, vel(56), feel(beat(n)), 0.1);
    note('drums', OPEN_HAT, vel(66), feel(beat(n + 0.5)), 0.4);
  }
  // Bass: eighths on the root, an octave up on the "and"s, with a step into
  // the next bar's chord.
  const next = c.chordAt(beat(4));
  for (let e = 0; e < 8; e++) {
    const t = beat(e / 2);
    const chord = c.chordAt(t);
    const key = e === 7 && next !== chord && beat(4) < c.durationSec ? bassRoot(next) - 1 : bassRoot(chord) + (e % 2 ? 12 : 0);
    note('bass', key, vel(e % 2 ? 76 : 92), feel(t, 3), 0.45 * c.spb);
  }
  // Piano: chord stabs on the "and"s.
  for (let n = 0; n < 4; n++) {
    const t = beat(n + 0.5);
    for (const k of chordVoicing(c.chordAt(t), 57, 4)) note('piano', k, vel(70), feel(t, 3), 0.35 * c.spb);
  }
  sustain(c, 'strings', 55, 4, 70);
}

function chillBar(c) {
  const { beat, note, feel, vel } = c;
  for (const [n, v] of [[0, 88], [1.5, 70], [2.5, 80]]) note('drums', KICK, vel(v), feel(beat(n), 2), 0.3);
  // Side stick on 2 and 4, a little behind the beat.
  note('drums', STICK, vel(72), feel(beat(1), 5) + 0.008, 0.2);
  note('drums', c.fill ? SNARE : STICK, vel(c.fill ? 66 : 74), feel(beat(3), 5) + 0.008, 0.2);
  if (c.fill) note('drums', SNARE, vel(54), feel(beat(3.75), 4), 0.2);
  for (let e = 0; e < 7; e++) note('drums', HAT, vel(e % 2 ? 44 : 58), feel(beat(e / 2)), 0.1);
  note('drums', OPEN_HAT, vel(54), feel(beat(3.5)), 0.3);
  for (let n = 0; n < 4; n++) note('drums', SHAKER, vel(48), feel(beat(n + 0.5)), 0.1);
  // Bass: root on one and on the "and" of two, fifth on the "and" of three.
  const one = c.chordAt(beat(0));
  note('bass', bassRoot(one), vel(90), feel(beat(0), 3), 1.4 * c.spb);
  note('bass', bassRoot(c.chordAt(beat(1.5))), vel(74), feel(beat(1.5), 3), 0.9 * c.spb);
  const late = c.chordAt(beat(2.5));
  note('bass', late === one ? fifthOf(bassRoot(one)) : bassRoot(late), vel(84), feel(beat(2.5), 3), 1.4 * c.spb);
  // Electric piano: chords on one and on the "and" of three.
  for (const [n, len] of [[0, 2.4], [2.5, 1.4]]) {
    const t = beat(n);
    for (const k of chordVoicing(c.chordAt(t), 55, 4)) note('keys', k, vel(64), feel(t, 4), len * c.spb);
  }
  // Nylon guitar: a soft eighth-note arpeggio, up and back down.
  for (let e = 0; e < 8; e++) {
    const t = beat(e / 2);
    note('guitar', chordVoicing(c.chordAt(t), 57, 4)[[0, 1, 2, 3, 2, 1, 2, 3][e]], vel(e % 2 ? 50 : 60), feel(t, 4), 0.9 * c.spb);
  }
}

function anthemBar(c) {
  const { beat, note, feel, vel } = c;
  for (const [n, v] of [[0, 108], [2, 100], [2.75, 86]]) note('drums', KICK, vel(v), feel(beat(n), 2), 0.4);
  note('drums', SNARE, vel(100), feel(beat(1)), 0.4);
  if (c.fill) tomFill(c, 3);
  else note('drums', SNARE, vel(104), feel(beat(3)), 0.4);
  for (let e = 0; e < (c.fill ? 6 : 8); e++) note('drums', HAT, vel(e % 2 ? 48 : 66), feel(beat(e / 2)), 0.1);
  // Bass: driving eighths on the root, stepping into the next chord.
  const next = c.chordAt(beat(4));
  for (let e = 0; e < 8; e++) {
    const t = beat(e / 2);
    const chord = c.chordAt(t);
    const key = e === 7 && next !== chord && beat(4) < c.durationSec ? bassRoot(next) - 1 : bassRoot(chord);
    note('bass', key, vel(e % 2 ? 80 : 94), feel(t, 3), 0.45 * c.spb);
  }
  sustain(c, 'strings', 50, 5, 84);
  // Brass and timpani hit every downbeat and chord change.
  for (const t of changes(c)) {
    for (const k of chordVoicing(c.chordAt(t), 53, 4)) note('brass', k, vel(86), feel(t, 3), 1.2 * c.spb);
    note('timpani', placeIn(chordToMidi(c.chordAt(t))[0], 41, 53), vel(92), t, 1.5 * c.spb);
  }
  // Piano: a rising eighth-note arpeggio, above the voice.
  for (let e = 0; e < 8; e++) {
    const t = beat(e / 2);
    note('piano', chordVoicing(c.chordAt(t), 72, 4)[e % 4], vel(e % 4 ? 56 : 66), feel(t, 3), 0.5 * c.spb);
  }
}

function countryBar(c) {
  const { beat, note, feel, vel } = c;
  note('drums', KICK, vel(100), feel(beat(0), 2), 0.3);
  note('drums', KICK, vel(92), feel(beat(2), 2), 0.3);
  note('drums', SNARE, vel(84), feel(beat(1)), 0.3);
  if (c.fill) snareFill(c, 3);
  else note('drums', SNARE, vel(86), feel(beat(3)), 0.3);
  for (let e = 0; e < (c.fill ? 6 : 8); e++) note('drums', HAT, vel(e % 2 ? 56 : 76), feel(beat(e / 2)), 0.1);
  // Bass: root on 1, fifth on 3 (or the new root if the chord changes),
  // and a chromatic step into the next bar's chord.
  const here = c.chordAt(beat(0));
  const root = bassRoot(here);
  note('bass', root, vel(96), feel(beat(0), 3), 0.9 * c.spb);
  const half = c.chordAt(beat(2));
  note('bass', half === here ? fifthOf(root) : bassRoot(half), vel(88), feel(beat(2), 3), 0.9 * c.spb);
  const next = c.chordAt(beat(4));
  if (next !== half && beat(4) < c.durationSec) note('bass', bassRoot(next) - 1, vel(76), feel(beat(3), 3), 0.9 * c.spb);
  // Guitar: down-strums on 2 and 4, a light up-strum on the "and" of 4.
  for (const n of [1, 3]) c.strum('guitar', guitarVoicing(c.chordAt(beat(n))), feel(beat(n)), vel(80), 0.95 * c.spb);
  c.strum('guitar', guitarVoicing(c.chordAt(beat(3.5))).slice(-3), feel(beat(3.5)), vel(54), 0.45 * c.spb, false);
  // Banjo: a 3-3-2 forward roll in eighth notes.
  for (let e = 0; e < 8; e++) {
    const tones = chordVoicing(c.chordAt(beat(e / 2)), 55, 3);
    note('banjo', tones[[0, 1, 2, 0, 1, 2, 0, 2][e]], vel(e === 0 || e === 3 || e === 6 ? 80 : 62), feel(beat(e / 2), 3), 0.5);
  }
}

function waltzBar(c) {
  const { beat, note, feel, vel } = c;
  note('drums', KICK, vel(80), feel(beat(0), 2), 0.3);
  note('drums', HAT, vel(62), feel(beat(1)), 0.1);
  note('drums', HAT, vel(56), feel(beat(2)), 0.1);
  for (const [n, v] of [[1, 52], [1.5, 40], [2, 48], [2.5, 40]]) note('drums', SHAKER, vel(v), feel(beat(n)), 0.1);
  if (c.fill) for (const [n, v] of [[2, 56], [2.5, 66]]) note('drums', SNARE, vel(v), feel(beat(n)), 0.2);
  // Oom: the bass on one, root and fifth on alternate bars of a held chord.
  const chord = c.chordAt(beat(0));
  const root = bassRoot(chord);
  const held = c.b % 2 === 1 && c.b > 0 && c.chordAt(beat(-3)) === chord;
  note('bass', held ? fifthOf(root) : root, vel(92), feel(beat(0), 3), 0.95 * c.spb);
  // Pah, pah: piano on two and three.
  for (const n of [1, 2]) {
    for (const k of chordVoicing(c.chordAt(beat(n)), 57, 3)) note('piano', k, vel(n === 1 ? 68 : 62), feel(beat(n), 3), 0.7 * c.spb);
  }
  sustain(c, 'strings', 55, 4, 64);
}

// 6/8 is written as 3 beats a bar, so the two pulses are at 0 and 1.5.
function jigBar(c) {
  const { beat, note, feel, vel } = c;
  note('drums', KICK, vel(94), feel(beat(0), 2), 0.3);
  note('drums', KICK, vel(80), feel(beat(1.5), 2), 0.3);
  note('drums', SNARE, vel(c.fill ? 60 : 72), feel(beat(1.5)), 0.3);
  for (let e = 0; e < 6; e++) {
    note('drums', HAT, vel(e % 3 ? 52 : 68), feel(beat(e / 2)), 0.1);
    note('drums', SHAKER, vel(e % 3 ? 40 : 52), feel(beat(e / 2)), 0.1);
  }
  if (c.fill) for (const [n, v] of [[2, 62], [2.5, 76]]) note('drums', SNARE, vel(v), feel(beat(n)), 0.2);
  // Bass on both pulses: root, then fifth (or the new root).
  const one = c.chordAt(beat(0));
  note('bass', bassRoot(one), vel(92), feel(beat(0), 3), 1.4 * c.spb);
  const two = c.chordAt(beat(1.5));
  note('bass', two === one ? fifthOf(bassRoot(one)) : bassRoot(two), vel(84), feel(beat(1.5), 3), 1.4 * c.spb);
  // Guitar strums every eighth: down-up-down, down-up-down.
  for (const [n, v, down] of [[0, 80, true], [0.5, 50, false], [1, 62, true], [1.5, 76, true], [2, 50, false], [2.5, 62, true]]) {
    const keys = guitarVoicing(c.chordAt(beat(n)));
    c.strum('guitar', down ? keys : keys.slice(-3), feel(beat(n)), vel(v), 0.5 * c.spb, down);
  }
  sustain(c, 'accordion', 57, 3, 60);
}

// Sleigh bells on every eighth and a glockenspiel note on each downbeat.
function christmasBar(c) {
  for (let e = 0; e < c.barBeats * 2; e++) c.note('bells', BELLS, c.vel(e % 2 ? 48 : 64), c.feel(c.beat(e / 2), 3), 0.2);
  c.note('glock', chordVoicing(c.chordAt(c.beat(0)), 76, 1)[0], c.vel(70), c.beat(0), 1.5 * c.spb);
}

// --- shared pieces ---

function backbeat(c, n, v) {
  c.note('drums', SNARE, c.vel(v), c.feel(c.beat(n)), 0.3);
  c.note('drums', CLAP, c.vel(v + 6), c.feel(c.beat(n), 3), 0.3);
}

// Four sixteenths on the snare, building up, from beat `at`.
function snareFill(c, at) {
  for (let i = 0; i < 4; i++) c.note('drums', SNARE, c.vel(62 + 11 * i, 3), c.feel(c.beat(at + i / 4), 3), 0.2);
}

// Four sixteenths down the toms, from beat `at`.
function tomFill(c, at) {
  TOMS.forEach((k, i) => c.note('drums', k, c.vel(84 + 6 * i, 4), c.feel(c.beat(at + i / 4), 3), 0.4));
}

// Plays each chord that starts in this bar and holds it to the chord's end.
function sustain(c, part, bottom, count, v) {
  const barEnd = c.t0 + c.barBeats * c.spb;
  for (const ch of c.chords) {
    if (ch.startTime < c.t0 - 1e-6 || ch.startTime >= barEnd - 1e-6) continue;
    const dur = Math.min(ch.endTime, c.durationSec) - ch.startTime;
    for (const k of chordVoicing(ch.chord, bottom, count)) c.note(part, k, c.vel(v, 3), ch.startTime, dur);
  }
}

// The bar's downbeat plus any chord change inside the bar.
function changes(c) {
  const barEnd = c.t0 + c.barBeats * c.spb;
  return [c.t0, ...c.chords.filter((ch) => ch.startTime > c.t0 + 1e-6 && ch.startTime < barEnd - 1e-6).map((ch) => ch.startTime)];
}

// Gain that dips after each kick and recovers, for the non-drum parts.
function kickDuck(drums, depth, total, sr) {
  const duck = new Float32Array(total).fill(1);
  for (const e of drums) {
    if (e.key !== KICK) continue;
    const a = Math.round(e.start * sr);
    for (let i = 0; i < 0.28 * sr && a + i < total; i++) duck[a + i] = Math.min(duck[a + i], 1 - depth * Math.exp(-(i / sr) * 14));
  }
  return duck;
}

// Level while the part plays: the mean power of its loudest third of 50 ms
// windows, so sparse parts (brass hits) aren't boosted like steady ones.
function playingRms(buf, sr) {
  const w = Math.round(0.05 * sr);
  const power = [];
  for (let i = 0; i + w <= buf.length; i += w) {
    let s = 0;
    for (let j = i; j < i + w; j++) s += buf[j] * buf[j];
    power.push(s / w);
  }
  power.sort((a, b) => b - a);
  const top = power.slice(0, Math.max(1, Math.ceil(power.length / 3)));
  return Math.sqrt(top.reduce((s, p) => s + p, 0) / top.length);
}
