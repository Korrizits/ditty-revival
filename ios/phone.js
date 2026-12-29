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
  window.dittyPhone = Object.freeze({
    fetch:localFetch,
    manageSingers:() => send({action:'singers'}),
    download:(file,name) => exportFile(file,name,'download'),
    share:file => exportFile(file,'ditty.mp4','share'),
  });
})();
