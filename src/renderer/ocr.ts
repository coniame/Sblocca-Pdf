import { getDocumentProxy } from 'unpdf';
import type { SbloccaApi } from '../core/api';
import { ocrPage } from '../core/pages';
import type { PdfPageText } from '../core/types';

/** Risoluzione delle pagine per l'OCR: 2 volte i punti PDF, circa 150 dpi. */
const OCR_SCALE = 2;

async function renderPage(pdf: Awaited<ReturnType<typeof getDocumentProxy>>, number: number) {
  const page = await pdf.getPage(number);
  try {
    const viewport = page.getViewport({ scale: OCR_SCALE });
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(viewport.width);
    canvas.height = Math.ceil(viewport.height);
    const context = canvas.getContext('2d');
    if (!context) throw new Error('impossibile disegnare la pagina');
    // Fondo bianco: l'OCR legge meglio il nero su bianco che su trasparente.
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, canvas.width, canvas.height);
    await page.render({ canvas, canvasContext: context, viewport }).promise;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (!blob) throw new Error('impossibile disegnare la pagina');
    return { png: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height };
  } finally {
    page.cleanup();
  }
}

/**
 * Riconosce il testo di una scansione: disegna ogni pagina e la passa all'OCR del processo principale.
 * Il risultato ha la stessa forma del testo letto da un PDF, così la pulizia funziona uguale.
 */
export async function recognizePdf(
  api: SbloccaApi,
  path: string,
  password: string | undefined,
  onPage: (page: number, total: number) => void,
): Promise<PdfPageText[]> {
  const pdf = await getDocumentProxy(await api.readPdf(path), { password });
  try {
    const pages: PdfPageText[] = [];
    for (let number = 1; number <= pdf.numPages; number++) {
      onPage(number, pdf.numPages);
      const image = await renderPage(pdf, number);
      const lines = await api.ocrPage(image.png);
      pages.push(ocrPage(number, lines, image, OCR_SCALE));
    }
    return pages;
  } finally {
    await pdf.loadingTask.destroy();
  }
}
