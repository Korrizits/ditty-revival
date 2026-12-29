import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { FONT_FILES } from '../../src/video/style.js';
import { FONTS_DIR } from '../../src/video/render.js';
import { SAMPLE_RATE } from '../../src/render.js';

const folder = import.meta.dirname;
const root = join(folder, '../../..');
const web = join(root, 'web');
const read = file => readFileSync(file, 'utf8');
const base64 = file => readFileSync(file).toString('base64');
const escape = s => s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');

// The lyric renderer is a small acyclic tree of browser ES modules.
// A page opened from Finder cannot fetch its sibling modules over file:.
// Embed their original source with relative imports resolved at build time.
function inlineImports(file) {
  return read(file).replace(/^(import .* from )'([.][^']+)'/gm, (_, prefix, path) => {
    const code = inlineImports(resolve(dirname(file),path));
    return prefix + "'data:text/javascript;base64," + Buffer.from(code).toString('base64') + "'";
  });
}

export function playerPage(records, port=8080) {
  if (!Number.isInteger(port) || port<1 || port>65535) throw Error('Choose a port between 1 and 65535.');
  if (!records.length) throw Error('The listening player needs at least one singer.');
  const fonts = Object.entries(FONT_FILES).map(([family,file]) =>
    '@font-face{font-family:'+family+';src:url(data:font/ttf;base64,'+base64(join(FONTS_DIR,file))+') format("truetype")}');
  const notices = [
    join(root,'LICENSE'),
    join(root,'backend/instruments/generaluser-gs/LICENSE.txt'),
    ...readdirSync(FONTS_DIR).filter(name=>name.endsWith('.txt')).map(name=>join(FONTS_DIR,name)),
  ];
  const logo = read(join(web,'icons.svg')).split('<symbol id="ditty"')[1].split('</symbol>')[0];
  const parts = {
    SONG:escape(records[0].plan.title),
    LENGTH:records[0].len.toFixed(1),
    GUESTS:records.some(record=>['jlyn','canary','ser0'].includes(record.id))
      ? '<p><a href="https://github.com/Korrizits/ditty-revival/blob/main/backend/singers/utau/README.md" target="_blank" rel="noopener">Guest singers</a> include J-LYN by vlbonnie, Canary Arpasing by JAE VOCAL PROJECT and Mina Moonrise, and Ser0 by Purpled and JAE VOCAL PROJECT.</p>'
      : '',
    ICON:base64(join(web,'icon.svg')),
    LOGO:'<svg role="img" aria-label="Ditty"'+logo+'</svg>',
    STUDIO:'http://localhost:'+port+'/',
    FONTS:fonts.join('\n'),
    CSS:read(join(folder,'player.css')).replace('%PATTERN%',base64(join(web,'pattern.svg'))),
    NOTICES:notices.map(file=>escape(read(file))).join('\n\n'),
    AUDIO:JSON.stringify({records,rate:SAMPLE_RATE}).replaceAll('<','\\u003c'),
    PLAYER:inlineImports(join(folder,'player.js')),
  };
  return read(join(folder,'player.html')).replace(/%([A-Z]+)%/g, (_, key) => parts[key]);
}
