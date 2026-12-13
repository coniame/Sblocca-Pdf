import type { CleanResult, PdfAnalysis, PdfPageText, PdfStatus } from '../core/types';

export type FileState = PdfStatus | 'loading' | 'error';

/** Un PDF nell'elenco, con tutto ciò che il programma ne sa. */
export interface Entry {
  path: string;
  name: string;
  state: FileState;
  analysis?: PdfAnalysis;
  /** Password con cui il PDF è stato aperto. */
  password?: string;
  /** La password provata non era giusta. */
  wrongPassword?: boolean;
  /** Pagine lette con l'OCR, per le scansioni. */
  ocrPages?: PdfPageText[];
  /** Avanzamento della lettura o dell'OCR. */
  progress?: { page: number; total: number; ocr: boolean };
  /** Intervallo di pagine scritto dall'utente (vuoto: tutte). */
  range: string;
  /** Testo pulito calcolato con le opzioni correnti; si ricalcola solo quando serve. */
  clean?: CleanResult;
  error?: string;
  /** Ultimo PDF sbloccato salvato. */
  unlockedPath?: string;
}

/** Pagine da cui ricavare il testo: quelle del PDF, oppure quelle lette con l'OCR. */
export function textPages(entry: Entry): PdfPageText[] | undefined {
  if (entry.state === 'locked' || entry.state === 'free') return entry.analysis?.pages;
  if (entry.state === 'scan') return entry.ocrPages;
  return undefined;
}

/** PDF con un blocco da togliere e non ancora sbloccato. */
export const isPendingUnlock = (e: Entry): boolean => (e.state === 'locked' || e.state === 'scan') && !e.unlockedPath;
