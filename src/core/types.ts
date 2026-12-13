/** Un pezzo di testo del PDF con la sua posizione (punti PDF, origine in basso a sinistra). */
export interface PdfTextItem {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Testo di una pagina del PDF. */
export interface PdfPageText {
  number: number;
  width: number;
  height: number;
  items: PdfTextItem[];
}

/** Stato del PDF letto. */
export type PdfStatus =
  /** Si apre, ma copia (e di solito modifica) vietate: si sblocca. */
  | 'locked'
  /** Nessuna protezione: il testo si copia già. */
  | 'free'
  /** Serve una password anche solo per aprirlo. */
  | 'password'
  /** Non contiene testo: è una scansione. */
  | 'scan';

export interface PdfAnalysis {
  path: string;
  name: string;
  folder: string;
  status: PdfStatus;
  pageCount: number;
  /** Pagine con il testo e le posizioni: vuoto se il PDF chiede la password. */
  pages: PdfPageText[];
  /** Vero se la password data non era quella giusta. */
  wrongPassword?: boolean;
}

export interface CleanOptions {
  /** Testo così com'è, riga per riga: nessuna pulizia e nessuna ricucitura. */
  raw: boolean;
  /** Toglie la pagina iniziale di riepilogo con dati anagrafici e indice. */
  removeCover: boolean;
  /** Toglie le annotazioni scritte nei margini, fuori dalla colonna del testo. */
  removeMarginNotes: boolean;
  /** Toglie l'attestazione finale di conformità e bollo. */
  removeCertification: boolean;
}

export const DEFAULT_CLEAN_OPTIONS: CleanOptions = {
  raw: false,
  removeCover: true,
  removeMarginNotes: true,
  removeCertification: true,
};

export type ParagraphKind =
  /** Titolo centrato, es. «TITOLO I». */
  | 'title'
  /** Inizio di un articolo, es. «1) DENOMINAZIONE - ...». */
  | 'article'
  /** Voce di un elenco, es. «- trasporto natanti;». */
  | 'item'
  | 'text';

export interface Paragraph {
  kind: ParagraphKind;
  text: string;
  /** Per gli articoli: la parte iniziale da mettere in grassetto, es. «1) DENOMINAZIONE». */
  heading?: string;
}

export interface CleanStats {
  pages: number;
  articles: number;
  /** Righe di intestazione e piè di pagina tolte. */
  headerLines: number;
  marginNotes: number;
  coverRemoved: boolean;
  certificationRemoved: boolean;
}

/** Parola riconosciuta dall'OCR, in pixel dell'immagine (origine in alto a sinistra). */
export interface OcrWord {
  text: string;
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Riga riconosciuta dall'OCR: le sue parole, nell'ordine di lettura. */
export interface OcrLine {
  words: OcrWord[];
  /** Fondo della riga, in pixel: tutte le parole stanno su questa altezza. */
  bottom: number;
}

export interface CleanResult {
  paragraphs: Paragraph[];
  stats: CleanStats;
}
