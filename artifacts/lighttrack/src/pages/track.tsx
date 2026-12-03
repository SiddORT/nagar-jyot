import { Link } from 'wouter';
import { ClipboardList, Info, Phone } from 'lucide-react';
import { PageHeading, PublicLayout, usePageMeta } from '@/components/public/layout';

export default function TrackPage() {
  usePageMeta('Track Complaint · LightTrack', 'Online complaint tracking is not yet available on LightTrack.');
  return (
    <PublicLayout>
      <PageHeading eyebrow="Complaint status" title="Track Your Complaint" sub="Keep the reference number you received after registering a complaint." />
      <div className="mx-auto grid max-w-5xl gap-6 px-5 py-10 lg:grid-cols-[1.3fr_1fr] lg:px-8">
        <section role="status" className="lt-rise rounded-2xl border border-[#E1E8E4] bg-white p-6 sm:p-8" data-testid="status-track-unavailable">
          <div className="grid h-12 w-12 place-items-center rounded-xl bg-[#164E50]/8 text-[#164E50]"><ClipboardList className="h-5 w-5" /></div>
          <h2 className="mt-4 text-xl font-bold text-[#164E50]">Online tracking is not available yet</h2>
          <p className="mt-2 text-sm leading-relaxed text-[#64716D]">
            LightTrack cannot look up complaint status online at the moment. No search is performed on this page. Please keep your complaint reference number safe and quote it when you contact your municipal ward office.
          </p>
          <Link href="/complaint" className="mt-6 inline-flex h-11 items-center rounded-xl bg-[#164E50] px-5 text-sm font-bold text-white transition hover:bg-[#123F41] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F3A65A]" data-testid="link-track-report">Register a new complaint</Link>
        </section>
        <aside className="rounded-2xl bg-[#164E50]/[0.04] p-6">
          <h2 className="flex items-center gap-2 font-bold text-[#164E50]"><Info className="h-4 w-4" />About your reference</h2>
          <ul className="mt-4 space-y-3 text-sm text-[#64716D]">
            <li className="flex gap-2"><ClipboardList className="mt-0.5 h-4 w-4 shrink-0 text-[#164E50]" />It is shown once, right after you submit a complaint.</li>
            <li className="flex gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-[#164E50]" />For dangerous faults such as exposed wiring, contact your ward office or emergency services directly.</li>
          </ul>
        </aside>
      </div>
    </PublicLayout>
  );
}
