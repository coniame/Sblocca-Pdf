import { readFile, writeFile } from 'node:fs/promises';
import createQpdf, { type QpdfInstance } from '@neslinesli93/qpdf-wasm';

let qpdfReady: Promise<QpdfInstance> | null = null;

function qpdf(): Promise<QpdfInstance> {
  qpdfReady ??= createQpdf({ locateFile: () => require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') });
  return qpdfReady;
}

/** Codici d'uscita di qpdf: 0 riuscito, 3 riuscito con avvisi. */
const QPDF_OK = new Set([0, 3]);
let jobCounter = 0;

/**
 * Toglie le restrizioni del PDF (copia, stampa, modifica) con qpdf, senza toccare il contenuto.
 * Per i PDF che chiedono una password di apertura serve `password`: la copia salvata non la chiede più.
 * Il file originale non viene modificato.
 */
export async function unlockPdf(source: string, target: string, password?: string): Promise<void> {
  const engine = await qpdf();
  const job = ++jobCounter;
  const input = `/in-${job}.pdf`;
  const output = `/out-${job}.pdf`;
  const fs = engine.FS as typeof engine.FS & {
    writeFile(path: string, data: Uint8Array): void;
    unlink(path: string): void;
  };

  fs.writeFile(input, new Uint8Array(await readFile(source)));
  try {
    let code: number;
    try {
      const args = password === undefined ? ['--decrypt'] : [`--password=${password}`, '--decrypt'];
      code = engine.callMain([...args, input, output]);
    } catch (error) {
      throw new Error('qpdf si è fermato: il PDF potrebbe essere danneggiato', { cause: error });
    }
    if (!QPDF_OK.has(code)) throw new Error(
        password === undefined ? 'il PDF è danneggiato o non si apre senza password' : 'il PDF è danneggiato o la password non è giusta',
      );
    await writeFile(target, fs.readFile(output));
  } finally {
    for (const path of [input, output]) {
      try {
        fs.unlink(path);
      } catch {
        // Il file temporaneo non c'è: niente da pulire.
      }
    }
  }
}
