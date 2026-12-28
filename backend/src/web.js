import { readFile } from 'node:fs/promises';
import { extname, join } from 'node:path';
import { subjects } from './video/loops.js';
import { FONT_FILES } from './video/style.js';
import { FONTS_DIR } from './video/render.js';

const root = join(import.meta.dirname, '../../web');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'application/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.gif': 'image/gif', '.jpg': 'image/jpeg', '.mp4':'video/mp4', '.webmanifest':'application/manifest+json' };
const files = new Map([['/', join(root, 'index.html')]]);
for (const path of ['/about','/products/ditty']) files.set(path, join(root,'about.html'));
for (const name of ['fonts.css','about.css','about.js','palms.jpg']) files.set('/'+name,join(root,name));
types['.webp'] = 'image/webp';
types['.png'] = 'image/png';
for (const size of [192,512]) files.set('/app-'+size+'.png',join(root,'app-'+size+'.png'));
for (let index=1;index<=4;index++) files.set('/covers/'+index+'.webp',join(root,'covers',index+'.webp'));
files.set('/text.js', join(import.meta.dirname,'text.js'));
for (const name of ['index.html','app.js','example.js','ui.js','classic.js','looks.js','song-list.js','media.js','frame.js','library.js','importer.js','style.css','classic.css','icons.svg','pattern.svg','icon.svg','cat.jpg','featured.mp4','ditty.webmanifest']) {
  files.set('/'+name, join(root, name));
}
for (const name of Object.keys(subjects)) files.set('/gifs/'+name+'.gif', join(root, 'gifs', name+'.gif'));
for (const name of ['scene.js','style.js','title.js','loops.js','characters.js','filters.js']) files.set('/video/'+name, join(import.meta.dirname, 'video', name));
for (const name of Object.values(FONT_FILES)) files.set('/fonts/'+name, join(FONTS_DIR, name));
for (const face of ['Regular','Bold','Black']) {
  const name = 'Roboto-'+face+'.ttf';
  files.set('/fonts/'+name,join(FONTS_DIR,name));
}

export async function serveWeb(path, req, res) {
  const file = files.get(path);
  if (!file || !['GET', 'HEAD'].includes(req.method)) return false;
  const data = await readFile(file);
  res.setHeader('Content-Type', types[extname(file)]);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Content-Security-Policy', "default-src 'self'; media-src 'self' blob:; img-src 'self' blob:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'");
  res.setHeader('Cache-Control', 'no-cache');
  let body = data;
  if (extname(file) === '.mp4') {
    res.setHeader('Accept-Ranges', 'bytes');
    const range = req.headers.range?.match(/^bytes=(\d+)-(\d*)$/);
    if (range) {
      const start = Number(range[1]), end = Math.min(data.length-1, Number(range[2] || data.length-1));
      if (start > end) {
        res.writeHead(416, { 'Content-Range': 'bytes */'+data.length }).end();
        return true;
      }
      body = data.subarray(start, end+1);
      res.writeHead(206, { 'Content-Range': 'bytes '+start+'-'+end+'/'+data.length, 'Content-Length': body.length });
    }
  }
  if (!res.headersSent) res.setHeader('Content-Length', body.length);
  res.end(req.method === 'HEAD' ? undefined : body);
  return true;
}
