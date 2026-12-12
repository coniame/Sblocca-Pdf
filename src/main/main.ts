import { existsSync } from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, shell, type MenuItemConstructorOptions } from 'electron';
import { IPC, type SaveMode, type SaveResult, type TextFormat } from '../core/api';
import { paragraphsToText } from '../core/clean';
import { textFileName, unlockedFileName, withoutClash } from '../core/names';
import type { Paragraph } from '../core/types';
import { analyzePdf } from './pdf';
import { unlockPdf } from './unlock';
import { parseParagraphs, parsePdfPath, parseSaveMode, parseTextFormat } from './validate';
import { paragraphsToDocx } from './word';

/** Statuti letti: solo su questi l'interfaccia può chiedere sblocco e salvataggi. */
const knownSources = new Map<string, { name: string; folder: string }>();
/** File creati dal programma: si possono aprire o mostrare nella cartella. */
const createdFiles = new Set<string>();
const MAX_CLIPBOARD_CHARS = 20_000_000;
/** Se l'interfaccia non risponde, il programma si chiude comunque dopo questo tempo. */
const FAREWELL_TIMEOUT_MS = 3500;
/** Chiusura chiesta dal menu (Esci / Cmd+Q): dopo il saluto il programma deve uscire davvero. */
let quitRequested = false;

const errorText = (error: unknown): string => (error instanceof Error ? error.message : String(error));
const isKnownFile = (path: unknown): path is string =>
  typeof path === 'string' && (knownSources.has(path) || createdFiles.has(path));

function source(path: unknown): { path: string; name: string; folder: string } {
  const p = parsePdfPath(path);
  const info = knownSources.get(p);
  if (!info) throw new Error('Statuto non valido: aggiungilo di nuovo.');
  return { path: p, ...info };
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1180,
    height: 820,
    minWidth: 720,
    minHeight: 560,
    title: 'Sblocca PDF',
    show: false,
    backgroundColor: '#e8f5fc',
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: false,
    },
  });

  win.once('ready-to-show', () => win.show());

  // Prima di chiudere lo scassinatore saluta: l'interfaccia avvisa quando ha finito.
  let canClose = false;
  let farewellStarted = false;
  const closeNow = (): void => {
    if (canClose) return;
    canClose = true;
    if (!win.isDestroyed()) win.close();
    if (quitRequested) app.quit();
  };
  win.on('close', (event) => {
    if (canClose || win.webContents.isDestroyed() || win.webContents.isCrashed()) return;
    event.preventDefault();
    if (farewellStarted) return;
    farewellStarted = true;
    ipcMain.once(IPC.closeNow, closeNow);
    win.webContents.send(IPC.farewell);
    setTimeout(closeNow, FAREWELL_TIMEOUT_MS);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  void win.loadFile(join(__dirname, 'index.html'));
  return win;
}

function buildMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: MenuItemConstructorOptions[] = [
    ...(isMac ? [{ role: 'appMenu' as const }] : []),
    {
      label: 'File',
      submenu: [isMac ? { role: 'close', label: 'Chiudi finestra' } : { role: 'quit', label: 'Esci' }],
    },
    {
      label: 'Modifica',
      submenu: [
        { role: 'undo', label: 'Annulla' },
        { role: 'redo', label: 'Ripeti' },
        { type: 'separator' },
        { role: 'cut', label: 'Taglia' },
        { role: 'copy', label: 'Copia' },
        { role: 'paste', label: 'Incolla' },
        { role: 'selectAll', label: 'Seleziona tutto' },
      ],
    },
    {
      label: 'Visualizza',
      submenu: [
        { role: 'resetZoom', label: 'Dimensione reale' },
        { role: 'zoomIn', label: 'Ingrandisci' },
        { role: 'zoomOut', label: 'Riduci' },
        { type: 'separator' },
        { role: 'togglefullscreen', label: 'Schermo intero' },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

/** Chiede dove salvare (proponendo la cartella dello statuto) e restituisce il percorso, o null se annullato. */
async function askTarget(
  win: BrowserWindow | null,
  title: string,
  defaultPath: string,
  filter: Electron.FileFilter,
): Promise<string | null> {
  const options: Electron.SaveDialogOptions = { title, defaultPath, filters: [filter] };
  const choice = win ? await dialog.showSaveDialog(win, options) : await dialog.showSaveDialog(options);
  return choice.canceled || !choice.filePath ? null : choice.filePath;
}

const samePath = (a: string, b: string): boolean =>
  process.platform === 'win32' || process.platform === 'darwin'
    ? resolve(a).toLowerCase() === resolve(b).toLowerCase()
    : resolve(a) === resolve(b);

async function unlock(win: BrowserWindow | null, rawPath: unknown, mode: SaveMode): Promise<SaveResult> {
  const pdf = source(rawPath);
  const suggested = unlockedFileName(pdf.name);
  const target =
    mode === 'beside'
      ? join(pdf.folder, withoutClash(suggested, (n) => existsSync(join(pdf.folder, n))))
      : await askTarget(win, 'Salva il PDF sbloccato', join(pdf.folder, suggested), {
          name: 'Documento PDF',
          extensions: ['pdf'],
        });
  if (!target) return { status: 'cancelled', message: '' };
  if (samePath(target, pdf.path)) {
    return { status: 'error', message: 'Scegli un nome diverso dall’originale: l’originale resta com’è.' };
  }
  try {
    await unlockPdf(pdf.path, target);
    createdFiles.add(target);
    return { status: 'saved', message: `PDF sbloccato salvato in ${target}`, path: target };
  } catch (error) {
    return { status: 'error', message: `Impossibile sbloccare ${pdf.name}: ${errorText(error)}.` };
  }
}

async function saveText(
  win: BrowserWindow | null,
  rawPath: unknown,
  paragraphs: Paragraph[],
  format: TextFormat,
  compact: boolean,
): Promise<SaveResult> {
  const pdf = source(rawPath);
  const filter =
    format === 'docx'
      ? { name: 'Documento Word', extensions: ['docx'] }
      : { name: 'Testo semplice', extensions: ['txt'] };
  const target = await askTarget(
    win,
    format === 'docx' ? 'Salva il testo in Word' : 'Salva il testo',
    join(pdf.folder, textFileName(pdf.name, format)),
    filter,
  );
  if (!target) return { status: 'cancelled', message: '' };
  try {
    if (format === 'docx') {
      await writeFile(target, await paragraphsToDocx(paragraphs, pdf.name.replace(/\.pdf$/i, ''), compact));
    } else {
      // BOM e a capo di Windows: il Blocco note mostra bene accenti e righe.
      await writeFile(target, '\uFEFF' + paragraphsToText(paragraphs, '\r\n', !compact), 'utf8');
    }
    createdFiles.add(target);
    return { status: 'saved', message: `Testo salvato in ${target}`, path: target };
  } catch (error) {
    return { status: 'error', message: `Impossibile salvare il testo: ${errorText(error)}.` };
  }
}

function registerIpc(): void {
  ipcMain.handle(IPC.pickPdfs, async (event) => {
    const win = BrowserWindow.fromWebContents(event.sender);
    const options: Electron.OpenDialogOptions = {
      title: 'Scegli uno o più statuti in PDF',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Documenti PDF', extensions: ['pdf'] }],
    };
    const result = win ? await dialog.showOpenDialog(win, options) : await dialog.showOpenDialog(options);
    return result.canceled ? [] : result.filePaths;
  });

  ipcMain.handle(IPC.analyze, async (_event, rawPath: unknown) => {
    const path = parsePdfPath(rawPath);
    const analysis = await analyzePdf(path);
    knownSources.set(path, { name: analysis.name, folder: analysis.folder });
    return analysis;
  });

  ipcMain.handle(IPC.unlock, (event, path: unknown, mode: unknown) =>
    unlock(BrowserWindow.fromWebContents(event.sender), path, parseSaveMode(mode)),
  );

  ipcMain.handle(IPC.saveText, (event, path: unknown, paragraphs: unknown, format: unknown, compact: unknown) =>
    saveText(
      BrowserWindow.fromWebContents(event.sender),
      path,
      parseParagraphs(paragraphs),
      parseTextFormat(format),
      compact === true,
    ),
  );

  ipcMain.on(IPC.copyText, (_event, text: unknown) => {
    if (typeof text !== 'string' || text.length > MAX_CLIPBOARD_CHARS) return;
    clipboard.writeText(process.platform === 'win32' ? text.replace(/\r?\n/g, '\r\n') : text);
  });

  ipcMain.on(IPC.showInFolder, (_event, path: unknown) => {
    if (isKnownFile(path)) shell.showItemInFolder(path);
  });

  ipcMain.handle(IPC.openFile, async (_event, path: unknown) => {
    if (!isKnownFile(path)) return 'File non valido.';
    return shell.openPath(path);
  });
}

void app.whenReady().then(() => {
  buildMenu();
  registerIpc();
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('before-quit', () => {
  quitRequested = true;
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
