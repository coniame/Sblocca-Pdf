import { readdir, stat } from 'node:fs/promises';
import { join } from 'node:path';

/** Limiti della ricerca nelle cartelle trascinate: abbastanza per un archivio, non per tutto il disco. */
const MAX_DEPTH = 4;
const MAX_FILES = 500;

const isPdfName = (name: string): boolean => /\.pdf$/i.test(name);

/** Restituisce i PDF trovati: i file così come sono, le cartelle esplorate fino a MAX_DEPTH livelli. */
export async function expandToPdfs(paths: readonly string[]): Promise<string[]> {
  const found: string[] = [];

  async function visit(path: string, depth: number): Promise<void> {
    if (found.length >= MAX_FILES) return;
    const info = await stat(path).catch(() => null);
    if (!info) return;
    if (info.isFile()) {
      if (isPdfName(path)) found.push(path);
      return;
    }
    if (!info.isDirectory() || depth > MAX_DEPTH) return;
    const children = await readdir(path, { withFileTypes: true }).catch(() => []);
    const sorted = children
      .filter((c) => !c.name.startsWith('.') && (c.isDirectory() || (c.isFile() && isPdfName(c.name))))
      .sort((a, b) => a.name.localeCompare(b.name, 'it', { numeric: true }));
    for (const child of sorted) await visit(join(path, child.name), depth + 1);
  }

  for (const path of paths) await visit(path, 0);
  return found;
}
