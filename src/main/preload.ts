import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { IPC, type StatutiApi } from '../core/api';

const api: StatutiApi = {
  pickPdfs: () => ipcRenderer.invoke(IPC.pickPdfs),
  analyze: (path) => ipcRenderer.invoke(IPC.analyze, path),
  unlock: (path, mode) => ipcRenderer.invoke(IPC.unlock, path, mode),
  saveText: (path, paragraphs, format, compact) => ipcRenderer.invoke(IPC.saveText, path, paragraphs, format, compact),
  copyText: (text) => ipcRenderer.send(IPC.copyText, text),
  showInFolder: (path) => ipcRenderer.send(IPC.showInFolder, path),
  openFile: (path) => ipcRenderer.invoke(IPC.openFile, path),
  pathForFile: (file) => webUtils.getPathForFile(file),
  onFarewell: (listener) => {
    ipcRenderer.on(IPC.farewell, () => listener());
  },
  closeNow: () => ipcRenderer.send(IPC.closeNow),
};

contextBridge.exposeInMainWorld('statuti', api);
