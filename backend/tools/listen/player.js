// In the standalone file these modules are embedded as data URLs by build.mjs.
import { buildScene, drawFrame } from '../../src/video/scene.js';
import { FONT_FILES } from '../../src/video/style.js';

const $=q=>document.querySelector(q);
const {records, rate} = JSON.parse($('#takes').textContent);
$('#takes').remove();
const studio = $('#compose').href;
const canvas=$('canvas'), c=canvas.getContext('2d'), range=$('input');
const dialog=$('dialog');
const solo=$('#solo'), music=$('#music'), loop=$('#loop'), swap=$('#again'), play=$('#mainPlay');
const list=$('#groups');
const graphics={
  play:'<path d="M5.7 4c0-1.5 1.3-2.2 2.5-1.4l12 8c1 .7 1 2.1 0 2.8l-12 8c-1.2.8-2.5.1-2.5-1.4Z"/>',
  pause:'<rect x="5" y="3" width="5" height="18" rx="1.5"/><rect x="14" y="3" width="5" height="18" rx="1.5"/>',
  prev:'<path d="M4 4h2.6v16H4zM20 4.8v14.4c0 1-.9 1.5-1.8.9L7 12l11.2-8.1c.9-.6 1.8-.1 1.8.9"/>',
  next:'<path d="M20 4h-2.6v16H20zM4 4.8v14.4c0 1 .9 1.5 1.8.9L17 12 5.8 3.9c-.9-.6-1.8-.1-1.8.9"/>',
  swap:'<g stroke="currentColor" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16l-4-4m4 14H4l4 4"/></g>',
  loop:'<path stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round" stroke-linejoin="round" d="M16 2l4 4-4 4M3 11V9a3 3 0 013-3h14M8 22l-4-4 4-4m13-1v2a3 3 0 01-3 3H4"/>',
  check:'<path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="3" d="M4 12l5 5L20 6"/>'
};
const icon=id=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">'+graphics[id]+'</svg>';
const labels={natural:'Natural',hardtune:'Hard tune',rap:'Rap'};
const groupsByBank = [
  ['Nishiren DS v2.1', records.filter(r=>r.bank==='nishiren')],
  ['Aceloid 01', records.filter(r=>r.bank==='aceloid')],
  ['Guest singers', records.filter(r=>!['nishiren','aceloid'].includes(r.bank))],
].filter(([,singers])=>singers.length);
const section = groupsByBank.flatMap(([,singers])=>singers);
const reduce=matchMedia('(prefers-reduced-motion: reduce)');
let current=section[0], prior, mode='mix', at=0, start=0;
let audio, source, envelope, repeating=false, anim, seeked=false, previousFrame=-1;
const lookup=id=>section.find(r=>r.id===id);
const report=e=>{console.error(e);$('#err').textContent='Audio could not start. Try Play in a browser with Web Audio.';};

// Decode on first use. The files contain both masters as aligned 16-bit
// mono samples, which also allows playback without a video decoder.
function prepare(rec) {
  if(rec[mode] instanceof AudioBuffer)return rec[mode];
  const raw=atob(rec[mode]);
  const buffer=audio.createBuffer(1,raw.length/2,rate);
  const samples=buffer.getChannelData(0);
  for(let n=0;n<samples.length;n++){
    const b=(raw.charCodeAt(2*n) | (raw.charCodeAt(2*n+1)<<8));
    const s=b>32767?b-65536:b;
    samples[n]=s/32768 * Math.min(1,n/300,(samples.length-n-1)/360);
  }
  rec[mode]=buffer;
  return buffer;
}

function scene(){
  if (!current.scene) current.scene=buildScene(current.plan);
  return current.scene;
}

function elapsed(){
  if (!source) return at;
  const diff=Math.max(0,audio.currentTime-start);
  return repeating?diff%current.len:Math.min(diff,current.len);
}

function draw(force=false){
  const t=elapsed();
  range.value=t;
  range.setAttribute('aria-valuetext',t.toFixed(1)+' seconds of '+current.len);
  $('#elapsed').textContent=t.toFixed(1);
  let stamp=current.offset+Math.min(current.len-1/30,t);
  const take=scene();
  if(!source && !seeked && at<.1) {
    const word=take.cards.find(card=>card.label.length>=3)||take.cards[1]||take.cards[0];
    stamp=word.start+(word.end-word.start)*.5;
  }else if(reduce.matches) {
    const active=take.cards.findLast(card=>card.start<=stamp)??take.cards[0];
    stamp=active.start+(active.end-active.start)*.5;
  }
  const frame=Math.floor(stamp*30);
  if(force || frame!==previousFrame){drawFrame(c,take,frame/30);previousFrame=frame;}
}

function tick(){
  draw();
  if(source)anim=requestAnimationFrame(tick);
}

function paint(){
  const running=!!source;
  play.innerHTML=icon(running?'pause':'play');
  play.setAttribute('aria-label',running?'Pause':'Play');
  play.title=running?'Pause':'Play';
  swap.disabled=!prior;
  swap.title=prior?'Swap with '+prior.name:'Swap with last singer';
  swap.setAttribute('aria-label',swap.title);
  $('#who').textContent=current.name;
  $('#hint').textContent=current.hint;
  $('#detail').innerHTML=(current.es?'Spanish':'English')+'<br>'+labels[current.plan.style];
  $('#byline').textContent=current.credit.replace(/^voice: /,'');
  $('#compose').href=studio+'#singer/'+current.id+'/'+current.plan.style;
  $('#counter').textContent=(section.indexOf(current)+1)+' of '+section.length;
  range.max=current.len;
  $('#length').textContent=current.len.toFixed(1)+'s';
  canvas.setAttribute('aria-label',current.plan.text);
  for(const b of list.querySelectorAll('.role')){
    const active=b.dataset.id===current.id;
    b.setAttribute('aria-pressed',active);
    b.innerHTML=active?icon(running?'pause':'check'):'';
    b.append(lookup(b.dataset.id).name);
  }
  draw(true);
}

// Fade between the old and new buffers to avoid clicks on mid-word edits.
function stop(){
  cancelAnimationFrame(anim);
  if(!source)return;
  const then=audio.currentTime,old=source,gain=envelope;
  source=null;
  gain.gain.cancelScheduledValues(then);
  gain.gain.setValueAtTime(gain.gain.value,then);
  gain.gain.linearRampToValueAtTime(0,then+.008);
  old.onended=()=>{old.disconnect();gain.disconnect();};
  try{old.stop(then+.01);}catch{}
}

function pause(){
  at=elapsed();
  stop();
  paint();
}

function begin(t=0){
  try{
    audio??=new AudioContext();
    if(audio.state!=='running')audio.resume().catch(report);
    const pcm=prepare(current);
    $('#err').textContent='';
    const s=audio.createBufferSource(),g=audio.createGain();
    s.buffer=pcm;
    s.loop=repeating;
    s.connect(g);g.connect(audio.destination);
    // Read the clock after decoding. A newly selected voice may have taken
    // a few milliseconds to prepare on a lower-powered phone.
    if(t===null)t=elapsed();
    stop();
    const now=audio.currentTime;
    g.gain.setValueAtTime(0,now);
    g.gain.linearRampToValueAtTime(1,now+.008);
    at=t>=current.len-.002?0:Math.max(0,t);
    start=now-at;
    source=s;envelope=g;
    s.onended=()=>{
      s.disconnect();g.disconnect();
      if(s!==source)return;
      source=null;cancelAnimationFrame(anim);
      seeked=false;at=0;paint();
    };
    s.start(now,at);seeked=false;
    paint();anim=requestAnimationFrame(tick);
  }catch(e){stop();report(e);}
}

function toggle(){if(source)pause();else begin(at);}

function choose(next){
  if(!next)return;
  if(next===current)return toggle();
  const here=source ? null : at;
  prior=current;current=next;
  begin(here);
}

function change(direction){
  const i=section.indexOf(current);
  choose(section[(i+direction+section.length)%section.length]);
}

function groups(){
  for(const [title, voices] of groupsByBank){
    const group=document.createElement('section');
    group.innerHTML='<h2></h2><div class="roles"></div>';
    group.firstElementChild.textContent=title;
    for(const voice of voices){
      const button=document.createElement('button');
      button.className='role';
      button.dataset.id=voice.id;
      button.title=voice.hint;
      group.lastElementChild.append(button);
    }
    list.append(group);
  }
}

function switchMode(to){
  if(mode===to)return;
  mode=to;
  music.setAttribute('aria-pressed',mode==='mix');
  solo.setAttribute('aria-pressed',mode==='isolated');
  if(source)begin(null);
}

list.onclick=e=>{const button=e.target.closest('.role');if(button)choose(lookup(button.dataset.id));};
music.onclick=()=>switchMode('mix');
solo.onclick=()=>switchMode('isolated');
loop.innerHTML=icon('loop');
swap.innerHTML=icon('swap');
$('#next').innerHTML=icon('next');$('#prev').innerHTML=icon('prev');
play.onclick=toggle;
$('.display').onclick=toggle;
swap.onclick=()=>choose(prior);
$('#prev').onclick=()=>change(-1);$('#next').onclick=()=>change(1);
loop.onclick=()=>{
  const t=elapsed();
  repeating=!repeating;
  loop.setAttribute('aria-pressed',repeating);
  if(source)begin(t);
};
range.oninput=()=>{
  at=+range.value;
  if(source)begin(at);
  else {seeked=true;draw(true);}
};
$('#about').onclick=()=>{pause();dialog.showModal();};
$('#close').onclick=()=>dialog.close();
$('#compose').onclick=pause;
window.addEventListener('pagehide',()=>pause());
document.addEventListener('visibilitychange',()=>{if(document.hidden && source)pause()});
document.addEventListener('keydown',e=>{
  if(dialog.open||e.ctrlKey||e.metaKey||e.altKey)return;
  if(e.target===range && e.key.startsWith('Arrow'))return;
  if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();change(e.key==='ArrowRight'?1:-1);}
  else if(e.key.toLowerCase()==='a'&&prior){e.preventDefault();choose(prior);}
  else if(e.key.toLowerCase()==='l'){e.preventDefault();loop.click();}
  else if(e.key===' '){e.preventDefault();if(!e.repeat)toggle();}
});
groups();
paint();
Promise.all(Object.keys(FONT_FILES).map(f=>document.fonts.load('48px '+f))).then(()=>{
  for(const r of records)r.scene=undefined;
  draw(true);
});
