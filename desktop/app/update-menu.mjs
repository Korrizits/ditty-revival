import {existsSync} from 'node:fs';
import {readdir,rm,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {latest,download} from './updates.mjs';
import {install} from './install.mjs';

const releasePage='https://github.com/Korrizits/ditty-revival/releases/latest';
const interval=6*60*60*1000;

export function desktopUpdates({app,dialog,shell},services={latest,download,install}) {
  const folder=join(app.getPath('userData'),'Updates');
  const disabled=join(app.getPath('userData'),'automatic-updates-off');
  let enabled=!existsSync(disabled), pending, active, quitting=false, restart=false;
  const message=(title,detail,buttons=['OK'])=>dialog.showMessageBox({
    message:title,detail,buttons,cancelId:buttons.length-1,defaultId:buttons.length-1,
  });

  async function check(manual) {
    if (quitting || (!manual && (!enabled || pending))) return;
    if (active) {
      if (manual) await message('Update in progress','Ditty is checking or downloading an update.');
      return;
    }
    const controller=new AbortController();
    active=controller;
    try {
      const update=await services.latest(app.getVersion(),process.platform,process.arch);
      if (quitting || controller.signal.aborted) return;
      if (!update) {
        pending=undefined;
        if (manual) await message('Ditty is up to date','Installed version '+app.getVersion());
        return;
      }
      const file=await services.download(update,folder,fetch,
        AbortSignal.any([controller.signal,AbortSignal.timeout(30*60*1000)]));
      if (quitting || controller.signal.aborted) return;
      pending={file,update};
      const {response}=await message('Ditty '+update.version+' is ready',
        'Save your work before restarting. Your songs and drafts stay on this computer.',
        ['Install and Restart','Install on Quit']);
      if (response===0 && pending && !quitting) {
        restart=true;
        app.quit();
      }
    } catch {
      if (!quitting && manual && !controller.signal.aborted) {
        const {response}=await message('Could not verify an update',
          'Check your connection or download the latest release on GitHub.',['Open Releases','Close']);
        if (response===0) await shell.openExternal(releasePage).catch(()=>{});
      }
    } finally { active=undefined; }
  }

  async function start(engine) {
    // Only remove files belonging to older versions of this updater.
    for (const name of await readdir(folder).catch(()=>[])) {
      const match=/^Ditty-Revival-(\d+\.\d+\.\d+)-(Windows-x64\.exe|macOS-arm64\.zip)(\.part)?$/.exec(name);
      if (match && (match[1]===app.getVersion() || match[3]))
        await rm(join(folder,name),{force:true}).catch(()=>{});
    }
    if (quitting) return;
    setTimeout(()=>check(false),10000).unref();
    setInterval(()=>check(false),interval).unref();
    app.on('before-quit',()=>active?.abort());
    app.on('will-quit',event=>{
      if (!pending || quitting) return;
      event.preventDefault();
      quitting=true;
      // The private engine also holds files in the installation directory.
      Promise.resolve(engine.stop()).then(()=>services.install(pending,restart)).catch(()=>{
        dialog.showErrorBox('Ditty could not start the update',
          'Reopen Ditty and use Help > Check for Updates. On Mac, move the app to a writable Applications folder.');
      }).finally(()=>app.quit());
    });
  }

  return {
    start,
    items:[
      {label:'Check for Updates...',click:()=>check(true)},
      {label:'Automatically Update on Quit',type:'checkbox',checked:enabled,async click(item) {
        try {
          if (item.checked) await rm(disabled,{force:true});
          else await writeFile(disabled,'off');
          enabled=item.checked;
          if (enabled) await check(false);
          else {
            active?.abort();
            pending=undefined;
          }
        } catch {
          item.checked=enabled;
          dialog.showErrorBox('Could not save update settings','Check your profile folder permissions.');
        }
      }},
      {type:'separator'},
    ],
  };
}
