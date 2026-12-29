import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadSongs, toSongList } from '../src/songs.js';
import { planRender, toTiming, vocalShift } from '../src/timing.js';
import { SONGS, checkSong, parseChords, parseMelody } from '../songs/scorebook.js';
import { readCatalog } from '../src/catalog.js';
import { vocalRegister } from '../src/music.js';

const songs = loadSongs(join(import.meta.dirname, '..', 'songs'));

test('a rapid run gives the message time before filling repeats', () => {
  const line = 'Turn the lights off! The monsters are awake and hiding in my closet.';
  const plan = planRender(songs.get('baldmountain'),line,'');
  const {words} = toTiming(plan);
  assert.deepEqual(words.filter(w=>w.word==='off').map(w=>w.breathMark),[false,false,true]);
  for (const label of ['and','in','my']) {
    const word = words.find(w=>w.word===label);
    assert.ok(word.endTime-word.startTime>.2,label);
  }
  assert.ok(words.filter(w=>w.word==='closet').length>1);
  const quick = planRender(songs.get('1812overture'),'The train is running late','');
  assert.ok(quick.score.notes.filter(n=>!n.hold).length<36);
});

test('a complete thought can end in an instrumental rest while the band stays on the beat', () => {
  const song = songs.get('textmeback');
  const plan = planRender(song, 'He not like the banana. Angry cat no banana.', '');
  const timing = toTiming(plan);
  const split = timing.words.findIndex(w=>w.breathMark);
  const pause = timing.words[split+1].startTime - timing.words[split].endTime;
  assert.ok(pause >= .3 && pause <= 1.1);
  assert.equal(timing.words[split+1].word,'Angry');
  assert.equal(timing.style,'natural');
  assert.ok(timing.chords.some(chord => chord.startTime <= timing.words[split].endTime &&
    chord.endTime >= timing.words[split].endTime));
  assert.ok(plan.score.notes.every(n=>n.durationSec>0));
});

test('instrumental lines change octave between phrases and stay in key', () => {
  const line = [[73, 1], [72, 1], [null, 1], [57, 1], [55, .5], [53, 1]];
  assert.deepEqual(vocalRegister(line,0),[[73,1],[72,1],[null,1],[69,1],[67,.5],[65,1]]);
  assert.equal(line.at(-1)[0],53);
  for (const [id, song] of songs) {
    if (!song.reference) continue;
    for (const [pitch] of song.melody.notes) {
      if (pitch == null) continue;
      const actual = pitch + song.melody.transpose;
      assert.ok(actual >= 55 && actual <= 79, id + ': ' + actual);
    }
  }
});

test('song notation parses notes, sharps/flats and rests', () => {
  assert.deepEqual(parseMelody('C4/1 C#4/0.5 Bb3/0.5 -/2'), [[60, 1], [61, 0.5], [58, 0.5], [null, 2]]);
  assert.deepEqual(parseMelody('C4/2 D4/2 | E4/4'), [[60, 2], [62, 2], [64, 4]]);
  assert.throws(() => parseMelody('H4/1'), /Bad note/);
  assert.deepEqual(parseChords('Am:4 G7:2'), [{ chord: 'Am', duration: '4' }, { chord: 'G7', duration: '2' }]);
});

test('registers share the same key, melody shape and downbeat', () => {
  for (const id of ['twinkle','symphonyforty','popgoestheweasel']) {
    const take = role => planRender(songs.get(id),'Can you hear me now?', '', 'natural',role).score;
    const a = take({id:'tenor',shift:-12,bank:'classic',layer:'tenor'}), b = take({id:'pop',shift:0,bank:'classic',layer:'pop'});
    assert.equal(a.downbeatSec,b.downbeatSec);
    assert.deepEqual(a.notes.map(n=>[n.startSec,n.midi+12]),b.notes.map(n=>[n.startSec,n.midi]));
    assert.ok(b.notes.every(n=>n.midi<=79));
  }
});

test('catalog register selection leaves imports and custom singers in the requested octave',()=>{
  const catalog=songs.get('rigoletto');
  const voice={shift:-10,register:60};
  const imported={...catalog,melody:{...catalog.melody,exact:true}};
  assert.equal(vocalShift(imported,voice,imported.melody.transpose),-12);
  assert.equal(vocalShift(catalog,{shift:-10},catalog.melody.transpose),-12);
  assert.equal(vocalShift(songs.get('textmeback'),voice,0),-10);
});

test('catalog octave follows the recorded register and stays fixed across messages',()=>{
  for (const [id,shift] of [['rigoletto',0],['taps',0],['funiculi',-12],['popgoestheweasel',12]]) {
    const song=songs.get(id);
    for (const words of ['Hi','Five gold rings and a good morning to all of my friends']) {
      const {score} = planRender(song,words,'');
      assert.equal(score.vocalShift,shift,id);
      assert.equal(score.transpose,song.melody.transpose+shift);
    }
  }
});

test('the songbook loads every score and honors the archived tempos', () => {
  for (const s of SONGS) assert.equal(songs.get(s.id).Song.title,s.title);
  const rows = readCatalog();
  assert.equal(rows.size,271);
  for (const row of rows.values()) {
    if (!row.score) continue;
    const song = songs.get(row.id) ?? songs.get(row.score);
    assert.equal(song.melody.tempo,row.tempo,row.id);
    assert.equal(song.reference.voice,row.voice,row.id);
    if (row.mood) assert.equal(song.Song.mood,row.mood,row.id);
  }
});

test('Left on Read holds the pickup and fits short, ordinary and crowded messages', () => {
  const song = songs.get('readreceipt');
  const take = planRender(song,'Hey you why did you leave me on read I thought I was your best friend');
  const {score} = take;
  const attacks = score.notes.filter(n=>!n.hold);
  const quick = attacks.filter((n,i)=>(attacks[i+1]?.startSec ?? score.durationSec)-n.startSec<.27);
  assert.equal(score.style,'natural');
  assert.equal(attacks[0].beats,1.5);
  assert.equal(attacks[1].beats,2);
  assert.equal(attacks[2].startSec,score.downbeatSec);
  assert.ok(quick.length>attacks.length/2);
  assert.ok(attacks.at(-1).durationSec>1);
  assert.equal(planRender(song,'Hi','','hardtune').score.style,'hardtune');
  for (const count of [1,2,3,4,5,9,15,22,28,35,37,46,60,75,90]) {
    const plan = planRender(song,'la '.repeat(count).trim());
    const timing = toTiming(plan);
    assert.ok(timing.words.length>=count);
    assert.ok(timing.duration>15 && timing.duration<18);
    assert.equal(plan.score.durationSec,score.durationSec);
    assert.ok(plan.score.notes.every(note=>note.durationSec>.09));
  }
});

test('Last Train Home starts with a triplet and resolves in the Tenor register',()=>{
  const song = songs.get('lasttrainhome');
  const {score,totalSec} = planRender(song,"I missed the last train home, so I'll stay here with you.");
  assert.equal(score.voice.id,'tenor');
  assert.equal(score.style,'natural');
  const attack = score.notes.filter(note=>!note.hold);
  const beat = 60/score.tempo;
  assert.ok(Math.abs(attack[3].startSec-attack[0].startSec-beat)<.001);
  assert.equal(attack[3].lyric,'last');
  assert.equal(attack[3].beats,1);
  assert.equal(score.notes.at(-1).midi,55);
  assert.ok(score.notes.at(-1).durationSec>.9);
  for (const count of [1,2,4,9,20,21,32,73,90]) {
    const take = planRender(song,'la '.repeat(count).trim());
    assert.equal(take.totalSec,totalSec);
    assert.ok(toTiming(take).words.length>=count);
    assert.ok(take.score.notes.every(note=>note.durationSec>.09));
  }
});

test('Echo Room uses a full solo take with breathing space between lines',()=>{
  const song = songs.get('echoroom');
  assert.equal(song.backing.acappella,true);
  const text = 'You said the room was empty but the moment I said hello I heard my voice come back from the other end of the hall';
  const take = planRender(song,text);
  const timing = toTiming(take);
  assert.equal(take.score.voice.id,'bright');
  assert.equal(take.score.style,'natural');
  assert.ok(timing.words[1].startTime-timing.words[0].startTime>1);
  const rest = timing.words.findIndex((w,i)=>timing.words[i+1]?.startTime-w.endTime>.65);
  assert.equal(timing.words[rest]?.word,'empty');
  const last = timing.words.at(-1);
  assert.equal(last.word,'hall');
  assert.ok(last.endTime-last.startTime>.8);
  assert.ok(timing.duration-last.endTime>1.5 && timing.duration-last.endTime<2);
  for (const count of [1,2,3,5,7,13,26,43,53,64,79,90]) {
    const plan = planRender(song,'la '.repeat(count).trim());
    assert.equal(plan.totalSec,take.totalSec);
    assert.ok(plan.score.notes.every(note=>note.durationSec>.1));
    assert.ok(toTiming(plan).words.length>=count);
  }
});

test('Curtain Call pairs the lower Opera with a faster verse and the Soprano with a short cut',()=>{
  const solo = songs.get('curtaincallshort'), full = songs.get('curtaincall');
  const message = 'I came here to sing. Bring me the microphone!';
  const high = planRender(solo,message), low = planRender(full,message);
  assert.equal(solo.variantOf,full._id);
  assert.equal(high.score.voice.id,'aria');
  assert.equal(high.score.voice.layer,'light');
  assert.equal(low.score.voice.layer,'opera');
  assert.ok(high.totalSec<12 && low.totalSec>15);
  assert.equal(high.score.notes[0].midi-low.score.notes[0].midi,11);
  for (const song of [solo,full]) {
    const long = planRender(song,'la '.repeat(89)+'done');
    assert.ok(long.totalSec<18);
    assert.equal(toTiming(long).words.at(-1).word,'done');
    assert.ok(long.score.notes.every(n=>n.durationSec>.085));
  }
});

test('alternate cuts and unaccompanied versions have their own arrangements', () => {
  for (const id of ['bingo','rigoletto','vivaldispring']) {
    const [normal,short,micro] = ['','short','micro'].map(suffix =>
      planRender(songs.get(id+suffix), 'I love you', '').totalSec);
    assert.ok(normal > short && short > micro, id);
  }
  for (const id of ['amazinggrace','beethoven5th']) {
    assert.equal(songs.get(id+'aca').backing.acappella,true);
    assert.ok(!songs.get(id).backing.acappella);
  }
});

test('every song renders a Ditty-length clip in the vocal range', () => {
  assert.ok(songs.size >= 37);
  for (const [id, song] of songs) {
    const plan = planRender(song, 'Pizza pasta I love you', '');
    const t = toTiming(plan);
    const [min,max] = {micro:[6,10],short:[10,14],extended:[23,25]}[song.melody.cut] || [13,18];
    assert.ok(t.duration > min && t.duration < max, `${id}: ${t.duration}s`);
    for (const n of plan.score.notes) {
      const shift = plan.score.vocalShift ?? 0;
      if (song.reference) assert.ok(shift%12===0,id);
      const centered = n.midi - shift;
      assert.ok(centered >= 55 && centered <= 79, `${id}: note ${n.midi}`);
    }
    assert.ok(t.chords.length > 0 && t.words.length > 0, id);
  }
});

test('chord passes stay locked to melody passes when the tune loops', () => {
  // Jingle Bells: 64 melody beats vs 44 chord beats.
  const song = songs.get('jinglebells');
  const plan = planRender(song, 'la '.repeat(60), '');
  // Force two passes for this synthetic long score. Normal messages
  // now subdivide notes to fit into a single short clip.
  plan.totalSec = plan.score.downbeatSec + 128 * plan.score.spb;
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

test('all 140 characters fit without silently dropping the last word', () => {
  for (const [id, song] of songs) {
    const timing = toTiming(planRender(song, 'a '.repeat(68) + 'done', ''));
    assert.equal(timing.words.at(-1).word, 'done', id);
    assert.ok(timing.duration < (song.melody.cut==='extended' ? 25 : 20), id + ' took ' + timing.duration);
    assert.equal(timing.words.length, 69);
  }
});

test('dense messages use long notes before subdividing a fast ornament', () => {
  const song = songs.get('toccatafugue');
  const short = planRender(song,'Turn the lights down.','');
  for (const count of [42,70,90]) {
    const {score,totalSec} = planRender(song,'ha '.repeat(count).trim(),'');
    const notes = score.notes.filter(n=>!n.hold);
    assert.equal(notes.length,count);
    assert.equal(score.tempo,short.score.tempo);
    assert.ok(totalSec < 20);
    if (count===42) assert.equal(totalSec,short.totalSec);
    if (count===70) assert.ok(totalSec>short.totalSec);
    for (const [i,n] of notes.entries()) {
      const span = (notes[i+1]?.startSec ?? score.durationSec) - n.startSec;
      assert.ok(span >= .09,'syllable '+i+' only had '+span+' seconds');
    }
  }
});

test('the singer keeps words together through rests, even on long words', () => {
  for (const [id,song] of songs) {
    for (const message of ['My cat just stole my pizza!', 'microelectronics', 'university', 'elaborate unnecessary fluorescent conditionally']) {
      const {score,words} = planRender(song,message,'');
      assert.equal(score.notes.filter(n=>!n.hold).length, words.flatMap(w=>w.syllables).length);
      let last;
      for (const n of score.notes) {
        if (n.wordIndex === last?.wordIndex) {
          const gap = n.startSec - last.startSec - last.durationSec;
          assert.ok(gap >= -1e-6 && gap < .23, id + ': ' + n.word + ' gap ' + gap);
        }
        last = n;
      }
    }
  }
});
