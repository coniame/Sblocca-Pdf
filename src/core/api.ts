import type { OcrLine, Paragraph, PdfAnalysis } from './types';

/** Canali IPC tra interfaccia e processo principale. */
export const IPC = {
  pickPdfs: 'dialog:pick-pdfs',
  allowDropped: 'file:allow-dropped',
  expandPaths: 'file:expand',
  analyze: 'pdf:analyze',
  progress: 'pdf:progress',
  readPdf: 'pdf:read',
  ocrPage: 'pdf:ocr-page',
  unlock: 'pdf:unlock',
  saveText: 'text:save',
  copyText: 'clipboard:write',
  showInFolder: 'file:show-in-folder',
  openFile: 'file:open',
  farewell: 'app:farewell',
  closeNow: 'app:close-now',
} as const;

/** «ask» chiede dove salvare; «beside» salva accanto all'originale senza chiedere (sblocco di più file). */
export type SaveMode = 'ask' | 'beside';

export type TextFormat = 'docx' | 'txt';

export interface SaveResult {
  status: 'saved' | 'cancelled' | 'error';
  /** Messaggio per l'utente (vuoto se annullato). */
  message: string;
  /** Percorso del file creato. */
  path?: string;
}

/** API esposta all'interfaccia tramite il preload (`window.sblocca`). */
export interface SbloccaApi {
  /** Dialogo di scelta: restituisce i PDF scelti. */
  pickPdfs(): Promise<string[]>;
  /** PDF contenuti nei file e nelle cartelle trascinati nella finestra. */
  expandPaths(paths: string[]): Promise<string[]>;
  /** Legge il PDF: stato della protezione e testo con le posizioni; `password` per i PDF che la chiedono. */
  analyze(path: string, password?: string): Promise<PdfAnalysis>;
  /** Avanzamento della lettura di un PDF. */
  onProgress(listener: (path: string, page: number, total: number) => void): void;
  /** Contenuto del PDF, per disegnarne le pagine prima dell'OCR. */
  readPdf(path: string): Promise<Uint8Array>;
  /** Riconosce il testo dell'immagine di una pagina. */
  ocrPage(png: Uint8Array): Promise<OcrLine[]>;
  /** Salva una copia del PDF senza restrizioni. */
  unlock(path: string, mode: SaveMode): Promise<SaveResult>;
  /** Salva il testo pulito in Word o in testo semplice; con `compact` senza righe vuote. */
  saveText(path: string, paragraphs: Paragraph[], format: TextFormat, compact: boolean): Promise<SaveResult>;
  copyText(text: string): void;
  showInFolder(path: string): void;
  /** Restituisce un messaggio d'errore, oppure una stringa vuota se il file è stato aperto. */
  openFile(path: string): Promise<string>;
  /** Percorso su disco di un file trascinato nella finestra. */
  pathForFile(file: File): string;
  /** Chiamata quando il programma sta per chiudersi: è il momento di salutare. */
  onFarewell(listener: () => void): void;
  /** Saluto finito: il programma può chiudersi. */
  closeNow(): void;
}
