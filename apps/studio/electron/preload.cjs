const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gbfwStudio', {
  selectFolder: () => ipcRenderer.invoke('studio:select-folder'),
  createProject: (options) => ipcRenderer.invoke('studio:create-project', options),
  openProject: () => ipcRenderer.invoke('studio:open-project'),
  saveDesign: (options) => ipcRenderer.invoke('studio:save-design', options),
  buildPreview: (options) => ipcRenderer.invoke('studio:build-preview', options),
});
