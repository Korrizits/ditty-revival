import { execFileSync } from 'node:child_process';
import { cp, copyFile, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { packs } from './voices.mjs';
import { buildEngine } from './engine/build.mjs';

const here = import.meta.dirname;
const root = resolve(here, '..');
const stage = join(here, '.build/resources');
await rm(stage, {recursive:true, force:true});
await mkdir(stage, {recursive:true});

// Copy only shipping assets. Never put model weights, personal imports,
// app storage, the development server or a local configuration in an IPA.
for (const folder of ['web', 'backend/assets/english', 'backend/instruments/generaluser-gs']) {
  await cp(join(root,folder),join(stage,folder),{recursive:true, filter:path=>!path.split('/').at(-1).startsWith('.')});
}
await cp(join(root,'backend/assets/fonts'),join(stage,'web/fonts'),{recursive:true});
await cp(join(here,'Inference/vendor/Notices'),join(stage,'Notices'),{recursive:true});
await copyFile(join(root,'LICENSE'),join(stage,'Notices/Ditty-LICENSE.txt'));
await copyFile(join(root,'backend/src/text.js'),join(stage,'web/text.js'));
await mkdir(join(stage,'web/video'));
for (const source of ['scene','style','title','loops','characters','filters']) {
  await copyFile(join(root,'backend/src/video',source+'.js'),join(stage,'web/video',source+'.js'));
}
await copyFile(join(root,'song_catalog.csv'),join(stage,'song_catalog.csv'));
await copyFile(join(here,'phone.js'),join(stage,'phone.js'));
await writeFile(join(stage,'singers.json'),JSON.stringify(packs));
await buildEngine(join(stage,'engine.js'));
execFileSync(join(here,'engine/node_modules/.bin/esbuild'),[
  'ios/Video/canvas.js','--bundle','--format=iife','--platform=browser','--target=safari17',
  '--outfile='+join(stage,'web/export-canvas.js'),
],{cwd:root,stdio:'inherit'});

// iOS applies its own icon mask. Rasterize the bundled vector at native
// asset-catalog size without double rounding its corners.
const catalog = join(here,'.build/Assets.xcassets');
const icons = join(catalog,'AppIcon.appiconset');
const svg = (await readFile(join(root,'web/icon.svg'),'utf8'))
  .replace('viewBox=', 'width="1024" height="1024" viewBox=').replace(' rx="15"', '');
await mkdir(icons,{recursive:true});
const input = join(here,'.build/icon.svg');
await writeFile(input,svg);
execFileSync('/usr/bin/sips',['-s','format','png','-z','1024','1024',input,'--out',join(icons,'icon.png')]);
const info = {author:'xcode',version:1};
await writeFile(join(catalog,'Contents.json'),JSON.stringify({info}));
await writeFile(join(icons,'Contents.json'),JSON.stringify({
  images:[{idiom:'universal',platform:'ios',size:'1024x1024',filename:'icon.png'}], info,
}));
