import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { loadImage } from '@napi-rs/canvas';
import { loadSongs } from '../src/songs.js';
import { art } from '../../web/song-list.js';

test('each song has its own square cover and alternate cuts reuse it',async () => {
  const covers = new Set(), files = new Set();
  for (const song of loadSongs(join(import.meta.dirname,'..','songs')).values()) {
    const cover = art({id:song._id});
    const path = cover.match(/url\(\/(covers\/\d+\.webp)\)/)?.[1];
    assert.ok(path,song._id);
    files.add(path);
    if (song.variantOf) {
      assert.equal(cover,art({id:song.variantOf}));
    } else {
      assert.ok(!covers.has(cover),song._id);
      covers.add(cover);
    }
  }
  for (const file of files) {
    const img = await loadImage(join(import.meta.dirname,'../../web',file));
    assert.equal(img.width,img.height);
    assert.ok(img.width>=768);
  }
});
