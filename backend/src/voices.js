import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { CANARY_BANK, SER0_BANK, JLYN_BANK } from './synth/utau.js';
import { isLowerVoice, referencePitch } from './synth/classic.js';
import { singerCredit } from './synth/index.js';

// The archived song list includes a vocal role for each song. These are
// editor presets for the corresponding roles. Guests are opt-in only.
const cast = {
  fpop1:'pop', fpop2:'power', fpop3:'falsetto', frnb1:'soul', maika:'spanish',
  mpop1:'tenor', mpop2:'indie', mrnb1:'baritone', mcntry1:'country',
  mopera1:'opera', mdracul1:'spooky', darkforce1:'metal', mrap1:'rap', mrap2:'lowrap',
};
const overrides = {
  lasttrainhome:'tenor', echoroom:'bright', curtaincall:'opera', curtaincallshort:'aria',
  latenightglow:'soul', oldmacdonald:'country', hallofmountainking:'spooky',
};

// Each entry chooses a timbre and a pitch gesture. Keep the IDs stable so
// a saved project can still select the corresponding singer after an update.
const classic = (layer,role) => ({
  bank:'classic', layer, expression:'tenor',
  // Leave deliberately deep voices and the spoken rap contour alone.
  register:role.shift<-12 || role.style==='rap' ? undefined : referencePitch(layer),
  ...role,
});
const roles = [
  classic('pop', { id:'pop', name:'Pop', hint:'Bright vowels and a rising attack', shift:0, expression:'classic' }),
  classic('soul', { id:'soul', name:'R&B', hint:'Warm glides with a beat of echo', shift:1, style:'natural', expression:'soul', room:.05, echo:1, send:.25 }),
  classic('force', { id:'power', name:'Power', hint:'A strong, ringing belt', shift:0, style:'natural', expression:'light', room:.14 }),
  classic('light', { id:'falsetto', name:'Falsetto', hint:'A light voice with quick syllables', shift:-2, expression:'light', room:.048 }),
  classic('light', { id:'whisper', name:'Whisper', hint:'A soft, airy delivery', shift:-3, expression:'light', air:4, tension:-1.2 }),
  classic('light', { id:'aria', name:'Soprano', hint:'Clear high notes with a full vibrato', shift:5, register:72.25, style:'natural', expression:'soprano', tension:.12, room:.149 }),
  classic('tenor', { id:'tenor', name:'Tenor', hint:'A close, clear lead with a soft echo', shift:-10, echo:1, send:.164, room:.072 }),
  classic('tenor', { id:'tenores', name:'Tenor ES', hint:'Spanish stress in a lower pop register', language:'es', shift:-10, echo:1, send:.164, room:.072 }),
  classic('belt', { id:'baritone', name:'R&B Belt', hint:'A strong male lead with long slides', shift:-4, style:'natural', expression:'soul', room:.15 }),
  classic('brass', { id:'country', name:'Country', hint:'A bright twang and quick bends', shift:-9, color:1.2, style:'natural', expression:'twang' }),
  classic('opera', { id:'opera', name:'Opera', hint:'Long notes and wide vibrato', shift:-7, style:'natural', expression:'opera', room:.125 }),
  classic('brass', { id:'rap', name:'Rap', hint:'Clipped, percussive syllables', shift:-12, style:'rap', tension:.7, room:.025 }),
  classic('tenor', { id:'spooky', name:'Spooky', hint:'A hushed, dark voice', shift:-17, color:-2, air:1.5, style:'natural', expression:'haunt', echo:.75, room:.2 }),
  classic('indie', { id:'indie', name:'Indie', hint:'A mellow voice with a fading echo', shift:-3, style:'natural', expression:'indie', room:.075, echo:1, send:.30 }),
  classic('light', { id:'spanish', name:'Español', hint:'Spanish pronunciation and stress', language:'es', shift:-2, expression:'light' }),
  classic('alto', { id:'bright', name:'Bright', hint:'A resonant alto with a dancing vibrato', shift:-2, style:'natural', expression:'alto', room:.14 }),
  classic('tenor', { id:'bass', name:'Bass', hint:'Dark vowels and a rounded low register', shift:-17, color:-1.2, tension:-.8 }),
  classic('brass', { id:'lowrap', name:'Low Rap', hint:'Deep, tight, accented beats', shift:-16, color:-1.7, tension:1.1, style:'rap', room:.025 }),
  classic('brass', { id:'metal', name:'Metallic', hint:'A low voice with a metallic echo', shift:-17, color:-1.6, style:'hardtune', expression:'metal' }),
  { id:'jlyn', name:'J-LYN', hint:'Country bends with a recorded twang', bank:'jlyn', shift:-11, formant:1, lead:.6, style:'natural', expression:'twang' },
  { id:'canary', name:'Canary', hint:'Soft consonants, warm lower register', bank:'canary', shift:-12, formant:.97, lead:.57 },
  { id:'ser0', name:'Ser0', hint:'Spanish recordings and stress', bank:'ser0', language:'es', shift:-2, formant:1, lead:.6 },
];

export function installedVoices() {
  if (process.env.UTAU_VOICE || process.env.SINGER_CMD) return [];
  const installed = {
    classic:true,
    canary: existsSync(join(CANARY_BANK,'oto.ini')),
    jlyn: existsSync(join(JLYN_BANK,'A#3','oto.ini')) && existsSync(join(JLYN_BANK,'F3','oto.ini')),
    ser0: existsSync(join(SER0_BANK,'C4 S','oto.ini')),
  };
  return roles.filter(role=>installed[role.bank]);
}
export function voiceList() {
  return installedVoices().map(({id,name,hint,bank,layer,language})=>({
    id,name,hint,bank,language:language ?? 'en',credit:singerCredit({bank}),
    group:bank==='classic' ? (isLowerVoice(layer) ? 'Lower voices' : 'High voices') : 'Guest voices',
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
