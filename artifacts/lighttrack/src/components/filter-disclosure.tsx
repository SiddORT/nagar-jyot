import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, SlidersHorizontal } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

/** Presentation only: keep fields mounted so drafts and pending searches survive. */
export function FilterDisclosure({ label, summary, children, className = '', contentClassName = '' }: {
  label: string;
  summary: string;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
}) {
  const [open, setOpen] = useState(true);
  const id = useId();
  return (
    <Collapsible open={open} onOpenChange={setOpen} role="region" aria-label={`${label} filters`}
      className={cn('min-w-0 rounded-xl border border-card-border bg-card p-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CollapsibleTrigger type="button" aria-label={`${open ? 'Hide' : 'Show'} filters: ${label}`}
          className="inline-flex min-h-10 items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
          <SlidersHorizontal className="h-4 w-4 shrink-0 text-lt-support" aria-hidden="true" />
          {open ? 'Hide filters' : 'Show filters'}
          <span className="sr-only">: {label}</span>
          <ChevronDown className={`h-4 w-4 shrink-0 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
        </CollapsibleTrigger>
        <p id={`${id}-summary`} className="min-w-0 break-words text-xs text-lt-support">{label} · {summary}</p>
      </div>
      {/* forceMount preserves child state; display:none removes hidden fields from
          both keyboard navigation and the accessibility tree, without disabling them. */}
      <CollapsibleContent forceMount hidden={!open} style={{ display: open ? undefined : 'none' }}
        aria-describedby={`${id}-summary`}>
        <div className={`mt-3 ${contentClassName}`}>{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
