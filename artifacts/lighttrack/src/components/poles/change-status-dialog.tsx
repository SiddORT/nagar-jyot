import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Loader2 } from 'lucide-react';
import { useChangePoleStatus, type Pole } from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { useToast } from '@/hooks/use-toast';
import { sameOrigin } from '@/lib/auth';
import { apiMessage, handleAuthError, invalidatePoleCaches, STATUS_STYLES } from '@/lib/poles';
import { StatusBadge } from './bits';

type Status = 'Active' | 'Inactive' | 'Under Maintenance';
const STATUSES: Status[] = ['Active', 'Inactive', 'Under Maintenance'];
const MAX = 1000;

export function ChangeStatusDialog({ pole, onOpenChange }: { pole: Pole | null; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const mut = useChangePoleStatus({ request: sameOrigin });
  const [target, setTarget] = useState<Status | ''>('');
  const [reason, setReason] = useState('');
  const [errors, setErrors] = useState<{ status?: string; reason?: string }>({});
  const [serverError, setServerError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const pending = mut.isPending;
  const open = !!pole;

  useEffect(() => {
    if (pole) { setTarget(''); setReason(''); setErrors({}); setServerError(null); mut.reset(); }
  }, [pole?.poleCode, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const options = STATUSES.filter((s) => s !== pole?.operationalStatus);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pole || pending || inFlight.current) return;
    const r = reason.trim();
    const errs: typeof errors = {};
    if (!target) errs.status = 'Select a new status';
    if (!r) errs.reason = 'A reason is required';
    else if (r.length > MAX) errs.reason = `Reason must be ${MAX} characters or fewer`;
    setErrors(errs); setServerError(null);
    if (errs.status || errs.reason || !target) return;
    inFlight.current = true;
    mut.mutate({ code: pole.poleCode, data: { operationalStatus: target, statusChangeReason: r } }, {
      onSuccess: (saved) => {
        invalidatePoleCaches(qc, saved.poleCode);
        toast({ title: 'Status updated', description: `${saved.poleCode} is now ${saved.operationalStatus}.` });
        onOpenChange(false);
      },
      onError: (err) => { if (handleAuthError(qc, err)) return; setServerError(apiMessage(err, 'The status could not be changed.')); },
      onSettled: () => { inFlight.current = false; },
    });
  };

  const len = reason.trim().length;
  return (
    <Dialog open={open} onOpenChange={(o) => !pending && onOpenChange(o)}>
      <DialogContent className="max-w-lg" onEscapeKeyDown={(e) => pending && e.preventDefault()} onPointerDownOutside={(e) => pending && e.preventDefault()}>
        <DialogHeader className="text-left">
          <DialogTitle className="text-[#164E50]">Change status <span className="font-mono">{pole?.poleCode}</span></DialogTitle>
          <DialogDescription>Status changes are logged with a reason for the maintenance record.</DialogDescription>
        </DialogHeader>
        {pole && (
          <form onSubmit={submit} noValidate className="space-y-4">
            <div className="flex flex-wrap items-center gap-2 rounded-lg border border-dashed border-[#164E50]/25 bg-[#F4F7F5] px-3 py-2.5 text-sm">
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.14em] text-[#64716D]">Current</span>
              <span data-testid="text-current-status"><StatusBadge status={pole.operationalStatus} /></span>
              <span className="ml-auto truncate text-xs text-[#64716D]">{pole.street}, {pole.ward}</span>
            </div>
            <fieldset disabled={pending}>
              <legend className="mb-2 text-sm font-medium text-[#263238]">New status</legend>
              <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label="New status" aria-invalid={!!errors.status} aria-describedby={errors.status ? 'status-choice-error' : undefined}>
                {options.map((s) => (
                  <label key={s} className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-sm font-semibold transition ${target === s ? 'border-[#164E50] bg-[#164E50]/6 text-[#164E50]' : 'border-border text-[#263238] hover:border-[#164E50]/40'}`}>
                    <input type="radio" name="status" value={s} checked={target === s} onChange={() => { setTarget(s); setErrors((x) => ({ ...x, status: undefined })); }} className="accent-[#164E50]" data-testid={`radio-status-${s.replace(/\s+/g, '-').toLowerCase()}`} />
                    <ArrowRight className="h-3.5 w-3.5 text-[#64716D]" />
                    <span className={`h-2 w-2 rounded-full ${STATUS_STYLES[s]?.dot ?? ''}`} />{s}
                  </label>
                ))}
              </div>
              {errors.status && <p id="status-choice-error" className="mt-1.5 text-sm text-[#B23B37]" data-testid="error-status">{errors.status}</p>}
            </fieldset>
            <div>
              <label htmlFor="status-reason" className="mb-1.5 block text-sm font-medium text-[#263238]">Reason</label>
              <Textarea id="status-reason" rows={4} value={reason} disabled={pending} maxLength={MAX + 200} aria-invalid={!!errors.reason} aria-required="true" aria-describedby="status-reason-error"
                placeholder="e.g. Lamp driver replaced by ward electrical team"
                onChange={(e) => { setReason(e.target.value); if (errors.reason) setErrors((x) => ({ ...x, reason: undefined })); }} data-testid="input-status-reason" />
              <div className="mt-1 flex justify-between text-xs">
                <span id="status-reason-error" className="text-[#B23B37]" data-testid="error-reason">{errors.reason}</span>
                <span className={`tabular-nums ${len > MAX ? 'text-[#B23B37]' : 'text-[#64716D]'}`}>{len}/{MAX}</span>
              </div>
            </div>
            {serverError && <p className="lt-shake rounded-lg bg-[#D9534F]/8 px-3 py-2 text-sm text-[#B23B37]" role="alert" data-testid="text-status-error">{serverError}</p>}
            <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
              <button type="button" onClick={() => onOpenChange(false)} disabled={pending} data-testid="button-cancel-status"
                className="rounded-lg border border-border px-4 py-2 text-sm font-semibold text-[#263238] hover:bg-[#F4F7F5] disabled:opacity-60">Cancel</button>
              <button type="submit" disabled={pending} data-testid="button-save-status"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#164E50] px-5 py-2 text-sm font-semibold text-white hover:bg-[#123f41] disabled:opacity-70 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#F3A65A]">
                {pending && <Loader2 className="h-4 w-4 animate-spin" />}{pending ? 'Saving...' : 'Change status'}
              </button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
