// Injected only in the iPhone host, before the shared editor loads.
// JSON stays small. File inputs cross the WK boundary in bounded chunks,
// while large replies use one-shot resources on the private app scheme.
(() => {
  if (location.protocol !== 'ditty:' || location.hostname !== 'app') return;
  const host = window.webkit.messageHandlers.ditty;
  const send = message => host.postMessage(message);

  const encode = blob => new Promise((resolve,reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result.slice(reader.result.indexOf(',')+1));
    reader.onerror = () => reject(Error('Could not read that file.'));
    reader.readAsDataURL(blob);
  });

  async function upload(id, key, blob, name, signal) {
    if (blob.size > 50e6 || !blob.size) throw Error('Choose a file between 1 byte and 50 MB.');
    const step = 384 * 1024;
    for (let start = 0; start < blob.size; start += step) {
      const bytes = await encode(blob.slice(start,start + step));
      signal?.throwIfAborted();
      await send({action:'write', id, key, name, bytes});
    }
  }

  async function localFetch(path, options = {}) {
    if (!/^\/(song\/|studio$|media\/)/.test(path)) return fetch(path,options);
    const {signal,body,headers,method='GET'} = options;
    signal?.throwIfAborted();
    const id = crypto.randomUUID();
    const cancel = () => { send({action:'cancel',id}).catch(()=>{}); };
    signal?.addEventListener('abort',cancel,{once:true});
    try {
      const fields = {}, files = {};
      let type = '';
      if (body instanceof FormData) {
        for (const [key,value] of body.entries()) {
          if (typeof value === 'string') fields[key] = value;
          else if (value.size) {
            await upload(id,key,value,value.name,signal);
            files[key] = {name:value.name,type:value.type};
          }
        }
      } else if (body instanceof Blob) {
        type = new Headers(headers).get('content-type') || body.type;
        await upload(id,'background',body,'background',signal);
      }
      signal?.throwIfAborted();
      const reply = await send({action:'request',id,method,path,fields,files,type});
      signal?.throwIfAborted();
      if (reply.asset) return await fetch(reply.asset,{signal,cache:'no-store'});
      return new Response(reply.text, {status:reply.status, headers:reply.headers});
    } catch (error) {
      cancel();
      signal?.throwIfAborted();
      throw error;
    } finally {
      signal?.removeEventListener('abort',cancel);
    }
  }

  async function exportFile(blob,name,action) {
    const id = crypto.randomUUID();
    try {
      await upload(id,'export',blob,name);
      await send({action,id,name});
    } finally {
      await send({action:'cancel',id}).catch(()=>{});
    }
  }
  const version = /^(?:0|[1-9]\d{0,8})(?:\.(?:0|[1-9]\d{0,8})){2}$/;
  const ipa = v => 'Ditty-Revival-'+v+'-iPhone-unsigned.ipa';
  const metadata = action => send({action,id:crypto.randomUUID()});
  let renderUpdates, checking = false, status = '', download = '';

  async function checkUpdates(manual=false) {
    if (checking || (!manual && localStorage.getItem('phone.auto')==='off')) return;
    checking = true;
    renderUpdates?.();
    try {
      const installed = await metadata('version');
      if (!version.test(installed)) throw Error();
      const key = 'phone.release.'+installed;
      const [date,cached] = (localStorage.getItem(key)||'').split(':');
      const age = Date.now()-Number(date);
      let latest = cached;
      if (manual || age<0 || age>=86400000 || !version.test(cached)) {
        const release = await metadata('release');
        latest = release.tag_name.slice(1);
        if (release.draft!==false || release.prerelease!==false ||
            release.tag_name!=='v'+latest || !version.test(latest) ||
            !release.assets.some(a=>a.name===ipa(latest) && a.state==='uploaded' && a.size>0)) {
          throw Error();
        }
        localStorage.setItem(key,Date.now()+':'+latest);
      }
      const current = installed.split('.').map(Number);
      const newer = latest.split('.').map((n,i)=>Number(n)-current[i]).find(n=>n!==0)>0;
      download = newer ? 'https://github.com/Korrizits/ditty-revival/releases/download/v'+latest+'/'+ipa(latest) : '';
      status = newer ? 'Ditty '+latest+' is available. Sign the IPA on a computer with Sideloadly and install over this app using the same account and bundle ID to keep your library.'
        : 'Ditty '+installed+' is up to date.';
    } catch {
      status = 'Couldn’t check for updates. Try again when connected.';
      download = '';
    } finally {
      checking = false;
      renderUpdates?.();
    }
  }

  function bindUpdates(settings) {
    const toggle = document.createElement('button');
    toggle.className = 'row toggle';
    toggle.setAttribute('role','switch');
    toggle.textContent = 'Check GitHub for updates daily';
    toggle.append(document.createElement('i'));
    const message = document.createElement('p');
    message.setAttribute('role','status');
    const link = document.createElement('a');
    link.className = 'textLink';
    link.textContent = 'Download unsigned IPA';
    const check = document.createElement('button');
    check.className = 'textLink';
    check.textContent = 'Check for updates';
    check.onclick = () => checkUpdates(true);
    toggle.onclick = () => {
      const enable = localStorage.getItem('phone.auto')==='off';
      localStorage.setItem('phone.auto',enable?'on':'off');
      renderUpdates();
      if (enable) checkUpdates();
    };
    renderUpdates = () => {
      toggle.setAttribute('aria-checked',String(localStorage.getItem('phone.auto')!=='off'));
      message.textContent = checking ? 'Checking for updates…' : status;
      link.style.display = download && !checking ? 'block' : 'none';
      if (download) link.href = download;
      else link.removeAttribute('href');
      check.disabled = checking;
    };
    settings.append(toggle,message,link,check);
    renderUpdates();
  }
  if (location.pathname==='/') {
    document.addEventListener('DOMContentLoaded',()=>checkUpdates(),{once:true});
    document.addEventListener('visibilitychange',()=>{ if (!document.hidden) checkUpdates(); });
  }
  window.dittyPhone = Object.freeze({
    bindUpdates,
    fetch:localFetch,
    download:(file,name) => exportFile(file,name,'download'),
    share:file => exportFile(file,'ditty.mp4','share'),
  });
})();
