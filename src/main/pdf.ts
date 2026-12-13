import { readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { getDocumentProxy } from 'unpdf';
import type { PdfAnalysis, PdfPageText, PdfStatus } from '../core/types';

/** Sotto questa media di caratteri per pagina il PDF è considerato una scansione senza testo. */
const MIN_CHARS_PER_PAGE = 40;
/** Codici di PDF.js: password mancante (1) o sbagliata (2). */
const WRONG_PASSWORD = 2;

interface PasswordError {
  name: string;
  code?: number;
}

const passwordError = (error: unknown): PasswordError | null =>
  error instanceof Error && (error.name === 'PasswordException' || /password/i.test(error.message))
    ? (error as Error & PasswordError)
    : null;

/** Avanzamento della lettura: pagina appena letta e totale. */
export type ProgressListener = (page: number, total: number) => void;

/**
 * Legge il PDF: stato della protezione e testo di ogni pagina con le posizioni.
 * Il blocco della copia non impedisce la lettura: vale solo per i programmi che lo rispettano.
 * Con `password` si aprono anche i PDF che la chiedono.
 */
export async function analyzePdf(path: string, password?: string, onProgress?: ProgressListener): Promise<PdfAnalysis> {
  const base = { path, name: basename(path), folder: dirname(path) };
  const data = new Uint8Array(await readFile(path));

  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(data, { password });
  } catch (error) {
    const pwd = passwordError(error);
    if (pwd) return { ...base, status: 'password', pageCount: 0, pages: [], wrongPassword: pwd.code === WRONG_PASSWORD };
    throw new Error('il file non è un PDF valido o è danneggiato', { cause: error });
  }

  try {
    const permissions = await pdf.getPermissions();
    const pages: PdfPageText[] = [];
    let chars = 0;

    for (let number = 1; number <= pdf.numPages; number++) {
      const page = await pdf.getPage(number);
      const viewport = page.getViewport({ scale: 1 });
      const content = await page.getTextContent();
      // Gli elementi senza «str» sono solo marcatori di struttura, senza testo.
      const items = content.items.flatMap((it) =>
        'str' in it ? [{ str: it.str, x: it.transform[4], y: it.transform[5], width: it.width, height: it.height }] : [],
      );
      chars += items.reduce((sum, it) => sum + it.str.trim().length, 0);
      pages.push({ number, width: viewport.width, height: viewport.height, items });
      page.cleanup();
      onProgress?.(number, pdf.numPages);
    }

    // getPermissions() è null quando il PDF non ha restrizioni; con la password il PDF è comunque protetto.
    const restricted = permissions !== null || password !== undefined;
    const status: PdfStatus =
      chars < pdf.numPages * MIN_CHARS_PER_PAGE ? 'scan' : restricted ? 'locked' : 'free';
    return { ...base, status, pageCount: pdf.numPages, pages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
