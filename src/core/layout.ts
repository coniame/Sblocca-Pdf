import type { PdfPageText, PdfTextItem } from './types';

/** Un tratto di riga continuo: le parole vicine sulla stessa altezza, senza grandi vuoti in mezzo. */
export interface Segment {
  text: string;
  left: number;
  right: number;
  y: number;
  /** Altezza del carattere più grande del tratto. */
  size: number;
}

/** Riga di testo della pagina, divisa in tratti dove c'è un grande vuoto (es. testo e nota a margine). */
export type Line = Segment[];

const SAME_LINE_TOLERANCE = 2.5;

/** Raggruppa i pezzi di testo della pagina in righe, dall'alto in basso, e ogni riga in tratti. */
export function pageLines(page: PdfPageText): Line[] {
  const items = page.items.filter((it) => it.str !== '' && Number.isFinite(it.x) && Number.isFinite(it.y));
  const sorted = [...items].sort((a, b) => b.y - a.y || a.x - b.x);

  const rows: PdfTextItem[][] = [];
  let rowY = Number.NaN;
  for (const item of sorted) {
    const tolerance = Math.max(SAME_LINE_TOLERANCE, item.height * 0.3);
    const row = rows.at(-1);
    if (row && Math.abs(rowY - item.y) <= tolerance) {
      row.push(item);
    } else {
      rows.push([item]);
      rowY = item.y;
    }
  }

  return rows
    .map((row) => splitSegments(row.sort((a, b) => a.x - b.x)))
    .filter((line) => line.length > 0);
}

function splitSegments(row: PdfTextItem[]): Segment[] {
  const segments: Segment[] = [];
  let current: PdfTextItem[] = [];
  let currentRight = Number.NEGATIVE_INFINITY;

  const flush = (): void => {
    const segment = toSegment(current);
    if (segment) segments.push(segment);
    current = [];
  };

  for (const item of row) {
    const size = Math.max(item.height, 6);
    const gap = item.x - currentRight;
    if (current.length > 0 && gap > Math.max(18, size * 2.5)) flush();
    current.push(item);
    currentRight = current.length === 1 ? item.x + item.width : Math.max(currentRight, item.x + item.width);
  }
  flush();
  return segments;
}

function toSegment(items: PdfTextItem[]): Segment | null {
  let text = '';
  let prevRight = Number.NaN;
  let left = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let size = 0;

  for (const item of items) {
    const gap = item.x - prevRight;
    const needsSpace =
      text !== '' && !/\s$/.test(text) && !/^\s/.test(item.str) && gap > Math.max(item.height, 6) * 0.2;
    text += (needsSpace ? ' ' : '') + item.str;
    prevRight = item.x + item.width;
    if (item.str.trim() !== '') {
      left = Math.min(left, item.x);
      right = Math.max(right, item.x + item.width);
      size = Math.max(size, item.height);
    }
  }

  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean === '') return null;
  return { text: clean, left, right, y: items[0]?.y ?? 0, size };
}

/** Margini del testo principale della pagina. */
export interface BodyColumn {
  left: number;
  right: number;
  /** Distanza abituale tra una riga e la successiva. */
  lineGap: number;
}

/**
 * Trova la colonna del testo principale: il margine sinistro più frequente e il bordo destro
 * delle righe piene. Restituisce null se la pagina ha troppo poco testo per capirlo.
 */
export function findBodyColumn(segments: readonly Segment[]): BodyColumn | null {
  const textual = segments.filter((s) => s.text.length >= 3);
  if (textual.length < 4) return null;

  const counts = new Map<number, number>();
  for (const s of textual) {
    const key = Math.round(s.left);
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  let left = 0;
  let best = -1;
  for (const [key, count] of counts) {
    // A parità di frequenza vince il margine più a sinistra.
    if (count > best || (count === best && key < left)) {
      left = key;
      best = count;
    }
  }

  const aligned = textual.filter((s) => Math.abs(s.left - left) <= 4).map((s) => s.right).sort((a, b) => a - b);
  // `aligned` contiene almeno la riga che ha dato il margine sinistro.
  const right = aligned[Math.min(aligned.length - 1, Math.floor(aligned.length * 0.9))] ?? left;

  const ys = [...new Set(textual.map((s) => Math.round(s.y * 10) / 10))].sort((a, b) => b - a);
  const gaps = ys
    .slice(1)
    .map((y, i) => (ys[i] ?? y) - y)
    .filter((g) => g > 0)
    .sort((a, b) => a - b);
  const lineGap = gaps[Math.floor(gaps.length / 2)] ?? 12;

  return { left, right, lineGap };
}

/** Un tratto sta nel margine se comincia oltre il bordo destro del testo o finisce prima di quello sinistro. */
export function isInMargin(segment: Segment, column: BodyColumn): boolean {
  return segment.left > column.right + 4 || segment.right < column.left - 4;
}
