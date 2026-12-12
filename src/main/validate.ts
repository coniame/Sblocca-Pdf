import type { SaveMode, TextFormat } from '../core/api';
import type { Paragraph, ParagraphKind } from '../core/types';

const KINDS: readonly ParagraphKind[] = ['title', 'article', 'item', 'text'];
/** Limite di sicurezza per il testo ricevuto dall'interfaccia. */
const MAX_TEXT_CHARS = 20_000_000;

/** Verifica i dati ricevuti via IPC prima di usarli. */
export function parsePdfPath(value: unknown): string {
  if (typeof value !== 'string' || !/\.pdf$/i.test(value.trim())) throw new Error('Scegli un file PDF.');
  return value;
}

export function parseSaveMode(value: unknown): SaveMode {
  return value === 'beside' ? 'beside' : 'ask';
}

export function parseTextFormat(value: unknown): TextFormat {
  if (value !== 'docx' && value !== 'txt') throw new Error('Formato non valido.');
  return value;
}

export function parseParagraphs(value: unknown): Paragraph[] {
  if (!Array.isArray(value) || value.length === 0) throw new Error('Non c’è testo da salvare.');
  let chars = 0;
  return value.map((raw) => {
    if (typeof raw !== 'object' || raw === null) throw new Error('Testo non valido.');
    const p = raw as Record<string, unknown>;
    if (typeof p.text !== 'string' || !KINDS.includes(p.kind as ParagraphKind)) throw new Error('Testo non valido.');
    chars += p.text.length;
    if (chars > MAX_TEXT_CHARS) throw new Error('Testo troppo lungo.');
    const paragraph: Paragraph = { kind: p.kind as ParagraphKind, text: p.text };
    if (typeof p.heading === 'string') paragraph.heading = p.heading;
    return paragraph;
  });
}
