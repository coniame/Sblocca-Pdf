import type { PdfPageText, PdfTextItem } from '../src/core/types';

export const PAGE_WIDTH = 595;
export const PAGE_HEIGHT = 842;
const BODY_LEFT = 100;
const BODY_RIGHT = 420;
const LINE_GAP = 12;

/** Riga del corpo del testo: piena fino al margine destro, oppure più corta con `right`. */
export function bodyLine(text: string, y: number, options: { x?: number; right?: number } = {}): PdfTextItem {
  const x = options.x ?? BODY_LEFT;
  const right = options.right ?? BODY_RIGHT;
  return { str: text, x, y, width: right - x, height: 8.4 };
}

/** Elemento libero in qualsiasi punto della pagina (fasce, note a margine). */
export function item(text: string, x: number, y: number, width = text.length * 4.5, height = 7): PdfTextItem {
  return { str: text, x, y, width, height };
}

/** Fascia del Registro Imprese come compare in testa e in fondo a ogni pagina. */
export function registryBand(page: number, total: number): PdfTextItem[] {
  return [
    item('Richiesta: AB12CD34 del 18/02/2025', 26, 819),
    item('Registro Imprese - Archivio Ufficiale delle C.C.I.A.A.', 26, 811),
    item('Statuto aggiornato al 23-06-2022', 26, 803),
    item('ESEMPIO S.R.L.', 507, 817, 60, 9),
    item('Codice fiscale: 01234567890', 452, 807, 116, 9),
    item(String(page), 514, 18, 6, 10),
    item('di', 531, 18, 7, 9),
    item(String(total), 541, 18, 11, 10),
  ];
}

/**
 * Pagina con il corpo del testo: ogni riga è una stringa; quelle che iniziano con «<» sono corte
 * (ultima riga di un paragrafo).
 */
export function page(number: number, total: number, lines: readonly string[], extra: PdfTextItem[] = []): PdfPageText {
  const body = lines.map((raw, i) => {
    const short = raw.startsWith('<');
    const text = short ? raw.slice(1) : raw;
    return bodyLine(text, 700 - i * LINE_GAP, short ? { right: BODY_LEFT + text.length * 4 } : {});
  });
  return { number, width: PAGE_WIDTH, height: PAGE_HEIGHT, items: [...registryBand(number, total), ...body, ...extra] };
}
