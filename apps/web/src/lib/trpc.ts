import { QueryClient } from '@tanstack/react-query';
import { createTRPCClient, httpLink, TRPCClientError } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import type { AppRouter } from '@mtsales/api/router';
import { cs } from '@mtsales/shared';
import { session, TRPC_URL } from './session';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: (count, error) => {
        if (error instanceof TRPCClientError && (error.data?.httpStatus ?? 500) < 500) return false;
        return count < 2;
      },
    },
  },
});
session.onSignOut(() => queryClient.clear());

const isAuthCall = (path: string) => path.startsWith('auth.') && path !== 'auth.me';

/** fetch, který při 401 jednou obnoví přístupový token a požadavek zopakuje. */
const fetchWithRefresh: typeof fetch = async (input, init) => {
  const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
  const path = decodeURIComponent(new URL(url, window.location.origin).pathname.split('/').pop() ?? '');
  if (isAuthCall(path)) return fetch(input, { ...init, credentials: 'same-origin' });
  const send = async () => {
    const headers = new Headers(init?.headers);
    const token = await session.getAccessToken();
    if (token) headers.set('authorization', `Bearer ${token}`);
    return fetch(input, { ...init, headers, credentials: 'same-origin' });
  };
  const res = await send();
  if (res.status === 401 && (await session.handleUnauthorized())) return send();
  return res;
};

export const trpcClient = createTRPCClient<AppRouter>({
  links: [httpLink({ url: TRPC_URL, headers: () => ({ 'x-mtsales-client': 'web' }), fetch: fetchWithRefresh })],
});

/** Česká chybová hláška pro uživatele. */
export function errorMessage(error: unknown): string {
  if (error instanceof TRPCClientError) {
    if (error.data?.code === 'BAD_REQUEST' && error.message.trim().startsWith('[')) return 'Zkontrolujte zadané údaje.';
    if (error.message && error.data) return error.message;
  }
  return cs.common.unknownError;
}

export const isSessionExpired = (error: unknown) => errorMessage(error) === cs.auth.sessionExpired;
