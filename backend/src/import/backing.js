import { loadSoundfont, renderEvents, soundfontAvailable } from '../synth/soundfont.js';
import { resample } from '../synth/resample.js';

export function importedBacking(song, seconds, rate) {
  const { recording,events } = song.backing;
  if (recording) {
    const out = new Float32Array(Math.ceil(seconds*rate));
    const take = recording.rate === rate ? recording.samples : resample(recording.samples,recording.rate,rate);
    const offset = Math.round(rate * recording.pad);
    out.set(take.subarray(0, Math.max(0,out.length-offset)),offset);
    return out;
  }
  if (!soundfontAvailable()) throw Error('MIDI accompaniment needs the included instrument samples.');
  const sf = loadSoundfont();
  const notes = events.map(e => {
    const bank = e.drums ? 128 : 0;
    const preset = sf.presets.find(p=>p.bank===bank && p.program===e.program)
      ?? sf.presets.find(p=>p.bank===bank && p.program===0);
    return { ...e,preset };
  });
  return renderEvents(sf,notes,seconds,rate);
}
