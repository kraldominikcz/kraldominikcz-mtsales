/**
 * Hovor po kliknutí na číslo (SPEC 6.6): zapamatuje si, komu se volá, a po návratu do aplikace
 * nabídne formulář „Jak dopadl hovor?“ s přibližnou délkou hovoru.
 * Ukládá se jen v sessionStorage tohoto okna (ID a čas, žádné jméno ani číslo).
 */
import { useSyncExternalStore } from 'react';

export interface TrackedCall {
  attemptId: string | null;
  companyId: string;
  contactId: string | null;
  clickedAt: number;
  /** Kdy aplikace odešla do pozadí (začátek hovoru). */
  leftAt: number | null;
  /** Kdy se uživatel vrátil – formulář se ukáže. */
  returnedAt: number | null;
}

const KEY = 'mtsales.call';
/** Kliknutí bez odchodu z aplikace (např. počítač bez telefonu) se po této době zahodí. */
const STALE_MS = 2 * 60 * 60 * 1000;

let current: TrackedCall | null = load();
const listeners = new Set<() => void>();

function load(): TrackedCall | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    const v = raw ? (JSON.parse(raw) as TrackedCall) : null;
    return v && Date.now() - v.clickedAt < STALE_MS ? v : null;
  } catch {
    return null;
  }
}

function set(next: TrackedCall | null) {
  current = next;
  try {
    if (next) sessionStorage.setItem(KEY, JSON.stringify(next));
    else sessionStorage.removeItem(KEY);
  } catch {
    // soukromé okno – funguje i bez uložení
  }
  listeners.forEach((l) => l());
}

export const callTracker = {
  start(companyId: string, contactId: string | null) {
    set({ attemptId: null, companyId, contactId, clickedAt: Date.now(), leftAt: null, returnedAt: null });
  },
  setAttempt(attemptId: string) {
    if (current && !current.attemptId) set({ ...current, attemptId });
  },
  /** Ruční otevření formuláře (např. na počítači, kde aplikace do pozadí neodejde). */
  finishNow() {
    if (current) set({ ...current, leftAt: current.leftAt ?? current.clickedAt, returnedAt: Date.now() });
  },
  clear: () => set(null),
  get: () => current,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => listeners.delete(l);
  },
};

/** Přibližná délka hovoru v minutách (čas v pozadí), aspoň 1. */
export const estimatedMinutes = (c: TrackedCall) =>
  c.leftAt && c.returnedAt ? Math.max(1, Math.round((c.returnedAt - c.leftAt) / 60_000)) : null;

let installed = false;
/** Sleduje odchod do pozadí (telefon) / ztrátu fokusu (počítač) a návrat. */
export function installCallTracker() {
  if (installed) return;
  installed = true;
  const leave = () => {
    if (current && !current.leftAt) set({ ...current, leftAt: Date.now() });
  };
  const back = () => {
    if (current?.leftAt && !current.returnedAt && Date.now() - current.leftAt > 3_000) set({ ...current, returnedAt: Date.now() });
  };
  document.addEventListener('visibilitychange', () => (document.visibilityState === 'hidden' ? leave() : back()));
  window.addEventListener('pagehide', leave);
  window.addEventListener('blur', leave);
  window.addEventListener('pageshow', back);
  window.addEventListener('focus', back);
}

export function useTrackedCall() {
  return useSyncExternalStore(callTracker.subscribe, callTracker.get);
}
