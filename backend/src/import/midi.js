import { parseMidi } from 'midi-file';

// Read actual note events and tempo changes from a local SMF file. In a
// type-0 file the channels share a track. Keep each channel selectable.
export function midiTracks(bytes) {
  if (bytes.length > 1_500_000) throw Error('Use a MIDI file smaller than 1.5 MB.');
  let file;
  try {
    file = parseMidi(bytes);
  } catch {
    throw Error('Could not read this MIDI. Choose a standard .mid or .midi file.');
  }
  const { header, tracks } = file;
  if (!header.ticksPerBeat || header.format > 1 || header.numTracks !== tracks.length) {
    throw Error('Export MIDI as type 0 or 1 using ticks per beat.');
  }
  const events = [], names = [];
  tracks.forEach((track, index) => {
    let tick = 0;
    for (const event of track) {
      if (event.deltaTime < 0 || !Number.isFinite(event.deltaTime)) throw Error('Invalid MIDI timing.');
      tick += event.deltaTime;
      if (event.type === 'trackName') names[index] = event.text.trim().slice(0, 60);
      if (['noteOn','noteOff','setTempo','programChange'].includes(event.type)) {
        events.push({ ...event, tick, index });
      }
    }
  });
  if (events.length > 90000) throw Error('Too many events. Export just the section you want to use.');
  events.sort((a,b) => a.tick - b.tick);

  let lastTick = 0, at = 0, spb = .5;
  const tempos = [{start:0,tempo:120}];
  const channels = new Map(), held = new Map();
  for (const e of events) {
    at += (e.tick - lastTick) * spb / header.ticksPerBeat;
    lastTick = e.tick;
    if (e.type === 'setTempo') {
      if (e.microsecondsPerBeat > 0) {
        spb = e.microsecondsPerBeat / 1e6;
        tempos.push({start:at,tempo:60 / spb});
      }
      continue;
    }
    const id = e.index + '-' + e.channel;
    if (!channels.has(id)) channels.set(id, {
      id, name:names[e.index] || 'Track ' + (e.index+1), channel:e.channel,
      program:0, notes:[], drums:e.channel === 9,
    });
    const part = channels.get(id);
    if (e.type === 'programChange') {
      part.program = e.programNumber;
      continue;
    }
    const key = id + '-' + e.noteNumber;
    const before = held.get(key);
    if (before) {
      before.end = at;
      held.delete(key);
    }
    if (e.type === 'noteOn' && e.velocity > 0 && e.noteNumber >= 0 && e.noteNumber < 128) {
      const note = { midi:e.noteNumber, start:at, end:at+spb, velocity:e.velocity, program:part.program, drums:part.drums };
      part.notes.push(note);
      held.set(key,note);
    }
  }
  const parts = [...channels.values()].filter(p => p.notes.length > 0);
  for (const part of parts) {
    part.notes = part.notes.filter(n => n.end > n.start && Number.isFinite(n.end));
    let overlap = 0, average = 0;
    part.notes.forEach((note,i) => {
      if (i && note.start < part.notes[i-1].end - .045) overlap++;
      average += note.midi;
    });
    const count = Math.max(1,part.notes.length);
    const named = /voice|vocal|melod|lead|sing/i.test(part.name);
    part.rank = 3 * Number(named) - 2 * overlap/count + Math.min(1,count/10) + average/count/120;
  }
  const leads = parts.filter(p => !p.drums && p.notes.length).sort((a,b)=>b.rank-a.rank);
  if (!leads.length) throw Error('This file has no pitched notes for the singer.');
  return { tempos, parts, leads };
}

// A singer can hold one note at a time. Choose the top line of a chord
// and leave all other simultaneous notes for the instruments.
export function topLine(notes) {
  const line = [];
  for (const note of notes) {
    if (note.end - note.start < .035) continue;
    const prev = line.at(-1);
    if (prev && note.start - prev.start < .055) {
      if (note.midi > prev.midi) line[line.length-1] = note;
    } else line.push(note);
  }
  return line;
}

function timedNotes(notes, offset, end) {
  return notes.filter(n=>n.end > offset && n.start < end)
    .map(n => ({ ...n, start:Math.max(0,n.start-offset), end:Math.min(end,n.end)-offset }));
}

export function scoreMidi(bytes, trackId, start, vocalSec, videoSec) {
  const { leads, parts, tempos } = midiTracks(bytes);
  const lead = trackId ? leads.find(p=>p.id===trackId) : leads[0];
  if (!lead) throw Error('Choose a melody track.');
  const first = lead.notes.find(n=>n.end>start);
  if (!first) throw Error('There are no melody notes after that start time.');
  // Skip a long instrumental intro. Keep the accompaniment at the same offset.
  const origin = Math.max(start,first.start-.45);
  const notes = timedNotes(lead.notes, origin, origin+vocalSec);
  const line = topLine(notes);
  const tempo = tempos.findLast(t=>t.start <= origin+.5)?.tempo ?? 120;
  // In a single piano track, keep the supplied chord tones underneath
  // the sung top line. Never double the solo note with a second synth.
  const selected = new Set(line);
  const accompaniment = parts.flatMap(p=>p===lead
    ? notes.filter(n=>!selected.has(n) && n.end-n.start >= .035)
    : timedNotes(p.notes,origin,origin+videoSec));
  const tracks = leads.map(p=>({id:p.id,name:p.name+' · Ch '+(p.channel+1),notes:p.notes.length}));
  return { line, tempo, origin, tracks, track:lead.id, accompaniment };
}
