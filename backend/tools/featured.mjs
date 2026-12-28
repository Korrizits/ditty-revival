import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { example } from '../../web/example.js';
import { loadSongs } from '../src/songs.js';
import { planRender } from '../src/timing.js';
import { roleFor } from '../src/voices.js';
import { renderWav } from '../src/render.js';
import { renderVideo } from '../src/video/render.js';

// Home and the editor must agree on the lead, including when a developer
// normally uses an external singer or a separate UTAU directory.
delete process.env.SINGER_CMD;
delete process.env.UTAU_VOICE;
delete process.env.WATERMARK;
const web = join(import.meta.dirname, '../../web');
const song = loadSongs(join(import.meta.dirname, '../songs')).get(example.songId);
const voice = roleFor(song, example.voice);
if (voice?.bank !== 'nishiren' || song.Song.title !== example.title) {
  throw Error('Install the Home example singer with npm run setup:lead and check the selected song.');
}
const plan = planRender(song, example.text, '', 'auto', voice);
const background = { data:await readFile(join(web, 'cat.jpg')), ext:'jpg' };
const video = await renderVideo(plan, await renderWav(plan), { background });
await writeFile(join(web, 'featured.mp4'), video);
console.log('Built web/featured.mp4 with %s and %s (%ds)', example.title, voice.name, plan.totalSec.toFixed(2));
