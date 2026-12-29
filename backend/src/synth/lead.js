import { statSync } from 'node:fs';
import { join } from 'node:path';
import { singersDir } from './paths.js';

const root = join(singersDir,'diffsinger','voices');

// Each bank has its own dictionaries, mode vectors and predictor inputs.
// Read the released files directly, without converting or training voices.
function bank(spec) {
  const folder = join(root,spec.id,spec.folder);
  const required = [
    ...Object.values(spec.models),
    ...['dsdur','dsvariance','dsmain'].flatMap(stage=>[
      spec.phones(stage),
      ...(spec.languages ? [spec.languages(stage)] : []),
      ...spec.layers.map(layer=>spec.embedding(stage,layer)),
    ]),
  ];
  function installed(path = folder) {
    return required.every(file=>{
      const entry = statSync(join(path,file),{throwIfNoEntry:false});
      return entry?.isFile() && entry.size>0;
    });
  }
  return {...spec,path:folder,installed,required};
}

export const LEAD_FOLDER = 'Nishiren Diffsinger v2.1';
export const LEAD_CREDIT = 'voice: Nishiren DS v2.1 (Nishiren Gard) by Gardanana';
export const LEAD_TERMS = 'https://github.com/Gardanana/Nishiren-AI-Diffsinger/blob/main/terms-of-service.md';
export const LEAD_MISSING = 'Nishiren DS v2.1 is missing. Run npm run setup:lead and restart Ditty.';
export const lead = bank({
  id:'nishiren', folder:LEAD_FOLDER, credit:LEAD_CREDIT, terms:LEAD_TERMS, missing:LEAD_MISSING,
  layers:['Standard','Emotional','Power','Sweet','Soft','2P'],
  models:{
    timing:'dsdur/linguistic.onnx', duration:'dsdur/dur.onnx',
    lyrics:'dsvariance/linguistic.onnx', variance:'dsvariance/variance.onnx',
    acoustic:'dsmain/acoustic.onnx', vocoder:'dsvocoder/gda_pc-hifigan.onnx',
  },
  phones:stage=>stage+'/phonemes.json',
  languages:stage=>stage+'/languages.json',
  embedding:(stage,layer)=>stage+'/embeds/'+layer+'.emb',
  spanish:'es', relativeDuration:true, predictBreath:true, steps:10,
});
export const leadInstalled = lead.installed;

const acePrefix = {dsdur:'dsdur/ace_tm_xlang',dsvariance:'dsvariance/ace_vr_xlang',dsmain:'ace_ac_xlang'};
export const tenor = bank({
  id:'aceloid', folder:'Aceloid 01 Act 4 DS 1.3',
  credit:'voice: Aceloid 01 by ArtSpace 02 /Aden 03',
  terms:'https://utaudb.cc/vb.php?id=181 · See readme.txt · PC-NSF-HiFiGAN by OpenVPI (CC BY-NC-SA 4.0) https://github.com/openvpi/vocoders/releases/tag/pc-nsf-hifigan-44.1k-hop512-128bin-2025.02',
  missing:'Aceloid 01 is missing. Run npm run setup:tenor and restart Ditty.',
  layers:['normal','soft','firm','clear','rhytmic','breathy'],
  models:{
    timing:'dsdur/ace_tm_xlang.linguistic.onnx', duration:'dsdur/ace_tm_xlang.dur.onnx',
    lyrics:'dsvariance/ace_vr_xlang.linguistic.onnx', variance:'dsvariance/ace_vr_xlang.variance.onnx',
    acoustic:'ace_ac_xlang.onnx', vocoder:'openvpi/pc_nsf_hifigan_44.1k_hop512_128bin_2025.02.onnx',
  },
  phones:stage=>acePrefix[stage]+'.phonemes.json',
  embedding:(stage,layer)=>(stage==='dsmain' ? '' : stage+'/')+'ace_xlang.'+layer+'.emb',
  // The release's dsdict-es uses the shared Italian/Spanish phonemes.
  spanish:'it', relativeDuration:false, predictBreath:false, steps:12,
});

export function neuralBank(voice) {
  if (!voice?.bank || voice.bank===lead.id) return lead;
  if (voice.bank===tenor.id) return tenor;
  return undefined;
}
