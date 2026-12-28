import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CANARY_BANK, SER0_BANK, JLYN_BANK } from './synth/utau.js';
import { lead, tenor } from './synth/lead.js';
import { singerCredit } from './synth/index.js';

// The archived song list includes a vocal role for each song. These are
// editor presets for the corresponding roles. Guests are opt-in only.
const cast = {
  fpop1:'pop', fpop2:'power', fpop3:'falsetto', frnb1:'soul', maika:'spanish',
  mpop1:'tenor', mpop2:'indie', mrnb1:'baritone', mcntry1:'country',
  mopera1:'opera', mdracul1:'spooky', darkforce1:'metal', mrap1:'rap', mrap2:'lowrap',
};
const overrides = {
  latenightglow:'soul', oldmacdonald:'country', hallofmountainking:'spooky',
};

const roles = [
  { id:'pop', name:'Pop', hint:'Bright, crisp high notes', bank:'nishiren', layer:'Standard', shift:0 },
  { id:'soul', name:'R&B', hint:'Warm vowels and smooth slides', bank:'nishiren', layer:'Emotional', shift:-2, style:'natural', expression:'soul' },
  { id:'power', name:'Power', hint:'A strong, ringing belt', bank:'nishiren', layer:'Power', shift:1, tension:.5 },
  { id:'falsetto', name:'Falsetto', hint:'A lighter upper register', bank:'nishiren', layer:'Sweet', shift:3, air:1 },
  { id:'whisper', name:'Whisper', hint:'A soft, airy delivery', bank:'nishiren', layer:'Soft', shift:-3, air:4, tension:-.7 },
  { id:'aria', name:'Soprano', hint:'Clear high notes with a full vibrato', bank:'nishiren', layer:'Standard', shift:3, style:'natural', expression:'opera', tension:.7 },
  { id:'tenor', name:'Tenor', hint:'Clear, forward male vocals', bank:'aceloid', layer:'normal', shift:-12 },
  { id:'tenores', name:'Tenor ES', hint:'Spanish stress in a lower pop register', bank:'aceloid', layer:'normal', language:'es', shift:-12 },
  { id:'baritone', name:'Baritone', hint:'Lower and rounder', bank:'aceloid', layer:'firm', shift:-15, color:-1, style:'natural', expression:'soul' },
  { id:'country', name:'Country', hint:'A bright twang and quick bends', bank:'aceloid', layer:'clear', shift:-11, color:1, style:'natural', expression:'twang' },
  { id:'opera', name:'Opera', hint:'Long notes and wide vibrato', bank:'aceloid', layer:'firm', shift:-11, tension:.9, style:'natural', expression:'opera' },
  { id:'rap', name:'Rap', hint:'Clipped, percussive syllables', bank:'aceloid', layer:'rhytmic', shift:-12, velocity:1.1, style:'rap' },
  { id:'spooky', name:'Spooky', hint:'A hushed, dark voice', bank:'aceloid', layer:'breathy', hardTuneLayer:'firm', shift:-17, color:-2.4, style:'natural', expression:'haunt' },
  { id:'indie', name:'Indie', hint:'A mellow low voice with crisp consonants', bank:'aceloid', layer:'soft', shift:-12, style:'natural' },
  { id:'spanish', name:'Español', hint:'Spanish pronunciation and stress', bank:'nishiren', layer:'Standard', language:'es', shift:-2 },
  { id:'bright', name:'Bright', hint:'An animated, more nasal sound', bank:'nishiren', layer:'2P', shift:0 },
  { id:'bass', name:'Bass', hint:'Dark vowels and a rounded low register', bank:'aceloid', layer:'normal', shift:-18, color:-2.2, tension:-.8 },
  { id:'lowrap', name:'Low Rap', hint:'Deep, tight, accented beats', bank:'aceloid', layer:'rhytmic', shift:-16, color:-2, tension:1.2, style:'rap' },
  { id:'metal', name:'Metallic', hint:'A low voice with a metallic echo', bank:'aceloid', layer:'firm', shift:-17, color:-1.7, style:'hardtune', expression:'metal' },
  { id:'jlyn', name:'J-LYN', hint:'Country bends with a recorded twang', bank:'jlyn', shift:-11, formant:1, lead:.6, style:'natural', expression:'twang' },
  { id:'canary', name:'Canary', hint:'Soft consonants, warm lower register', bank:'canary', shift:-12, formant:.97, lead:.57 },
  { id:'ser0', name:'Ser0', hint:'Spanish recordings and stress', bank:'ser0', language:'es', shift:-2, formant:1, lead:.6 },
];

export function installedVoices() {
  if (process.env.UTAU_VOICE || process.env.SINGER_CMD) return [];
  const installed = {
    nishiren:lead.installed(),
    aceloid:tenor.installed(),
    canary: existsSync(join(CANARY_BANK,'oto.ini')),
    jlyn: existsSync(join(JLYN_BANK,'A#3','oto.ini')) && existsSync(join(JLYN_BANK,'F3','oto.ini')),
    ser0: existsSync(join(SER0_BANK,'C4 S','oto.ini')),
  };
  return roles.filter(role=>installed[role.bank]);
}
export function voiceList() {
  return installedVoices().map(({id,name,hint,bank,language})=>({
    id,name,hint,language:language ?? 'en',credit:singerCredit({bank}),bank,
  }));
}
function defaultRole(song) {
  const [,language,catalogRole] = song.reference?.voice?.split('_') ?? [];
  // Two archive listings specify an English performance in their credits
  // despite sharing the same voice identifier as the Spanish pop tunes.
  const spanishPop = language==='es' && catalogRole==='mpop1' &&
    !['elperdon','ginza'].includes(song.reference.id);
  return spanishPop ? 'tenores' : cast[catalogRole] ?? overrides[song._id] ?? 'pop';
}

export function roleFor(song, id = 'auto', voices = installedVoices()) {
  const match = !id || id==='auto' ? defaultRole(song) : id;
  return voices.find(voice=>voice.id===match);
}

export function missingSinger(song) {
  const role = roles.find(v=>v.id===defaultRole(song));
  return role?.bank===tenor.id ? tenor.missing : lead.missing;
}
