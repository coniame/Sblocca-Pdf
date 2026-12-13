import { describe, expect, it } from 'vitest';
import { textFileName, unlockedFileName, withoutClash } from '../src/core/names';
import { parseParagraphs, parsePdfPath, parseTextFormat } from '../src/main/validate';

describe('nomi dei file', () => {
  it('propone nomi ricavati dal PDF originale', () => {
    expect(unlockedFileName('statuto_inviatoci.PDF')).toBe('statuto_inviatoci - sbloccato.pdf');
    expect(textFileName('statuto.pdf', 'docx')).toBe('statuto - testo.docx');
    expect(textFileName('.pdf', 'txt')).toBe('documento - testo.txt');
  });

  it('non sovrascrive un file esistente', () => {
    const existing = new Set(['a - sbloccato.pdf', 'a - sbloccato (2).pdf']);
    expect(withoutClash('a - sbloccato.pdf', (n) => existing.has(n))).toBe('a - sbloccato (3).pdf');
    expect(withoutClash('nuovo.pdf', (n) => existing.has(n))).toBe('nuovo.pdf');
  });
});

describe('verifica dei dati ricevuti', () => {
  it('accetta solo PDF', () => {
    expect(parsePdfPath('C:\\Atti\\statuto.pdf')).toBe('C:\\Atti\\statuto.pdf');
    expect(() => parsePdfPath('C:\\Atti\\statuto.docx')).toThrow();
    expect(() => parsePdfPath(42)).toThrow();
  });

  it('controlla il testo da salvare', () => {
    expect(parseParagraphs([{ kind: 'article', text: '1) A - b', heading: '1) A', extra: 1 }])).toEqual([
      { kind: 'article', text: '1) A - b', heading: '1) A' },
    ]);
    expect(() => parseParagraphs([])).toThrow();
    expect(() => parseParagraphs([{ kind: 'script', text: 'x' }])).toThrow();
    expect(() => parseTextFormat('exe')).toThrow();
  });
});
