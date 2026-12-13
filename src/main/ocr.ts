import { dirname, join } from 'node:path';
import { createWorker, OEM, type Worker } from 'tesseract.js';
import type { OcrLine } from '../core/types';

/**
 * Nell'app installata i moduli dell'OCR stanno fuori dall'archivio asar (app.asar.unpacked):
 * il worker di Tesseract li carica da disco e non saprebbe leggerli dentro l'archivio.
 */
const unpacked = (path: string): string => path.replace(/app\.asar([\\/])/, 'app.asar.unpacked$1');

const packageDir = (name: string): string => unpacked(dirname(require.resolve(`${name}/package.json`)));

/*
 * Nota per il pacchetto: in Node Tesseract carica sempre le varianti «non lstm» di tesseract.js-core
 * (src/worker-script/node/getCore.js), quindi package.json esclude le varianti «lstm».
 */

/** Se una pagina non finisce entro questo tempo, l'OCR si è bloccato: meglio dirlo che aspettare per sempre. */
const PAGE_TIMEOUT_MS = 120_000;

let workerReady: Promise<Worker> | null = null;

function worker(): Promise<Worker> {
  workerReady ??= createWorker('ita', OEM.LSTM_ONLY, {
    workerPath: join(packageDir('tesseract.js'), 'src', 'worker-script', 'node', 'index.js'),
    // Lingua italiana inclusa nel programma: l'OCR funziona senza internet.
    langPath: join(packageDir('@tesseract.js-data/ita'), '4.0.0_best_int'),
    cacheMethod: 'none',
    gzip: true,
    // Senza questo gestore un errore del worker chiuderebbe il programma.
    errorHandler: () => undefined,
  }).catch((error: unknown) => {
    workerReady = null;
    throw error;
  });
  return workerReady;
}

/** Riconosce il testo di un'immagine di pagina (PNG): righe con le parole e le loro posizioni in pixel. */
function withTimeout<T>(task: Promise<T>): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      void stopOcr();
      reject(new Error('l’OCR non risponde'));
    }, PAGE_TIMEOUT_MS);
  });
  return Promise.race([task, timeout]).finally(() => clearTimeout(timer));
}

export async function recognizePage(png: Uint8Array): Promise<OcrLine[]> {
  const { data } = await withTimeout(
    worker().then((engine) => engine.recognize(Buffer.from(png), {}, { blocks: true, text: false })),
  );
  return (data.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) =>
      paragraph.lines.map((line) => ({
        bottom: line.bbox.y1,
        words: line.words
          .filter((w) => w.text.trim() !== '')
          .map((w) => ({ text: w.text.trim(), x0: w.bbox.x0, y0: w.bbox.y0, x1: w.bbox.x1, y1: w.bbox.y1 })),
      })),
    ),
  ).filter((line) => line.words.length > 0);
}

/** Chiude il worker dell'OCR, se è stato avviato. */
export async function stopOcr(): Promise<void> {
  const ready = workerReady;
  workerReady = null;
  if (ready) await (await ready).terminate().catch(() => undefined);
}
