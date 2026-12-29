import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import AdmZip from 'adm-zip';
import { tenor } from '../src/synth/lead.js';

// Pinned source releases. Only request the model, notices and ZIP index.
// The creator's audio preview, images and unused pitch predictor stay out
// of both the download and the installation.
export const acePage = 'https://www.mediafire.com/file/fpolh2b4tooeq9t/Aceloid_01_Act_4_Diffsinger_1.3.zip/file';
const vocoderUrl = 'https://github.com/openvpi/vocoders/releases/download/pc-nsf-hifigan-44.1k-hop512-128bin-2025.02/pc_nsf_hifigan_44.1k_hop512_128bin_2025.02.oudep';
const voiceSize = 175829142;
const blocks = [
  [23171,58467972,'afe3527e3d99ffb5f701f901dc07cdfe775068a57bfcd9617fd06cd188616ffa'],
  [59744441,96291092,'75d84f526c314ef5df5eeedf17e1929be9c3fa44fbb7e48a3fc142fa5efc707a'],
  [141607182,voiceSize,'a3c2cf07b01b61bc8047431078af0128a987a2c3dffb4fe3ab8097b43485b273'],
];
const dependency = [0,52760610,'ba7d43142d41f6900c8264b5662ca7125a50feb8760bb8b9615c61a8f5e6902e'];

async function remote(url,start,end,total) {
  const whole = start===0 && end===total;
  const headers = whole ? {} : {Range:'bytes='+start+'-'+(end-1),'Accept-Encoding':'identity'};
  const result = await fetch(url,{headers,signal:AbortSignal.timeout(180000)});
  const expected = 'bytes '+start+'-'+(end-1)+'/'+total;
  if (!result.ok || (!whole && (result.status!==206 || result.headers.get('content-range')!==expected))) {
    await result.body?.cancel();
    throw Error('Model download unavailable or changed (HTTP '+result.status+').');
  }
  return result.body;
}

async function verifiedZip(size,parts,file,url,advance) {
  const bytes = Buffer.alloc(size);
  for (const [start,end,hash] of parts) {
    const stream = file ? createReadStream(file,{start,end:end-1}) : await remote(url,start,end,size);
    let pos=start;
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

// File names are a fixed allowlist from the bank profile. Never trust paths
// from a remote archive. Keep the vocoder's release notices next to it.
async function extract(zip,folder,names) {
  for (const name of names) {
    const target = join(folder,name);
    const entry = zip.getEntry(name);
    if (!entry || entry.isDirectory) throw Error('Missing '+name+' in the voice release.');
    await mkdir(dirname(target),{recursive:true});
    await writeFile(target,entry.getData(),{flag:'wx'});
  }
}

export async function installAceloid(folder,archive,vocoder,resolveLink,progress=()=>{}) {
  // The skipped portions of the remote ZIP never cross the network.
  const total = blocks.reduce((n,[start,end])=>n+end-start, dependency[1]);
  let received = 0;
  const advance = amount => progress(received+=amount,total);
  advance(0);
  const url = archive ? null : await resolveLink(acePage);
  await extract(await verifiedZip(voiceSize,blocks,archive,url,advance),folder,[
    ...tenor.required.filter(file=>file!==tenor.models.vocoder),
    'character.txt','readme.txt','dsconfig.yaml','dsdur/dsconfig.yaml','dsvariance/dsconfig.yaml',
  ]);
  await extract(await verifiedZip(dependency[1],[dependency],vocoder,vocoderUrl,advance),join(folder,'openvpi'),[
    'NOTICE.txt','NOTICE.zh-CN.txt','STATEMENTS.txt','vocoder.yaml',tenor.models.vocoder.split('/').at(-1),
  ]);
}
