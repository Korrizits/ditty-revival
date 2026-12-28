import { btn, icon } from './ui.js';
import { looks } from '/video/filters.js';

export function filterPlayer(player) {
  return '<div class="filterPlayer">'+player+'<span class="lookName"></span></div>'+
    '<div class="looks" aria-label="Video filters">'+btn('previousLook','chevron-right','Previous filter')+
    '<div class="lookButtons">'+looks.map(look=>
      '<button class="filter" data-look="'+look.id+'" aria-label="'+look.name+' filter"><i></i></button>'
    ).join('')+'</div><output aria-live="polite"></output>'+btn('nextLook','chevron-right','Next filter')+'</div>';
}

export function bindLooks(app,draft,signal) {
  const video = app.querySelector('#player');
  const label = app.querySelector('.lookName');
  const output = app.querySelector('.looks output');
  const buttons = [...app.querySelectorAll('.filter')];
  let index = Math.max(0,looks.findIndex(l=>l.id===draft.look));
  let x, y, timer;
  const select = target => {
    index = (target + looks.length) % looks.length;
    const {id,css,name} = looks[index];
    draft.look = id;
    video.style.filter = css;
    label.textContent = output.textContent = name;
    label.classList.add('show');
    clearTimeout(timer);
    timer = setTimeout(()=>label.classList.remove('show'),1350);
    buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===index)));
  };
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  buttons.forEach((b,i)=>{ b.onclick=()=>select(i); });
  app.querySelector('[data-do="previousLook"]').onclick = () => select(index-1);
  app.querySelector('[data-do="nextLook"]').onclick = () => select(index+1);
  video.addEventListener('touchstart',e=>{
    const touch=e.touches[0];
    // Leave the native transport and scrubber alone.
    x=e.touches.length===1 && touch.clientY < video.getBoundingClientRect().bottom-62 ? touch.clientX : null;
    y=touch.clientY;
  },{signal,passive:true});
  video.addEventListener('touchend',e=>{
    if (x==null || e.touches.length) return;
    const touch=e.changedTouches[0];
    const dx=touch.clientX-x;
    if (Math.abs(dx)>42 && Math.abs(dx)>1.6*Math.abs(touch.clientY-y)) select(index+(dx<0?1:-1));
    x=null;
  },{signal,passive:true});
  select(index);
}

export function publishButtons() {
  return '<div class="publish"><button data-do="privatePost">'+icon('lock-keyhole')+' SAVE PRIVATE</button>'+
    '<button class="next" data-do="post">'+icon('cloud-post')+' POST</button></div>';
}
