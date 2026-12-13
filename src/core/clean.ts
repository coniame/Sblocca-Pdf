import { findBodyColumn, isInMargin, pageLines, type BodyColumn, type Segment } from './layout';
import type { CleanOptions, CleanResult, Paragraph, ParagraphKind, PdfPageText } from './types';

/** Righe di intestazione e piè di pagina dalla forma nota (es. richiesta, archivio, data di aggiornamento, «2 di 17»). */
const REGISTRY_PATTERNS: readonly RegExp[] = [
  /^Richiesta:\s*\S+\s+del\s+\d{1,2}\/\d{1,2}\/\d{4}$/i,
  /^Registro Imprese\s*-\s*Archivio Ufficiale delle\s*C\.?\s*C\.?\s*I\.?\s*A\.?\s*A\.?$/i,
  /^\S+(?:\s+\S+){0,3}\s+aggiornat[oa] al\s+\d{1,2}[-/.]\d{1,2}[-/.]\d{4}$/i,
  /^Codice fiscale:\s*[0-9A-Z]{11,16}$/i,
  /^\d+\s*di\s*\d+$/i,
  /^Pagina\s+\d+\s*(?:di\s*\d+)?$/i,
];

const PART_PATTERN = /^Parte\s+\d+\s*-\s*Protocollo\b/i;

/** Quota della pagina (dal basso) entro cui stanno le fasce in testa e in fondo. */
const TOP_BAND = 0.88;
const BOTTOM_BAND = 0.08;

const ARTICLE_PATTERNS: readonly RegExp[] = [
  // 1) DENOMINAZIONE - La società...   6) FINANZIAMENTI - EMISSIONE TITOLI - I soci...   23) CONSULTAZIONE -
  /^(\d{1,3}\s*[).°]\s*[A-ZÀÈÉÌÒÙ][A-ZÀÈÉÌÒÙ'’,.\s-]*[A-ZÀÈÉÌÒÙ.])\s+-(?:\s+|$)/,
  // Art. 1 - Denominazione / Articolo 1 (Denominazione) / ART. 1
  /^((?:Art\.|Articolo|ART\.|ARTICOLO)\s*\d+(?:\s*(?:bis|ter|quater))?)\b/,
];

const TITLE_PATTERN = /^(?:STATUTO|TITOLO\s+[IVXLC\d]+|CAPO\s+[IVXLC\d]+)\b/;

/** Inizi di riga tipici delle voci di un elenco. */
const ITEM_PATTERN = /^(?:-{1,2}\s|\*|•|[a-z]\s*[.)]\s|\d{1,3}\s*\)|[A-Z]\s+\*\s)/;

const CERTIFICATION_PATTERN =
  /^(?:Imposta di bollo assolta|Copia su supporto informatico conforme|Copia conforme all['’]originale|Certifico (?:io sottoscritto|che la presente))/i;

interface BodyLine {
  text: string;
  left: number;
  right: number;
  y: number;
  page: number;
  column: BodyColumn;
}

interface PageSegments {
  page: PdfPageText;
  segments: Segment[];
}

const repeatKey = (text: string): string => text.replace(/\d+/g, '#').toLowerCase();

function inBand(segment: Segment, page: PdfPageText): boolean {
  return segment.y >= page.height * TOP_BAND || segment.y <= page.height * BOTTOM_BAND;
}

/** Pagina iniziale di riepilogo con i dati anagrafici e l'indice. */
export function isCoverPage(segments: readonly Segment[]): boolean {
  const texts = segments.map((s) => s.text);
  const has = (re: RegExp): boolean => texts.some((t) => re.test(t));
  return has(/^DATI ANAGRAFICI$/i) && (has(/^Indice$/i) || has(/^Numero REA:/i));
}

/** Tratti ripetuti nelle fasce di almeno metà delle pagine: intestazioni e piè di pagina. */
function repeatedBandKeys(pages: readonly PageSegments[]): Set<string> {
  const pagesWithKey = new Map<string, number>();
  for (const { page, segments } of pages) {
    const keys = new Set(segments.filter((s) => inBand(s, page)).map((s) => repeatKey(s.text)));
    for (const key of keys) pagesWithKey.set(key, (pagesWithKey.get(key) ?? 0) + 1);
  }
  const threshold = Math.max(2, Math.ceil(pages.length / 2));
  return new Set([...pagesWithKey].filter(([, n]) => n >= threshold).map(([key]) => key));
}

function classify(kind: ParagraphKind, text: string): Paragraph {
  if (kind !== 'article') return { kind, text };
  for (const pattern of ARTICLE_PATTERNS) {
    const match = pattern.exec(text);
    if (match?.[1]) return { kind, text, heading: match[1].trim() };
  }
  return { kind: 'text', text };
}

function startsArticle(text: string): boolean {
  return ARTICLE_PATTERNS.some((re) => re.test(text));
}

/** Riga corta: finisce prima del bordo destro della colonna, quindi chiude il paragrafo. */
function isShort(line: BodyLine): boolean {
  const width = line.column.right - line.column.left;
  return line.right < line.column.right - width * 0.15;
}

/** Riga centrata e in maiuscolo, come un titolo. */
function isCenteredTitle(line: BodyLine): boolean {
  const width = line.column.right - line.column.left;
  const center = (line.left + line.right) / 2;
  const columnCenter = (line.column.left + line.column.right) / 2;
  return (
    line.left > line.column.left + width * 0.15 &&
    Math.abs(center - columnCenter) < width * 0.12 &&
    line.text === line.text.toUpperCase() &&
    /[A-Z]/.test(line.text)
  );
}

const endsSentence = (text: string): boolean => /[.;:!?]["'’”»)]*$/.test(text);
const startsUpper = (text: string): boolean => /^["'“«(]*[A-ZÀÈÉÌÒÙ]/.test(text);

/** Decide se la riga `next` apre un nuovo paragrafo dopo `prev`. */
function breaksBefore(prev: BodyLine, next: BodyLine): boolean {
  if (startsArticle(next.text) || TITLE_PATTERN.test(next.text) || isCenteredTitle(next) || isCenteredTitle(prev)) {
    return true;
  }
  if (prev.page === next.page && prev.y - next.y > prev.column.lineGap * 1.7) return true;
  if (isShort(prev)) return true;
  if (ITEM_PATTERN.test(next.text) && endsSentence(prev.text)) return true;
  return endsSentence(prev.text) && startsUpper(next.text);
}

/** Unisce due righe dello stesso paragrafo, ricucendo le parole spezzate col trattino. */
function joinLines(text: string, next: string): string {
  if (/[A-Za-zÀ-ÿ]-$/.test(text) && /^[a-zà-ÿ]/.test(next)) return text.slice(0, -1) + next;
  return `${text} ${next}`;
}

function kindOf(line: BodyLine): ParagraphKind {
  if (TITLE_PATTERN.test(line.text) || isCenteredTitle(line)) return 'title';
  if (startsArticle(line.text)) return 'article';
  if (ITEM_PATTERN.test(line.text)) return 'item';
  return 'text';
}

/**
 * Ricava il testo pulito di un PDF: toglie intestazioni e piè di pagina, la copertina e le annotazioni
 * a margine, poi ricuce le righe in paragrafi mantenendo la numerazione degli articoli.
 */
export function cleanText(pages: readonly PdfPageText[], options: CleanOptions): CleanResult {
  if (options.raw) return rawText(pages);
  const pageSegments: PageSegments[] = pages.map((page) => ({ page, segments: pageLines(page).flat() }));
  const repeated = repeatedBandKeys(pageSegments);
  const partLabels = new Set<string>();

  let headerLines = 0;
  let marginNotes = 0;
  let coverRemoved = false;
  const lines: BodyLine[] = [];
  const partStarts = new Map<number, string>();
  /** Colonna dell'ultima pagina riconosciuta: vale anche per le pagine con poche righe. */
  let lastColumn: BodyColumn | null = null;

  for (const { page, segments } of pageSegments) {
    if (options.removeCover && page.number === pages[0]?.number && isCoverPage(segments)) {
      coverRemoved = true;
      continue;
    }

    const body: Segment[] = [];
    for (const segment of segments) {
      if (!inBand(segment, page)) {
        body.push(segment);
        continue;
      }
      if (PART_PATTERN.test(segment.text)) {
        partLabels.add(segment.text);
        if (!partStarts.has(lines.length)) partStarts.set(lines.length, segment.text);
        headerLines++;
      } else if (REGISTRY_PATTERNS.some((re) => re.test(segment.text)) || repeated.has(repeatKey(segment.text))) {
        headerLines++;
      } else {
        body.push(segment);
      }
    }

    const column: BodyColumn | null = findBodyColumn(body) ?? lastColumn;
    lastColumn = column;
    for (const segment of body) {
      if (column && options.removeMarginNotes && isInMargin(segment, column)) {
        marginNotes++;
        continue;
      }
      const fallback = { left: segment.left, right: segment.right, lineGap: segment.size * 1.4 };
      lines.push({ ...segment, page: page.number, column: column ?? fallback });
    }
  }

  const paragraphs: Paragraph[] = [];
  let current: { kind: ParagraphKind; text: string } | null = null;
  let prev: BodyLine | null = null;
  const showParts = partLabels.size > 1;

  const flush = (): void => {
    if (current) paragraphs.push(classify(current.kind, current.text));
    current = null;
  };

  lines.forEach((line, index) => {
    const part = partStarts.get(index);
    if (part && showParts) {
      flush();
      paragraphs.push({ kind: 'title', text: part });
      prev = null;
    }
    if (current && prev && !breaksBefore(prev, line)) {
      current.text = joinLines(current.text, line.text);
    } else {
      flush();
      current = { kind: kindOf(line), text: line.text };
    }
    prev = line;
  });
  flush();

  let certificationRemoved = false;
  let result = paragraphs;
  if (options.removeCertification) {
    const start = paragraphs.findIndex(
      (p, i) => i >= Math.floor(paragraphs.length * 0.6) && CERTIFICATION_PATTERN.test(p.text),
    );
    if (start > 0) {
      result = paragraphs.slice(0, start);
      certificationRemoved = true;
    }
  }

  return {
    paragraphs: result,
    stats: {
      pages: pages.length,
      articles: result.filter((p) => p.kind === 'article').length,
      headerLines,
      marginNotes,
      coverRemoved,
      certificationRemoved,
    },
  };
}

/** Testo così com'è: una riga del PDF per paragrafo, senza togliere né ricucire nulla. */
export function rawText(pages: readonly PdfPageText[]): CleanResult {
  const paragraphs: Paragraph[] = pages.flatMap((page) =>
    pageLines(page).map((line) => ({ kind: 'text' as const, text: line.map((s) => s.text).join(' ') })),
  );
  return {
    paragraphs,
    stats: {
      pages: pages.length,
      articles: 0,
      headerLines: 0,
      marginNotes: 0,
      coverRemoved: false,
      certificationRemoved: false,
    },
  };
}

/**
 * Testo semplice: un paragrafo per riga, con una riga vuota prima di titoli e articoli.
 * Con `blankLines` falso le righe vuote non ci sono: restano solo gli a capo tra i paragrafi.
 */
export function paragraphsToText(paragraphs: readonly Paragraph[], newline = '\n', blankLines = true): string {
  const out: string[] = [];
  paragraphs.forEach((p, i) => {
    const spaced = p.kind === 'title' || p.kind === 'article' || paragraphs[i - 1]?.kind === 'title';
    if (blankLines && i > 0 && spaced) out.push('');
    out.push(p.text);
  });
  return out.join(newline) + (out.length > 0 ? newline : '');
}
