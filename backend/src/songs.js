import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { SONGS, toDoc } from '../songs/scorebook.js';
import { withCatalog } from './catalog.js';

// Loads Ditty-format song documents from a directory of JSON files.
export function loadSongs(dir) {
  const songs = new Map();
  const builtIn = existsSync(join(dir,'scorebook.js'));
  if (builtIn) for (const score of SONGS) songs.set(score.id,toDoc(score));
  for (const file of readdirSync(dir)) {
    if (!file.endsWith('.json') || file.startsWith('_')) continue;
    const doc = JSON.parse(readFileSync(join(dir, file), 'utf8'));
    songs.set(doc._id, doc);
  }
  return builtIn ? withCatalog(songs) : songs;
}

// Same semantics as the Ditty song docs: start from the track's default
// pattern, walk the rules in order, and the last rule whose condition holds
// wins. Rule lists are written from the largest threshold down.
export function resolvePattern(track, numSyllables) {
  let pattern = track.pattern;
  for (const rule of track.rule ?? []) {
    if (rule.attribute === 'numSyllables' && numSyllables < Number(rule.attributeLessThan)) {
      pattern = rule.pattern;
    }
  }
  // Shorthand for this backend: "Base/Max" plus maxSyllables expands to
  // "Base/N" without spelling out one rule per syllable count.
  if (!track.rule && track.maxSyllables) {
    const base = pattern.split('/')[0];
    pattern = `${base}/${Math.max(1, Math.min(numSyllables, track.maxSyllables))}`;
  }
  return pattern;
}

export function getTracks(song) {
  return song.Song.section[0].orchestration[0].track;
}

export function findTrack(song, type) {
  return getTracks(song).find((t) => t.type === type);
}

// Chord list in beats, flattened from the first section's harmony.
export function getChords(song) {
  const harmony = song.Song.section[0].harmony ?? [];
  return harmony.flatMap((h) => h.chord.map((c) => ({ chord: c.chord, beats: Number(c.duration) })));
}

const COMPOSERS = /Beethoven|Mozart|Vivaldi|Bizet|Verdi|Haydn|Berlioz|Grieg|Offenbach|Leontovych|Tchaikovsky|Denza|Mussorgsky|Leoncavallo|Elgar|Bach|Rossini/;

// Explore-tab grouping for the app.
export function categoryFor(song) {
  const { mood, artist = '' } = song.Song;
  if (mood === 'christmas' || mood === 'hanukkah') return 'Holiday';
  if (mood === 'halloween') return 'Spooky';
  if (COMPOSERS.test(artist)) return 'Classical';
  if (artist.includes('Ditty Revival')) return 'Originals';
  return 'Sing-Alongs';
}

// Same JSON shape as Ditty.ServiceAccessLayer.Mux.DataObjects.SongList
// (id, title); artist, mood and category are extras for the new app, which
// the original client ignores.
export function toSongList(songs) {
  return {
    data: [...songs.values()].map((s) => ({
      id: s._id,
      title: s.Song.title,
      artist: s.Song.artist ?? '',
      mood: s.Song.mood ?? '',
      category: categoryFor(s),
      tempo: s.melody.tempo,
      variantOf: s.variantOf,
      cut: s.melody.cut,
    })),
  };
}
