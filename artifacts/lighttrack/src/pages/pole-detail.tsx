import { useState } from 'react';
import { Link, useLocation, useParams } from 'wouter';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { useGetPole, getGetPoleQueryKey } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { sameOrigin, errorStatus } from '@/lib/auth';
import { apiMessage, coord, formatDate, formatDateTime, useAuthErrorWatch } from '@/lib/poles';
import { DemoTag, ErrorPanel, Field, StatusBadge } from '@/components/poles/bits';
import { PoleLocationMap } from '@/components/poles/pole-map';
import { QrPanel } from '@/components/poles/qr-panel';
import { PoleFormDialog } from '@/components/poles/pole-form-dialog';
import { DeletePoleDialog } from '@/components/poles/delete-pole-dialog';

export default function PoleDetailPage() {
  const { code = '' } = useParams<{ code: string }>();
  const [, setLocation] = useLocation();
  const q = useGetPole(code, { query: { queryKey: getGetPoleQueryKey(code), enabled: !!code }, request: sameOrigin });
  useAuthErrorWatch(q.error);
  const [editOpen, setEditOpen] = useState(false);
  const [del, setDel] = useState<string | null>(null);

  const back = (
    <Link href="/admin/light-poles" className="inline-flex items-center gap-1.5 text-sm font-semibold text-lt-black hover:underline" data-testid="link-back-poles">
      <ArrowLeft className="h-4 w-4" /> All light poles
    </Link>
  );

  if (q.isLoading) return <div className="mx-auto max-w-6xl space-y-4">{back}<Skeleton className="h-28 w-full rounded-xl" /><div className="grid gap-4 lg:grid-cols-[1fr_320px]"><Skeleton className="h-96 rounded-xl" /><Skeleton className="h-96 rounded-xl" /></div></div>;
  if (q.isError || !q.data) {
    const s = errorStatus(q.error);
    return <div className="mx-auto max-w-2xl space-y-4">{back}
      <ErrorPanel title={s === 404 || s === 410 ? 'Pole not found' : "Couldn't load this pole"}
        message={s === 404 || s === 410 ? `No active pole is registered as ${code}. It may have been deleted and archived.` : apiMessage(q.error)}
        onRetry={s === 404 || s === 410 ? undefined : () => q.refetch()} retrying={q.isFetching} /></div>;
  }
  const p = q.data;

  return (
    <div className="mx-auto max-w-6xl">
      {back}
      <section data-surface="dark" className="lt-rise relative mt-4 overflow-hidden rounded-2xl bg-lt-black px-6 py-6 text-lt-inverse sm:px-8">
        <div className="lt-glow absolute -right-12 -top-12 h-48 w-48 rounded-full bg-lt-orange/25 blur-3xl" aria-hidden="true" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="font-mono text-2xl font-bold tracking-tight sm:text-3xl" data-testid="text-pole-code">{p.poleCode}</h2>
              <StatusBadge status={p.operationalStatus} />
              {p.isDemo && <DemoTag className="bg-lt-inverse/12 text-lt-inverse/80" />}
            </div>
            <p className="mt-1 text-sm text-lt-inverse/75">{p.street}, {p.ward}, {p.zone}</p>
          </div>
          <div className="flex gap-2 sm:ml-auto">
            <button onClick={() => setEditOpen(true)} data-testid="button-edit-pole"
              className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-lt-body transition hover:-translate-y-0.5 hover:bg-primary"><Pencil className="h-4 w-4" /> Edit pole</button>
            <button onClick={() => setDel(p.poleCode)} data-testid="button-delete-pole"
              className="inline-flex items-center gap-2 rounded-lg border border-lt-inverse/25 px-3 py-2 text-sm font-semibold text-lt-inverse transition hover:bg-lt-inverse/10"><Trash2 className="h-4 w-4" /> Delete</button>
          </div>
        </div>
      </section>

      <div className="mt-5 grid gap-5 lg:grid-cols-[1fr_340px]">
        <div className="space-y-5">
          <section className="lt-rise rounded-xl border border-card-border bg-card p-5 sm:p-6" style={{ animationDelay: '60ms' }}>
            <h3 className="text-sm font-bold text-lt-black">Registry details</h3>
            <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Pole ID" mono>{p.poleCode}</Field>
              <Field label="Zone">{p.zone}</Field>
              <Field label="Ward">{p.ward}</Field>
              <Field label="Street / Area">{p.street}</Field>
              <div className="sm:col-span-2"><Field label="Address">{p.address}</Field></div>
              <Field label="Latitude" mono>{coord(p.latitude)}</Field>
              <Field label="Longitude" mono>{coord(p.longitude)}</Field>
              <Field label="Installation date">{formatDate(p.installationDate)}</Field>
              <Field label="Operational status"><StatusBadge status={p.operationalStatus} /></Field>
              <Field label="Registered on">{formatDate(p.createdAt)}</Field>
              <Field label="Last updated">{formatDate(p.updatedAt)}</Field>
              <Field label="Associated complaints"><span className="text-lg font-bold tabular-nums text-lt-black" data-testid="text-complaints-count">{p.complaintsCount}</span></Field>
              <div className="sm:col-span-2"><Field label="Permanent QR path" mono>{p.qrUrl}</Field></div>
              {p.remarks && <div className="sm:col-span-2 lg:col-span-3"><Field label="Remarks">{p.remarks}</Field></div>}
            </dl>
          </section>
          <section className="lt-rise rounded-xl border border-card-border bg-card p-5 sm:p-6" style={{ animationDelay: '80ms' }} data-testid="section-status-change">
            <h3 className="text-sm font-bold text-lt-black">Latest status change</h3>
            {p.statusChangeReason || p.statusChangedAt ? (
              <dl className="mt-4 grid gap-x-6 gap-y-4 sm:grid-cols-[1fr_220px]">
                <Field label="Reason"><span className="whitespace-pre-wrap break-words" data-testid="text-status-reason">{p.statusChangeReason || 'No reason recorded'}</span></Field>
                <Field label="Changed on"><span className="tabular-nums" data-testid="text-status-changed-at">{p.statusChangedAt ? formatDateTime(p.statusChangedAt) : 'Not recorded'}</span></Field>
              </dl>
            ) : (
              <p className="mt-3 rounded-lg border border-dashed border-border bg-background px-4 py-3 text-sm text-lt-support" data-testid="text-status-empty">No status changes recorded since registration.</p>
            )}
          </section>
          <section className="lt-rise rounded-xl border border-card-border bg-card p-5 sm:p-6" style={{ animationDelay: '100ms' }}>
            <h3 className="mb-3 text-sm font-bold text-lt-black">Location</h3>
            <PoleLocationMap lat={p.latitude} lng={p.longitude} code={p.poleCode} ward={p.ward} street={p.street} />
            {p.isDemo && <p className="mt-2 text-xs text-lt-support">Fictional demo record with a representative Mumbai location.</p>}
          </section>
        </div>
        <aside className="lt-rise h-fit rounded-xl border border-card-border bg-card p-5" style={{ animationDelay: '140ms' }}>
          <h3 className="mb-4 text-sm font-bold text-lt-black">QR code</h3>
          <QrPanel code={p.poleCode} />
        </aside>
      </div>

      <PoleFormDialog open={editOpen} onOpenChange={setEditOpen} pole={p} />
      <DeletePoleDialog code={del} onOpenChange={(o) => !o && setDel(null)} onDeleted={() => setLocation('/admin/light-poles')} />
    </div>
  );
}
