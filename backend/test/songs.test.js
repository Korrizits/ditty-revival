import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSongs, toSongList } from '../src/songs.js';
import { planRender, toTiming } from '../src/timing.js';
import { SONGS, checkSong, parseChords, parseMelody, toDoc } from '../tools/build-songs.mjs';

const songs = loadSongs(join(import.meta.dirname, '..', 'songs'));

test('song notation parses notes, sharps/flats and rests', () => {
  assert.deepEqual(parseMelody('C4/1 C#4/0.5 Bb3/0.5 -/2'), [[60, 1], [61, 0.5], [58, 0.5], [null, 2]]);
  assert.deepEqual(parseMelody('C4/2 D4/2 | E4/4'), [[60, 2], [62, 2], [64, 4]]);
  assert.throws(() => parseMelody('H4/1'), /Bad note/);
  assert.deepEqual(parseChords('Am:4 G7:2'), [{ chord: 'Am', duration: '4' }, { chord: 'G7', duration: '2' }]);
});

test('generated song files match the build script', () => {
  for (const s of SONGS) assert.deepEqual(songs.get(s.id), JSON.parse(JSON.stringify(toDoc(s))), `${s.id} is stale: run node tools/build-songs.mjs`);
});

test('every song renders a Ditty-length clip in the vocal range', () => {
  assert.ok(songs.size >= 37);
  for (const [id, song] of songs) {
    const plan = planRender(song, 'Pizza pasta I love you', '');
    const t = toTiming(plan);
    assert.ok(t.duration > 13 && t.duration < 18, `${id}: ${t.duration}s`);
    for (const n of plan.score.notes) assert.ok(n.midi >= 55 && n.midi <= 76, `${id}: note ${n.midi}`);
    assert.ok(t.chords.length > 0 && t.words.length > 0, id);
  }
});

test('chord passes stay locked to melody passes when the tune loops', () => {
  // Jingle Bells: 64 melody beats vs 44 chord beats.
  const song = songs.get('jinglebells');
  const plan = planRender(song, 'la '.repeat(60), '');
  const t = toTiming(plan);
  const passSec = plan.score.downbeatSec + 64 * plan.score.spb;
  // Some chord change happens exactly at the start of the second melody pass.
  assert.ok(t.chords.some((c) => Math.abs(c.startTime - passSec) < 0.01), 'chord boundary at melody loop');
});

test('melodies start on a drum bar line after a one-bar count-in', () => {
  for (const id of ['ochristmastree', 'carolofthebells', 'rowrowrow', 'happybirthday', 'jinglebells']) {
    const song = songs.get(id);
    const plan = planRender(song, 'Pizza pasta I love you', '');
    const bar = (song.melody.meter === '4/4' ? 4 : 3) * plan.score.spb;
    assert.ok(Math.abs(plan.score.downbeatSec - bar) < 1e-9, `${id} downbeat ${plan.score.downbeatSec} vs bar ${bar}`);
    // Pickup notes come just before it.
    assert.ok(Math.abs(plan.score.notes[0].startSec - (bar - song.melody.pickup * plan.score.spb)) < 1e-9, id);
  }
});

test('every generated song is whole bars with matching chords', () => {
  for (const s of SONGS) assert.doesNotThrow(() => checkSong(s), s.id);
  assert.throws(() => checkSong({ id: 'bad', meter: '3/4', melody: 'C4/1 D4/1', chords: 'C:2' }), /whole 3\/4 bars/);
});

test('song list includes the public-domain catalog', () => {
  const ids = toSongList(songs).data.map((s) => s.id);
  for (const id of ['happybirthday', 'jinglebells', 'odetojoy', 'furelise', 'bingo']) assert.ok(ids.includes(id), id);
});
