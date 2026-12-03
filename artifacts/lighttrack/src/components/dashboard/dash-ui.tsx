import { useSyncExternalStore, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, RotateCw } from 'lucide-react';

export const DASH_QUERY_ROOTS = [
  '/api/admin/dashboard/operations',
  '/api/admin/dashboard/recent',
  '/api/admin/analytics',
  '/api/admin/gis',
  '/api/admin/gis/options',
];

export const fmtTime = (ms: number) => new Date(ms).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit', second: '2-digit' });

export type DashHealth = { active: number; pending: number; fetching: number; failed: string[]; oldest: number | null };

/** Derives honest freshness from the live query cache: never reports success when any active read last failed. */
export function useDashboardHealth(): DashHealth {
  const qc = useQueryClient();
  const snap = useSyncExternalStore(
    (cb) => qc.getQueryCache().subscribe((e) => { if (e.type !== 'observerOptionsUpdated' && e.type !== 'observerResultsUpdated') cb(); }),
    () => {
      const qs = qc.getQueryCache().findAll({ type: 'active', predicate: (q) => DASH_QUERY_ROOTS.includes(String(q.queryKey[0])) });
      let pending = 0; let fetching = 0; let oldest: number | null = null; const failed: string[] = [];
      for (const q of qs) {
        const st = q.state;
        if (st.fetchStatus === 'fetching') fetching++;
        if (st.status === 'pending') pending++;
        if (st.status === 'error' || st.errorUpdatedAt > st.dataUpdatedAt) failed.push(String(q.queryKey[0]));
        if (st.dataUpdatedAt) oldest = oldest === null ? st.dataUpdatedAt : Math.min(oldest, st.dataUpdatedAt);
      }
      return JSON.stringify({ active: qs.length, pending, fetching, failed: [...new Set(failed)], oldest });
    },
  );
  return JSON.parse(snap) as DashHealth;
}

export function SectionHead({ eyebrow, title, sub, right, id }: { eyebrow?: string; title: string; sub?: ReactNode; right?: ReactNode; id?: string }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        {eyebrow && <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-lt-support">{eyebrow}</p>}
        <h3 id={id} className="mt-0.5 text-base font-bold text-lt-black">{title}</h3>
        {sub && <p className="mt-0.5 text-xs text-lt-support">{sub}</p>}
      </div>
      {right}
    </div>
  );
}

/** Per-section freshness: updated time, stale marker and retry. */
export function Freshness({ updatedAt, isError, isFetching, hasData, onRetry, what }: {
  updatedAt: number; isError: boolean; isFetching: boolean; hasData: boolean; onRetry: () => void; what: string;
}) {
  if (isError) {
    return (
      <span className="inline-flex flex-wrap items-center gap-2 rounded-lg border border-danger/40 bg-danger/8 px-2.5 py-1 text-[11px] font-semibold text-danger-text" role="alert" data-testid={`status-stale-${what}`}>
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        {hasData ? `Stale: showing data from ${fmtTime(updatedAt)}; refresh failed` : 'Could not load'}
        <button type="button" onClick={onRetry} className="inline-flex items-center gap-1 underline underline-offset-2" data-testid={`button-retry-${what}`}>
          <RotateCw className="h-3 w-3" /> Retry
        </button>
      </span>
    );
  }
  return (
    <span className="text-[11px] text-lt-support" data-testid={`text-updated-${what}`}>
      {isFetching ? 'Updating...' : updatedAt ? `Updated ${fmtTime(updatedAt)}` : ''}
    </span>
  );
}

export function Skel({ className }: { className: string }) {
  return <div className={`animate-pulse rounded-lg bg-lt-light-silver motion-reduce:animate-none ${className}`} />;
}
