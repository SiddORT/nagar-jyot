import { useMemo, useState } from 'react';
import { Link } from 'wouter';
import { ArrowRight, Lightbulb, MapPin, RotateCcw, Search, SearchX } from 'lucide-react';
import { useListPublicPoles, getListPublicPolesQueryKey, type PublicPole } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { FilterDisclosure } from '@/components/filter-disclosure';
import { apiMessage } from '@/lib/poles';
import { DemoTag, ErrorPanel, StatusBadge } from '@/components/poles/bits';
import { PublicLayout, usePageMeta } from '@/components/public/layout';
import { CardQr, useInView } from '@/components/public/pole-qr';

export { QrBlock, saveQrPng } from '@/components/public/pole-qr';

const PAGE = 12;
const uniq = (xs: string[]) => [...new Set(xs)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

function PoleCard({ p }: { p: PublicPole }) {
  const [ref, seen] = useInView<HTMLElement>();
  const enc = encodeURIComponent(p.poleCode);
  return (
    <article ref={ref} data-testid={`card-pole-${p.poleCode}`}
      className="min-w-0 flex flex-col rounded-2xl border border-border bg-card p-4 shadow-[0_10px_28px_-24px_rgb(var(--lt-black-rgb)/0.6)] transition-shadow duration-200 hover:shadow-[0_16px_34px_-22px_rgb(var(--lt-black-rgb)/0.55)]">
      <div className="flex flex-col items-start gap-1.5">
        <Link href={`/pole/${enc}`} data-testid={`link-pole-${p.poleCode}`} className="min-w-0 break-all font-mono text-base font-bold text-lt-black underline-offset-4 hover:underline">
          <span data-testid={`text-pole-code-${p.poleCode}`}>{p.poleCode}</span>
        </Link>
        <div className="flex flex-wrap gap-1.5"><StatusBadge status={p.operationalStatus} />{p.isDemo && <DemoTag />}</div>
      </div>
      <div className="mt-3"><CardQr pole={p} enabled={seen} /></div>
      <div className="mt-3 break-words text-sm">
        <p className="font-semibold text-lt-black">{p.street}</p>
        <p className="mt-0.5 flex gap-1.5 text-[13px] text-lt-support"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lt-orange" /><span className="line-clamp-2">{p.address}</span></p>
        <dl className="mt-2 grid grid-cols-2 gap-3 text-[13px]">
          <div><dt className="inline text-lt-support">Ward </dt><dd className="inline font-semibold text-lt-body">{p.ward}</dd></div>
          <div><dt className="inline text-lt-support">Zone </dt><dd className="inline font-semibold text-lt-body">{p.zone}</dd></div>
        </dl>
      </div>
      <Link href={`/complaint/${enc}`} data-testid={`link-complaint-${p.poleCode}`}
        className="mt-4 inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-bold text-lt-action-text transition-colors hover:bg-lt-orange-hover">
        Open complaint page<ArrowRight className="h-4 w-4" />
      </Link>
    </article>
  );
}

const selectCls = 'h-11 min-w-0 w-full rounded-lg border border-border bg-card px-3 text-sm text-lt-body outline-none focus-visible:ring-2 focus-visible:ring-lt-black disabled:opacity-60';

export default function PublicPolesPage() {
  usePageMeta('Find a Light Pole · Nagarjyot', 'Find the exact active light pole near you and open its complaint page or QR code.');
  const q = useListPublicPoles({ query: { queryKey: getListPublicPolesQueryKey(), staleTime: 30_000, refetchOnMount: true, refetchOnWindowFocus: true } });
  const [term, setTerm] = useState('');
  const [zone, setZone] = useState('');
  const [ward, setWard] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const all = useMemo(() => (q.data ?? []).filter((p) => p.operationalStatus === 'Active'), [q.data]);
  const zones = useMemo(() => uniq(all.map((p) => p.zone)), [all]);
  const wards = useMemo(() => uniq(all.filter((p) => !zone || p.zone === zone).map((p) => p.ward)), [all, zone]);
  const t = term.trim().toLowerCase();
  const list = useMemo(() => all.filter((p) =>
    (!zone || p.zone === zone) && (!ward || p.ward === ward) &&
    (!t || [p.poleCode, p.street, p.address, p.ward, p.zone].some((v) => v.toLowerCase().includes(t)))), [all, zone, ward, t]);
  const shown = list.slice(0, limit);
  const filtered = !!(t || zone || ward);
  const reset = () => { setTerm(''); setZone(''); setWard(''); setLimit(PAGE); };

  return (
    <PublicLayout>
      <section className="border-b border-lt-hairline bg-background text-lt-black">
        <div className="mx-auto max-w-7xl px-5 py-7 lg:px-8">
          <h1 className="text-2xl font-extrabold tracking-tight sm:text-3xl">Find a Light Pole</h1>
          <p className="mt-1.5 max-w-2xl text-sm text-lt-support">Find the pole by its ID or street, then open its complaint page. The pole ID is printed on the sticker.</p>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-5 py-6 lg:px-8">
        {!q.isLoading && !q.isError && all.length > 0 && (
          <FilterDisclosure label="Pole discovery" summary={filtered ? 'Filters active' : 'All active poles'} className="mb-5"
            contentClassName="grid gap-3 md:grid-cols-[1.6fr_1fr_1fr_auto] md:items-end">
            <div className="min-w-0">
              <label htmlFor="pole-search" className="mb-1 block text-xs font-bold text-lt-body">Search</label>
              <div className="flex h-11 items-center gap-2 rounded-lg border border-border px-3 focus-within:ring-2 focus-within:ring-lt-black">
                <Search className="h-4 w-4 text-lt-support" aria-hidden />
                <input id="pole-search" type="search" value={term} onChange={(e) => { setTerm(e.target.value); setLimit(PAGE); }} placeholder="Pole ID, street or area" className="h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-lt-support" data-testid="input-search-poles" />
              </div>
            </div>
            <div className="min-w-0">
              <label htmlFor="pole-zone" className="mb-1 block text-xs font-bold text-lt-body">Zone</label>
              <select id="pole-zone" value={zone} onChange={(e) => { setZone(e.target.value); setWard(''); setLimit(PAGE); }} className={selectCls} data-testid="select-zone">
                <option value="">All zones</option>
                {zones.map((z) => <option key={z} value={z}>{z}</option>)}
              </select>
            </div>
            <div className="min-w-0">
              <label htmlFor="pole-ward" className="mb-1 block text-xs font-bold text-lt-body">Ward</label>
              <select id="pole-ward" value={ward} onChange={(e) => { setWard(e.target.value); setLimit(PAGE); }} className={selectCls} data-testid="select-ward">
                <option value="">{zone ? `All wards in ${zone}` : 'All wards'}</option>
                {wards.map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
            </div>
            <button type="button" onClick={reset} disabled={!filtered} data-testid="button-reset-filters" className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-border px-4 text-sm font-semibold text-lt-black transition-colors hover:bg-lt-black/5 disabled:opacity-50">
              <RotateCcw className="h-4 w-4" />Reset
            </button>
          </FilterDisclosure>
        )}

        {q.isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4" data-testid="status-poles-loading" aria-busy="true" aria-label="Loading light poles">
            {Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-[420px] rounded-2xl" />)}
          </div>
        ) : q.isError ? (
          <ErrorPanel title="Couldn't load light poles" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />
        ) : all.length === 0 ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center" data-testid="status-poles-empty">
            <div className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-lt-black/8 text-lt-black"><Lightbulb className="h-5 w-5" /></div>
            <h2 className="mt-4 text-lg font-bold text-lt-black">No active light poles yet</h2>
            <p className="mt-2 text-sm text-lt-support">Poles appear here once the municipality registers them and marks them active. A registered active pole is required to report an issue.</p>
          </div>
        ) : (
          <>
            <p className="mb-4 text-sm text-lt-support" aria-live="polite" data-testid="text-pole-count">
              Showing <strong className="text-lt-body">{list.length}</strong> of {all.length} active {all.length === 1 ? 'pole' : 'poles'}
              {shown.length < list.length && ` matching filters · ${shown.length} displayed`}
              {all.some((p) => p.isDemo) && ' · Poles tagged Demo are fictional'}
            </p>
            {list.length === 0 ? (
              <div className="mx-auto max-w-md rounded-2xl border border-dashed border-border bg-card px-6 py-12 text-center" data-testid="status-poles-nomatch">
                <SearchX className="mx-auto h-6 w-6 text-lt-support" />
                <h2 className="mt-3 text-lg font-bold text-lt-black">No poles match these filters</h2>
                <p className="mt-1.5 text-sm text-lt-support">Check the pole ID on the sticker, or try a broader street, ward or zone.</p>
                <button type="button" onClick={reset} className="mt-5 inline-flex h-11 items-center gap-1.5 rounded-lg border border-border px-4 text-sm font-semibold text-lt-black hover:bg-lt-black/5" data-testid="button-reset-nomatch"><RotateCcw className="h-4 w-4" />Clear filters</button>
              </div>
            ) : (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{shown.map((p) => <PoleCard key={p.poleCode} p={p} />)}</div>
                {list.length > shown.length && (
                  <div className="mt-6 text-center">
                    <button type="button" onClick={() => setLimit((l) => l + PAGE)} data-testid="button-load-more" className="inline-flex h-11 items-center rounded-lg border border-border bg-card px-5 text-sm font-semibold text-lt-black transition-colors hover:bg-lt-black/5">
                      Show {Math.min(PAGE, list.length - shown.length)} more ({shown.length} of {list.length})
                    </button>
                  </div>
                )}
              </>
            )}
          </>
        )}
      </section>
    </PublicLayout>
  );
}
