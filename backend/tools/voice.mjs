// Install directly from each creator. Verify the entire release before
// extracting the files used by the local synthesizer.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync } from 'node:fs';
import { mkdir, mkdtemp, rename, rm, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { execFileSync } from 'node:child_process';
import { LEAD_FOLDER, LEAD_TERMS, leadInstalled, tenor } from '../src/synth/lead.js';
import { singersDir } from '../src/synth/paths.js';

const tar = process.platform === 'linux' ? 'bsdtar' : 'tar';
const voices = {
  nishiren: {
    id:'nishiren', name:'Nishiren DS v2.1 by Gardanana', mb:624, folder:LEAD_FOLDER,
    ref:'https://github.com/Gardanana/Nishiren-AI-Diffsinger/releases/download/v2.1/Nishiren.Diffsinger.v2.1.zip',
    hash:'138baf89820fc9084fc8b2313cb80b3f6ab0974009e2b3638646d7036f73a5c7',
    engine:'diffsinger', terms:LEAD_TERMS, ready:leadInstalled,
    files:['character.txt','README.txt','dsconfig.yaml','dsdur/*','dsvariance/*','dsmain/*','dsvocoder/*']
      .map(file=>LEAD_FOLDER+'/'+file),
  },
  aceloid: {
    id:tenor.id, name:'Aceloid 01 by ArtSpace 02 /Aden 03 + OpenVPI', mb:182, folder:tenor.folder,
    engine:'diffsinger', terms:'backend/singers/diffsinger/README.md', ready:tenor.installed,
  },
  canary: {
    id:'canary', name:'Canary Arpasing by JAE VOCAL PROJECT', mb:97, folder:'Canary Arpasing 1.0',
    ref:'https://www.dropbox.com/s/7w9po25ns55smok/Canary%20Arpasing%201.0.zip?dl=1',
    hash:'3c8747f32c235b35c5700eca2f9784a68e831d382bc04bb2b8c58465bac4d1b4',
    files:['*.wav','*/oto.ini','*/character.txt','*/readme.txt'], marker:'oto.ini',
  },
  ser0: {
    id:'ser0', name:'Ser0 by Purpled and JAE VOCAL PROJECT', mb:194, folder:'Ser0',
    ref:'https://www.dropbox.com/s/f8vi0zso694v1p0/Ser01.zip?dl=1',
    hash:'c12f140dfc6805773ad59ada919c38916a309d4b3dcd3241e78e3e69a0114930',
    files:['Ser0/*/*.wav','Ser0/*/oto.ini','Ser0/character.txt','Ser0/prefix.map','Ser0/readme.txt'],
  },
  jlyn: {
    id:'jlyn', name:'J-LYN by vlbonnie', mb:175, folder:'J-LYN',
    ref:'https://www.mediafire.com/file/f6hbmdrsdurl47s/J-LYN%25283%2529.zip/file', download:mediaFireDownload,
    hash:'a0f9e7ad4818f391e8f1cdacec91e77a691f7efdfad22e0dcb78476a5b6c28cb',
    files:['J-LYN/*/*.wav','J-LYN/*/oto.ini','J-LYN/character.txt','J-LYN/readme.txt','J-LYN/prefix.map'],
  },
};

async function mediaFireLink(source) {
  const res = await fetch(source,{signal:AbortSignal.timeout(30000)});
  if (!res.headers.get('content-type')?.includes('text/html')) {
    await res.body?.cancel();
    return source;
  }
  const page = await res.text();
  const link = page.match(/aria-label="Download file" href="(https:\/\/download\d+\.mediafire\.com\/[^"]+)"/);
  if (!link) throw Error('The creator’s download is unavailable. See the voice guide for offline setup.');
  return link[1];
}

async function mediaFireDownload(source) {
  return fetch(await mediaFireLink(source));
}

// The final download byte still has to pass validation and extraction.
// Desktop waits for successful process exit before enabling the singer.
function progressFor(id) {
  if (process.env.DITTY_INSTALL_PROGRESS!=='1') return ()=>{};
  let next = 0;
  return (bytes,size)=>{
    const now = Date.now();
    if (now < next && bytes < size) return;
    next = now + 150;
    console.log('DITTY_PROGRESS',id,bytes,size);
  };
}

async function extractBank(voice,archive,temp,progress) {
  const response = archive ? null : await (voice.download || fetch)(voice.ref);
  if (response && !response.ok) throw Error('Voice download failed: HTTP '+response.status);
  const size = archive ? (await stat(archive)).size : Number(response.headers.get('content-length'));
  const estimate = size || voice.mb * 1_000_000;
  progress(0,estimate);
  const hash = createHash('sha256');
  let total = 0;
  await pipeline(archive ? createReadStream(archive) : response.body, async function* (bytes) {
    for await (const chunk of bytes) {
      total += chunk.length;
      if (total > voice.mb * 1_100_000) throw Error('Voice download exceeds the expected size.');
      hash.update(chunk);
      if (total < estimate) progress(total,estimate);
      yield chunk;
    }
  }, createWriteStream(join(temp,'recordings')));
  if (hash.digest('hex') !== voice.hash) throw Error('Voice download changed. Verify the source before updating it.');
  progress(total,total);
  if (voice.engine==='diffsinger' && process.platform==='linux') {
    execFileSync('unzip',['-q','recordings',...voice.files],{cwd:temp,windowsHide:true});
  } else {
    execFileSync(tar,['xf','recordings',...voice.files],{cwd:temp,windowsHide:true});
  }
}

async function install(voice, archive) {
  const dest = join(singersDir,voice.engine || 'utau','voices',voice.id);
  const check = join(voice.folder,voice.marker || 'prefix.map');
  const ready = folder => voice.ready ? voice.ready(join(folder,voice.folder)) : existsSync(join(folder,check));
  if (ready(dest)) {
    console.log(voice.name+' already installed.');
    return;
  }
  console.log('Installing '+voice.name+' ('+voice.mb+' MB). See '+(voice.terms || 'backend/singers/utau/README.md')+' for terms.');
  await mkdir(dest,{recursive:true});
  const temp = await mkdtemp(join(dest,'.setup-'));
  const progress = progressFor(voice.id);
  try {
    if (voice.id==='aceloid') {
      const { installAceloid } = await import('./aceloid.mjs');
      await installAceloid(join(temp,voice.folder),archive,vocoder,mediaFireLink,progress);
    } else await extractBank(voice,archive,temp,progress);
    if (!ready(temp)) throw Error('The extracted singer is incomplete.');
    const final = join(dest,voice.folder);
    // A partial install must not block a retry. Preserve any existing
    // files until the replacement has passed all checks.
    let backup;
    if (existsSync(final)) {
      backup = join(dest,'.incomplete-'+Date.now());
      await rename(final,backup);
      console.warn('Kept the incomplete installation at '+backup);
    }
    try {
      await rename(join(temp,voice.folder),final);
    } catch (err) {
      if (backup && !existsSync(final)) await rename(backup,final);
      throw err;
    }
    console.log('Voice ready.');
  } finally {
    await rm(temp,{recursive:true,force:true});
  }
}

const args = process.argv.slice(2);
const dependency = args.indexOf('--vocoder');
const vocoder = dependency===-1 ? undefined : args.splice(dependency,2)[1];
const file = args.indexOf('--file');
const archive = file === -1 ? undefined : args.splice(file,2)[1];
if (args[0] === '--ensure') {
  if (process.env.SINGER_CMD || process.env.UTAU_VOICE || (leadInstalled() && tenor.installed())) process.exit(0);
  args[0]='--standard';
}
const id = (args[0] || '--nishiren').replace(/^--/,'');
const many = id==='all' || id==='standard';
if (file >= 0 && (!archive || many) || dependency >= 0 && (!vocoder || id!=='aceloid') ||
    args.length > 1 || !(many || Object.hasOwn(voices,id))) {
  throw Error('Select --standard, --all or one of --nishiren, --aceloid, --canary, --ser0 or --jlyn with an optional --file path. Aceloid also accepts --vocoder.');
}
// A temporarily broken host should not prevent unrelated singers from
// installing. Keep the process status actionable for unattended setup.
const selected = id === 'all' ? Object.keys(voices) : id==='standard' ? ['nishiren','aceloid'] : [id];
for (const key of selected) {
  try { await install(voices[key],archive); }
  catch (error) {
    console.error(voices[key].name+' could not be installed. '+error.message);
    console.error('Retry with node backend/tools/voice.mjs --'+key+' or use --file with the original archive.');
    process.exitCode = 1;
  }
}
