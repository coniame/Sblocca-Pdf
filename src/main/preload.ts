import { contextBridge, ipcRenderer, webUtils } from 'electron';
import { IPC, type SbloccaApi } from '../core/api';

const api: SbloccaApi = {
  pickPdfs: () => ipcRenderer.invoke(IPC.pickPdfs),
  expandPaths: (paths) => ipcRenderer.invoke(IPC.expandPaths, paths),
  analyze: (path, password) => ipcRenderer.invoke(IPC.analyze, path, password),
  onProgress: (listener) => {
    ipcRenderer.on(IPC.progress, (_event, path: string, page: number, total: number) => listener(path, page, total));
  },
  readPdf: (path) => ipcRenderer.invoke(IPC.readPdf, path),
  ocrPage: (png) => ipcRenderer.invoke(IPC.ocrPage, png),
  unlock: (path, mode) => ipcRenderer.invoke(IPC.unlock, path, mode),
  saveText: (path, paragraphs, format, compact) => ipcRenderer.invoke(IPC.saveText, path, paragraphs, format, compact),
  copyText: (text) => ipcRenderer.send(IPC.copyText, text),
  showInFolder: (path) => ipcRenderer.send(IPC.showInFolder, path),
  openFile: (path) => ipcRenderer.invoke(IPC.openFile, path),
  pathForFile: (file) => {
    // Solo un file trascinato davvero ha un percorso: il processo principale accetta di leggere solo questi.
    const path = webUtils.getPathForFile(file);
    if (path !== '') ipcRenderer.send(IPC.allowDropped, path);
    return path;
  },
  onFarewell: (listener) => {
    ipcRenderer.on(IPC.farewell, () => listener());
  },
  closeNow: () => ipcRenderer.send(IPC.closeNow),
};

contextBridge.exposeInMainWorld('sblocca', api);
