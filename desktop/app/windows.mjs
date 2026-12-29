import { app, BrowserWindow, dialog, screen, shell, systemPreferences } from 'electron';
import { join } from 'node:path';
import { isPage, isPublishedLink } from './transport.mjs';

const mediaPermission = kind => kind === 'media' || kind === 'microphone' || kind === 'camera';

export function protectSession(session) {
  const grants = new Set();
  session.setPermissionCheckHandler((contents, kind, origin) =>
    mediaPermission(kind) && isPage(contents?.getURL()) && isPage(origin));
  session.setPermissionRequestHandler(async (contents, kind, answer, details) => {
    const types = [...new Set(details.mediaTypes ?? [])];
    if (!mediaPermission(kind) || !contents.isFocused() || !isPage(contents.getURL()) ||
        !isPage(details.requestingUrl) || types.length !== 1 || !['audio','video'].includes(types[0])) {
      answer(false);
      return;
    }
    const camera = types[0] === 'video';
    const device = camera ? 'camera' : 'microphone';
    try {
      if (!grants.has(device)) {
        const permission = await dialog.showMessageBox(BrowserWindow.fromWebContents(contents), {
          type:'question', buttons:['Allow','Cancel'], cancelId:1,
          message:'Allow Ditty to use your '+device+'?',
          detail:camera ? 'Record a silent video for your background.' : 'Record a melody you hum or sing.',
        });
        if (permission.response !== 0) return answer(false);
        if (process.platform === 'darwin' && !await systemPreferences.askForMediaAccess(device)) return answer(false);
        grants.add(device);
      }
      answer(!contents.isDestroyed() && isPage(contents.getURL()));
    } catch {
      answer(false);
    }
  });
  session.setDevicePermissionHandler(() => false);
  session.webRequest.onBeforeRequest((details, next) => {
    const url = details.url;
    const ok = isPage(url) || isPage(url,'setup') || url.startsWith('blob:ditty://studio/');
    next({ cancel:!ok });
  });
  session.on('will-download', (event,item,contents) => {
    const file = item.getFilename();
    if (!isPage(contents?.getURL()) || !item.getURL().startsWith('blob:ditty://studio/') ||
        !/^ditty\.(mp4|wav)$/i.test(file)) return event.preventDefault();
    item.setSaveDialogOptions({
      title:'Save your ditty',
      defaultPath:join(app.getPath('downloads'),file),
      filters:[{name:file.endsWith('.wav') ? 'WAV audio' : 'MP4 video', extensions:[file.split('.').pop()]}],
    });
  });
}

export function makeWindow({setup=false,parent}={}) {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workAreaSize;
  const which = setup ? 'setup' : 'studio';
  const height = Math.min(display.height - 60,setup ? 730 : 822);
  const window = new BrowserWindow({
    title:'Ditty Revival', backgroundColor:setup ? '#ffffff' : '#fc4664',
    // Keep the square player and the post controls above the tab bar on
    // small laptop screens without scaling down text or icon hit targets.
    width:Math.min(display.width,setup ? 456 : Math.max(355,Math.min(430,height - 252))),
    height,
    minWidth:340, minHeight:Math.min(display.height - 60,530),
    useContentSize:true, show:false, parent, modal:!!parent,
    webPreferences:{
      sandbox:true, contextIsolation:true, nodeIntegration:false, webviewTag:false,
      devTools:false, webSecurity:true, spellcheck:false, navigateOnDragDrop:false,
      preload:setup ? join(import.meta.dirname,'setup','preload.cjs') : join(import.meta.dirname,'studio.cjs'),
    },
  });
  const contents = window.webContents;
  contents.on('will-attach-webview', event => event.preventDefault());
  const outside = url => {
    if (isPublishedLink(url)) shell.openExternal(url).catch(()=>{});
  };
  contents.setWindowOpenHandler(({url}) => {
    outside(url);
    return {action:'deny'};
  });
  contents.on('will-navigate', (event,url) => {
    if (isPage(url,which)) return;
    event.preventDefault();
    outside(url);
  });
  window.once('ready-to-show', () => window.show());
  return window;
}
