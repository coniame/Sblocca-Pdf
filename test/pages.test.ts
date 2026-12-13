import { describe, expect, it } from 'vitest';
import { cleanText } from '../src/core/clean';
import { ocrPage, parsePageRange, selectPages } from '../src/core/pages';
import { DEFAULT_CLEAN_OPTIONS } from '../src/core/types';
import { statsLine } from '../src/renderer/messages';
import { page } from './helpers';

describe('intervallo di pagine', () => {
  it('legge le forme abituali', () => {
    expect(parsePageRange('', 10)).toEqual({});
    expect(parsePageRange(' 3 ', 10)).toEqual({ from: 3, to: 3 });
    expect(parsePageRange('2-5', 10)).toEqual({ from: 2, to: 5 });
    expect(parsePageRange('4-', 10)).toEqual({ from: 4, to: undefined });
    expect(parsePageRange('-3', 10)).toEqual({ from: undefined, to: 3 });
  });

  it('rifiuta gli intervalli impossibili', () => {
    for (const bad of ['0', '11', '5-2', 'a', '-', '1-2-3']) expect(parsePageRange(bad, 10)).toBeNull();
  });

  it('tiene solo le pagine scelte', () => {
    const pages = [1, 2, 3, 4].map((n) => page(n, 4, []));
    expect(selectPages(pages, { from: 2, to: 3 }).map((p) => p.number)).toEqual([2, 3]);
    expect(selectPages(pages, {}).length).toBe(4);
  });
});

describe('testo così com’è', () => {
  it('restituisce le righe del PDF senza togliere né ricucire', () => {
    const pages = [page(1, 1, ['Prima riga che continua', '<sulla seconda.'])];
    const raw = cleanText(pages, { ...DEFAULT_CLEAN_OPTIONS, raw: true });
    const texts = raw.paragraphs.map((p) => p.text);
    expect(texts.some((t) => t.startsWith('Richiesta: AB12CD34'))).toBe(true);
    expect(texts).toContain('sulla seconda.');
    expect(raw.paragraphs.every((p) => p.kind === 'text')).toBe(true);
  });
});

describe('OCR', () => {
  it('converte le righe riconosciute in testo con le posizioni in punti PDF', () => {
    const result = ocrPage(
      3,
      [{ bottom: 120, words: [{ text: 'Art.', x0: 200, y0: 100, x1: 260, y1: 120 }, { text: '1', x0: 270, y0: 100, x1: 280, y1: 120 }] }],
      { width: 1190, height: 1684 },
      2,
    );
    expect(result).toMatchObject({ number: 3, width: 595, height: 842 });
    expect(result.items).toEqual([
      { str: 'Art. ', x: 100, y: 782, width: 30, height: 10 },
      { str: '1', x: 135, y: 782, width: 5, height: 10 },
    ]);
  });
});

describe('riepilogo dell’anteprima', () => {
  const stats = { pages: 1, articles: 0, headerLines: 0, marginNotes: 0, coverRemoved: false, certificationRemoved: false };

  it('conta i paragrafi quando non ci sono articoli', () => {
    expect(statsLine({ paragraphs: [{ kind: 'text', text: 'a' }], stats })).toBe('1 paragrafo');
  });

  it('elenca ciò che è stato tolto', () => {
    expect(statsLine({ paragraphs: [], stats: { ...stats, articles: 3, headerLines: 2, marginNotes: 2 } })).toBe(
      '3 articoli · tolti: intestazioni e piè di pagina, 2 annotazioni a margine',
    );
  });
});
