import { describe, expect, it } from 'vitest';
import { cleanText, paragraphsToText } from '../src/core/clean';
import { DEFAULT_CLEAN_OPTIONS, type CleanOptions, type PdfPageText } from '../src/core/types';
import { item, page, PAGE_HEIGHT, PAGE_WIDTH } from './helpers';

const ALL_OFF: CleanOptions = { raw: false, removeCover: false, removeMarginNotes: false, removeCertification: false };

const cover = (): PdfPageText => ({
  number: 1,
  width: PAGE_WIDTH,
  height: PAGE_HEIGHT,
  items: [
    item('STATUTO', 83, 665, 61, 13),
    item('ESEMPIO S.R.L.', 83, 614, 95, 14),
    item('DATI ANAGRAFICI', 312, 617, 101, 11),
    item('Numero REA: NA - 123456', 306, 564, 126, 10),
    item('Indice', 20, 335, 31, 11),
    item('Parte 1 - Protocollo del 23-06-2022 - Statuto completo', 22, 314, 263, 11),
  ],
});

/** Documento di tre pagine: copertina, poi due pagine di articoli con una parola spezzata a cavallo. */
function samplePages(): PdfPageText[] {
  return [
    cover(),
    page(
      2,
      3,
      [
        '<STATUTO',
        '<1) DENOMINAZIONE - La società è denominata "ESEMPIO S.R.L.";',
        '2) SEDE - La società ha sede nel Comune di Napoli all\'indiriz-',
        '<zo risultante dal registro delle imprese.',
        'Il trasferimento di sede nell\'ambito dello stesso Comune potrà',
        '<essere deciso dall\'organo amministrativo.',
        '3) OGGETTO - La società ha per oggetto le seguenti attività:',
        '<- trasporto natanti;',
        '<- servizi di pulizia;',
        'La società potrà assumere partecipazioni in altre imprese con-',
      ],
      [
        item('Parte 1 - Protocollo del 23-06-2022 - Statuto completo', 3, 770, 150, 6),
        item('All "A" alla', 442, 700, 40),
        item('raccolta n. 526', 442, 690, 55),
      ],
    ),
    page(3, 3, [
      '<nesse al proprio.',
      '<4) DURATA - La società ha durata fino al 31 dicembre 2070.',
      '23) CONSULTAZIONE SCRITTA E CONSENSO ESPRESSO PER ISCRITTO -',
      '<Salvo quanto previsto le decisioni sono prese per iscritto.',
      'L\'assemblea si svolge in videoconferenza a condizione che:',
      '<1) siano indicati i luoghi collegati;',
      '<2) sia consentito al presidente di accertare l\'identità.',
      '<Imposta di bollo assolta ai sensi del Decreto 22 febbraio 2007.',
      '<Copia su supporto informatico conforme al documento originale.',
    ]),
  ];
}

const texts = (pages: PdfPageText[], options = DEFAULT_CLEAN_OPTIONS): string[] =>
  cleanText(pages, options).paragraphs.map((p) => p.text);

describe('cleanText', () => {
  it('toglie intestazioni, piè di pagina e numeri di pagina', () => {
    const { paragraphs, stats } = cleanText(samplePages(), DEFAULT_CLEAN_OPTIONS);
    const all = paragraphs.map((p) => p.text).join('\n');
    expect(all).not.toMatch(/Richiesta|Archivio Ufficiale|aggiornato al|Codice fiscale|ESEMPIO S\.R\.L\.$|di 3|Protocollo/m);
    // 5 righe in testa e il numero di pagina in fondo, per 2 pagine, più l'etichetta della parte.
    expect(stats.headerLines).toBe(13);
  });

  it('ricuce le righe in paragrafi e riunisce le parole spezzate, anche tra due pagine', () => {
    const result = texts(samplePages());
    expect(result).toContain(
      '2) SEDE - La società ha sede nel Comune di Napoli all\'indirizzo risultante dal registro delle imprese.',
    );
    expect(result).toContain(
      'Il trasferimento di sede nell\'ambito dello stesso Comune potrà essere deciso dall\'organo amministrativo.',
    );
    expect(result).toContain('La società potrà assumere partecipazioni in altre imprese connesse al proprio.');
  });

  it('conserva la numerazione degli articoli e ne riconosce il titolo', () => {
    const { paragraphs, stats } = cleanText(samplePages(), DEFAULT_CLEAN_OPTIONS);
    const articles = paragraphs.filter((p) => p.kind === 'article');
    expect(articles.map((a) => a.heading)).toEqual([
      '1) DENOMINAZIONE',
      '2) SEDE',
      '3) OGGETTO',
      '4) DURATA',
      '23) CONSULTAZIONE SCRITTA E CONSENSO ESPRESSO PER ISCRITTO',
    ]);
    expect(stats.articles).toBe(5);
    expect(articles[4]?.text).toBe(
      '23) CONSULTAZIONE SCRITTA E CONSENSO ESPRESSO PER ISCRITTO - Salvo quanto previsto le decisioni sono prese per iscritto.',
    );
  });

  it('tiene le voci numerate in minuscolo come elenco, non come articoli', () => {
    const items = cleanText(samplePages(), DEFAULT_CLEAN_OPTIONS).paragraphs.filter((p) => p.kind === 'item');
    expect(items.map((p) => p.text)).toEqual([
      '- trasporto natanti;',
      '- servizi di pulizia;',
      '1) siano indicati i luoghi collegati;',
      '2) sia consentito al presidente di accertare l\'identità.',
    ]);
  });

  it('riconosce il titolo centrato', () => {
    const [first] = cleanText(samplePages(), DEFAULT_CLEAN_OPTIONS).paragraphs;
    expect(first).toEqual({ kind: 'title', text: 'STATUTO' });
  });

  it('toglie copertina, note a margine e attestazione finale solo se richiesto', () => {
    const cleaned = cleanText(samplePages(), DEFAULT_CLEAN_OPTIONS);
    expect(cleaned.stats).toMatchObject({ coverRemoved: true, marginNotes: 2, certificationRemoved: true });
    const cleanedText = cleaned.paragraphs.map((p) => p.text).join('\n');
    expect(cleanedText).not.toMatch(/DATI ANAGRAFICI|raccolta n\. 526|Imposta di bollo/);

    const kept = cleanText(samplePages(), ALL_OFF);
    expect(kept.stats).toMatchObject({ coverRemoved: false, marginNotes: 0, certificationRemoved: false });
    const keptText = kept.paragraphs.map((p) => p.text).join('\n');
    expect(keptText).toMatch(/DATI ANAGRAFICI/);
    expect(keptText).toMatch(/raccolta n\. 526/);
    expect(keptText).toMatch(/Imposta di bollo/);
  });

  it('non toglie una riga del testo che somiglia alla fascia ma sta nel corpo della pagina', () => {
    const full = ['Una riga piena del testo dello statuto che arriva', '<fino al margine destro.'];
    const pages = [page(1, 2, ['<Codice fiscale: 01234567890', ...full, ...full]), page(2, 2, [...full, ...full])];
    expect(texts(pages)).toContain('Codice fiscale: 01234567890');
  });

  it('restituisce un elenco vuoto se non c\'è testo', () => {
    expect(cleanText([], DEFAULT_CLEAN_OPTIONS).paragraphs).toEqual([]);
  });
});

describe('paragraphsToText', () => {
  it('mette una riga vuota prima di titoli e articoli', () => {
    const text = paragraphsToText([
      { kind: 'title', text: 'STATUTO' },
      { kind: 'article', text: '1) NOME - La società.', heading: '1) NOME' },
      { kind: 'text', text: 'Secondo comma.' },
      { kind: 'article', text: '2) SEDE - Napoli.', heading: '2) SEDE' },
    ]);
    expect(text).toBe('STATUTO\n\n1) NOME - La società.\nSecondo comma.\n\n2) SEDE - Napoli.\n');
  });

  it('senza righe vuote lascia solo gli a capo tra i paragrafi', () => {
    const text = paragraphsToText(
      [
        { kind: 'title', text: 'STATUTO' },
        { kind: 'article', text: '1) NOME - La società.', heading: '1) NOME' },
        { kind: 'text', text: 'Secondo comma.' },
      ],
      '\n',
      false,
    );
    expect(text).toBe('STATUTO\n1) NOME - La società.\nSecondo comma.\n');
  });

  it('usa gli a capo richiesti', () => {
    expect(paragraphsToText([{ kind: 'text', text: 'a' }, { kind: 'text', text: 'b' }], '\r\n')).toBe('a\r\nb\r\n');
  });
});
