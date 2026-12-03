import { useEffect, useState } from "react";
import { Link, useParams } from 'wouter';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ImageOff, MapPin, User, History, ShieldAlert } from 'lucide-react';
import {
  useGetAdminComplaint, getGetAdminComplaintQueryKey,
  useGetAdminComplaintHistory, getGetAdminComplaintHistoryQueryKey,
  useGetAdminComplaintOptions, getGetAdminComplaintOptionsQueryKey,
  useGetAdminComplaintPhoto, getGetAdminComplaintPhotoQueryKey,
  useUpdateAdminComplaint, getListAdminComplaintsQueryKey, getGetAdminComplaintSummaryQueryKey,
  type AdminComplaintDetail, type AdminComplaintUpdate, type AdminComplaintStatus, type ComplaintPriority,
  type ComplaintPhotoMetadata,
} from '@workspace/api-client-react';
import { sameOrigin, errorStatus, isUnauthorized } from '@/lib/auth';
import { PoleLocationMap } from '@/components/poles/pole-map';
import { PriorityBadge, StatusBadge, QueryError, fmtDate } from '@/components/complaint/admin-complaint-ui';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { useToast } from '@/hooks/use-toast';

const TRANSITIONS: Record<string, string[]> = {
  Open: ['In Progress', 'Resolved'],
  'In Progress': ['Open', 'Resolved'],
  Resolved: ['Open'],
};
const PRIORITIES = ['Low', 'Medium', 'High', 'Emergency'];
const field = 'h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm text-lt-body focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-60';

function Card({ title, icon: Icon, children, id }: { title: string; icon?: typeof User; children: React.ReactNode; id?: string }) {
  return (
    <section id={id} className="lt-rise rounded-2xl border border-card-border bg-card p-5">
      <h3 className="flex items-center gap-2 text-sm font-bold text-lt-black">{Icon && <Icon className="h-4 w-4 text-lt-support" />}{title}</h3>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Field({ label, value, mono, testId }: { label: string; value: React.ReactNode; mono?: boolean; testId?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] font-semibold uppercase tracking-wide text-lt-support">{label}</dt>
      <dd className={`mt-0.5 break-words text-sm text-lt-body ${mono ? 'font-mono text-xs' : ''}`} data-testid={testId}>{value}</dd>
    </div>
  );
}

export default function AdminComplaintDetailPage() {
  const params = useParams<{ reference: string }>();
  const reference = decodeURIComponent(params.reference ?? '');
  // Refresh on navigation/reconnect or explicit reload, not on focus while an
  // administrator may be drafting a resolution. The version guards stale saves.
  const detail = useGetAdminComplaint(reference, { query: { queryKey: getGetAdminComplaintQueryKey(reference), enabled: !!reference, refetchOnWindowFocus: false, refetchOnReconnect: false }, request: sameOrigin });
  const history = useGetAdminComplaintHistory(reference, { query: { queryKey: getGetAdminComplaintHistoryQueryKey(reference), enabled: !!reference }, request: sameOrigin });

  if (detail.isLoading) {
    return <div className="mx-auto max-w-6xl space-y-4" data-testid="status-loading">
      <div className="h-8 w-64 animate-pulse rounded bg-lt-light-silver" />
      <div className="grid gap-4 lg:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-56 animate-pulse rounded-xl bg-lt-light-silver" />)}</div>
    </div>;
  }
  if (detail.isError || !detail.data) {
    const notFound = errorStatus(detail.error) === 404;
    return (
      <div className="mx-auto max-w-3xl">
        <BackLink />
        <div className="mt-4">
          {notFound ? <div className="rounded-xl border border-dashed border-border bg-card p-10 text-center" data-testid="status-not-found">
            <p className="font-semibold text-lt-black">Complaint not found</p>
            <p className="mt-1 text-sm text-lt-support">No complaint exists with reference <span className="font-mono">{reference}</span>.</p>
          </div> : <QueryError error={detail.error} onRetry={() => detail.refetch()} what="this complaint" />}
        </div>
      </div>
    );
  }
  const c = detail.data;
  return (
    <div className="mx-auto max-w-6xl">
      <BackLink />
      <header className="lt-rise mt-3 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lt-peach-text">Complaint</p>
          <h2 className="mt-1.5 font-mono text-xl font-bold text-lt-black sm:text-2xl" data-testid="text-reference">{c.reference}</h2>
          <p className="mt-1 text-sm text-lt-support">Submitted {fmtDate(c.createdAt, true)}</p>
        </div>
        <div className="flex flex-wrap gap-2"><PriorityBadge value={c.priority} testId="badge-priority" /><StatusBadge value={c.status} testId="badge-status" /></div>
      </header>

      <div className="mt-6 grid gap-4 xl:grid-cols-[minmax(0,1fr)_360px]">
        <div className="space-y-4">
          <Card title="Complaint details">
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Category" value={c.category} testId="text-category" />
              <Field label="Assigned team" value={c.assignedTeam ?? 'Unassigned'} testId="text-assigned-team" />
              <Field label="Resolved" value={c.resolvedAt ? fmtDate(c.resolvedAt, true) : '—'} />
            </dl>
            <div className="mt-4 rounded-lg bg-lt-off-white p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-lt-support">Citizen remarks</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-lt-body" data-testid="text-remarks">{c.remarks || 'No remarks provided.'}</p>
            </div>
          </Card>

          <Card title="Pole and location" icon={MapPin}>
            <dl className="grid gap-4 sm:grid-cols-3">
              <Field label="Pole ID" mono value={<Link href={`/admin/light-poles/${encodeURIComponent(c.pole.poleCode)}`} className="underline decoration-lt-orange underline-offset-2" data-testid="link-pole">{c.pole.poleCode}</Link>} />
              <Field label="Zone" value={c.pole.zone} />
              <Field label="Ward" value={c.pole.ward} />
              <Field label="Street / area" value={c.pole.street} />
              <Field label="Operational status" value={<>{c.pole.operationalStatus}{c.pole.archived && <span className="ml-1 text-xs text-warning-text">(archived)</span>}</>} />
              <Field label="Coordinates" mono value={c.pole.latitude != null && c.pole.longitude != null ? `${c.pole.latitude.toFixed(6)}, ${c.pole.longitude.toFixed(6)}` : 'Not recorded'} testId="text-coordinates" />
              <div className="sm:col-span-3"><Field label="Registered address" value={c.pole.address} /></div>
            </dl>
            <div className="mt-4">
              {c.pole.latitude != null && c.pole.longitude != null
                ? <PoleLocationMap lat={c.pole.latitude} lng={c.pole.longitude} code={c.pole.poleCode} ward={c.pole.ward} street={c.pole.street} />
                : <div className="grid h-40 place-items-center rounded-xl border border-dashed border-border bg-background text-sm text-lt-support" data-testid="status-no-coordinates">This pole has no recorded coordinates, so it cannot be shown on the map.</div>}
            </div>
          </Card>

          <Card title={`Photographs (${c.attachments.length})`}>
            {c.attachments.length === 0 ? <p className="text-sm text-lt-support" data-testid="status-no-photos">No photographs were attached to this complaint.</p>
              : <div className="flex flex-wrap gap-3">{c.attachments.map((a) => <PhotoThumb key={a.id} reference={c.reference} meta={a} />)}</div>}
          </Card>

          <Card title="History" icon={History}>
            {history.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <div key={i} className="h-12 animate-pulse rounded bg-lt-light-silver" />)}</div>
              : history.isError ? <QueryError error={history.error} onRetry={() => history.refetch()} what="history" />
              : !history.data?.length ? <p className="text-sm text-lt-support">No history recorded.</p>
              : (
                <ol className="relative ml-2 border-l-2 border-lt-light-silver" data-testid="list-history">
                  {[...history.data].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id - b.id).map((e) => (
                    <li key={e.id} className="relative pb-5 pl-5 last:pb-0" data-testid={`history-event-${e.id}`}>
                      <span className={`absolute -left-[7px] top-1 h-3 w-3 rounded-full border-2 border-card ${e.actorType === 'administrator' ? 'bg-lt-orange' : 'bg-lt-black'}`} />
                      <p className="text-sm font-semibold text-lt-black">
                        {e.type === 'submission' ? 'Complaint submitted'
                          : `${e.type === 'status' ? 'Status' : e.type === 'priority' ? 'Priority' : 'Assignment'} changed`}
                        {e.type !== 'submission' && <span className="font-normal text-lt-body">: {e.oldValue ?? 'None'} to {e.newValue ?? 'None'}</span>}
                      </p>
                      <p className="mt-0.5 text-xs text-lt-support">{e.actorName} ({e.actorType}) · {fmtDate(e.createdAt, true)}</p>
                      {e.remarks && <p className="mt-1.5 whitespace-pre-wrap rounded-md bg-lt-off-white px-3 py-2 text-sm text-lt-body">{e.remarks}</p>}
                    </li>
                  ))}
                </ol>
              )}
          </Card>
        </div>

        <div className="space-y-4">
          <UpdatePanel c={c} />
          <Card title="Citizen contact" icon={User}>
            <p className="mb-3 flex items-center gap-1.5 text-[11px] text-lt-support"><ShieldAlert className="h-3.5 w-3.5" /> Private. Visible to signed-in administrators only.</p>
            <dl className="grid gap-3">
              <Field label="Name" value={c.citizenName} testId="text-citizen-name" />
              <Field label="Mobile" mono value={c.mobile} testId="text-citizen-mobile" />
              <Field label="Email" value={c.email ?? 'Not provided'} testId="text-citizen-email" />
            </dl>
          </Card>
        </div>
      </div>
    </div>
  );
}

function BackLink() {
  return <Link href="/admin/complaints" data-testid="link-back-complaints" className="inline-flex items-center gap-1 text-sm font-semibold text-lt-support hover:text-lt-black">
    <ArrowLeft className="h-4 w-4" /> All complaints
  </Link>;
}

function PhotoThumb({ reference, meta }: { reference: string; meta: ComplaintPhotoMetadata }) {
  const q = useGetAdminComplaintPhoto(reference, meta.id, { query: { queryKey: getGetAdminComplaintPhotoQueryKey(reference, meta.id), staleTime: Infinity, gcTime: 60_000 }, request: { ...sameOrigin, responseType: 'blob', cache: 'no-store' } });
  const [url, setUrl] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!(q.data instanceof Blob)) return;
    const u = URL.createObjectURL(q.data);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [q.data]);
  if (q.isLoading) return <div className="h-28 w-36 animate-pulse rounded-lg bg-lt-light-silver" />;
  if (q.isError || !url) {
    return <button type="button" onClick={() => q.refetch()} className="grid h-28 w-36 place-items-center rounded-lg border border-dashed border-border text-xs text-lt-support" data-testid={`button-retry-photo-${meta.id}`}>
      <span className="flex flex-col items-center gap-1"><ImageOff className="h-5 w-5" />{isUnauthorized(q.error) ? 'Session expired' : 'Unavailable. Retry'}</span>
    </button>;
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="overflow-hidden rounded-lg border border-border focus-visible:outline-2 focus-visible:outline-lt-focus" data-testid={`button-photo-${meta.id}`}>
        <img src={url} alt={`Complaint photograph ${meta.id}`} className="h-28 w-36 object-cover transition hover:scale-105" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-4xl bg-lt-black p-3">
          <DialogTitle className="sr-only">Complaint photograph</DialogTitle>
          <img src={url} alt={`Complaint photograph ${meta.id}, ${meta.width} by ${meta.height}`} className="max-h-[80vh] w-full object-contain" data-testid={`img-photo-preview-${meta.id}`} />
        </DialogContent>
      </Dialog>
    </>
  );
}

function UpdatePanel({ c }: { c: AdminComplaintDetail }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const opts = useGetAdminComplaintOptions({ query: { queryKey: getGetAdminComplaintOptionsQueryKey(), staleTime: 300_000 }, request: sameOrigin });
  const teams = opts.data?.teams ?? [];
  const [status, setStatus] = useState(c.status as string);
  const [priority, setPriority] = useState(c.priority as string);
  const [team, setTeam] = useState(c.assignedTeam ?? '');
  const [remarks, setRemarks] = useState('');
  const [confirm, setConfirm] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    setStatus(c.status); setPriority(c.priority); setTeam(c.assignedTeam ?? ''); setConflict(false);
  }, [c.reference, c.version]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (window.location.hash === '#update') document.getElementById('update')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }, []);

  const mut = useUpdateAdminComplaint({ request: sameOrigin });
  const statusChanged = status !== c.status;
  const priorityChanged = priority !== c.priority;
  const teamChanged = (team || null) !== (c.assignedTeam ?? null);
  const dirty = statusChanged || priorityChanged || teamChanged;
  const needsReason = statusChanged && (status === 'Resolved' || status === 'Open');
  const reasonLabel = status === 'Resolved' && statusChanged ? 'Resolution remarks (required)' : status === 'Open' && statusChanged ? 'Reason for reopening (required)' : 'Internal remarks (optional)';
  const reasonMissing = needsReason && !remarks.trim();
  const allowed = TRANSITIONS[c.status] ?? [];

  const invalidateAll = () => Promise.all([
    qc.invalidateQueries({ predicate: (q) => typeof q.queryKey[0] === 'string' && q.queryKey[0].startsWith('/api/admin/dashboard') }),
    qc.invalidateQueries({ queryKey: getListAdminComplaintsQueryKey().slice(0, 1) }),
    qc.invalidateQueries({ queryKey: getGetAdminComplaintSummaryQueryKey() }),
    qc.invalidateQueries({ queryKey: ['/api/admin/gis'] }),
    qc.invalidateQueries({ queryKey: ['/api/admin/analytics'] }),
    qc.invalidateQueries({ queryKey: getGetAdminComplaintQueryKey(c.reference) }),
    qc.invalidateQueries({ queryKey: getGetAdminComplaintHistoryQueryKey(c.reference) }),
  ]);

  const submit = () => {
    setErr(null);
    const data: AdminComplaintUpdate = { version: c.version };
    if (statusChanged) data.status = status as AdminComplaintStatus;
    if (priorityChanged) data.priority = priority as ComplaintPriority;
    if (teamChanged) data.assignedTeam = team || null;
    if (remarks.trim()) data.remarks = remarks.trim();
    mut.mutate({ reference: c.reference, data }, {
      onSuccess: async () => {
        setConfirm(false); setRemarks('');
        await invalidateAll();
        toast({ title: 'Complaint updated', description: `${c.reference} saved.` });
      },
      onError: (e) => {
        setConfirm(false);
        const s = errorStatus(e);
        if (s === 409) setConflict(true);
        else if (isUnauthorized(e)) setErr('Your session has expired. Sign in again to save changes.');
        else {
          const msg = (e as { data?: { error?: string } })?.data?.error;
          setErr(msg ?? 'The update could not be saved. Check the values and try again.');
        }
      },
    });
  };

  const reload = async () => { await invalidateAll(); setConflict(false); setRemarks(''); };

  return (
    <section id="update" className="lt-rise scroll-mt-20 rounded-xl border-2 border-lt-black bg-card p-5">
      <h3 className="text-sm font-bold text-lt-black">Update complaint</h3>
      {conflict && (
        <div className="mt-3 rounded-lg border border-warning/50 bg-warning/12 p-3 text-sm text-warning-text" role="alert" data-testid="status-conflict">
          Another administrator changed this complaint while you were editing. Reload the latest version before saving.
          <button type="button" onClick={reload} className="mt-2 block rounded-md bg-lt-black px-3 py-1.5 text-xs font-semibold text-lt-inverse" data-testid="button-reload-conflict">Reload latest</button>
        </div>
      )}
      <div className="mt-4 space-y-3">
        <label className="block text-xs font-semibold text-lt-support">Status
          <select value={status} onChange={(e) => setStatus(e.target.value)} className={`${field} mt-1`} data-testid="select-update-status" disabled={conflict || mut.isPending}>
            <option value={c.status}>{c.status} (current)</option>
            {allowed.map((s) => <option key={s} value={s}>{s === 'Open' && c.status === 'Resolved' ? 'Open (reopen)' : s}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-lt-support">Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className={`${field} mt-1`} data-testid="select-update-priority" disabled={conflict || mut.isPending}>
            {(opts.data?.priorities?.length ? opts.data.priorities : PRIORITIES).map((p) => <option key={p} value={p}>{p}</option>)}
          </select>
        </label>
        <label className="block text-xs font-semibold text-lt-support">Assigned team
          <select value={team} onChange={(e) => setTeam(e.target.value)} className={`${field} mt-1`} data-testid="select-update-team" disabled={conflict || mut.isPending || !opts.data}>
            <option value="">Unassigned</option>
            {[...new Set([...(c.assignedTeam ? [c.assignedTeam] : []), ...teams])].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
        {opts.isError && <QueryError error={opts.error} onRetry={() => opts.refetch()} what="configured maintenance teams" />}
        <label className="block text-xs font-semibold text-lt-support">{reasonLabel}
          <textarea value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={2000} rows={4} disabled={conflict || mut.isPending}
            className="mt-1 w-full rounded-lg border border-input bg-card px-2.5 py-2 text-sm text-lt-body focus-visible:outline-2 focus-visible:outline-lt-focus"
            placeholder="Internal notes. Not shown to the citizen." data-testid="input-update-remarks" aria-invalid={reasonMissing} />
          <span className="mt-0.5 block text-right font-normal">{remarks.length}/2000</span>
        </label>
        {reasonMissing && <p className="text-xs font-medium text-danger-text" data-testid="text-reason-required">{status === 'Resolved' ? 'Resolution remarks are required.' : 'A reason is required to reopen.'}</p>}
        {err && <p className="rounded-md bg-danger/8 p-2 text-xs font-medium text-danger-text" role="alert" data-testid="text-update-error">{err}</p>}
        <button type="button" disabled={!dirty || reasonMissing || mut.isPending || conflict} onClick={() => setConfirm(true)} data-testid="button-save-update"
          className="h-10 w-full rounded-lg bg-lt-orange text-sm font-bold text-lt-black transition hover:bg-lt-orange-hover disabled:cursor-not-allowed disabled:opacity-50">
          {mut.isPending ? 'Saving…' : dirty ? 'Review and save' : 'No changes to save'}
        </button>
      </div>

      <AlertDialog open={confirm} onOpenChange={(o) => !mut.isPending && setConfirm(o)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm changes to {c.reference}</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <ul className="space-y-1 text-sm text-lt-body">
                {statusChanged && <li>Status: {c.status} to <strong>{status}</strong></li>}
                {priorityChanged && <li>Priority: {c.priority} to <strong>{priority}</strong></li>}
                {teamChanged && <li>Team: {c.assignedTeam ?? 'Unassigned'} to <strong>{team || 'Unassigned'}</strong></li>}
                {remarks.trim() && <li className="whitespace-pre-wrap">Remarks: {remarks.trim()}</li>}
                <li className="pt-1 text-xs text-lt-support">Each change is recorded in the audit history under your name.</li>
              </ul>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={mut.isPending} data-testid="button-cancel-confirm">Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={mut.isPending} onClick={(e) => { e.preventDefault(); submit(); }} data-testid="button-confirm-update">
              {mut.isPending ? 'Saving…' : 'Confirm and save'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}

