import type { SaveResult, SbloccaApi, TextFormat } from '../core/api';
import { cleanText, paragraphsToText } from '../core/clean';
import { DEFAULT_CLEAN_OPTIONS, type CleanOptions, type CleanResult, type PdfAnalysis, type PdfStatus } from '../core/types';

declare global {
  interface Window {
    sblocca: SbloccaApi;
  }
}

const api = window.sblocca;
const STORAGE_KEY = 'sblocca-pdf:preferenze';
const COMPACT_KEY = 'sblocca-pdf:senza-righe-vuote';

type FileState = PdfStatus | 'loading' | 'error';

interface Entry {
  path: string;
  name: string;
  state: FileState;
  analysis?: PdfAnalysis;
  /** Testo pulito calcolato con le opzioni correnti. */
  clean?: CleanResult;
  error?: string;
  /** Ultimo PDF sbloccato salvato. */
  unlockedPath?: string;
}

const STATE_LABEL: Record<FileState, string> = {
  loading: 'Lettura…',
  locked: 'Sbloccato',
  free: 'Nessun blocco',
  password: 'Serve la password',
  scan: 'Scansione',
  error: 'Non leggibile',
};

function byId<T extends HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Elemento mancante: #${id}`);
  return el as T;
}

const ui = {
  dropzone: byId<HTMLDivElement>('dropzone'),
  pickFiles: byId<HTMLButtonElement>('pick-files'),
  fileList: byId<HTMLUListElement>('file-list'),
  filesEmpty: byId<HTMLParagraphElement>('files-empty'),
  fileTemplate: byId<HTMLTemplateElement>('file-template'),
  batch: byId<HTMLDivElement>('batch'),
  unlockAll: byId<HTMLButtonElement>('unlock-all'),
  batchFeedback: byId<HTMLParagraphElement>('batch-feedback'),
  optCover: byId<HTMLInputElement>('opt-cover'),
  optMargin: byId<HTMLInputElement>('opt-margin'),
  optCert: byId<HTMLInputElement>('opt-cert'),
  helpBtn: byId<HTMLButtonElement>('help-btn'),
  help: byId<HTMLDialogElement>('help'),
  helpClose: byId<HTMLButtonElement>('help-close'),
  docCard: byId<HTMLElement>('doc-card'),
  docName: byId<HTMLHeadingElement>('doc-name'),
  docPath: byId<HTMLParagraphElement>('doc-path'),
  docStatus: byId<HTMLSpanElement>('doc-status'),
  docPages: byId<HTMLSpanElement>('doc-pages'),
  docDiagnosis: byId<HTMLParagraphElement>('doc-diagnosis'),
  unlockBtn: byId<HTMLButtonElement>('unlock-btn'),
  copyBtn: byId<HTMLButtonElement>('copy-btn'),
  saveDocxBtn: byId<HTMLButtonElement>('save-docx-btn'),
  saveTxtBtn: byId<HTMLButtonElement>('save-txt-btn'),
  feedback: byId<HTMLDivElement>('feedback'),
  feedbackText: byId<HTMLParagraphElement>('feedback-text'),
  feedbackActions: byId<HTMLDivElement>('feedback-actions'),
  feedbackOpen: byId<HTMLButtonElement>('feedback-open'),
  feedbackReveal: byId<HTMLButtonElement>('feedback-reveal'),
  emptyState: byId<HTMLDivElement>('empty-state'),
  skeleton: byId<HTMLDivElement>('skeleton'),
  preview: byId<HTMLElement>('preview'),
  previewStats: byId<HTMLParagraphElement>('preview-stats'),
  previewBody: byId<HTMLDivElement>('preview-body'),
  compactBtn: byId<HTMLButtonElement>('compact-btn'),
  bubble: byId<HTMLDivElement>('inspector-bubble'),
  caseEl: document.querySelector('.case') as HTMLElement,
};

const entries: Entry[] = [];
let selectedPath: string | null = null;
let options: CleanOptions = loadOptions();
/** Testo compatto: niente righe vuote tra titoli e articoli. */
let compact = loadCompact();
/** File creato dall'ultima azione, per i pulsanti «Apri» e «Mostra nella cartella». */
let lastCreated: string | null = null;
/** Coda delle letture: un PDF alla volta, così l'interfaccia resta reattiva. */
let analyzeQueue: Promise<void> = Promise.resolve();
/** PDF appena sbloccato: lo scassinatore grida «SBLOCCATO!» una volta sola. */
let justOpened: string | null = null;
let shoutTimer: number | undefined;
/** Durata del grido prima che il fumetto torni alla frase normale. */
const SHOUT_MS = 3500;
/** Durata del saluto prima della chiusura del programma. */
const FAREWELL_MS = 1800;

// --- Preferenze -------------------------------------------------------------

function loadOptions(): CleanOptions {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_CLEAN_OPTIONS };
    const saved = JSON.parse(raw) as Partial<CleanOptions>;
    return {
      removeCover: saved.removeCover !== false,
      removeMarginNotes: saved.removeMarginNotes !== false,
      removeCertification: saved.removeCertification !== false,
    };
  } catch {
    return { ...DEFAULT_CLEAN_OPTIONS };
  }
}

function loadCompact(): boolean {
  try {
    return localStorage.getItem(COMPACT_KEY) === 'true';
  } catch {
    return false;
  }
}

function saveCompact(): void {
  try {
    localStorage.setItem(COMPACT_KEY, String(compact));
  } catch {
    // Preferenza non salvabile: resta valida fino alla chiusura.
  }
}

function saveOptions(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(options));
  } catch {
    // Preferenze non salvabili: restano valide fino alla chiusura.
  }
}

// --- Fumetto dello scassinatore ------------------------------------------------

/** Larghezza e altezza del disegno a grandezza piena (viewBox 400×480 disegnato largo 370px). */
const CRACKER_WIDTH = 370;
const CRACKER_HEIGHT = (CRACKER_WIDTH * 480) / 400;
const MIN_CRACKER_SCALE = 0.45;

/** Rimpicciolisce lo scassinatore perché cassaforte e rotella restino sempre visibili sotto il fumetto. */
function fitCracker(): void {
  const inspector = inspectorEl();
  const speech = inspector?.querySelector<HTMLElement>('.speech');
  if (!inspector || !speech || inspector.offsetParent === null) return;
  const available = inspector.clientHeight - speech.offsetHeight;
  const scale = Math.min(1, Math.max(MIN_CRACKER_SCALE, available / CRACKER_HEIGHT));
  inspector.style.setProperty('--inspector-scale', scale.toFixed(3));
}

type Pose = 'work' | 'open' | 'wave';

const inspectorEl = (): HTMLElement | null => ui.caseEl.querySelector<HTMLElement>('.inspector');

/** Posa dello scassinatore: al lavoro sulla rotella, cassaforte aperta, oppure saluto. */
function setPose(pose: Pose): void {
  const inspector = inspectorEl();
  inspector?.classList.toggle('is-open', pose === 'open');
  inspector?.classList.toggle('is-waving', pose === 'wave');
}

function say(text: string, shout = false): void {
  const p = ui.bubble.querySelector('.bubble-text');
  ui.bubble.classList.toggle('is-shout', shout);
  if (!p || p.textContent === text) return;
  p.textContent = text;
  // Fa ripartire l'animazione del fumetto.
  ui.bubble.style.animation = 'none';
  void ui.bubble.offsetWidth;
  ui.bubble.style.animation = '';
  fitCracker();
}

function inspectorLine(entry: Entry): string {
  switch (entry.state) {
    case 'loading':
      return 'Ascolto gli ingranaggi…';
    case 'locked':
      return entry.unlockedPath ? 'Copia sbloccata al sicuro!' : 'Il testo è qui accanto: copialo pure.';
    case 'free':
      return 'Questa era già aperta. Il testo l’ho ripulito.';
    case 'password':
      return 'Qui non basta l’orecchio: serve la password.';
    case 'scan':
      return 'Dentro ci sono solo fotografie: per il testo serve l’OCR.';
    case 'error':
      return 'Questa cassaforte è rotta: il file non si legge.';
  }
}

// --- Elenco dei PDF ------------------------------------------------------------

const isPdf = (path: string): boolean => /\.pdf$/i.test(path);
/** PDF con un blocco da togliere e non ancora sbloccato. */
const isPendingUnlock = (e: Entry): boolean => (e.state === 'locked' || e.state === 'scan') && !e.unlockedPath;
const selected = (): Entry | undefined => entries.find((e) => e.path === selectedPath);

function addPaths(paths: readonly string[]): void {
  const fresh = paths.filter(isPdf).filter((p) => !entries.some((e) => e.path === p));
  const ignored = paths.length - paths.filter(isPdf).length;
  if (ignored > 0) say(ignored === 1 ? 'Quello non è un PDF: lo lascio da parte.' : `${ignored} file non sono PDF: li lascio da parte.`);
  if (fresh.length === 0) {
    const existing = paths.find((p) => entries.some((e) => e.path === p));
    if (existing) select(existing);
    return;
  }

  for (const path of fresh) {
    entries.push({ path, name: path.split(/[\\/]/).pop() ?? path, state: 'loading' });
  }
  select(fresh[0]);
  renderList();
  for (const path of fresh) analyzeQueue = analyzeQueue.then(() => analyze(path));
}

async function analyze(path: string): Promise<void> {
  const entry = entries.find((e) => e.path === path);
  if (!entry) return;
  try {
    const analysis = await api.analyze(path);
    entry.analysis = analysis;
    entry.state = analysis.status;
    entry.name = analysis.name;
    entry.clean = analysis.status === 'locked' || analysis.status === 'free' ? cleanText(analysis.pages, options) : undefined;
    if (analysis.status === 'locked') justOpened = path;
  } catch (error) {
    entry.state = 'error';
    entry.error = errorMessage(error);
  }
  renderList();
  if (selectedPath === path) renderSelected();
}

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  // Electron antepone «Error invoking remote method '…': Error:» ai messaggi del processo principale.
  return text.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

function removeEntry(path: string): void {
  const index = entries.findIndex((e) => e.path === path);
  if (index < 0) return;
  entries.splice(index, 1);
  if (selectedPath === path) {
    const next = entries[index] ?? entries[index - 1];
    selectedPath = next?.path ?? null;
    hideFeedback();
  }
  renderList();
  renderSelected();
  const focusTarget = ui.fileList.querySelector<HTMLButtonElement>('.is-selected .file-open') ?? ui.pickFiles;
  focusTarget.focus();
}

function select(path: string): void {
  if (selectedPath !== path) hideFeedback();
  selectedPath = path;
  renderList();
  renderSelected();
}

function setChip(chip: HTMLElement, state: FileState | 'unlocked'): void {
  chip.dataset.status = state;
  chip.textContent = state === 'unlocked' ? 'Copia salvata' : STATE_LABEL[state];
}

function renderList(): void {
  ui.fileList.replaceChildren(
    ...entries.map((entry) => {
      const fragment = ui.fileTemplate.content.cloneNode(true) as DocumentFragment;
      const li = fragment.querySelector('li') as HTMLLIElement;
      const open = li.querySelector('.file-open') as HTMLButtonElement;
      const remove = li.querySelector('.file-remove') as HTMLButtonElement;
      (li.querySelector('.file-name') as HTMLElement).textContent = entry.name;
      setChip(li.querySelector('.file-chip') as HTMLElement, entry.unlockedPath ? 'unlocked' : entry.state);
      li.classList.toggle('is-selected', entry.path === selectedPath);
      open.title = entry.path;
      if (entry.path === selectedPath) open.setAttribute('aria-current', 'true');
      open.addEventListener('click', () => select(entry.path));
      remove.setAttribute('aria-label', `Togli ${entry.name} dall’elenco`);
      remove.title = 'Togli dall’elenco';
      remove.addEventListener('click', () => removeEntry(entry.path));
      return li;
    }),
  );
  ui.filesEmpty.hidden = entries.length > 0;

  const unlockable = entries.filter(isPendingUnlock);
  ui.batch.hidden = entries.length < 2 || unlockable.length === 0;
  ui.unlockAll.textContent = unlockable.length > 0 ? `Salva tutti sbloccati (${unlockable.length})` : 'Salva tutti sbloccati';
}

// --- Scheda del PDF --------------------------------------------------------------

function diagnosis(entry: Entry): string {
  switch (entry.state) {
    case 'loading':
      return 'Sto leggendo il PDF…';
    case 'locked':
      return 'Il PDF aveva il divieto di copia, un semplice blocco nelle impostazioni del file: l’ho già sbloccato e il testo è tutto qui sotto. Con «Salva PDF sbloccato» ne salvi una copia libera.';
    case 'free':
      return 'Questo PDF non aveva restrizioni: non serve salvarne una copia sbloccata. Qui sotto trovi il testo già ripulito.';
    case 'password':
      return 'Questo PDF chiede una password anche solo per aprirlo: senza la password non si può sbloccare né leggere.';
    case 'scan':
      return 'È una scansione: il PDF contiene solo le immagini delle pagine, quindi non c’è testo da copiare. Puoi salvarne una copia sbloccata, ma per ricavare il testo serve un programma di OCR.';
    case 'error':
      return `Non riesco a leggere il file: ${entry.error ?? 'errore sconosciuto'}.`;
  }
}

function paragraphCount(result: CleanResult): string {
  const n = result.paragraphs.length;
  return n === 1 ? '1 paragrafo' : `${n} paragrafi`;
}

function statsLine(result: CleanResult): string {
  const s = result.stats;
  const removed: string[] = [];
  if (s.registryLines > 0) removed.push('intestazioni e piè di pagina');
  if (s.coverRemoved) removed.push('copertina');
  if (s.marginNotes > 0) removed.push(s.marginNotes === 1 ? '1 annotazione a margine' : `${s.marginNotes} annotazioni a margine`);
  if (s.certificationRemoved) removed.push('attestazione finale');
  const count = s.articles > 0 ? (s.articles === 1 ? '1 articolo' : `${s.articles} articoli`) : paragraphCount(result);
  return removed.length > 0 ? `${count} · tolti: ${removed.join(', ')}` : count;
}

function renderPreview(result: CleanResult): void {
  ui.previewBody.replaceChildren(
    ...result.paragraphs.map((p) => {
      const el = document.createElement('p');
      el.className = `p-${p.kind}`;
      if (p.kind === 'article' && p.heading && p.text.startsWith(p.heading)) {
        const strong = document.createElement('strong');
        strong.textContent = p.heading;
        el.append(strong, p.text.slice(p.heading.length));
      } else {
        el.textContent = p.text;
      }
      return el;
    }),
  );
  ui.previewStats.textContent = statsLine(result);
  ui.previewBody.scrollTop = 0;
}

function renderSelected(): void {
  const entry = selected();
  ui.caseEl.classList.toggle('is-busy', entry?.state === 'loading');

  setPose(entry && (entry.state === 'locked' || entry.state === 'free') ? 'open' : 'work');
  if (!entry) {
    ui.docCard.hidden = true;
    ui.preview.hidden = true;
    ui.skeleton.hidden = true;
    ui.emptyState.hidden = false;
    say(entries.length > 0 ? 'Scegli un PDF dall’elenco.' : 'Portami un PDF bloccato: la cassaforte la apro io.');
    return;
  }

  ui.docCard.hidden = false;
  ui.emptyState.hidden = true;
  ui.docName.textContent = entry.name;
  ui.docPath.textContent = entry.path;
  setChip(ui.docStatus, entry.unlockedPath ? 'unlocked' : entry.state);
  ui.docPages.hidden = !entry.analysis?.pageCount;
  ui.docPages.textContent = entry.analysis ? `${entry.analysis.pageCount} pagine` : '';
  ui.docDiagnosis.textContent = diagnosis(entry);

  const hasText = Boolean(entry.clean && entry.clean.paragraphs.length > 0);
  ui.unlockBtn.disabled = entry.state !== 'locked' && entry.state !== 'scan';
  ui.copyBtn.disabled = !hasText;
  ui.saveDocxBtn.disabled = !hasText;
  ui.saveTxtBtn.disabled = !hasText;

  ui.skeleton.hidden = entry.state !== 'loading';
  ui.preview.hidden = !hasText;
  if (entry.clean && hasText) renderPreview(entry.clean);

  if (justOpened === entry.path) {
    // Appena aperto: grida e poi torna alla frase normale.
    justOpened = null;
    say('SBLOCCATO!', true);
    window.clearTimeout(shoutTimer);
    const path = entry.path;
    shoutTimer = window.setTimeout(() => {
      const current = selected();
      if (current?.path === path) say(inspectorLine(current));
    }, SHOUT_MS);
  } else if (!ui.bubble.classList.contains('is-shout') || selected()?.path !== entry.path) {
    window.clearTimeout(shoutTimer);
    say(inspectorLine(entry));
  }
}

// --- Azioni -------------------------------------------------------------------

function showFeedback(result: SaveResult): void {
  if (result.status === 'cancelled') return;
  ui.feedback.hidden = false;
  ui.feedback.classList.toggle('is-error', result.status === 'error');
  ui.feedbackText.textContent = result.message;
  lastCreated = result.status === 'saved' && result.path ? result.path : null;
  ui.feedbackActions.hidden = lastCreated === null;
}

function showMessage(text: string): void {
  showFeedback({ status: 'saved', message: text });
}

function hideFeedback(): void {
  ui.feedback.hidden = true;
  lastCreated = null;
}

async function withBusy(button: HTMLButtonElement, label: string, task: () => Promise<void>): Promise<void> {
  const original = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = label;
  try {
    await task();
  } finally {
    button.textContent = original;
    button.removeAttribute('aria-busy');
    renderSelected();
  }
}

async function unlockSelected(): Promise<void> {
  const entry = selected();
  if (!entry || ui.unlockBtn.disabled) return;
  await withBusy(ui.unlockBtn, 'Salvataggio…', async () => {
    const result = await api.unlock(entry.path, 'ask');
    showFeedback(result);
    if (result.status === 'saved' && result.path) {
      entry.unlockedPath = result.path;
      renderList();
    } else if (result.status === 'error') {
      say('Gli ingranaggi non cedono…');
    }
  });
}

function copySelected(): void {
  const entry = selected();
  if (!entry?.clean || ui.copyBtn.disabled) return;
  api.copyText(paragraphsToText(entry.clean.paragraphs, '\n', !compact));
  showMessage('Testo copiato negli appunti: incollalo dove ti serve con Ctrl+V.');
  say('Copiato! Ora incollalo dove vuoi.');
}

async function saveSelected(format: TextFormat, button: HTMLButtonElement): Promise<void> {
  const entry = selected();
  if (!entry?.clean || button.disabled) return;
  await withBusy(button, 'Salvataggio…', async () => {
    const result = await api.saveText(entry.path, entry.clean?.paragraphs ?? [], format, compact);
    showFeedback(result);
    if (result.status === 'saved') say(format === 'docx' ? 'Eccolo in Word, titoli in grassetto.' : 'Testo salvato.');
  });
}

async function unlockAll(): Promise<void> {
  const targets = entries.filter(isPendingUnlock);
  if (targets.length === 0) return;
  ui.batchFeedback.textContent = '';
  ui.batchFeedback.classList.remove('is-error');
  await withBusy(ui.unlockAll, 'Salvataggio in corso…', async () => {
    let done = 0;
    const failed: string[] = [];
    for (const entry of targets) {
      const result = await api.unlock(entry.path, 'beside');
      if (result.status === 'saved' && result.path) {
        entry.unlockedPath = result.path;
        done++;
      } else {
        failed.push(entry.name);
      }
      renderList();
    }
    const saved = done === 1 ? '1 copia sbloccata salvata' : `${done} copie sbloccate salvate`;
    ui.batchFeedback.textContent =
      failed.length === 0
        ? `${saved} accanto agli originali.`
        : `${saved}; non riuscito: ${failed.join(', ')}.`;
    ui.batchFeedback.classList.toggle('is-error', failed.length > 0);
    say(failed.length === 0 ? 'Clic, clic, clic: tutte aperte!' : 'Qualcuna ha resistito.');
  });
  renderList();
}

// --- Opzioni di pulizia -------------------------------------------------------

function applyOptions(): void {
  options = {
    removeCover: ui.optCover.checked,
    removeMarginNotes: ui.optMargin.checked,
    removeCertification: ui.optCert.checked,
  };
  saveOptions();
  for (const entry of entries) {
    if (entry.analysis && entry.clean) entry.clean = cleanText(entry.analysis.pages, options);
  }
  renderSelected();
}

function renderCompact(): void {
  ui.compactBtn.setAttribute('aria-pressed', String(compact));
  ui.previewBody.classList.toggle('is-compact', compact);
}

function toggleCompact(): void {
  compact = !compact;
  saveCompact();
  renderCompact();
  hideFeedback();
}

// --- Trascinamento e tasti ----------------------------------------------------

function droppedPaths(event: DragEvent): string[] {
  return [...(event.dataTransfer?.files ?? [])].map((file) => api.pathForFile(file)).filter((p) => p !== '');
}

function setupDragAndDrop(): void {
  let depth = 0;
  document.addEventListener('dragenter', (event) => {
    event.preventDefault();
    depth++;
    ui.dropzone.classList.add('is-over');
  });
  document.addEventListener('dragleave', () => {
    depth = Math.max(0, depth - 1);
    if (depth === 0) ui.dropzone.classList.remove('is-over');
  });
  document.addEventListener('dragover', (event) => {
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  });
  document.addEventListener('drop', (event) => {
    event.preventDefault();
    depth = 0;
    ui.dropzone.classList.remove('is-over');
    const paths = droppedPaths(event);
    if (paths.length > 0) addPaths(paths);
  });
}

function setupKeyboard(): void {
  document.addEventListener('keydown', (event) => {
    if (ui.help.open) return;
    if (event.key === 'F1') {
      event.preventDefault();
      ui.help.showModal();
    } else if ((event.ctrlKey || event.metaKey) && !event.shiftKey && event.key.toLowerCase() === 'o') {
      event.preventDefault();
      void pick();
    } else if ((event.ctrlKey || event.metaKey) && event.shiftKey && event.key.toLowerCase() === 'c') {
      event.preventDefault();
      copySelected();
    }
  });
}

async function pick(): Promise<void> {
  const paths = await api.pickPdfs();
  if (paths.length > 0) addPaths(paths);
}

// --- Avvio --------------------------------------------------------------------

ui.optCover.checked = options.removeCover;
ui.optMargin.checked = options.removeMarginNotes;
ui.optCert.checked = options.removeCertification;
for (const input of [ui.optCover, ui.optMargin, ui.optCert]) input.addEventListener('change', applyOptions);

ui.pickFiles.addEventListener('click', () => void pick());
ui.compactBtn.addEventListener('click', toggleCompact);
ui.unlockBtn.addEventListener('click', () => void unlockSelected());
ui.copyBtn.addEventListener('click', copySelected);
ui.saveDocxBtn.addEventListener('click', () => void saveSelected('docx', ui.saveDocxBtn));
ui.saveTxtBtn.addEventListener('click', () => void saveSelected('txt', ui.saveTxtBtn));
ui.unlockAll.addEventListener('click', () => void unlockAll());
ui.feedbackOpen.addEventListener('click', async () => {
  if (!lastCreated) return;
  const error = await api.openFile(lastCreated);
  if (error) showFeedback({ status: 'error', message: `Impossibile aprire il file: ${error}` });
});
ui.feedbackReveal.addEventListener('click', () => {
  if (lastCreated) api.showInFolder(lastCreated);
});
ui.helpBtn.addEventListener('click', () => ui.help.showModal());
ui.helpClose.addEventListener('click', () => ui.help.close());
ui.help.addEventListener('click', (event) => {
  if (event.target === ui.help) ui.help.close();
});

api.onFarewell(() => {
  window.clearTimeout(shoutTimer);
  document.body.classList.add('is-leaving');
  setPose('wave');
  say('Arrivederci!');
  window.setTimeout(() => api.closeNow(), FAREWELL_MS);
});

new ResizeObserver(fitCracker).observe(ui.caseEl);
setupDragAndDrop();
setupKeyboard();
renderCompact();
renderList();
renderSelected();
