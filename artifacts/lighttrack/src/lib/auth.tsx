import { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import {
  useGetCurrentAdmin,
  getGetCurrentAdminQueryKey,
} from '@workspace/api-client-react';

export const sameOrigin = { credentials: 'same-origin' as RequestCredentials };

export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated' | 'network-error';

export function errorStatus(err: unknown): number | null {
  if (err && typeof err === 'object' && 'status' in err) {
    const s = (err as { status: unknown }).status;
    return typeof s === 'number' ? s : null;
  }
  return null;
}

export function isUnauthorized(err: unknown) {
  const s = errorStatus(err);
  return s === 401 || s === 403;
}

const CHANNEL = 'lighttrack-auth';
const STORAGE_KEY = 'lighttrack-auth-event';

/** Broadcast a non-sensitive auth change signal. No tokens are stored. */
export function broadcastAuthChange(kind: 'login' | 'logout') {
  try {
    const bc = new BroadcastChannel(CHANNEL);
    bc.postMessage({ kind, at: Date.now() });
    bc.close();
  } catch {
    /* unsupported */
  }
  try {
    localStorage.setItem(STORAGE_KEY, `${kind}:${Date.now()}`);
  } catch {
    /* storage unavailable */
  }
}

/** Listen for auth changes from other tabs; clear cache and recheck. */
export function useCrossTabAuthSync() {
  const qc = useQueryClient();
  useEffect(() => {
    const handle = () => {
      const authKey = getGetCurrentAdminQueryKey();
      qc.removeQueries({ predicate: (query) => JSON.stringify(query.queryKey) !== JSON.stringify(authKey) });
      void qc.resetQueries({ queryKey: authKey });
    };
    let bc: BroadcastChannel | null = null;
    try {
      bc = new BroadcastChannel(CHANNEL);
      bc.onmessage = handle;
    } catch {
      bc = null;
    }
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) handle();
    };
    window.addEventListener('storage', onStorage);
    return () => {
      bc?.close();
      window.removeEventListener('storage', onStorage);
    };
  }, [qc]);
}

export function useAuth(locationKey?: string) {
  const query = useGetCurrentAdmin({
    query: {
      queryKey: getGetCurrentAdminQueryKey(),
      retry: (count, err) => !isUnauthorized(err) && errorStatus(err) === null && count < 1,
      staleTime: 0,
      refetchOnWindowFocus: true,
      refetchOnReconnect: true,
    },
    request: sameOrigin,
  });

  const refetchRef = useRef(query.refetch);
  refetchRef.current = query.refetch;

  // Recheck on every protected navigation
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    refetchRef.current();
  }, [locationKey]);

  // Recheck on bfcache restore / focus
  useEffect(() => {
    const onShow = () => refetchRef.current();
    window.addEventListener('pageshow', onShow);
    window.addEventListener('focus', onShow);
    return () => {
      window.removeEventListener('pageshow', onShow);
      window.removeEventListener('focus', onShow);
    };
  }, []);

  let status: AuthStatus;
  if (query.isError && isUnauthorized(query.error)) status = 'unauthenticated';
  else if (query.isError) status = 'network-error';
  else if (query.data) status = 'authenticated';
  else status = 'checking';

  return { status, admin: query.data, refetch: query.refetch, isFetching: query.isFetching };
}
