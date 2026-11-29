const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('gbfwStudio', {
  selectFolder: () => ipcRenderer.invoke('studio:select-folder'),
  createProject: (options) => ipcRenderer.invoke('studio:create-project', options),
  openProject: () => ipcRenderer.invoke('studio:open-project'),
  listRecentProjects: () => ipcRenderer.invoke('studio:list-recent-projects'),
  openRecentProject: (projectPath) => ipcRenderer.invoke('studio:open-recent-project', { projectPath }),
  removeRecentProject: (projectPath) => ipcRenderer.invoke('studio:remove-recent-project', { projectPath }),
  saveDesign: (options) => ipcRenderer.invoke('studio:save-design', options),
  importFontZip: (options) => ipcRenderer.invoke('studio:import-font-zip', options),
  buildPreview: (options) => ipcRenderer.invoke('studio:build-preview', options),
});
