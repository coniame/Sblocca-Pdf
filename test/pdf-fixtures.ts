import createQpdf from '@neslinesli93/qpdf-wasm';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** PDF minimale con una riga di testo per pagina, scritto a mano: niente documenti reali nei test. */
export function simplePdf(lines: readonly string[]): Uint8Array {
  const pages = lines.length;
  const objects: string[] = [];
  objects.push('<< /Type /Catalog /Pages 2 0 R >>');
  const kids = lines.map((_, i) => `${4 + i * 2} 0 R`).join(' ');
  objects.push(`<< /Type /Pages /Kids [${kids}] /Count ${pages} >>`);
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  lines.forEach((line, i) => {
    const stream = `BT /F1 12 Tf 72 720 Td (${line.replace(/[()\\]/g, '\\$&')}) Tj ET`;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R >> >> /Contents ${5 + i * 2} 0 R >>`,
    );
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let out = '%PDF-1.4\n';
  const offsets: number[] = [];
  objects.forEach((body, i) => {
    offsets.push(out.length);
    out += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  out += offsets.map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('');
  out += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return new TextEncoder().encode(out);
}

/** Cifra il PDF con qpdf: `userPassword` vuota vuol dire «si apre, ma copia vietata». */
export async function encryptPdf(pdf: Uint8Array, userPassword: string): Promise<Uint8Array> {
  const qpdf = await createQpdf({ locateFile: () => require.resolve('@neslinesli93/qpdf-wasm/dist/qpdf.wasm') });
  const fs = qpdf.FS as typeof qpdf.FS & { writeFile(p: string, d: Uint8Array): void };
  fs.writeFile('/in.pdf', pdf);
  const code = qpdf.callMain(['--encrypt', userPassword, 'proprietario', '256', '--extract=n', '--', '/in.pdf', '/out.pdf']);
  if (code !== 0) throw new Error(`qpdf: codice ${code}`);
  return fs.readFile('/out.pdf');
}

/** Scrive i file in una cartella temporanea nuova e ne restituisce il percorso. */
export function tempFolder(files: Record<string, Uint8Array>): string {
  const dir = mkdtempSync(join(tmpdir(), 'sblocca-pdf-'));
  for (const [name, data] of Object.entries(files)) writeFileSync(join(dir, name), data);
  return dir;
}
