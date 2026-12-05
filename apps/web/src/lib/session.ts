import { useSyncExternalStore } from 'react';
import type { SessionTokens } from '@mtsales/shared';

/**
 * Stav přihlášení ve webové aplikaci.
 * Obnovovací token je v httpOnly cookie (JavaScript k němu nemá přístup), přístupový token jen v paměti.
 */
export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

interface State {
  status: SessionStatus;
  accessToken: string | null;
  accessTokenExpiresAt: number;
}

export const TRPC_URL = '/api/trpc';

let state: State = { status: 'loading', accessToken: null, accessTokenExpiresAt: 0 };
const listeners = new Set<() => void>();
const signOutCallbacks = new Set<() => void>();

function setState(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useSessionStatus(): SessionStatus {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state.status,
  );
}

/** Volání auth procedury přímo (bez tRPC klienta, aby nevznikla smyčka obnovování). */
async function callAuth<T>(path: 'auth.refresh' | 'auth.logout'): Promise<T | null> {
  try {
    const res = await fetch(`${TRPC_URL}/${path}`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-mtsales-client': 'web' },
      body: 'null',
    });
    if (!res.ok) return null;
    const json = (await res.json()) as { result?: { data?: T } };
    return json.result?.data ?? null;
  } catch {
    return null;
  }
}

function apply(tokens: SessionTokens) {
  setState({
    status: 'signedIn',
    accessToken: tokens.accessToken,
    accessTokenExpiresAt: new Date(tokens.accessTokenExpiresAt).getTime(),
  });
}

function clearLocal() {
  setState({ status: 'signedOut', accessToken: null, accessTokenExpiresAt: 0 });
  signOutCallbacks.forEach((cb) => cb());
}

let refreshing: Promise<boolean> | null = null;
function refresh(): Promise<boolean> {
  refreshing ??= callAuth<SessionTokens>('auth.refresh')
    .then((tokens) => {
      if (!tokens) return false;
      apply(tokens);
      return true;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

export const session = {
  async bootstrap() {
    if (!(await refresh())) clearLocal();
  },
  signIn(tokens: SessionTokens) {
    apply(tokens);
  },
  async signOut() {
    await callAuth('auth.logout');
    clearLocal();
  },
  /** Přístupový token; pokud brzy vyprší, nejdřív se obnoví. */
  async getAccessToken(): Promise<string | null> {
    if (state.status !== 'signedIn') return null;
    if (state.accessTokenExpiresAt - Date.now() < 60_000 && !(await refresh())) {
      clearLocal();
      return null;
    }
    return state.accessToken;
  },
  /** Server vrátil 401 – zkusit jednou obnovit. */
  async handleUnauthorized(): Promise<boolean> {
    if (state.status !== 'signedIn') return false;
    if (await refresh()) return true;
    clearLocal();
    return false;
  },
  onSignOut(cb: () => void) {
    signOutCallbacks.add(cb);
    return () => signOutCallbacks.delete(cb);
  },
};
