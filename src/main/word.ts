import { AlignmentType, Document, Packer, Paragraph as DocParagraph, TextRun } from 'docx';
import type { Paragraph } from '../core/types';

const FONT = 'Times New Roman';
/** Mezzi punti: 24 = 12 pt. */
const SIZE = 24;

function toDocParagraph(p: Paragraph, index: number, compact: boolean): DocParagraph {
  // Spazi in ventesimi di punto: 240 = una riga vuota prima di titoli e articoli.
  const spacing = compact
    ? { before: 0, after: 0 }
    : { before: index > 0 && (p.kind === 'article' || p.kind === 'title') ? 240 : 0, after: 120 };

  if (p.kind === 'title') {
    return new DocParagraph({
      alignment: AlignmentType.CENTER,
      spacing,
      children: [new TextRun({ text: p.text, bold: true })],
    });
  }

  const children =
    p.kind === 'article' && p.heading && p.text.startsWith(p.heading)
      ? [new TextRun({ text: p.heading, bold: true }), new TextRun(p.text.slice(p.heading.length))]
      : [new TextRun(p.text)];

  return new DocParagraph({
    alignment: AlignmentType.JUSTIFIED,
    spacing,
    indent: p.kind === 'item' ? { left: 284 } : undefined,
    children,
  });
}

/**
 * Documento Word con il testo pulito: articoli con il titolo in grassetto, testo giustificato.
 * Con `compact` i paragrafi sono uno sotto l'altro, senza spazio vuoto tra loro.
 */
export function paragraphsToDocx(paragraphs: readonly Paragraph[], title: string, compact = false): Promise<Buffer> {
  const doc = new Document({
    title,
    creator: 'Sblocca PDF',
    styles: { default: { document: { run: { font: FONT, size: SIZE } } } },
    sections: [{ children: paragraphs.map((p, i) => toDocParagraph(p, i, compact)) }],
  });
  return Packer.toBuffer(doc);
}
