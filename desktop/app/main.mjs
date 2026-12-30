import { app, dialog, Menu, protocol, session, shell } from 'electron';
import { desktopUpdates } from './update-menu.mjs';
import { join } from 'node:path';
import { launchEngine, locateRuntime } from './runtime.mjs';
import { makeWindow, protectSession } from './windows.mjs';

app.setName('Ditty Revival');
app.setAppUserModelId('com.github.korrizits.dittyrevival');
app.enableSandbox();
app.commandLine.appendSwitch('disable-background-networking');
app.commandLine.appendSwitch('disable-component-update');
protocol.registerSchemesAsPrivileged([{
  scheme:'ditty',
  privileges:{secure:true,standard:true,supportFetchAPI:true,stream:true,corsEnabled:true},
}]);

let studio, engine, stopping = false;

function fail(error) {
  if (stopping) return;
  stopping = true;
  dialog.showErrorBox('Ditty couldn’t open the studio',
    'Reopen the app. If the issue continues, reinstall Ditty Revival. Your drafts and songs stay on this computer.\n\n'+error.message);
  app.quit();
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

function menu(runtime,updates) {
  const mac = process.platform === 'darwin';
  const template = [
    ...(mac ? [{role:'appMenu'}] : []),
    {label:'File',submenu:[
      {role:mac ? 'close' : 'quit'},
    ]},
    {role:'editMenu'},
    {label:'View',submenu:[
      {role:'resetZoom'}, {role:'zoomIn'}, {role:'zoomOut'},
      {type:'separator'}, {role:'togglefullscreen'},
    ]},
    ...(mac ? [{role:'windowMenu'}] : []),
    {label:'Help',submenu:[
      ...(updates?.items ?? []),
      {label:'About the Voices',click:() => shell.openPath(join(runtime.root,'Notices','Singers.txt'))},
      {label:'Third-Party Software',click:() => shell.openPath(join(runtime.root,'Notices','Software.txt'))},
      {label:'FFmpeg Source',click:() => shell.openPath(join(runtime.root,'media','Source'))},
      ...(mac ? [] : [{role:'about'}]),
    ]},
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

async function start() {
  const runtime = locateRuntime(process.resourcesPath, app.getPath('userData'));
  engine = await launchEngine(runtime,fail);
  protectSession(session.defaultSession);
  protocol.handle('ditty', request => engine.request(request));
  const updates = app.isPackaged && desktopUpdates({app,dialog,shell});
  menu(runtime,updates);
  await engine.check();
  openStudio();
  if (updates) await updates.start(engine);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  const focus = () => {
    const window = studio;
    if (!window) return;
    if (window.isMinimized()) window.restore();
    window.focus();
  };
  app.on('second-instance',focus);
  app.on('activate',focus);
  app.on('window-all-closed',() => app.quit());
  app.once('will-quit',() => {
    stopping = true;
    engine?.stop();
  });
  app.whenReady().then(start).catch(fail);
}
