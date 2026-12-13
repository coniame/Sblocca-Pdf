import type { CleanResult } from '../core/types';
import type { Entry, FileState } from './entry';

export const STATE_LABEL: Record<FileState, string> = {
  loading: 'Lettura…',
  locked: 'Sbloccato',
  free: 'Nessun blocco',
  password: 'Serve la password',
  scan: 'Scansione',
  error: 'Non leggibile',
};

const progressText = (entry: Entry): string =>
  entry.progress ? ` Pagina ${entry.progress.page} di ${entry.progress.total}.` : '';

/** Spiegazione dello stato del PDF, nella scheda. */
export function diagnosis(entry: Entry): string {
  switch (entry.state) {
    case 'loading':
      return `Sto leggendo il PDF…${progressText(entry)}`;
    case 'locked':
      return entry.password !== undefined
        ? 'Il PDF chiedeva una password: con quella giusta l’ho aperto e il testo è qui sotto. Con «Salva PDF sbloccato» ne salvi una copia che non chiede più password né divieti.'
        : 'Il PDF aveva il divieto di copia, un semplice blocco nelle impostazioni del file: l’ho già sbloccato e il testo è tutto qui sotto. Con «Salva PDF sbloccato» ne salvi una copia libera.';
    case 'free':
      return 'Questo PDF non aveva restrizioni: non serve salvarne una copia sbloccata. Qui sotto trovi il testo già ripulito.';
    case 'password':
      return entry.wrongPassword
        ? 'La password non è giusta. Riprova: rispetta maiuscole e minuscole.'
        : 'Questo PDF chiede una password anche solo per aprirlo. Se la conosci, scrivila qui sotto: lo apro e lo sblocco.';
    case 'scan':
      if (entry.progress?.ocr) return `Sto riconoscendo il testo con l’OCR…${progressText(entry)}`;
      return entry.ocrPages
        ? 'È una scansione: il testo qui sotto l’ho riconosciuto con l’OCR, quindi rileggilo prima di usarlo.'
        : 'È una scansione: il PDF contiene solo le immagini delle pagine. Puoi salvarne una copia sbloccata e ricavarne il testo con «Riconosci il testo».';
    case 'error':
      return `Non riesco a leggere il file: ${entry.error ?? 'errore sconosciuto'}.`;
  }
}

/** Frase dello scassinatore per il PDF selezionato. */
export function inspectorLine(entry: Entry): string {
  switch (entry.state) {
    case 'loading':
      return 'Ascolto gli ingranaggi…';
    case 'locked':
      return entry.unlockedPath ? 'Copia sbloccata al sicuro!' : 'Il testo è qui accanto: copialo pure.';
    case 'free':
      return 'Questa era già aperta. Il testo l’ho ripulito.';
    case 'password':
      return entry.wrongPassword ? 'Combinazione sbagliata: riprova.' : 'Qui non basta l’orecchio: serve la password.';
    case 'scan':
      if (entry.progress?.ocr) return 'Leggo le fotografie riga per riga…';
      return entry.ocrPages ? 'Fotografie lette: rileggi il testo.' : 'Dentro ci sono solo fotografie: le leggo io, se vuoi.';
    case 'error':
      return 'Questa cassaforte è rotta: il file non si legge.';
  }
}

const plural = (n: number, one: string, many: string): string => (n === 1 ? `1 ${one}` : `${n} ${many}`);

/** Riepilogo dell'anteprima: quanto testo c'è e cosa è stato tolto. */
export function statsLine(result: CleanResult): string {
  const s = result.stats;
  const removed: string[] = [];
  if (s.headerLines > 0) removed.push('intestazioni e piè di pagina');
  if (s.coverRemoved) removed.push('copertina');
  if (s.marginNotes > 0) removed.push(plural(s.marginNotes, 'annotazione a margine', 'annotazioni a margine'));
  if (s.certificationRemoved) removed.push('attestazione finale');
  const count =
    s.articles > 0 ? plural(s.articles, 'articolo', 'articoli') : plural(result.paragraphs.length, 'paragrafo', 'paragrafi');
  return removed.length > 0 ? `${count} · tolti: ${removed.join(', ')}` : count;
}
