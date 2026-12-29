import { api, animate, playback } from './media.js';
import { art } from './song-list.js';
import { esc, icon } from './ui.js';
import { example, gallery, localExample } from './example.js';

const $ = s=>document.querySelector(s);
const active = new Set();
const hero = $('#featured');
hero.controls = false;
const message = $('#notice');
const showError = error => {
  if (error.name !== 'AbortError') message.textContent = error.message;
};

const track = (id,title,artist) => art({id})+'<div><strong>'+title+'</strong><small>'+artist+'</small></div>';
const tracks=[
  [example.songId,example.title,'Ditty Revival'],['lasttrainhome','Last Train Home','Ditty Revival'],
  ['echoroom','Echo Room','Ditty Revival'],['curtaincall','Curtain Call','Ditty Revival'],
  ['happybirthday','Happy Birthday','Traditional'],['beethoven5th','Symphony No. 5','Beethoven'],
  ['twinkle','Twinkle Twinkle','Traditional'],['furelise','Für Elise','Beethoven'],
  ['jinglebells','Jingle Bells','James Lord Pierpont'],
];
$('#choices').innerHTML=tracks.map(t=>'<div class="track">'+track(...t)+'</div>').join('');
$('#front').innerHTML=track(...tracks[0]);
$('#letters').innerHTML=['QWERTYUIOP','ASDFGHJKL','⇧ZXCVBNM⌫',['123','◎','space','return']]
  .map(line=>'<div>'+[...line].map(key=>'<i class="'+(key==='space'?'space':key.length>1?'wide':'')+'">'+key+'</i>').join('')+'</div>').join('');

function stopOthers(player) {
  if (player !== hero) hero.pause();
  for (const p of active) if (p!==player) p.stop();
}
$('#watch').onclick = async () => {
  stopOthers(hero);
  hero.controls = true;
  $('#watch').hidden = true;
  try { await hero.play(); }
  catch { hero.controls = true; }
};
hero.onplay = () => { $('#watch').hidden=true; stopOthers(hero); };
hero.onended = () => { hero.controls=false; $('#watch').hidden=false; };
window.addEventListener('pagehide',()=>stopOthers(null));
document.addEventListener('visibilitychange',()=>{ if (document.hidden) stopOthers(null); });

async function addTake(i,songs,voices) {
  const draft=localExample(i,songs,voices);
  if (!draft) return;
  const card=document.createElement('div');
  card.className='take';
  const role=voices.find(v=>v.id===draft.voice);
  const name=role?.name || 'Custom';
  card.innerHTML='<button disabled><canvas width="480" height="480" aria-hidden="true"></canvas><i></i></button>'+
    '<div><strong>'+esc(draft.song.title)+'</strong><small>'+esc(name)+'</small></div>'+
    '<a href="/#example/'+i+'" aria-label="Remix '+esc(draft.song.title)+'">Remix</a><audio preload="none"></audio>';
  $('#collection').append(card);
  const button=card.querySelector('button');
  const audio=card.querySelector('audio');
  const controller=new AbortController();
  function paint(el,state) {
    el.dataset.state=state;
    el.querySelector('i').innerHTML=state==='loading'?'':icon(state);
    const verb={loading:'Cancel',play:'Play',pause:'Pause'}[state];
    el.setAttribute('aria-label',verb+' '+draft.song.title+' · '+name+' · '+draft.text);
  }
  const preview=playback(audio,controller.signal,paint,showError);
  active.add(preview);
  await animate(card.querySelector('canvas'),audio,draft,controller.signal);
  paint(button,'play');
  button.disabled=false;
  button.onclick=()=>{
    message.textContent='';
    stopOthers(preview);
    preview.toggle(button,draft);
  };
}

async function setup() {
  const [{data:songs},studio] = await Promise.all(['/song/list','/studio'].map(async path=>(await api(path)).json()));
  const takes=gallery.map((_,i)=>addTake(i,songs,studio.voices));
  // The initial anchor may have scrolled before the gallery had a height.
  if (location.hash==='#originals') $('#originals').scrollIntoView();
  await Promise.all(takes);
}
setup().catch(showError);
