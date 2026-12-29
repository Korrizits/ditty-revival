const {contextBridge,ipcRenderer} = require('electron');

// Only the isolated setup page gets these four narrow operations. Never
// give the studio access to Electron, a path, or a raw IPC channel.
contextBridge.exposeInMainWorld('singers',{
  watch(callback) {
    ipcRenderer.on('singers:change', (_,state) => callback(state));
    ipcRenderer.send('singers:watch');
  },
  install(id, source) { ipcRenderer.send('singers:install', id, source); },
  cancel() { ipcRenderer.send('singers:cancel'); },
  enter() { ipcRenderer.send('singers:enter'); },
});
