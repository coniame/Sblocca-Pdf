import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeAll, describe, expect, it } from 'vitest';
import { expandToPdfs } from '../src/main/files';
import { analyzePdf } from '../src/main/pdf';
import { unlockPdf } from '../src/main/unlock';
import { encryptPdf, simplePdf, tempFolder } from './pdf-fixtures';

const LINES = [
  'Prima pagina del documento di prova con abbastanza testo da non sembrare una scansione.',
  'Seconda pagina del documento di prova con abbastanza testo da non sembrare una scansione.',
];

let dir: string;

beforeAll(async () => {
  const plain = simplePdf(LINES);
  dir = tempFolder({
    'libero.pdf': plain,
    'bloccato.pdf': await encryptPdf(plain, ''),
    'password.pdf': await encryptPdf(plain, 'segreta'),
    'scansione.pdf': simplePdf(['', '']),
  });
});

const firstLine = (pages: { items: { str: string }[] }[]): string => pages[0]?.items.map((i) => i.str).join('') ?? '';

describe('lettura dei PDF', () => {
  it('riconosce un PDF senza blocchi e ne legge il testo, pagina per pagina', async () => {
    const progress: number[] = [];
    const result = await analyzePdf(join(dir, 'libero.pdf'), undefined, (page) => progress.push(page));
    expect(result.status).toBe('free');
    expect(result.pageCount).toBe(2);
    expect(firstLine(result.pages)).toContain('Prima pagina');
    expect(progress).toEqual([1, 2]);
  });

  it('riconosce il divieto di copia', async () => {
    expect((await analyzePdf(join(dir, 'bloccato.pdf'))).status).toBe('locked');
  });

  it('chiede la password, segnala quella sbagliata e apre con quella giusta', async () => {
    const path = join(dir, 'password.pdf');
    expect(await analyzePdf(path)).toMatchObject({ status: 'password', wrongPassword: false });
    expect(await analyzePdf(path, 'sbagliata')).toMatchObject({ status: 'password', wrongPassword: true });
    const opened = await analyzePdf(path, 'segreta');
    expect(opened.status).toBe('locked');
    expect(firstLine(opened.pages)).toContain('Prima pagina');
  });

  it('riconosce una scansione senza testo', async () => {
    expect((await analyzePdf(join(dir, 'scansione.pdf'))).status).toBe('scan');
  });

  it('segnala un file che non è un PDF', async () => {
    const path = join(tempFolder({ 'finto.pdf': new TextEncoder().encode('non sono un pdf') }), 'finto.pdf');
    await expect(analyzePdf(path)).rejects.toThrow(/non è un PDF valido/);
  });
});

describe('sblocco', () => {
  it('salva una copia senza divieti', async () => {
    const target = join(dir, 'bloccato - sbloccato.pdf');
    await unlockPdf(join(dir, 'bloccato.pdf'), target);
    expect((await analyzePdf(target)).status).toBe('free');
  });

  it('con la password salva una copia che non la chiede più', async () => {
    const target = join(dir, 'password - sbloccato.pdf');
    await unlockPdf(join(dir, 'password.pdf'), target, 'segreta');
    expect((await analyzePdf(target)).status).toBe('free');
  });

  it('rifiuta la password sbagliata', async () => {
    await expect(unlockPdf(join(dir, 'password.pdf'), join(dir, 'x.pdf'), 'sbagliata')).rejects.toThrow(/password/);
  });
});

describe('cartelle trascinate', () => {
  it('trova i PDF nelle sottocartelle e ignora gli altri file', async () => {
    const root = tempFolder({ 'a.pdf': simplePdf(['a']), 'nota.txt': new Uint8Array([1]) });
    const sub = join(root, 'sotto');
    mkdirSync(sub);
    writeFileSync(join(sub, 'b.PDF'), simplePdf(['b']));
    expect(await expandToPdfs([root, join(root, 'nota.txt')])).toEqual([join(root, 'a.pdf'), join(sub, 'b.PDF')]);
  });
});
