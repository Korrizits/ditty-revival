const {contextBridge,ipcRenderer} = require('electron');

// The editor can open the manager, but only the separate setup window
// can choose files, download voices or cancel an installation.
contextBridge.exposeInMainWorld('dittyDesktop',{
  manageSingers() { ipcRenderer.send('studio:manage'); },
  onSingersChanged(callback) {
    ipcRenderer.on('studio:installed', () => callback());
  },
});
