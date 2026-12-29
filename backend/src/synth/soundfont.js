import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// A small SoundFont 2 player, so backing tracks can use recordings of real
// instruments (instruments/generaluser-gs: GeneralUser GS by S. Christian
// Collins). It follows preset -> instrument -> sample zones and handles
// tuning, loop modes, the volume and modulation envelopes, both LFOs, the
// low-pass filter, modulators driven by note velocity and key, and exclusive
// classes (a closed hi-hat cuts off an open one). Controllers sit at their
// defaults, there are no effects sends, and stereo samples fold to mono.

export const DEFAULT_SOUNDFONT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'instruments', 'generaluser-gs', 'GeneralUser-GS.sf2');

export function soundfontPath() {
  return process.env.SOUNDFONT ?? DEFAULT_SOUNDFONT;
}

// BAND=off forces the synthesized backing even when the bank is installed.
export function soundfontAvailable() {
  return process.env.BAND !== 'off' && existsSync(soundfontPath());
}

let cache = null;
export function loadSoundfont(path = soundfontPath()) {
  if (cache?.path !== path) cache = { path, sf: parseSoundfont(readFileSync(path)) };
  return cache.sf;
}

// Generator numbers from the SoundFont 2.04 spec.
const G = {
  startOffset: 0, endOffset: 1, loopStartOffset: 2, loopEndOffset: 3, startCoarse: 4,
  modLfoToPitch: 5, vibLfoToPitch: 6, modEnvToPitch: 7, filterFc: 8, filterQ: 9, modLfoToFilterFc: 10,
  modEnvToFilterFc: 11, endCoarse: 12, modLfoToVolume: 13, pan: 17,
  delayModLfo: 21, freqModLfo: 22, delayVibLfo: 23, freqVibLfo: 24,
  delayModEnv: 25, attackModEnv: 26, holdModEnv: 27, decayModEnv: 28, sustainModEnv: 29, releaseModEnv: 30,
  keyToModEnvHold: 31, keyToModEnvDecay: 32,
  delayVolEnv: 33, attackVolEnv: 34, holdVolEnv: 35, decayVolEnv: 36, sustainVolEnv: 37, releaseVolEnv: 38,
  keyToVolEnvHold: 39, keyToVolEnvDecay: 40, instrument: 41, keyRange: 43, velRange: 44,
  loopStartCoarse: 45, keynum: 46, velocity: 47, attenuation: 48, loopEndCoarse: 50, coarseTune: 51, fineTune: 52,
  sampleId: 53, sampleModes: 54, scaleTuning: 56, exclusiveClass: 57, rootKey: 58,
};
// Non-zero defaults; every other generator defaults to 0.
const DEFAULTS = {
  [G.filterFc]: 13500, [G.delayModLfo]: -12000, [G.delayVibLfo]: -12000,
  [G.delayModEnv]: -12000, [G.attackModEnv]: -12000, [G.holdModEnv]: -12000, [G.decayModEnv]: -12000, [G.releaseModEnv]: -12000,
  [G.delayVolEnv]: -12000, [G.attackVolEnv]: -12000, [G.holdVolEnv]: -12000, [G.decayVolEnv]: -12000, [G.releaseVolEnv]: -12000,
  [G.scaleTuning]: 100, [G.rootKey]: -1, [G.keynum]: -1, [G.velocity]: -1,
};
// Preset zones may not set these; the rest of a preset's generators add to
// the instrument's.
const NOT_ADDITIVE = new Set([G.instrument, G.keyRange, G.velRange]);

// Modulator sources pack the controller index (bits 0-6), a MIDI CC flag
// (7), direction (8), polarity (9) and curve type (10-15).
const VEL = 2;
const DEFAULT_MODS = [
  // Velocity to attenuation, concave, 96 dB.
  { src: 0x0500 | VEL, dest: G.attenuation, amount: 960, amtSrc: 0 },
  // Velocity to filter cutoff, -2400 cents below velocity 64.
  { src: 0x0100 | VEL, dest: G.filterFc, amount: -2400, amtSrc: 0x0d00 | VEL },
];
// Controllers at their General MIDI defaults: volume 100, pan centered,
// expression full, reverb send 40.
const CC = { 7: 100, 10: 64, 11: 127, 91: 40 };

export function parseSoundfont(buf) {
  const view = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  const id = (o) => buf.toString('latin1', o, o + 4);
  if (id(0) !== 'RIFF' || id(8) !== 'sfbk') throw new Error('Not a SoundFont 2 file');
  // Keep every sub-chunk of the top-level LISTs (INFO, sdta, pdta).
  const chunks = {};
  for (let o = 12; o + 8 <= buf.length; ) {
    const size = view.getUint32(o + 4, true);
    if (id(o) === 'LIST') {
      for (let s = o + 12; s + 8 <= o + 8 + size; ) {
        const sub = view.getUint32(s + 4, true);
        chunks[id(s)] = { offset: s + 8, size: sub };
        s += 8 + sub + (sub & 1);
      }
    }
    o += 8 + size + (size & 1);
  }
  const records = (name, len, read) => {
    const c = chunks[name];
    if (!c) throw new Error(`SoundFont has no ${name} chunk`);
    const out = [];
    for (let o = c.offset; o + len <= c.offset + c.size; o += len) out.push(read(o));
    return out;
  };
  const u16 = (o) => view.getUint16(o, true);
  const u32 = (o) => view.getUint32(o, true);
  const name = (o) => buf.toString('latin1', o, o + 20).replace(/\0[\s\S]*$/, '');
  const bag = (o) => ({ gen: u16(o), mod: u16(o + 2) });
  const gen = (o) => ({ op: u16(o), amount: view.getInt16(o + 2, true), u: u16(o + 2), lo: buf[o + 2], hi: buf[o + 3] });
  const mod = (o) => ({ src: u16(o), dest: u16(o + 2), amount: view.getInt16(o + 4, true), amtSrc: u16(o + 6) });

  const phdr = records('phdr', 38, (o) => ({ name: name(o), program: u16(o + 20), bank: u16(o + 22), bag: u16(o + 24) }));
  const inst = records('inst', 22, (o) => ({ name: name(o), bag: u16(o + 20) }));
  const samples = records('shdr', 46, (o) => ({
    name: name(o), start: u32(o + 20), end: u32(o + 24), loopStart: u32(o + 28), loopEnd: u32(o + 32),
    rate: u32(o + 36), pitch: buf[o + 40], correction: view.getInt8(o + 41),
  }));

  // Each header owns the bags up to the next header's; a first zone without
  // the terminal generator (instrument or sample) is the global zone.
  const zonesOf = (headers, bags, gens, mods, terminal) =>
    headers.slice(0, -1).map((h, i) => {
      const zones = [];
      for (let b = h.bag; b < headers[i + 1].bag; b++) {
        const z = { gens: {}, mods: mods.slice(bags[b].mod, bags[b + 1].mod) };
        for (let g = bags[b].gen; g < bags[b + 1].gen; g++) z.gens[gens[g].op] = gens[g];
        zones.push(z);
      }
      const global = zones.length && !(terminal in zones[0].gens) ? zones.shift() : null;
      return { ...h, global, zones: zones.filter((z) => terminal in z.gens) };
    });

  const smpl = chunks.smpl;
  // Keep the original mapped instrument samples on iPhone. A buffer
  // starting at an odd offset needs a copy to align its 16-bit samples.
  if (!smpl || smpl.size%2 || smpl.offset+smpl.size>buf.length) throw Error('Invalid SoundFont samples');
  const offset = buf.byteOffset + smpl.offset;
  const data = offset%2 ? new Int16Array(buf.buffer.slice(offset,offset+smpl.size))
    : new Int16Array(buf.buffer,offset,smpl.size/2);
  return {
    presets: zonesOf(phdr, records('pbag', 4, bag), records('pgen', 4, gen), records('pmod', 10, mod), G.instrument),
    instruments: zonesOf(inst, records('ibag', 4, bag), records('igen', 4, gen), records('imod', 10, mod), G.sampleId),
    samples,
    data,
  };
}

// The preset for a GM bank/program; drum kits live in bank 128.
export function findPreset(sf, bank, program) {
  const p = sf.presets.find((x) => x.bank === bank && x.program === program);
  if (!p) throw new Error(`SoundFont has no preset ${bank}:${program}`);
  return p;
}

const within = (range, v) => !range || (v >= range.lo && v <= range.hi);
const fits = (zone, global, key, vel) =>
  within(zone.gens[G.keyRange] ?? global?.gens[G.keyRange], key) && within(zone.gens[G.velRange] ?? global?.gens[G.velRange], vel);
const sameMod = (a, b) => a.src === b.src && a.dest === b.dest && a.amtSrc === b.amtSrc;

// Later modulators replace identical earlier ones (or add to them, for the
// preset level) and new ones are appended.
function mergeMods(base, extra, add = false) {
  const out = base.map((m) => ({ ...m }));
  for (const m of extra) {
    const same = out.find((o) => sameMod(o, m));
    if (!same) out.push({ ...m });
    else same.amount = add ? same.amount + m.amount : m.amount;
  }
  return out;
}

const concave = (x) => (x >= 1 ? 1 : Math.max(0, -(20 / 96) * Math.log10((1 - x) ** 2)));
const convex = (x) => 1 - concave(1 - x);

// A modulator source's value for this note, 0..1 (or -1..1 if bipolar).
function source(src, key, vel) {
  const index = src & 127;
  let x;
  if (src & 0x80) x = (CC[index] ?? 0) / 127;
  else if (index === 0) return 1; // no controller
  else if (index === VEL) x = vel / 127;
  else if (index === 3) x = key / 127;
  else if (index === 14) x = 0.5; // pitch wheel at rest
  else x = 0; // pressure, wheel sensitivity, links
  if (src & 0x100) x = 1 - x;
  const type = src >> 10;
  if (type === 1) x = concave(x);
  else if (type === 2) x = convex(x);
  else if (type === 3) x = x >= 0.5 ? 1 : 0;
  return src & 0x200 ? 2 * x - 1 : x;
}

// The sample voices one note triggers, with generators and modulators
// resolved for this key and velocity.
export function voicesFor(sf, preset, key, vel) {
  const voices = [];
  for (const pz of preset.zones) {
    if (!fits(pz, preset.global, key, vel)) continue;
    const ins = sf.instruments[pz.gens[G.instrument].u];
    for (const iz of ins.zones) {
      if (!fits(iz, ins.global, key, vel)) continue;
      const g = { ...DEFAULTS };
      for (const z of [ins.global, iz]) for (const op in z?.gens ?? {}) g[op] = z.gens[op].amount;
      const add = { ...preset.global?.gens, ...pz.gens };
      for (const op in add) if (!NOT_ADDITIVE.has(Number(op))) g[op] = (g[op] ?? 0) + add[op].amount;
      const k = g[G.keynum] >= 0 ? g[G.keynum] : key;
      const v = g[G.velocity] >= 0 ? g[G.velocity] : vel;
      // Like FluidSynth, which GeneralUser GS is voiced for, generator
      // attenuation is scaled by the EMU hardware's 0.4 (modulators aren't).
      g[G.attenuation] = 0.4 * (g[G.attenuation] ?? 0);
      const instMods = mergeMods(mergeMods(DEFAULT_MODS, ins.global?.mods ?? []), iz.mods);
      const presetMods = mergeMods(preset.global?.mods ?? [], pz.mods);
      for (const m of mergeMods(instMods, presetMods, true)) {
        if (m.dest & 0x8000) continue; // linked modulators aren't supported
        g[m.dest] = (g[m.dest] ?? 0) + m.amount * source(m.src, k, v) * source(m.amtSrc, k, v);
      }
      voices.push({ sample: sf.samples[iz.gens[G.sampleId].u], g, key: k });
    }
  }
  return voices;
}

// Renders note events [{ preset, key, vel, start, dur }] (seconds) into a
// mono buffer. A note in an exclusive class ends where the next note of the
// same class (in the same preset) starts.
export function renderEvents(sf, events, totalSec, sampleRate) {
  const out = new Float32Array(Math.ceil(totalSec * sampleRate));
  const batch = globalThis.__dittyInstrument && [];
  const notes = [...events].sort((a, b) => a.start - b.start).map((e) => ({ e, voices: voicesFor(sf, e.preset, e.key, e.vel) }));
  const classStarts = new Map();
  const classKey = (e, cls) => `${e.preset.bank}:${e.preset.program}:${cls}`;
  for (const { e, voices } of notes) {
    for (const v of voices) {
      const cls = Math.round(v.g[G.exclusiveClass] ?? 0);
      if (!cls) continue;
      if (!classStarts.has(classKey(e, cls))) classStarts.set(classKey(e, cls), []);
      classStarts.get(classKey(e, cls)).push(e.start);
    }
  }
  for (const { e, voices } of notes) {
    const at = Math.round(e.start * sampleRate);
    for (const v of voices) {
      let cutAt = Infinity;
      const cls = Math.round(v.g[G.exclusiveClass] ?? 0);
      if (cls) {
        const next = classStarts.get(classKey(e, cls)).find((t) => t > e.start + 1e-6);
        if (next != null) cutAt = Math.round((next - e.start) * sampleRate);
      }
      playVoice(sf, v, out, at, Math.round(e.dur * sampleRate), cutAt, sampleRate, batch);
    }
  }
  if (batch?.length && !globalThis.__dittyInstrument(sf.data, Float64Array.from(batch), out, out.length)) {
    throw Error('Invalid instrument frames');
  }
  return out;
}

const timecents = (t) => 2 ** (t / 1200);
const BLOCK = 16;

// Mixes one sample voice into dst from sample `at`. The note is held for
// `held` samples, then released; `cutAt` chokes it (exclusive class).
// Envelopes, LFOs, pitch and filter update every BLOCK samples.
function playVoice(sf, { sample: s, g, key: k }, dst, at, held, cutAt, sr, batch) {
  const data = sf.data;
  const gv = (op) => g[op] ?? 0;
  const start = s.start + gv(G.startOffset) + 32768 * gv(G.startCoarse);
  const end = s.end + gv(G.endOffset) + 32768 * gv(G.endCoarse);
  const loopStart = s.loopStart + gv(G.loopStartOffset) + 32768 * gv(G.loopStartCoarse);
  const loopEnd = s.loopEnd + gv(G.loopEndOffset) + 32768 * gv(G.loopEndCoarse);
  const mode = Math.round(gv(G.sampleModes));
  const loops = (mode === 1 || mode === 3) && loopEnd > loopStart + 1;
  const root = g[G.rootKey] >= 0 ? g[G.rootKey] : s.pitch > 127 ? 60 : s.pitch;
  const baseCents = (k - root) * g[G.scaleTuning] + 100 * gv(G.coarseTune) + gv(G.fineTune) + s.correction;
  const baseStep = s.rate / sr;

  const off = Math.min(held, cutAt);
  // Volume envelope: linear attack, then decay toward the sustain level at a
  // constant dB rate (decay and release times are per 100 dB).
  const vol = {
    delay: timecents(g[G.delayVolEnv]) * sr,
    attack: timecents(g[G.attackVolEnv]) * sr,
    hold: timecents(g[G.holdVolEnv] + (60 - k) * gv(G.keyToVolEnvHold)) * sr,
    decay: timecents(g[G.decayVolEnv] + (60 - k) * gv(G.keyToVolEnvDecay)) * sr,
    sustainCb: Math.min(1000, Math.max(0, gv(G.sustainVolEnv))),
    release: cutAt <= held ? 0.004 * sr : Math.max(0.005 * sr, timecents(g[G.releaseVolEnv]) * sr),
  };
  const volHeld = (i) => {
    if (i < vol.delay) return 0;
    if (i < vol.delay + vol.attack) return (i - vol.delay) / vol.attack;
    if (i < vol.delay + vol.attack + vol.hold) return 1;
    return 10 ** (-Math.min(vol.sustainCb, (1000 * (i - vol.delay - vol.attack - vol.hold)) / vol.decay) / 200);
  };
  const volOff = volHeld(off);
  const volAt = (i) => (i < off ? volHeld(i) : volOff * 10 ** (-((1000 * (i - off)) / vol.release) / 200));
  // Modulation envelope: linear segments, 0..1, sustain given as a decrease.
  const mod = {
    delay: timecents(g[G.delayModEnv]) * sr,
    attack: timecents(g[G.attackModEnv]) * sr,
    hold: timecents(g[G.holdModEnv] + (60 - k) * gv(G.keyToModEnvHold)) * sr,
    decay: timecents(g[G.decayModEnv] + (60 - k) * gv(G.keyToModEnvDecay)) * sr,
    sustain: 1 - Math.min(1000, Math.max(0, gv(G.sustainModEnv))) / 1000,
    release: Math.max(1, timecents(g[G.releaseModEnv]) * sr),
  };
  const modHeld = (i) => {
    if (i < mod.delay) return 0;
    if (i < mod.delay + mod.attack) return (i - mod.delay) / mod.attack;
    if (i < mod.delay + mod.attack + mod.hold) return 1;
    return Math.max(mod.sustain, 1 - (i - mod.delay - mod.attack - mod.hold) / mod.decay);
  };
  const modOff = modHeld(off);
  const modAt = (i) => (i < off ? modHeld(i) : Math.max(0, modOff - (i - off) / mod.release));
  const lfo = (delayGen, freqGen) => {
    const delay = timecents(g[delayGen]) * sr;
    const freq = (8.176 * timecents(gv(freqGen))) / sr;
    return (i) => (i < delay ? 0 : triangle((i - delay) * freq));
  };
  const modLfo = lfo(G.delayModLfo, G.freqModLfo);
  const vibLfo = lfo(G.delayVibLfo, G.freqVibLfo);

  const gain = 10 ** (-Math.max(0, Math.min(1440, gv(G.attenuation))) / 200) * panToMono(gv(G.pan));
  const filtered = g[G.filterFc] < 13500 || gv(G.modEnvToFilterFc) !== 0 || gv(G.modLfoToFilterFc) !== 0;
  const q = 0.707 * 10 ** (gv(G.filterQ) / 200);
  // Most samples have a fixed filter cutoff for many successive
  // blocks. Keep the coefficients and filter delays in the voice loop
  // so that only a moving envelope recalculates them.
  let b0 = 1, b1 = 0, a1 = 0, a2 = 0, lastCutoff = -1;
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const envPitch = gv(G.modEnvToPitch), modPitch = gv(G.modLfoToPitch), vibPitch = gv(G.vibLfoToPitch);
  const envFilter = gv(G.modEnvToFilterFc), modFilter = gv(G.modLfoToFilterFc);
  const modVolume = gv(G.modLfoToVolume);
  if (batch) {
    // One record per sample voice. Resolve all SF2 generators above so
    // that the phone plays the identical preset and articulation.
    batch.push(at,start,end,loopStart,loopEnd,mode,off,baseCents,baseStep,gain,
      filtered ? g[G.filterFc] : -1,q,sr,BLOCK,
      vol.delay,vol.attack,vol.hold,vol.decay,vol.sustainCb,vol.release,volOff,
      mod.delay,mod.attack,mod.hold,mod.decay,mod.sustain,mod.release,modOff,
      timecents(g[G.delayModLfo])*sr,8.176*timecents(gv(G.freqModLfo))/sr,
      timecents(g[G.delayVibLfo])*sr,8.176*timecents(gv(G.freqVibLfo))/sr,
      envPitch,modPitch,vibPitch,envFilter,modFilter,modVolume);
    return;
  }
  const fixedStep = baseStep * 2 ** (baseCents / 1200);

  let pos = start;
  let amp0 = volAt(0);
  for (let i = 0; at + i < dst.length; i += BLOCK) {
    const amp1 = volAt(i + BLOCK) * (modVolume ? 10 ** ((modVolume * modLfo(i)) / 200) : 1);
    if (i >= off && amp0 < 1.6e-5) break; // released below -96 dB
    const m = envPitch || envFilter ? modAt(i) : 0;
    const ml = modPitch || modFilter ? modLfo(i) : 0;
    let step = fixedStep;
    if (envPitch || modPitch || vibPitch) {
      const cents = baseCents + envPitch * m + modPitch * ml + vibPitch * vibLfo(i);
      step = baseStep * 2 ** (cents / 1200);
    }
    if (filtered) {
      const fc = Math.max(1500, Math.min(13500, g[G.filterFc] + envFilter * m + modFilter * ml));
      if (fc !== lastCutoff) {
        const w = (2 * Math.PI * Math.min(8.176 * timecents(fc), sr * 0.45)) / sr;
        const cos = Math.cos(w);
        const alpha = Math.sin(w) / (2 * q);
        const a0 = 1 + alpha;
        b0 = (1 - cos) / 2 / a0;
        b1 = (1 - cos) / a0;
        a1 = (-2 * cos) / a0;
        a2 = (1 - alpha) / a0;
        lastCutoff = fc;
      }
    }
    let done = false;
    for (let j = 0; j < BLOCK && at + i + j < dst.length; j++) {
      const ip = Math.floor(pos);
      let y = hermite(data[ip - 1] ?? 0, data[ip], data[ip + 1], data[ip + 2], pos - ip) / 32768;
      if (filtered) {
        const low = b0 * y + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = y;
        y2 = y1;
        y1 = low;
        y = low;
      }
      if (at + i + j >= 0) dst[at + i + j] += y * gain * (amp0 + ((amp1 - amp0) * j) / BLOCK);
      pos += step;
      if (loops && (mode === 1 || i + j < off)) {
        while (pos >= loopEnd) pos -= loopEnd - loopStart;
      } else if (pos >= end - 2) {
        done = true;
        break;
      }
    }
    if (done) break;
    amp0 = amp1;
  }
}

// Equal-power pan, folded to mono: a centered voice keeps 0.71 of its level
// and a stereo pair (hard left + hard right) sums to 1.
function panToMono(pan) {
  const a = ((Math.max(-500, Math.min(500, pan)) + 500) / 1000) * (Math.PI / 2);
  return (Math.cos(a) + Math.sin(a)) / 2;
}

// 4-point, 3rd-order Hermite interpolation.
function hermite(xm1, x0, x1, x2, t) {
  const c = (x1 - xm1) * 0.5;
  const v = x0 - x1;
  const w = c + v;
  const a = w + v + (x2 - x0) * 0.5;
  const b = w + a;
  return ((a * t - b) * t + c) * t + x0;
}

// SoundFont LFOs are triangles, -1..1.
function triangle(phase) {
  return 4 * Math.abs(((phase + 0.25) % 1) - 0.5) - 1;
}
