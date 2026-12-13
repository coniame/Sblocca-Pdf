/** Nomi proposti per i file prodotti, ricavati da quello del PDF originale. */

const stripPdf = (name: string): string => name.replace(/\.pdf$/i, '').trim() || 'documento';

export const unlockedFileName = (name: string): string => `${stripPdf(name)} - sbloccato.pdf`;

export const textFileName = (name: string, extension: 'docx' | 'txt'): string =>
  `${stripPdf(name)} - testo.${extension}`;

/**
 * Se `fileName` esiste già, aggiunge un numero progressivo prima dell'estensione:
 * «Contratto - sbloccato.pdf» diventa «Contratto - sbloccato (2).pdf».
 */
export function withoutClash(fileName: string, exists: (candidate: string) => boolean): string {
  if (!exists(fileName)) return fileName;
  const dot = fileName.lastIndexOf('.');
  const stem = dot > 0 ? fileName.slice(0, dot) : fileName;
  const ext = dot > 0 ? fileName.slice(dot) : '';
  for (let n = 2; n < 1000; n++) {
    const candidate = `${stem} (${n})${ext}`;
    if (!exists(candidate)) return candidate;
  }
  throw new Error('troppi file con lo stesso nome nella cartella');
}
