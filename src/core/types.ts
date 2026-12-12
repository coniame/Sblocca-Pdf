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
}

export interface CleanOptions {
  /** Toglie la pagina iniziale del Registro Imprese con dati anagrafici e indice. */
  removeCover: boolean;
  /** Toglie le annotazioni scritte nei margini (es. «All. "A" alla raccolta n. ...»). */
  removeMarginNotes: boolean;
  /** Toglie l'attestazione finale di conformità e bollo. */
  removeCertification: boolean;
}

export const DEFAULT_CLEAN_OPTIONS: CleanOptions = {
  removeCover: true,
  removeMarginNotes: true,
  removeCertification: true,
};

export type ParagraphKind =
  /** Titolo centrato, es. «STATUTO» o «TITOLO I». */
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
  /** Righe della fascia del Registro Imprese tolte. */
  registryLines: number;
  marginNotes: number;
  coverRemoved: boolean;
  certificationRemoved: boolean;
}

export interface CleanResult {
  paragraphs: Paragraph[];
  stats: CleanStats;
}
