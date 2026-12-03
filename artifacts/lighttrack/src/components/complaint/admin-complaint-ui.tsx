import { Link } from 'wouter';
import { AlertTriangle, CheckCircle2, CircleDot, Inbox, Loader2, Siren, RotateCw } from 'lucide-react';
import type { AdminComplaintSummary } from '@workspace/api-client-react';
import { isUnauthorized } from '@/lib/auth';
import { cn } from '@/lib/utils';

const PRIORITY_STYLES: Record<string, string> = {
  Low: 'bg-lt-light-silver text-lt-body border-lt-silver',
  Medium: 'bg-info/12 text-info-text border-info/40',
  High: 'bg-lt-orange/20 text-warning-text border-lt-orange/60',
  Emergency: 'bg-danger-text text-lt-inverse border-danger-text',
};

const STATUS_STYLES: Record<string, string> = {
  Open: 'bg-lt-black text-lt-inverse border-lt-black',
  'In Progress': 'bg-warning/15 text-warning-text border-warning/50',
  Resolved: 'bg-success/12 text-success-text border-success/40',
};

export function PriorityBadge({ value, testId }: { value: string; testId?: string }) {
  return (
    <span data-testid={testId} className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold', PRIORITY_STYLES[value] ?? PRIORITY_STYLES.Low)}>
      {value === 'Emergency' && <Siren className="h-3 w-3" aria-hidden="true" />}
      {value}
    </span>
  );
}

export function StatusBadge({ value, testId }: { value: string; testId?: string }) {
  return (
    <span data-testid={testId} className={cn('inline-flex items-center gap-1 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold', STATUS_STYLES[value] ?? STATUS_STYLES.Open)}>
      {value === 'Resolved' ? <CheckCircle2 className="h-3 w-3" aria-hidden="true" /> : value === 'In Progress' ? <Loader2 className="h-3 w-3" aria-hidden="true" /> : <CircleDot className="h-3 w-3" aria-hidden="true" />}
      {value}
    </span>
  );
}

export function fmtDate(iso: string | null | undefined, withTime = false) {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('en-IN', withTime
    ? { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }
    : { day: '2-digit', month: 'short', year: 'numeric' });
}

export type SummaryKey = 'total' | 'open' | 'inProgress' | 'resolved' | 'emergency';
export const SUMMARY_CARDS: { key: SummaryKey; label: string; icon: typeof Inbox; tone: string }[] = [
  { key: 'total', label: 'Total Complaints', icon: Inbox, tone: 'bg-lt-black text-lt-orange' },
  { key: 'open', label: 'Open Complaints', icon: CircleDot, tone: 'bg-lt-light-silver text-lt-black' },
  { key: 'inProgress', label: 'In Progress', icon: Loader2, tone: 'bg-warning/15 text-warning-text' },
  { key: 'resolved', label: 'Resolved', icon: CheckCircle2, tone: 'bg-success/12 text-success-text' },
  { key: 'emergency', label: 'Emergency Complaints', icon: Siren, tone: 'bg-danger-text/12 text-danger-text' },
];

export function SummaryCards({ data, loading, active, onSelect, hrefFor }: {
  data?: AdminComplaintSummary; loading: boolean; active?: SummaryKey | null;
  onSelect?: (k: SummaryKey) => void; hrefFor?: (k: SummaryKey) => string;
}) {
  return (
    <div>
      <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
        {SUMMARY_CARDS.map((c, i) => {
          const Icon = c.icon;
          const inner = (
            <>
              <span className="flex items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-wide text-lt-support">{c.label}</span>
                <span className={cn('grid h-7 w-7 place-items-center rounded-md', c.tone)}><Icon className="h-3.5 w-3.5" aria-hidden="true" /></span>
              </span>
              {loading ? <span className="mt-3 block h-8 w-16 animate-pulse rounded bg-lt-light-silver" />
                : <span className="mt-2 block font-mono text-3xl font-medium text-lt-black" data-testid={`text-summary-${c.key}`}>{data ? data[c.key] : '—'}</span>}
            </>
          );
          const cls = cn('lt-rise flex h-full w-full flex-col rounded-xl border bg-card p-4 text-left transition hover:-translate-y-0.5 hover:border-lt-black/40 focus-visible:outline-2 focus-visible:outline-lt-focus',
            active === c.key ? 'border-lt-black ring-2 ring-lt-orange' : 'border-card-border',
            i === 0 && 'col-span-2 md:col-span-1');
          return (
            <li key={c.key} className={cn(i === 0 && 'col-span-2 md:col-span-1')} style={{ animationDelay: `${i * 40}ms` }}>
              {hrefFor ? <Link href={hrefFor(c.key)} className={cls} data-testid={`card-summary-${c.key}`}>{inner}</Link>
                : <button type="button" onClick={() => onSelect?.(c.key)} aria-pressed={active === c.key} className={cls} data-testid={`card-summary-${c.key}`}>{inner}</button>}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-[11px] text-lt-support" data-testid="text-summary-scope">
        Scope: {data?.scope ?? 'Citywide, all time'} — counts are independent of list filters.
      </p>
    </div>
  );
}

export function QueryError({ error, onRetry, what }: { error: unknown; onRetry: () => void; what: string }) {
  if (isUnauthorized(error)) {
    return (
      <div className="rounded-xl border border-danger/40 bg-danger/8 p-5 text-sm text-danger-text" data-testid="status-session-expired">
        Your session has expired. <Link href="/login" className="font-semibold underline">Sign in again</Link> to continue.
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-xl border border-danger/40 bg-danger/8 p-5 text-sm text-danger-text" data-testid="status-error">
      <AlertTriangle className="h-4 w-4" aria-hidden="true" />
      <span className="flex-1">Could not load {what}.</span>
      <button type="button" onClick={onRetry} data-testid="button-retry"
        className="inline-flex items-center gap-1.5 rounded-lg border border-danger-text/40 px-3 py-1.5 font-semibold hover:bg-danger/10">
        <RotateCw className="h-3.5 w-3.5" /> Retry
      </button>
    </div>
  );
}
