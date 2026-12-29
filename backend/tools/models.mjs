import { createHash } from 'node:crypto';
import { createReadStream, readFileSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import AdmZip from 'adm-zip';
import { lead, tenor } from '../src/synth/lead.js';

// iOS reads these same half-open ranges. Only model data, notices and
// ZIP directories are requested. The creators' audio previews stay out.
const manifest = id => JSON.parse(readFileSync(join(import.meta.dirname,'../singers/diffsinger',id+'.json'),'utf8'));
const sources = {
  nishiren:manifest('nishiren'), aceloid:manifest('aceloid'), vocoder:manifest('vocoder'),
};
const files = {
  nishiren:[
    ...lead.required,'character.txt','README.txt','dsconfig.yaml','dsdur/dsconfig.yaml',
    'dsvariance/dsconfig.yaml','dsvocoder/credit.txt','dsvocoder/vocoder.yaml',
  ],
  aceloid:[
    ...tenor.required.filter(file=>file!==tenor.models.vocoder),
    'character.txt','readme.txt','dsconfig.yaml','dsdur/dsconfig.yaml','dsvariance/dsconfig.yaml',
  ],
  vocoder:[
    'NOTICE.txt','NOTICE.zh-CN.txt','STATEMENTS.txt','vocoder.yaml',tenor.models.vocoder.split('/').at(-1),
  ],
};

export function selectedSize({blocks}) {
  return blocks.reduce((n,[start,end])=>n+end-start,0);
}

// A slow but active connection should keep working. Reset the timeout
// when data arrives, and resume an interrupted block at its next byte.
async function* remote(url,start,end,total) {
  let attempts = 0;
  while (start < end) {
    const whole = start===0 && end===total;
    const headers = {'Accept-Encoding':'identity'};
    if (!whole) headers.Range = 'bytes='+start+'-'+(end-1);
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),45000);
    try {
      const result = await fetch(url,{headers,signal:controller.signal});
      const expected = 'bytes '+start+'-'+(end-1)+'/'+total;
      if (!result.ok || (!whole && (result.status!==206 || result.headers.get('content-range')!==expected))) {
        await result.body?.cancel();
        throw new RangeError('Model download unavailable or changed (HTTP '+result.status+').');
      }
      for await (const chunk of result.body) {
        timer.refresh();
        start+=chunk.length;
        yield chunk;
      }
      if (start<end) throw Error('Incomplete download.');
    } catch (error) {
      if (++attempts>=3 || start>=end || error instanceof RangeError) throw error;
    } finally {
      clearTimeout(timer);
    }
  }
}

export async function verifiedZip({size,blocks,url},file,advance=()=>{}) {
  // Preserve original offsets for the archive index, with zero-filled gaps
  // in place of the unused members. Validate all blocks before decoding.
  const bytes = Buffer.alloc(size);
  for (const [start,end,hash] of blocks) {
    const stream = file ? createReadStream(file,{start,end:end-1}) : remote(url,start,end,size);
    let pos = start;
    for await (const chunk of stream) {
      if (pos+chunk.length>end) throw Error('Unexpected model download size.');
      bytes.set(chunk,pos);
      pos+=chunk.length;
      advance(chunk.length);
    }
    if (pos!==end || createHash('sha256').update(bytes.subarray(start,end)).digest('hex')!==hash) {
      throw Error('Downloaded model is incomplete or changed. Check the original release.');
    }
  }
  return new AdmZip(bytes);
}

// Write only fixed paths from the bank profile, never archive-supplied names.
async function extract(zip,folder,id) {
  const prefix = id==='nishiren' ? lead.folder+'/' : '';
  for (const name of files[id]) {
    const target = join(folder,name);
    const entry = zip.getEntry(prefix+name);
    if (!entry || entry.isDirectory) throw Error('Missing '+name+' in the voice release.');
    await mkdir(dirname(target),{recursive:true});
    await writeFile(target,entry.getData(),{flag:'wx'});
  }
}

export async function installModels(id,folder,archive,vocoder,resolveLink,progress) {
  const models = id==='aceloid' ? [id,'vocoder'] : [id];
  const total = models.reduce((n,key)=>n+selectedSize(sources[key]),0);
  let received = 0;
  const advance = amount => {
    received+=amount;
    progress(received,total);
  };
  advance(0);
  for (const part of models) {
    const file = part==='vocoder' ? vocoder : archive;
    const spec = {...sources[part]};
    if (part==='aceloid' && !file) spec.url = await resolveLink(spec.url);
    const dest = part==='vocoder' ? join(folder,'openvpi') : folder;
    await extract(await verifiedZip(spec,file,advance),dest,part);
  }
}
