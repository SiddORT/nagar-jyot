import type { ReactNode } from 'react';
import { AlertTriangle, FlaskConical, RefreshCw } from 'lucide-react';
import { STATUS_STYLES } from '@/lib/poles';

export function StatusBadge({ status }: { status: string }) {
  const s = STATUS_STYLES[status] ?? STATUS_STYLES.Inactive;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11.5px] font-semibold ring-1 ring-inset ${s.chip}`} data-testid="status-pole">
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} aria-hidden="true" />
      {status}
    </span>
  );
}

export function DemoTag({ className = '' }: { className?: string }) {
  return (
    <span title="Fictional demonstration record, not a real municipal asset"
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-lt-black/6 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-lt-black/70 ${className}`}>
      <FlaskConical className="h-3 w-3" aria-hidden="true" /> Fictional demo
    </span>
  );
}

export function ErrorPanel({ title, message, onRetry, retrying, children }: { title: string; message: string; onRetry?: () => void; retrying?: boolean; children?: ReactNode }) {
  return (
    <div className="lt-rise flex flex-col items-center rounded-xl border border-danger/20 bg-card px-6 py-10 text-center" role="alert" data-testid="status-error">
      <div className="grid h-11 w-11 place-items-center rounded-full bg-danger/10 text-danger-text"><AlertTriangle className="h-5 w-5" /></div>
      <p className="mt-3 font-semibold text-lt-body">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-lt-support">{message}</p>
      {onRetry && (
        <button onClick={onRetry} disabled={retrying} data-testid="button-retry"
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-lt-black transition hover:bg-lt-orange-hover disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
          <RefreshCw className={`h-4 w-4 ${retrying ? 'animate-spin' : ''}`} /> Try again
        </button>
      )}
      {children}
    </div>
  );
}

export function Field({ label, children, mono }: { label: string; children: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-lt-support">{label}</dt>
      <dd className={`mt-1 break-words text-sm text-lt-body ${mono ? 'font-mono' : ''}`}>{children}</dd>
    </div>
  );
}
