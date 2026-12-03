import { Link, useParams } from 'wouter';
import { Archive, ArrowLeft, ArrowRight, Megaphone, SearchX } from 'lucide-react';
import { useGetPublicPole, getGetPublicPoleQueryKey } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { errorStatus } from '@/lib/auth';
import { apiMessage, coord } from '@/lib/poles';
import { DemoTag, ErrorPanel, Field, StatusBadge } from '@/components/poles/bits';
import { PoleLocationMap } from '@/components/poles/pole-map';
import { PublicLayout, usePageMeta } from '@/components/public/layout';
import { ScanPoleButton } from '@/components/public/scan-pole-button';

const CODE_RE = /^[A-Za-z0-9-]{1,40}$/;

export function Notice({ icon: Icon, title, text, testId }: { icon: typeof Archive; title: string; text: string; testId: string }) {
  return (
    <div className="lt-rise mx-auto max-w-lg rounded-2xl border border-border bg-card px-6 py-12 text-center" data-testid={testId}>
      <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-lt-black/8 text-lt-black"><Icon className="h-6 w-6" /></div>
      <h1 className="mt-4 text-xl font-bold text-lt-black">{title}</h1>
      <p className="mt-2 text-sm text-lt-support">{text}</p>
      <Link href="/complaint" className="mt-6 inline-flex h-11 items-center gap-1.5 rounded-lg bg-primary px-5 text-sm font-bold text-lt-action-text hover:bg-lt-orange-hover" data-testid="link-browse-poles"><ArrowLeft className="h-4 w-4" />Choose a pole from the list</Link>
    </div>
  );
}

export default function PublicPolePage() {
  const { code: raw = '' } = useParams<{ code: string }>();
  let code = '';
  try { code = decodeURIComponent(raw).trim(); } catch { /* Malformed IDs use the friendly not-found state. */ }
  const ok = CODE_RE.test(code);
  const q = useGetPublicPole(code, { query: { queryKey: getGetPublicPoleQueryKey(code), enabled: ok, staleTime: 30_000, refetchOnWindowFocus: true } });
  usePageMeta(`Pole ${code || ''} · Nagarjyot`, `Registered streetlight ${code}: location, status and issue reporting.`);

  let body: React.ReactNode;
  const s = q.isError ? errorStatus(q.error) : null;
  if (!ok || s === 404 || s === 400) body = <Notice icon={SearchX} testId="status-pole-missing" title="Light pole not found" text={`We could not find a registered streetlight with ID ${code || '(blank)'}. Check the sticker and try again.`} />;
  else if (s === 410) body = <Notice icon={Archive} testId="status-pole-archived" title="This pole is archived" text={`Pole ${code} has been retired from the active registry. Reports cannot be submitted for it.`} />;
  else if (q.isLoading) body = <div className="grid gap-5 lg:grid-cols-[1.3fr_1fr]"><Skeleton className="h-96 rounded-2xl" /><Skeleton className="h-96 rounded-2xl" /></div>;
  else if (q.isError) body = <ErrorPanel title="Couldn't load pole information" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />;
  else if (q.data) {
    const p = q.data;
    body = (
      <div className="grid gap-5 lg:grid-cols-[1.35fr_1fr]">
        <div className="space-y-5">
          <section className="lt-rise rounded-2xl border border-border bg-card p-6 sm:p-8">
            <p className="text-[10.5px] font-bold uppercase tracking-[0.24em] text-lt-support">Registered streetlight</p>
            <h1 className="mt-1 font-mono text-3xl font-bold text-lt-black" data-testid="text-public-pole-code">{p.poleCode}</h1>
            <div className="mt-3 flex flex-wrap gap-2"><StatusBadge status={p.operationalStatus} />{p.isDemo && <DemoTag />}</div>
            <dl className="mt-6 grid grid-cols-2 gap-5">
              <Field label="Ward">{p.ward}</Field>
              <Field label="Zone">{p.zone}</Field>
              <div className="col-span-2"><Field label="Street name">{p.street}</Field></div>
              <div className="col-span-2"><Field label="Registered address">{p.address}</Field></div>
              <Field label="Latitude" mono>{coord(p.latitude)}</Field>
              <Field label="Longitude" mono>{coord(p.longitude)}</Field>
            </dl>
            {p.isDemo && <p className="mt-5 rounded-lg bg-background px-3 py-2 text-xs text-lt-support">This is a fictional demonstration pole, not a real municipal asset.</p>}
          </section>
          <section className="lt-rise" style={{ animationDelay: '80ms' }}>
            <PoleLocationMap lat={p.latitude} lng={p.longitude} code={p.poleCode} ward={p.ward} street={p.street} />
          </section>
        </div>
        <aside className="space-y-5">
          {p.operationalStatus === 'Active' ? (
          <section className="lt-rise rounded-2xl border border-sidebar-accent-border bg-sidebar-accent p-6 sm:p-7" style={{ animationDelay: '120ms' }}>
            <span className="grid h-11 w-11 place-items-center rounded-xl bg-card text-lt-peach-text"><Megaphone className="h-5 w-5" /></span>
            <h2 className="mt-3 text-xl font-bold tracking-tight text-lt-black">Something wrong with this light?</h2>
            <p className="mt-1.5 text-sm text-lt-body">Flickering, dark, damaged or leaning. Report it against this exact pole so the right crew is sent.</p>
            <Link href={`/complaint/${encodeURIComponent(p.poleCode)}`} data-testid="link-report-issue" className="group mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-lt-black px-4 py-3 text-center font-bold text-lt-inverse transition hover:bg-lt-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
              Register a Complaint for This Pole <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-1" />
            </Link>
          </section>
          ) : (
          <section className="lt-rise rounded-2xl border border-border bg-card p-6 sm:p-7" style={{ animationDelay: '120ms' }} data-testid="status-complaint-unavailable">
            <Megaphone className="h-6 w-6 text-lt-black" />
            <h2 className="mt-3 text-lg font-bold text-lt-black">Complaints are paused for this pole</h2>
            <p className="mt-1.5 text-sm text-lt-support">{p.operationalStatus === 'Under Maintenance'
              ? 'This pole is already under maintenance by the ward team, so new complaints are not accepted until work is complete.'
              : `This pole is currently marked ${p.operationalStatus} in municipal records, so online complaints cannot be registered against it. For an urgent hazard, contact your ward office.`}</p>
          </section>
          )}
        </aside>
      </div>
    );
  }

  return (
    <PublicLayout>
      <div className="mx-auto max-w-7xl px-5 py-8 lg:px-8 lg:py-12">
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Link href="/poles" className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-lt-support hover:text-lt-black" data-testid="link-back-gallery"><ArrowLeft className="h-4 w-4" />All light poles</Link>
          <ScanPoleButton />
        </div>
        {body}
      </div>
    </PublicLayout>
  );
}
