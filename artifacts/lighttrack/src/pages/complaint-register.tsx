import { Link, useSearch } from 'wouter';
import { ArrowLeft, Construction, Lock, SearchX } from 'lucide-react';
import { useGetPublicPole, getGetPublicPoleQueryKey } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { errorStatus } from '@/lib/auth';
import { apiMessage } from '@/lib/poles';
import { DemoTag, ErrorPanel, StatusBadge } from '@/components/poles/bits';
import { PageHeading, PublicLayout, usePageMeta } from '@/components/public/layout';
import { Notice } from '@/pages/public-pole';

export default function ComplaintRegisterPage() {
  const params = new URLSearchParams(useSearch());
  const code = (params.get('poleId') ?? '').trim();
  const ok = /^[A-Za-z0-9-]{1,40}$/.test(code);
  const q = useGetPublicPole(code, { query: { queryKey: getGetPublicPoleQueryKey(code), enabled: ok } });
  usePageMeta('Register a Complaint · LightTrack', 'Report a streetlight issue for a registered light pole.');
  const s = q.isError ? errorStatus(q.error) : null;

  let body: React.ReactNode;
  if (!code) body = <Notice icon={SearchX} testId="status-no-pole" title="Choose a light pole first" text="Complaints are filed against a specific pole. Scan its QR sticker or pick it from the gallery." />;
  else if (!ok || s === 404 || s === 400) body = <Notice icon={SearchX} testId="status-pole-missing" title="Light pole not found" text={`We could not find a registered streetlight with ID ${code}.`} />;
  else if (s === 410) body = <Notice icon={SearchX} testId="status-pole-archived" title="This pole is archived" text={`Pole ${code} is retired; complaints cannot be filed for it.`} />;
  else if (q.isLoading) body = <Skeleton className="h-72 rounded-2xl" />;
  else if (q.isError) body = <ErrorPanel title="Couldn't load pole" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />;
  else if (q.data) {
    const p = q.data;
    body = (
      <div className="space-y-5">
        <div className="rounded-2xl border border-[#E1E8E4] bg-white p-6 sm:p-8">
          <label htmlFor="poleId" className="flex items-center gap-1.5 text-sm font-bold text-[#164E50]"><Lock className="h-3.5 w-3.5" />Pole ID</label>
          <input id="poleId" readOnly value={p.poleCode} className="mt-2 h-12 w-full cursor-default rounded-xl border border-[#D5DFDA] bg-[#F4F7F5] px-4 font-mono font-bold text-[#164E50] outline-none" data-testid="input-pole-id" />
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-[#64716D]"><StatusBadge status={p.operationalStatus} />{p.isDemo && <DemoTag />}<span>{p.ward} · {p.zone} · {p.street}</span></div>
          <p className="mt-1 text-sm text-[#64716D]">{p.address}</p>
        </div>
        <div className="rounded-2xl border border-dashed border-[#F3A65A]/60 bg-[#F3A65A]/8 p-6" data-testid="status-complaint-coming-soon">
          <Construction className="h-5 w-5 text-[#9a5a12]" />
          <h2 className="mt-2 font-bold text-[#164E50]">The complaint form opens in the next phase</h2>
          <p className="mt-1 text-sm text-[#64716D]">Your pole is identified and ready. Online submission is not live yet; please contact your ward office to report this fault for now.</p>
        </div>
      </div>
    );
  }

  return (
    <PublicLayout>
      <PageHeading eyebrow="Register a complaint" title="Report a Streetlight Issue" sub="Your report is tied to one specific pole so the ward team knows exactly where to go." />
      <div className="mx-auto max-w-2xl px-5 py-10">
        {code && ok && <Link href={`/pole/${encodeURIComponent(code)}`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#64716D] hover:text-[#164E50]" data-testid="link-back-pole"><ArrowLeft className="h-4 w-4" />Back to pole {code}</Link>}
        {body}
      </div>
    </PublicLayout>
  );
}
