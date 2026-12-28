import { readFileSync } from 'node:fs';
import { autoTranspose, barBeats, vocalRegister } from './music.js';

// The supplied catalog is metadata. Only a song with a local score is
// playable. Some rows reference another score with different production.
export function readCatalog() {
  const csv = readFileSync(new URL('../../song_catalog.csv', import.meta.url), 'utf8');
  const rows = new Map();
  for (const line of csv.trim().split(/\r?\n/).slice(1)) {
    const fields = Array.from(line.matchAll(/(?:^|,)"((?:[^"]|"")*)"/g), m => m[1].replaceAll('""','"'));
    if (fields.length !== 9) throw Error('Invalid catalog row: ' + fields[0]);
    const [id, title, artist, mood, bpm, key, voice, status, score] = fields;
    rows.set(id, { id, title, artist, mood, tempo:Number(bpm), key, voice, status, score });
  }
  return rows;
}

// These links supply both the archive's play buttons and API aliases.
export function archiveRows(songs, catalog = readCatalog()) {
  const scores = new Map();
  for (const song of songs.values()) {
    if (song.reference) scores.set(song.reference.id, song._id);
  }
  return [...catalog.values()].map(({id,title,artist,tempo,mood,voice,status}) => ({
    id,title,artist,tempo,mood,voice,
    playableId:scores.get(id),
    listedOnly:status.endsWith('excluded') || undefined,
  }));
}

export function importReference(id) {
  if (!id) return undefined;
  const item = readCatalog().get(id);
  if (!item || item.status.endsWith('excluded')) throw Error('Choose another title in the archive.');
  return item;
}

// Different cuts use the same underlying score. Lengths are estimates,
// since the old pattern files were on the service.
const editions = {
  amazinggraceaca: { acappella:true },
  beethoven5thaca: { acappella:true },
  bingomicro: { cut:'micro' },
  bingoshort: { cut:'short' },
  rigolettomicro: { cut:'micro' },
  rigolettoshort: { cut:'short' },
  vivaldispringmicro: { cut:'micro' },
  vivaldispringshort: { cut:'short' },
  lacucarachabeat: { style:'breakbeat' },
  lacucarachalow: { style:'chill' },
};

// These arrangements place the sustained part of the melody above the
// natural speech range even when the median *note count* looks reasonable.
const lowerOctave = new Set(['1812overture','opera1','twinkle','symphonyforty','popgoestheweasel']);

function pitchClass(key) {
  const [,letter,sign] = /^([A-G])([b#]?)/.exec(key) ?? [];
  const base = { C:0, D:2, E:4, F:5, G:7, A:9, B:11 }[letter];
  return base + (sign === 'b' ? -1 : sign === '#' ? 1 : 0);
}

function arrange(original, row, edition) {
  const song = structuredClone(original);
  const { melody, Song } = song;
  if (edition) {
    song._id = row.id;
    song.variantOf = original._id;
    Song.title = edition.acappella ? original.Song.title + ' (A Cappella)' : row.title;
    if (edition.style) song.backing.style = edition.style;
    if (edition.acappella) song.backing.acappella = true;
    if (edition.cut) melody.cut = edition.cut;
  }
  Song.mood = row.mood || Song.mood;
  song.reference = { id:row.id, voice:row.voice, key:row.key };
  melody.tempo = row.tempo;

  // In slow arrangements use eighths for the main pulse. Chords follow
  // the length of the actual loop in toTiming, including the pickup.
  const beats = melody.notes.reduce((n, [,value]) => n + value, 0);
  const count = melody.notes.filter(([pitch]) => pitch != null).length;
  if (beats * 60 / (row.tempo * count) > .7) {
    melody.notes = melody.notes.map(([pitch, duration]) => [pitch, duration / 2]);
    melody.pickup = (melody.pickup || 0) / 2;
  }
  if (row.tempo < 90 || edition?.cut) melody.intro = barBeats(melody.meter) / 2;
  if (edition?.acappella) melody.intro = (melody.pickup || 0) + row.tempo / 120;

  // Some major folk melodies are listed under a minor key and vice versa.
  // Match the tonic and retain the intervals of the supplied arrangement.
  const distance = pitchClass(row.key) - pitchClass(Song.section[0].harmony[0].key);
  if (Number.isFinite(distance)) {
    const center = autoTranspose(melody);
    melody.transpose = distance + 12 * Math.round((center - distance) / 12);
    if (lowerOctave.has(row.id)) melody.transpose -= 12;
    melody.notes = vocalRegister(melody.notes, melody.transpose);
  }
  return song;
}

export function withCatalog(scores, catalog = readCatalog()) {
  const songs = new Map(scores);
  for (const row of catalog.values()) {
    const original = scores.get(row.score || row.id);
    if (!original || !row.tempo) continue;
    const song = arrange(original, row, editions[row.id]);
    songs.set(song._id, song);
  }
  return new Map([...songs].sort(([a],[b]) => a.localeCompare(b)));
}
