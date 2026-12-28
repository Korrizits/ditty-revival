// Optional export for tools that consume one Ditty JSON document per song.
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { loadSongs } from '../src/songs.js';

const dir = resolve(import.meta.dirname, '../../dist/songs');
const songs = loadSongs(resolve(import.meta.dirname, '../songs'));
mkdirSync(dir, { recursive:true });
for (const [id,song] of songs) writeFileSync(join(dir,id+'.json'), JSON.stringify(song,null,2)+'\n');
console.log('Wrote '+songs.size+' songs to '+dir);
