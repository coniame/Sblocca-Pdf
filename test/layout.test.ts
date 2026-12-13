import { describe, expect, it } from 'vitest';
import { findBodyColumn, isInMargin, pageLines } from '../src/core/layout';
import type { PdfTextItem } from '../src/core/types';
import { bodyLine, item, PAGE_HEIGHT, PAGE_WIDTH } from './helpers';

/** Primo tratto della prima riga di una pagina con questi pezzi di testo. */
function firstSegment(items: PdfTextItem[]) {
  const segment = pageLines({ number: 1, width: PAGE_WIDTH, height: PAGE_HEIGHT, items })[0]?.[0];
  if (!segment) throw new Error('nessun tratto');
  return segment;
}

describe('pageLines', () => {
  it('unisce le parole della stessa riga e separa la nota a margine', () => {
    const lines = pageLines({
      number: 1,
      width: PAGE_WIDTH,
      height: PAGE_HEIGHT,
      items: [
        item('La', 100, 700, 10, 8),
        item(' ', 110, 700, 5, 0),
        item('società', 115, 700.4, 35, 8),
        item('All "A"', 442, 699, 30, 8),
        item('seconda riga', 100, 688, 60, 8),
      ],
    });
    expect(lines.map((line) => line.map((s) => s.text))).toEqual([['La società', 'All "A"'], ['seconda riga']]);
  });

  it('inserisce lo spazio tra pezzi distanti senza spazio esplicito', () => {
    const segment = firstSegment([item('art.', 100, 700, 15, 8), item('2479', 119, 700, 20, 8)]);
    expect(segment.text).toBe('art. 2479');
  });
});

describe('findBodyColumn', () => {
  it('trova i margini del testo e riconosce ciò che sta fuori', () => {
    const segments = [700, 688, 676, 664, 652].map((y) => firstSegment([bodyLine('testo del corpo', y)]));
    const column = findBodyColumn(segments);
    expect(column).toMatchObject({ left: 100, right: 420, lineGap: 12 });
    const note = firstSegment([item('nota', 442, 700)]);
    expect(isInMargin(note, column!)).toBe(true);
    expect(isInMargin(firstSegment([bodyLine('testo del corpo', 700)]), column!)).toBe(false);
  });

  it('non decide con troppo poco testo', () => {
    expect(findBodyColumn([])).toBeNull();
  });
});
