import { ui } from './dom';

/** Corrispondenze evidenziate con la CSS Custom Highlight API: il testo dell'anteprima non viene toccato. */
const ALL = 'find';
const CURRENT = 'find-current';

let matches: Range[] = [];
let current = -1;

/** Posizioni del testo cercato nell'anteprima, senza distinguere maiuscole e minuscole. */
function findRanges(root: HTMLElement, query: string): Range[] {
  const needle = query.toLocaleLowerCase('it');
  if (needle === '') return [];
  const ranges: Range[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = (node.textContent ?? '').toLocaleLowerCase('it');
    for (let i = text.indexOf(needle); i >= 0; i = text.indexOf(needle, i + needle.length)) {
      const range = document.createRange();
      range.setStart(node, i);
      range.setEnd(node, i + needle.length);
      ranges.push(range);
    }
  }
  return ranges;
}

function paint(): void {
  CSS.highlights.set(ALL, new Highlight(...matches));
  const active = matches[current];
  if (active) {
    CSS.highlights.set(CURRENT, new Highlight(active));
    active.startContainer.parentElement?.scrollIntoView({ block: 'center' });
  } else {
    CSS.highlights.delete(CURRENT);
  }
  ui.findCount.textContent =
    ui.findInput.value === '' ? '' : matches.length === 0 ? 'Nessun risultato' : `${current + 1} di ${matches.length}`;
  ui.findPrev.disabled = matches.length === 0;
  ui.findNext.disabled = matches.length === 0;
}

/** Ripete la ricerca: da chiamare quando il testo dell'anteprima cambia. */
export function refreshFind(): void {
  if (ui.findBar.hidden) return;
  matches = findRanges(ui.previewBody, ui.findInput.value);
  current = matches.length > 0 ? 0 : -1;
  paint();
}

function step(delta: number): void {
  if (matches.length === 0) return;
  current = (current + delta + matches.length) % matches.length;
  paint();
}

export function openFind(): void {
  ui.findBar.hidden = false;
  ui.findInput.focus();
  ui.findInput.select();
  refreshFind();
}

function closeFind(): void {
  ui.findBar.hidden = true;
  matches = [];
  current = -1;
  CSS.highlights.delete(ALL);
  CSS.highlights.delete(CURRENT);
  ui.findBtn.focus();
}

export function setupFind(): void {
  ui.findBtn.addEventListener('click', openFind);
  ui.findInput.addEventListener('input', refreshFind);
  ui.findInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      step(event.shiftKey ? -1 : 1);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      closeFind();
    }
  });
  ui.findPrev.addEventListener('click', () => step(-1));
  ui.findNext.addEventListener('click', () => step(1));
  ui.findClose.addEventListener('click', closeFind);
}
