import type { OcrLine, PdfPageText, PdfTextItem } from './types';

/** Intervallo di pagine scelto dall'utente; i limiti mancanti valgono «dalla prima» e «fino all'ultima». */
export interface PageRange {
  from?: number;
  to?: number;
}

/** Tiene solo le pagine dell'intervallo, contando dalla prima pagina del PDF (1). */
export function selectPages(pages: readonly PdfPageText[], range: PageRange): PdfPageText[] {
  const from = range.from ?? 1;
  const to = range.to ?? Number.POSITIVE_INFINITY;
  return pages.filter((p) => p.number >= from && p.number <= to);
}

/**
 * Legge un intervallo scritto dall'utente: «3», «3-7», «3-», «-7». Restituisce null se non è valido.
 * Una stringa vuota vale «tutte le pagine».
 */
export function parsePageRange(input: string, pageCount: number): PageRange | null {
  const text = input.replace(/\s+/g, '');
  if (text === '') return {};
  const match = /^(\d*)(?:-(\d*))?$/.exec(text);
  if (!match || (match[1] === '' && (match[2] ?? '') === '')) return null;
  const from = match[1] ? Number(match[1]) : undefined;
  const to = match[2] === undefined ? from : match[2] ? Number(match[2]) : undefined;
  const inBounds = (n: number | undefined): boolean => n === undefined || (n >= 1 && n <= pageCount);
  if (!inBounds(from) || !inBounds(to) || (from !== undefined && to !== undefined && from > to)) return null;
  return { from, to };
}

/**
 * Converte le righe dell'OCR di una pagina, in pixel, in testo con le posizioni in punti PDF,
 * così che la pulizia lavori allo stesso modo sui PDF di testo e sulle scansioni.
 */
export function ocrPage(
  number: number,
  lines: readonly OcrLine[],
  image: { width: number; height: number },
  scale: number,
): PdfPageText {
  const items: PdfTextItem[] = lines.flatMap((line) =>
    line.words.map((word, i) => ({
      // Lo spazio dopo la parola tiene separate le parole anche quando l'OCR le stringe.
      str: i < line.words.length - 1 ? `${word.text} ` : word.text,
      x: word.x0 / scale,
      y: (image.height - line.bottom) / scale,
      width: (word.x1 - word.x0) / scale,
      height: (word.y1 - word.y0) / scale,
    })),
  );
  return { number, width: image.width / scale, height: image.height / scale, items };
}
