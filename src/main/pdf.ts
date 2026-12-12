import { readFile } from 'node:fs/promises';
import { basename, dirname } from 'node:path';
import { getDocumentProxy } from 'unpdf';
import type { PdfAnalysis, PdfPageText, PdfStatus } from '../core/types';

/** Sotto questa media di caratteri per pagina il PDF è considerato una scansione senza testo. */
const MIN_CHARS_PER_PAGE = 40;

const isPasswordError = (error: unknown): boolean =>
  error instanceof Error && (error.name === 'PasswordException' || /password/i.test(error.message));

/**
 * Legge il PDF: stato della protezione e testo di ogni pagina con le posizioni.
 * Il blocco della copia non impedisce la lettura: vale solo per i programmi che lo rispettano.
 */
export async function analyzePdf(path: string): Promise<PdfAnalysis> {
  const base = { path, name: basename(path), folder: dirname(path) };
  const data = new Uint8Array(await readFile(path));

  let pdf: Awaited<ReturnType<typeof getDocumentProxy>>;
  try {
    pdf = await getDocumentProxy(data);
  } catch (error) {
    if (isPasswordError(error)) return { ...base, status: 'password', pageCount: 0, pages: [] };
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
    }

    // getPermissions() è null quando il PDF non ha restrizioni.
    const status: PdfStatus =
      chars < pdf.numPages * MIN_CHARS_PER_PAGE ? 'scan' : permissions === null ? 'free' : 'locked';
    return { ...base, status, pageCount: pdf.numPages, pages };
  } finally {
    await pdf.loadingTask.destroy();
  }
}
