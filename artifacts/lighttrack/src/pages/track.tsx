import { useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { Clock, FileSearch, Info } from 'lucide-react';
import { PageHeading, PublicLayout, usePageMeta } from '@/components/public/layout';

export default function TrackPage() {
  usePageMeta('Track Complaint · LightTrack', 'Check the status of a streetlight complaint using your reference number.');
  const [ref, setRef] = useState('');
  const [submitted, setSubmitted] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = ref.trim();
    if (!v) { setErr('Enter your complaint reference number.'); return; }
    if (!/^[A-Za-z0-9-]{3,40}$/.test(v)) { setErr('Reference numbers use letters, numbers and hyphens only.'); return; }
    setErr(''); setSubmitted(v.toUpperCase());
  };
  return (
    <PublicLayout>
      <PageHeading eyebrow="Complaint status" title="Track Your Complaint" sub="Enter the reference number you received after reporting a streetlight issue." />
      <div className="mx-auto grid max-w-5xl gap-6 px-5 py-10 lg:grid-cols-[1.3fr_1fr] lg:px-8">
        <div>
          <form onSubmit={submit} className="rounded-2xl border border-[#E1E8E4] bg-white p-6 sm:p-8" noValidate>
            <label htmlFor="ref" className="text-sm font-bold text-[#164E50]">Complaint reference number</label>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input id="ref" value={ref} onChange={(e) => { setRef(e.target.value); setErr(''); }} placeholder="e.g. LT-2025-000123" maxLength={40}
                className={`h-12 flex-1 rounded-xl border bg-[#F4F7F5] px-4 font-mono text-sm uppercase outline-none transition focus:border-[#164E50] focus:bg-white ${err ? 'lt-shake border-[#C0504A]' : 'border-[#D5DFDA]'}`} data-testid="input-complaint-ref" aria-invalid={!!err} />
              <button type="submit" className="h-12 rounded-xl bg-[#164E50] px-7 font-bold text-white transition hover:bg-[#123F41]" data-testid="button-track">Track</button>
            </div>
            {err && <p className="mt-2 text-sm text-[#C0504A]" data-testid="text-track-error">{err}</p>}
          </form>
          {submitted && (
            <div className="lt-rise mt-5 rounded-2xl border border-dashed border-[#F3A65A]/60 bg-[#F3A65A]/8 p-6" data-testid="status-track-coming-soon">
              <div className="flex items-start gap-3">
                <Clock className="mt-0.5 h-5 w-5 shrink-0 text-[#9a5a12]" />
                <div>
                  <h2 className="font-bold text-[#164E50]">Complaint tracking is coming soon</h2>
                  <p className="mt-1 text-sm text-[#64716D]">Online complaint submission is not live yet, so no status can be shown for <span className="font-mono font-semibold text-[#263238]">{submitted}</span>. Please contact your municipal ward office for an update in the meantime.</p>
                </div>
              </div>
            </div>
          )}
        </div>
        <aside className="rounded-2xl bg-[#164E50]/[0.04] p-6">
          <h2 className="flex items-center gap-2 font-bold text-[#164E50]"><Info className="h-4 w-4" />Where to find your reference</h2>
          <ul className="mt-4 space-y-3 text-sm text-[#64716D]">
            <li className="flex gap-2"><FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#164E50]" />It is shown on screen right after you submit a complaint.</li>
            <li className="flex gap-2"><FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#164E50]" />Keep it handy; it is the only way to look up a report.</li>
            <li className="flex gap-2"><FileSearch className="mt-0.5 h-4 w-4 shrink-0 text-[#164E50]" />Have not reported yet? <Link href="/poles" className="font-semibold text-[#164E50] underline" data-testid="link-track-report">Find your pole</Link>.</li>
          </ul>
        </aside>
      </div>
    </PublicLayout>
  );
}
