import { DEFAULT_CLEAN_OPTIONS, type CleanOptions } from '../core/types';

const OPTIONS_KEY = 'sblocca-pdf:preferenze';
const COMPACT_KEY = 'sblocca-pdf:senza-righe-vuote';

export function loadOptions(): CleanOptions {
  try {
    const raw = localStorage.getItem(OPTIONS_KEY);
    if (!raw) return { ...DEFAULT_CLEAN_OPTIONS };
    const saved = JSON.parse(raw) as Partial<CleanOptions>;
    return {
      raw: saved.raw === true,
      removeCover: saved.removeCover !== false,
      removeMarginNotes: saved.removeMarginNotes !== false,
      removeCertification: saved.removeCertification !== false,
    };
  } catch {
    return { ...DEFAULT_CLEAN_OPTIONS };
  }
}

export function saveOptions(options: CleanOptions): void {
  try {
    localStorage.setItem(OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // Preferenze non salvabili: restano valide fino alla chiusura.
  }
}

export function loadCompact(): boolean {
  try {
    return localStorage.getItem(COMPACT_KEY) === 'true';
  } catch {
    return false;
  }
}

export function saveCompact(compact: boolean): void {
  try {
    localStorage.setItem(COMPACT_KEY, String(compact));
  } catch {
    // Preferenza non salvabile: resta valida fino alla chiusura.
  }
}
