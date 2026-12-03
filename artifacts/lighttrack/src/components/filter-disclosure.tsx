import { useId, useState, type ReactNode } from 'react';
import { Funnel } from 'lucide-react';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';

/** Presentation only: keep fields mounted so drafts and pending searches survive. */
export function FilterDisclosure({ label, summary, children, className = '', contentClassName = '', toolbar }: {
  label: string;
  summary: string;
  children: ReactNode;
  className?: string;
  contentClassName?: string;
  /** Place the trigger in an existing toolbar; the mounted body stays below it. */
  toolbar?: (trigger: ReactNode) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const trigger = (
    <CollapsibleTrigger type="button" aria-label={`${open ? 'Hide' : 'Show'} filters: ${label}`}
      aria-describedby={`${id}-summary`}
      title={`${open ? 'Hide' : 'Show'} filters: ${label} · ${summary}`}
      data-testid={`button-filter-${label.toLowerCase().replace(/\s+/g, '-')}`}
      className={cn('inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-border text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus', open && 'bg-lt-black/6')}>
      <Funnel className="h-5 w-5" aria-hidden="true" />
    </CollapsibleTrigger>
  );
  return (
    <Collapsible open={open} onOpenChange={setOpen} role="region" aria-label={`${label} filters`}
      className={cn('min-w-0', !toolbar && 'rounded-2xl border border-card-border bg-card p-4', className)}>
      {toolbar ? <>
        {toolbar(trigger)}
        <p id={`${id}-summary`} className="sr-only">{label} · {summary}</p>
      </> : <div className="flex flex-wrap items-center justify-between gap-2">
        {trigger}
        <p id={`${id}-summary`} className="min-w-0 break-words text-xs text-lt-support">{label} · {summary}</p>
      </div>}
      {/* forceMount preserves child state; display:none removes hidden fields from
          both keyboard navigation and the accessibility tree, without disabling them. */}
      <CollapsibleContent forceMount hidden={!open} style={{ display: open ? undefined : 'none' }}
        aria-describedby={`${id}-summary`}>
        <div className={`mt-3 ${contentClassName}`}>{children}</div>
      </CollapsibleContent>
    </Collapsible>
  );
}
