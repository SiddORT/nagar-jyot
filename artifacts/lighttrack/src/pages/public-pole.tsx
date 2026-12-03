import { useEffect } from 'react';
import { useParams } from 'wouter';
import { Archive, Clock, MapPinned, SearchX } from 'lucide-react';
import { useGetPublicPole, getGetPublicPoleQueryKey } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { BrandMark } from '@/components/brand';
import { errorStatus } from '@/lib/auth';
import { apiMessage, coord } from '@/lib/poles';
import { DemoTag, ErrorPanel, Field, StatusBadge } from '@/components/poles/bits';

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-[100dvh] bg-[#F4F7F5]">
      <header className="bg-[#164E50] px-5 py-4"><div className="mx-auto max-w-md"><BrandMark light /></div></header>
      <main className="mx-auto max-w-md px-5 py-6">{children}</main>
    </div>
  );
}

function Notice({ icon: Icon, title, text, testId }: { icon: typeof Archive; title: string; text: string; testId: string }) {
  return (
    <div className="lt-rise rounded-2xl border border-card-border bg-white px-6 py-10 text-center" data-testid={testId}>
      <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-[#164E50]/8 text-[#164E50]"><Icon className="h-5 w-5" /></div>
      <h1 className="mt-4 text-lg font-bold text-[#164E50]">{title}</h1>
      <p className="mt-2 text-sm text-[#64716D]">{text}</p>
    </div>
  );
}

export default function PublicPolePage() {
  const { code = '' } = useParams<{ code: string }>();
  const q = useGetPublicPole(code, { query: { queryKey: getGetPublicPoleQueryKey(code), enabled: !!code } });
  useEffect(() => { document.title = `Pole ${code} · LightTrack`; }, [code]);

  let body: React.ReactNode;
  if (q.isLoading) body = <div className="space-y-3"><Skeleton className="h-40 rounded-2xl" /><Skeleton className="h-32 rounded-2xl" /></div>;
  else if (q.isError) {
    const s = errorStatus(q.error);
    if (s === 410) body = <Notice icon={Archive} testId="status-pole-archived" title="This pole is archived" text={`Pole ${code} has been retired from the active registry. Reports cannot be submitted for it.`} />;
    else if (s === 404) body = <Notice icon={SearchX} testId="status-pole-missing" title="Pole not found" text={`We could not find a registered streetlight with ID ${code}. Check the sticker and scan again.`} />;
    else body = <ErrorPanel title="Couldn't load pole information" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />;
  } else if (q.data) {
    const p = q.data;
    body = (
      <div className="space-y-4">
        <section className="lt-rise rounded-2xl border border-card-border bg-white p-6">
          <p className="text-[10.5px] font-bold uppercase tracking-[0.24em] text-[#F3A65A]">Smart streetlight</p>
          <h1 className="mt-1 font-mono text-2xl font-bold text-[#164E50]" data-testid="text-public-pole-code">{p.poleCode}</h1>
          <div className="mt-2 flex flex-wrap gap-2"><StatusBadge status={p.operationalStatus} />{p.isDemo && <DemoTag />}</div>
          <dl className="mt-5 grid grid-cols-2 gap-4">
            <Field label="Ward">{p.ward}</Field>
            <Field label="Zone">{p.zone}</Field>
            <div className="col-span-2"><Field label="Street / Area">{p.street}</Field></div>
            <div className="col-span-2"><Field label="Location" mono><span className="inline-flex items-center gap-1.5"><MapPinned className="h-3.5 w-3.5 text-[#F3A65A]" />{coord(p.latitude)}, {coord(p.longitude)}</span></Field></div>
          </dl>
          {p.isDemo && <p className="mt-4 text-xs text-[#64716D]">This is a fictional demonstration pole, not a real municipal asset.</p>}
        </section>
        <section className="lt-rise rounded-2xl border border-dashed border-[#F3A65A]/60 bg-[#F3A65A]/8 p-6 text-center" style={{ animationDelay: '80ms' }} data-testid="status-complaint-coming-soon">
          <div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-white text-[#b0691d]"><Clock className="h-5 w-5" /></div>
          <h2 className="mt-3 font-bold text-[#164E50]">Complaint reporting coming soon</h2>
          <p className="mt-1 text-sm text-[#64716D]">The citizen complaint form for this streetlight is not available yet. Please contact your municipal ward office to report a fault in the meantime.</p>
        </section>
      </div>
    );
  }

  return <Shell>{body}<p className="mt-8 text-center text-[11px] text-[#64716D]">LightTrack · Light Pole Complaint Management System</p></Shell>;
}
