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
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md bg-[#164E50]/6 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#164E50]/70 ${className}`}>
      <FlaskConical className="h-3 w-3" aria-hidden="true" /> Fictional demo
    </span>
  );
}

export function ErrorPanel({ title, message, onRetry, retrying, children }: { title: string; message: string; onRetry?: () => void; retrying?: boolean; children?: ReactNode }) {
  return (
    <div className="lt-rise flex flex-col items-center rounded-xl border border-[#D9534F]/20 bg-white px-6 py-10 text-center" role="alert" data-testid="status-error">
      <div className="grid h-11 w-11 place-items-center rounded-full bg-[#D9534F]/10 text-[#C0413D]"><AlertTriangle className="h-5 w-5" /></div>
      <p className="mt-3 font-semibold text-[#263238]">{title}</p>
      <p className="mt-1 max-w-sm text-sm text-[#64716D]">{message}</p>
      {onRetry && (
        <button onClick={onRetry} disabled={retrying} data-testid="button-retry"
          className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#164E50] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#123f41] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3A65A]">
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
      <dt className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#64716D]">{label}</dt>
      <dd className={`mt-1 break-words text-sm text-[#263238] ${mono ? 'font-mono' : ''}`}>{children}</dd>
    </div>
  );
}
