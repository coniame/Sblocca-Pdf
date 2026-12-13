import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { app, screen, type BrowserWindow, type Rectangle } from 'electron';

interface WindowState {
  bounds: Rectangle;
  maximized: boolean;
}

const file = (): string => join(app.getPath('userData'), 'finestra.json');

const isRect = (r: unknown): r is Rectangle =>
  typeof r === 'object' &&
  r !== null &&
  ['x', 'y', 'width', 'height'].every((k) => Number.isFinite((r as Record<string, unknown>)[k]));

/** Ultima posizione della finestra, se sta ancora su uno schermo collegato. */
export function loadWindowState(): WindowState | null {
  try {
    const saved = JSON.parse(readFileSync(file(), 'utf8')) as Partial<WindowState>;
    if (!isRect(saved.bounds)) return null;
    const bounds = saved.bounds;
    const visible = screen.getAllDisplays().some(({ workArea: a }) =>
      bounds.x < a.x + a.width && bounds.x + bounds.width > a.x && bounds.y < a.y + a.height && bounds.y + bounds.height > a.y,
    );
    return visible ? { bounds, maximized: saved.maximized === true } : null;
  } catch {
    return null;
  }
}

/** Ricorda dimensione e posizione della finestra alla chiusura. */
export function trackWindowState(win: BrowserWindow): void {
  win.on('close', () => {
    const state: WindowState = { bounds: win.getNormalBounds(), maximized: win.isMaximized() };
    try {
      writeFileSync(file(), JSON.stringify(state));
    } catch {
      // Posizione non salvabile: alla prossima apertura la finestra torna al centro.
    }
  });
}
