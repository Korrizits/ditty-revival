import { app, BrowserWindow, dialog, ipcMain, Menu, protocol, session, shell } from 'electron';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { launchEngine, locateRuntime } from './runtime.mjs';
import { isPage } from './transport.mjs';
import { makeWindow, protectSession } from './windows.mjs';
import { createManager, setupAsset } from './setup.mjs';

app.setName('Ditty Revival');
app.setAppUserModelId('com.github.korrizits.dittyrevival');
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
protocol.registerSchemesAsPrivileged([{
  scheme:'ditty',
  privileges:{secure:true,standard:true,supportFetchAPI:true,stream:true,corsEnabled:true},
}]);

const win = process.platform === 'win32';
let studio, engine, manager, stopping = false;

function fail(error) {
  if (stopping) return;
  stopping = true;
  dialog.showErrorBox('Ditty couldn’t open the studio',
    'Reopen the app. If the issue continues, reinstall Ditty Revival. Your singers and songs stay on this computer.\n\n'+error.message);
  app.quit();
}

async function checkWindowsRuntime() {
  if (!win) return true;
  const system = join(process.env.SystemRoot || 'C:\\Windows','System32');
  const runtime = ['msvcp140','msvcp140_1','msvcp140_atomic_wait','vcruntime140','vcruntime140_1'];
  while (!runtime.every(name => existsSync(join(system,name+'.dll')))) {
    const {response} = await dialog.showMessageBox({
      type:'info', buttons:['Get it from Microsoft','Check again','Quit'], cancelId:2,
      message:'Install the Microsoft Visual C++ runtime',
      detail:'Ditty’s singers need the x64 Visual C++ Redistributable. Open the Microsoft download, run the installer once, then choose Check again.',
    });
    if (response === 2) return false;
    if (response === 0) await shell.openExternal('https://aka.ms/vc14/vc_redist.x64.exe');
  }
  return true;
}

function openStudio() {
  if (studio) return studio.focus();
  studio = makeWindow();
  studio.once('closed', () => { studio = null; });
  studio.webContents.on('render-process-gone', (_,details) => {
    if (!stopping && details.reason !== 'clean-exit') fail(Error('The Ditty window stopped. Reopen the app to continue.'));
  });
  studio.loadURL('ditty://studio/').catch(fail);
}

function manageSingers() {
  engine.status().then(voices => manager.show(voices,studio)).catch(fail);
}

function menu(runtime) {
  const mac = process.platform === 'darwin';
  const template = [
    ...(mac ? [{role:'appMenu'}] : []),
    {label:'File',submenu:[
      {label:'Manage Singers…', accelerator:'CmdOrCtrl+,', click:manageSingers},
      {label:'Open Singer Folder',click:() => shell.openPath(runtime.env.DITTY_SINGERS_DIR)},
      {type:'separator'}, {role:mac ? 'close' : 'quit'},
    ]},
    {role:'editMenu'},
    {label:'View',submenu:[
      {role:'resetZoom'}, {role:'zoomIn'}, {role:'zoomOut'},
      {type:'separator'}, {role:'togglefullscreen'},
    ]},
    ...(mac ? [{role:'windowMenu'}] : []),
    {label:'Help',submenu:[
      {label:'Singer Terms',click:() => shell.openPath(join(runtime.root,'Notices','Singers.txt'))},
      {label:'Third-Party Software',click:() => shell.openPath(join(runtime.root,'Notices','Software.txt'))},
      {label:'FFmpeg Source',click:() => shell.openPath(join(runtime.root,'media','Source'))},
      ...(mac ? [] : [{role:'about'}]),
    ]},
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function start() {
  const runtime = locateRuntime(process.resourcesPath, app.getPath('userData'));
  if (!await checkWindowsRuntime()) return app.quit();
  await mkdir(runtime.env.DITTY_SINGERS_DIR,{recursive:true});
  engine = await launchEngine(runtime,fail);
  protectSession(session.defaultSession);
  protocol.handle('ditty', request => {
    if (isPage(request.url,'setup')) return setupAsset(runtime,request);
    return engine.request(request);
  });
  manager = createManager(runtime,engine,openStudio);
  ipcMain.on('studio:manage',event=>{
    const sender = event.senderFrame;
    if (sender && sender === studio?.webContents.mainFrame && isPage(sender.url)) manageSingers();
  });
  menu(runtime);
  const available = await engine.status();
  if (available.length) openStudio();
  else await manager.show(available);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const focus = () => {
    const window = BrowserWindow.getAllWindows().find(view => view.isModal()) ?? studio;
    if (!window) return manager?.focus();
    if (window.isMinimized()) window.restore();
    window.focus();
  };
  app.on('second-instance',focus);
  app.on('activate',focus);
  app.on('window-all-closed',() => app.quit());
  app.once('will-quit',() => {
    stopping = true;
    manager?.cancel();
    engine?.stop();
  });
  app.whenReady().then(start).catch(fail);
}
