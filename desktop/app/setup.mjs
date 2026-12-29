import { dialog, ipcMain } from 'electron';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { banks, installVoice } from './installer.mjs';
import { isPage } from './transport.mjs';
import { makeWindow } from './windows.mjs';

const assets = {
  '/':['index.html','text/html; charset=utf-8'],
  '/setup.css':['setup.css','text/css'],
  '/setup.js':['setup.js','application/javascript'],
  '/regular.ttf':['Roboto-Regular.ttf','font/ttf'],
  '/bold.ttf':['Roboto-Bold.ttf','font/ttf'],
  '/black.ttf':['Roboto-Black.ttf','font/ttf'],
  '/icons.svg':['icons.svg','image/svg+xml'],
  '/pattern.svg':['pattern.svg','image/svg+xml'],
};

export async function setupAsset(runtime, request) {
  const path = new URL(request.url).pathname;
  if (!Object.hasOwn(assets,path) || request.method !== 'GET') return new Response(null,{status:404});
  const [file,type] = assets[path];
  const folder = type === 'font/ttf' ? join(runtime.root,'backend/assets/fonts') :
    type === 'image/svg+xml' ? join(runtime.root,'web') : join(import.meta.dirname,'setup');
  return new Response(await readFile(join(folder,file)), {headers:{
    'Content-Type':type,
    'Content-Security-Policy':"default-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; connect-src 'none'",
    'X-Content-Type-Options':'nosniff',
  }});
}

async function pickFiles(window, label, secondFile) {
  const pick = async (title, extension) => {
    const result = await dialog.showOpenDialog(window, {
      title, message:title, properties:['openFile'],
      filters:[{name:extension.toUpperCase(),extensions:[extension]}],
    });
    return result.filePaths[0];
  };
  const archive = await pick('Choose the original '+label+' ZIP', 'zip');
  if (!archive || !secondFile) return archive && {archive};
  const vocoder = await pick('Choose the OpenVPI 2025.02 vocoder (.oudep)', 'oudep');
  return vocoder && {archive,vocoder};
}

export function createManager(runtime, engine, openStudio) {
  let window, controller, closing;
  const state = {options:banks};
  function refresh(patch = {}) {
    Object.assign(state,patch);
    if (!window || window.isDestroyed()) return;
    window.webContents.send('singers:change', state);
    const p = state.progress;
    window.setProgressBar(!state.busy ? -1 : p ? p.received/p.total : 2);
  }
  function show(available, parent) {
    if (window) return window.focus();
    closing = false;
    Object.assign(state,{available,manage:!!parent,changed:false,busy:false,error:''});
    window = makeWindow({setup:true, parent});
    window.on('close', event => {
      if (state.busy) {
        event.preventDefault();
        closing = true;
        controller?.abort();
      }
    });
    window.once('closed',() => {
      window = null;
      // A bank may also have been added to the Singer Folder in Finder
      // or Explorer. Recheck on return without reloading the draft.
      if (parent && !parent.isDestroyed()) parent.webContents.send('studio:installed');
    });
    return window.loadURL('ditty://setup/');
  }

  const onPage = (channel, callback) => ipcMain.on('singers:'+channel,(event,...args) => {
    const sender = event.senderFrame;
    if (!window || !sender || sender !== window.webContents.mainFrame || !isPage(sender.url,'setup')) return;
    callback(...args);
  });
  onPage('watch', () => refresh());
  onPage('cancel', () => controller?.abort());
  onPage('enter', () => {
    if (!state.available.length || state.busy) return;
    openStudio();
    window.close();
  });
  onPage('install',async (id,source) => {
    if (state.busy || !(id === 'all' && source === 'online' || Object.hasOwn(banks,id) && source === 'files')) return;
    const selected = (id === 'all' ? Object.keys(banks) : [id]).filter(item => !state.available.includes(item));
    controller = new AbortController();
    const {signal} = controller;
    refresh({busy:true,error:'',source});
    try {
      for (const bank of selected) {
        if (signal.aborted) break;
        const files = source === 'files' && await pickFiles(window, banks[bank].label, bank === 'aceloid');
        if (source === 'files' && !files) break;
        refresh({active:bank,progress:null});
        try {
          await installVoice(runtime,bank,files,signal,progress=>refresh({progress}));
        } catch (error) {
          if (!signal.aborted) state.error = banks[bank].label+' · '+error.message;
        }
        const available = await engine.status();
        refresh({available,changed:state.changed || available.includes(bank)});
      }
    } catch (error) {
      state.error = error.message;
    } finally {
      controller = null;
      refresh({busy:false,active:null,progress:null});
      if (closing) window?.close();
    }
  });
  return {show, focus:()=>window?.focus(), cancel:()=>controller?.abort()};
}
