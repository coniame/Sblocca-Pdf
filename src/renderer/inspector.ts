import { ui } from './dom';

/** Larghezza e altezza del disegno a grandezza piena (viewBox 400×480 disegnato largo 370px). */
const CRACKER_WIDTH = 370;
const CRACKER_HEIGHT = (CRACKER_WIDTH * 480) / 400;
const MIN_CRACKER_SCALE = 0.45;

const inspectorEl = (): HTMLElement | null => ui.caseEl.querySelector<HTMLElement>('.inspector');

/** Rimpicciolisce lo scassinatore perché cassaforte e rotella restino sempre visibili sotto il fumetto. */
export function fitCracker(): void {
  const inspector = inspectorEl();
  const speech = inspector?.querySelector<HTMLElement>('.speech');
  if (!inspector || !speech || inspector.offsetParent === null) return;
  const available = inspector.clientHeight - speech.offsetHeight;
  const scale = Math.min(1, Math.max(MIN_CRACKER_SCALE, available / CRACKER_HEIGHT));
  inspector.style.setProperty('--inspector-scale', scale.toFixed(3));
}

export type Pose = 'work' | 'open' | 'wave';

/** Posa dello scassinatore: al lavoro sulla rotella, cassaforte aperta, oppure saluto. */
export function setPose(pose: Pose): void {
  const inspector = inspectorEl();
  inspector?.classList.toggle('is-open', pose === 'open');
  inspector?.classList.toggle('is-waving', pose === 'wave');
}

/**
 * Fa parlare lo scassinatore. Il disegno è decorativo e nascosto agli screen reader:
 * la stessa frase va anche nella regione di stato invisibile, che viene letta ad alta voce.
 */
export function say(text: string, shout = false): void {
  const p = ui.bubble.querySelector('.bubble-text');
  ui.bubble.classList.toggle('is-shout', shout);
  if (!p || p.textContent === text) return;
  p.textContent = text;
  ui.announcer.textContent = text;
  // Fa ripartire l'animazione del fumetto.
  ui.bubble.style.animation = 'none';
  void ui.bubble.offsetWidth;
  ui.bubble.style.animation = '';
  fitCracker();
}
