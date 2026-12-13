import type { SaveResult, SbloccaApi, TextFormat } from '../core/api';
import { cleanText, paragraphsToText } from '../core/clean';
import { parsePageRange, selectPages } from '../core/pages';
import type { CleanOptions, CleanResult } from '../core/types';
import { ui } from './dom';
import { isPendingUnlock, textPages, type Entry, type FileState } from './entry';
import { openFind, refreshFind, setupFind } from './find';
import { fitCracker, say, setPose } from './inspector';
import { diagnosis, inspectorLine, STATE_LABEL, statsLine } from './messages';
import { recognizePdf } from './ocr';
import { loadCompact, loadOptions, saveCompact, saveOptions } from './prefs';

declare global {
  interface Window {
    sblocca: SbloccaApi;
  }
}

const api = window.sblocca;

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
/** PDF per cui lo scassinatore sta gridando: cambiando PDF il grido smette. */
let shoutingFor: string | null = null;
let shoutTimer: number | undefined;
/** Durata del grido prima che il fumetto torni alla frase normale. */
const SHOUT_MS = 3500;
/** Durata del saluto prima della chiusura del programma. */
const FAREWELL_MS = 1800;

const selected = (): Entry | undefined => entries.find((e) => e.path === selectedPath);
const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

function errorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  // Electron antepone «Error invoking remote method '…': Error:» ai messaggi del processo principale.
  return text.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
}

/** Testo pulito del PDF, calcolato solo quando serve e tenuto finché opzioni o pagine non cambiano. */
function cleanOf(entry: Entry): CleanResult | undefined {
  const pages = textPages(entry);
  if (!pages) return undefined;
  if (!entry.clean) {
    const range = parsePageRange(entry.range, pages.length) ?? {};
    entry.clean = cleanText(selectPages(pages, range), options);
  }
  return entry.clean;
}

// --- Elenco dei PDF -------------------------------------------------------------

function addPaths(paths: readonly string[]): void {
  const fresh = paths.filter((p) => !entries.some((e) => e.path === p));
  if (fresh.length === 0) {
    const existing = paths.find((p) => entries.some((e) => e.path === p));
    if (existing) select(existing);
    return;
  }
  for (const path of fresh) {
    entries.push({ path, name: path.split(/[\\/]/).pop() ?? path, state: 'loading', range: '' });
  }
  select(fresh[0] ?? '');
  renderList();
  for (const path of fresh) analyzeQueue = analyzeQueue.then(() => analyze(path));
}

async function analyze(path: string, password?: string): Promise<void> {
  const entry = entries.find((e) => e.path === path);
  if (!entry) return;
  try {
    const analysis = await api.analyze(path, password);
    entry.analysis = analysis;
    entry.state = analysis.status;
    entry.name = analysis.name;
    entry.wrongPassword = analysis.wrongPassword;
    entry.password = analysis.status === 'password' ? undefined : password;
    entry.clean = undefined;
    if (analysis.status === 'locked') justOpened = path;
  } catch (error) {
    entry.state = 'error';
    entry.error = errorMessage(error);
  }
  entry.progress = undefined;
  renderList();
  if (selectedPath === path) renderSelected();
}

function onProgress(path: string, page: number, total: number): void {
  const entry = entries.find((e) => e.path === path);
  if (!entry || entry.state !== 'loading') return;
  entry.progress = { page, total, ocr: false };
  if (selectedPath === path) renderProgress(entry);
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

function renderProgress(entry: Entry): void {
  ui.docDiagnosis.textContent = diagnosis(entry);
  ui.docProgress.hidden = !entry.progress;
  if (entry.progress) {
    ui.docProgress.max = entry.progress.total;
    ui.docProgress.value = entry.progress.page;
  }
}

function renderPreview(result: CleanResult): void {
  if (result.paragraphs.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'preview-empty';
    empty.textContent = 'Nessun testo in queste pagine.';
    ui.previewBody.replaceChildren(empty);
  } else {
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
  }
  ui.previewStats.textContent = statsLine(result);
  ui.previewBody.scrollTop = 0;
  refreshFind();
}

function renderRange(entry: Entry): void {
  const total = textPages(entry)?.length ?? 0;
  if (document.activeElement !== ui.rangeInput) ui.rangeInput.value = entry.range;
  const valid = parsePageRange(entry.range, total) !== null;
  ui.rangeInput.setAttribute('aria-invalid', String(!valid));
  ui.rangeError.hidden = valid;
  ui.rangeError.textContent = valid ? '' : `Scrivi pagine tra 1 e ${total}, ad esempio 2-5.`;
}

function renderSelected(): void {
  const entry = selected();
  ui.caseEl.classList.toggle('is-busy', entry?.state === 'loading' || entry?.progress?.ocr === true);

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
  ui.docPages.textContent = entry.analysis
    ? entry.analysis.pageCount === 1
      ? '1 pagina'
      : `${entry.analysis.pageCount} pagine`
    : '';
  renderProgress(entry);

  const isPassword = entry.state === 'password';
  ui.passwordForm.hidden = !isPassword;
  ui.actions.hidden = isPassword || entry.state === 'error';
  ui.passwordInput.setAttribute('aria-invalid', String(entry.wrongPassword === true));

  const result = cleanOf(entry);
  const hasText = Boolean(result && result.paragraphs.length > 0);
  const ocrRunning = entry.progress?.ocr === true;
  ui.unlockBtn.disabled = (entry.state !== 'locked' && entry.state !== 'scan') || ocrRunning;
  ui.ocrBtn.hidden = entry.state !== 'scan' || Boolean(entry.ocrPages);
  ui.ocrBtn.disabled = ocrRunning;
  ui.copyBtn.disabled = !hasText;
  ui.saveDocxBtn.disabled = !hasText;
  ui.saveTxtBtn.disabled = !hasText;

  ui.skeleton.hidden = entry.state !== 'loading' && !ocrRunning;
  ui.preview.hidden = !result;
  if (result) {
    renderPreview(result);
    renderRange(entry);
  }

  if (justOpened === entry.path) {
    // Appena aperto: grida e poi torna alla frase normale.
    justOpened = null;
    say('SBLOCCATO!', true);
    window.clearTimeout(shoutTimer);
    shoutingFor = entry.path;
    shoutTimer = window.setTimeout(() => {
      shoutingFor = null;
      const current = selected();
      if (current) say(inspectorLine(current));
    }, SHOUT_MS);
  } else if (shoutingFor !== entry.path) {
    window.clearTimeout(shoutTimer);
    shoutingFor = null;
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

const showError = (message: string): void => showFeedback({ status: 'error', message });

function hideFeedback(): void {
  ui.feedback.hidden = true;
  lastCreated = null;
}

/** Esegue un'azione lunga col pulsante occupato; un errore imprevisto diventa un messaggio, mai un silenzio. */
async function withBusy(button: HTMLButtonElement, label: string, task: () => Promise<void>): Promise<void> {
  const original = button.textContent;
  button.disabled = true;
  button.setAttribute('aria-busy', 'true');
  button.textContent = label;
  try {
    await task();
  } catch (error) {
    showError(`Qualcosa è andato storto: ${errorMessage(error)}.`);
    say('Gli ingranaggi non cedono…');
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

async function recognizeSelected(): Promise<void> {
  const entry = selected();
  if (!entry || entry.state !== 'scan' || entry.progress) return;
  hideFeedback();
  entry.progress = { page: 0, total: entry.analysis?.pageCount ?? 0, ocr: true };
  renderSelected();
  try {
    entry.ocrPages = await recognizePdf(api, entry.path, entry.password, (page, total) => {
      entry.progress = { page, total, ocr: true };
      if (selectedPath === entry.path) renderProgress(entry);
    });
    entry.clean = undefined;
  } catch (error) {
    showError(`Impossibile riconoscere il testo: ${errorMessage(error)}.`);
  } finally {
    entry.progress = undefined;
    if (selectedPath === entry.path) renderSelected();
  }
}

async function submitPassword(event: SubmitEvent): Promise<void> {
  event.preventDefault();
  const entry = selected();
  const password = ui.passwordInput.value;
  if (!entry || entry.state !== 'password' || password === '') return;
  ui.passwordInput.value = '';
  entry.state = 'loading';
  renderList();
  renderSelected();
  await analyze(entry.path, password);
  // analyze() aggiorna lo stato: se la password era sbagliata si riprova subito.
  if ((entry.state as FileState) === 'password') ui.passwordInput.focus();
}

function copySelected(): void {
  const entry = selected();
  const result = entry && cleanOf(entry);
  if (!result || ui.copyBtn.disabled) return;
  api.copyText(paragraphsToText(result.paragraphs, '\n', !compact));
  showFeedback({ status: 'saved', message: 'Testo copiato negli appunti: incollalo dove ti serve con Ctrl+V.' });
  say('Copiato! Ora incollalo dove vuoi.');
}

async function saveSelected(format: TextFormat, button: HTMLButtonElement): Promise<void> {
  const entry = selected();
  const result = entry && cleanOf(entry);
  if (!entry || !result || button.disabled) return;
  await withBusy(button, 'Salvataggio…', async () => {
    const saved = await api.saveText(entry.path, result.paragraphs, format, compact);
    showFeedback(saved);
    if (saved.status === 'saved') say(format === 'docx' ? 'Eccolo in Word, titoli in grassetto.' : 'Testo salvato.');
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
        failed.push(`${entry.name} (${result.message.replace(/^[^:]*:\s*/, '').replace(/\.$/, '')})`);
      }
      renderList();
    }
    const saved = done === 1 ? '1 copia sbloccata salvata' : `${done} copie sbloccate salvate`;
    ui.batchFeedback.textContent =
      failed.length === 0 ? `${saved} accanto agli originali.` : `${saved}; non riuscito: ${failed.join('; ')}.`;
    ui.batchFeedback.classList.toggle('is-error', failed.length > 0);
    say(failed.length === 0 ? 'Clic, clic, clic: tutte aperte!' : 'Qualcuna ha resistito.');
  });
  renderList();
}

// --- Opzioni di pulizia e intervallo di pagine ----------------------------------

function renderOptions(): void {
  ui.optRaw.checked = options.raw;
  ui.optCover.checked = options.removeCover;
  ui.optMargin.checked = options.removeMarginNotes;
  ui.optCert.checked = options.removeCertification;
  for (const input of [ui.optCover, ui.optMargin, ui.optCert]) input.disabled = options.raw;
}

function applyOptions(): void {
  options = {
    raw: ui.optRaw.checked,
    removeCover: ui.optCover.checked,
    removeMarginNotes: ui.optMargin.checked,
    removeCertification: ui.optCert.checked,
  };
  saveOptions(options);
  renderOptions();
  // Il testo si ricalcola solo quando un PDF viene mostrato.
  for (const entry of entries) entry.clean = undefined;
  renderSelected();
}

function applyRange(): void {
  const entry = selected();
  if (!entry) return;
  entry.range = ui.rangeInput.value;
  entry.clean = undefined;
  renderSelected();
}

function renderCompact(): void {
  ui.compactBtn.setAttribute('aria-pressed', String(compact));
  ui.previewBody.classList.toggle('is-compact', compact);
}

function toggleCompact(): void {
  compact = !compact;
  saveCompact(compact);
  renderCompact();
  hideFeedback();
}

// --- Trascinamento e tasti ----------------------------------------------------

async function dropPaths(event: DragEvent): Promise<void> {
  const dropped = [...(event.dataTransfer?.files ?? [])].map((file) => api.pathForFile(file)).filter((p) => p !== '');
  if (dropped.length === 0) return;
  const pdfs = await api.expandPaths(dropped);
  if (pdfs.length === 0) {
    say(dropped.length === 1 ? 'Lì dentro non c’è nessun PDF.' : 'Tra questi non c’è nessun PDF.');
    return;
  }
  addPaths(pdfs);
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
    dropPaths(event).catch((error: unknown) => say(`Non riesco ad aprirli: ${errorMessage(error)}.`));
  });
}

function setupKeyboard(): void {
  document.addEventListener('keydown', (event) => {
    if (ui.help.open) return;
    const ctrl = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (event.key === 'F1') {
      event.preventDefault();
      ui.help.showModal();
    } else if (ctrl && !event.shiftKey && key === 'o') {
      event.preventDefault();
      void pick();
    } else if (ctrl && event.shiftKey && key === 'c') {
      event.preventDefault();
      copySelected();
    } else if (ctrl && !event.shiftKey && key === 'f' && !ui.preview.hidden) {
      event.preventDefault();
      openFind();
    }
  });
}

async function pick(): Promise<void> {
  const paths = await api.pickPdfs();
  if (paths.length > 0) addPaths(paths);
}

// --- Avvio --------------------------------------------------------------------

renderOptions();
for (const input of [ui.optRaw, ui.optCover, ui.optMargin, ui.optCert]) input.addEventListener('change', applyOptions);

ui.pickFiles.addEventListener('click', () => void pick());
ui.compactBtn.addEventListener('click', toggleCompact);
ui.rangeInput.addEventListener('input', applyRange);
ui.unlockBtn.addEventListener('click', () => void unlockSelected());
ui.ocrBtn.addEventListener('click', () => void recognizeSelected());
ui.passwordForm.addEventListener('submit', (event) => void submitPassword(event));
ui.copyBtn.addEventListener('click', copySelected);
ui.saveDocxBtn.addEventListener('click', () => void saveSelected('docx', ui.saveDocxBtn));
ui.saveTxtBtn.addEventListener('click', () => void saveSelected('txt', ui.saveTxtBtn));
ui.unlockAll.addEventListener('click', () => void unlockAll());
ui.feedbackOpen.addEventListener('click', async () => {
  if (!lastCreated) return;
  const error = await api.openFile(lastCreated);
  if (error) showError(`Impossibile aprire il file: ${error}`);
});
ui.feedbackReveal.addEventListener('click', () => {
  if (lastCreated) api.showInFolder(lastCreated);
});
ui.helpBtn.addEventListener('click', () => ui.help.showModal());
ui.helpClose.addEventListener('click', () => ui.help.close());
ui.help.addEventListener('click', (event) => {
  if (event.target === ui.help) ui.help.close();
});

api.onProgress(onProgress);
api.onFarewell(() => {
  // Con «riduci movimento» il programma si chiude subito, senza l'animazione del saluto.
  if (prefersReducedMotion()) {
    api.closeNow();
    return;
  }
  window.clearTimeout(shoutTimer);
  document.body.classList.add('is-leaving');
  setPose('wave');
  say('Arrivederci!');
  window.setTimeout(() => api.closeNow(), FAREWELL_MS);
});

new ResizeObserver(fitCracker).observe(ui.caseEl);
setupDragAndDrop();
setupKeyboard();
setupFind();
renderCompact();
renderList();
renderSelected();
