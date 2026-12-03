import { useCallback, useMemo } from 'react';
import { useLocation, useSearch } from 'wouter';

/** URL-backed state: reads query params and writes them as new history entries (back/refresh safe). */
export function useUrlParams(path: string) {
  const search = useSearch();
  const [, setLocation] = useLocation();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const update = useCallback((patch: Record<string, string | null | undefined>, replace = false) => {
    const next = new URLSearchParams(search);
    for (const [k, v] of Object.entries(patch)) {
      if (v === null || v === undefined || v === '') next.delete(k); else next.set(k, v);
    }
    const qs = next.toString();
    setLocation(qs ? `${path}?${qs}` : path, { replace });
  }, [search, setLocation, path]);
  const reset = useCallback(() => setLocation(path), [setLocation, path]);
  return { params, update, reset, search };
}

export function buildHref(path: string, q: Record<string, string | null | undefined>) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `${path}?${s}` : path;
}
