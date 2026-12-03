import { useEffect, useMemo, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  createReportPreview, useGetReportOptions, useGetReportPage, getGetReportPageQueryKey, getDownloadReportUrl,
  type ReportFilters, type ReportFiltersPeriod, type ReportSection, type ReportView, type ReportTable, type ReportMetric,
  type GetReportPageParams, type DownloadReportFormat, type GisOptions,
} from '@workspace/api-client-react';
import {
  AlertTriangle, ArrowDown, ArrowLeft, ArrowUp, ArrowUpDown, ChevronLeft, ChevronRight, Eye, FileSpreadsheet,
  FileText, FileDown, Printer, RotateCcw, RotateCw, SlidersHorizontal,
} from 'lucide-react';
import { sameOrigin, errorStatus } from '@/lib/auth';
import { apiMessage, handleAuthError, useAuthErrorWatch } from '@/lib/poles';
import { QueryError } from '@/components/complaint/admin-complaint-ui';
import { ReportChartPanel } from '@/components/reports/report-chart';
import { useToast } from '@/hooks/use-toast';
import { FilterDisclosure } from '@/components/filter-disclosure';

const PERIODS: { v: ReportFiltersPeriod; label: string }[] = [
  { v: 'today', label: 'Today' }, { v: '7d', label: 'Last 7 days' }, { v: '30d', label: 'Last 30 days' }, { v: '90d', label: 'Last 90 days' },
  { v: 'month', label: 'This month' }, { v: 'lastMonth', label: 'Last month' }, { v: 'custom', label: 'Custom' },
];
const SECTIONS: { v: ReportSection; label: string }[] = [
  { v: 'complaints', label: 'Complaint summary' }, { v: 'wards', label: 'Ward-wise' }, { v: 'priorities', label: 'Priority-wise' },
  { v: 'statuses', label: 'Status-wise' }, { v: 'categories', label: 'Category-wise' }, { v: 'poles', label: 'Pole-wise' },
  { v: 'resolution', label: 'Resolution performance' },
];
const PAGE_SIZE = 25;
const DEFAULT: ReportFilters = { period: '30d' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) => {
  const d = new Date(`${s}T00:00:00Z`);
  return DATE_RE.test(s) && Number.isFinite(d.getTime()) && d.toISOString().slice(0, 10) === s;
};
const utc = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? iso : `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`; };
const day = (s: string) => s.slice(0, 10);
const FILTER_LABELS: [keyof ReportFilters, string][] = [['zone', 'Zone'], ['ward', 'Ward'], ['street', 'Street'], ['poleCode', 'Pole ID'], ['category', 'Category'], ['priority', 'Priority'], ['status', 'Status']];

function clean(f: ReportFilters): ReportFilters {
  const out: ReportFilters = {};
  for (const [k, v] of Object.entries(f)) if (typeof v === 'string' && v.trim()) (out as Record<string, string>)[k] = v.trim();
  if (out.period !== 'custom') { delete out.from; delete out.to; }
  return out;
}

class ReportDownloadError extends Error { constructor(m: string, readonly status: number | null) { super(m); } }
async function downloadReportFile(captureId: string, section: ReportSection, format: DownloadReportFormat) {
  let res: Response;
  try { res = await fetch(getDownloadReportUrl({ captureId, section, format }), { credentials: 'same-origin' }); }
  catch { throw new ReportDownloadError('Could not reach the server. Check your connection and try again.', null); }
  if (!res.ok) {
    let msg = res.status === 410 ? 'This report snapshot has expired. Refresh the snapshot and download again.' : `Download failed (HTTP ${res.status}).`;
    try { const j = await res.json(); if (j && typeof j.error === 'string') msg = j.error; else if (j && typeof j.message === 'string') msg = j.message; } catch { /* not json */ }
    throw new ReportDownloadError(msg, res.status);
  }
  const blob = await res.blob();
  const cd = res.headers.get('content-disposition') ?? '';
  const name = /filename="?([^";]+)"?/i.exec(cd)?.[1] ?? `nagarjyot-${section}-report.${format}`;
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = href; a.download = name; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

const sel = 'mt-1 block h-10 w-full rounded-lg border border-input bg-card px-2 text-sm text-lt-body focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-50';
const lab = 'block text-[11px] font-semibold uppercase tracking-wide text-lt-support';

export default function AdminReportsPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const [draft, setDraft] = useState<ReportFilters>(DEFAULT);
  const [applied, setApplied] = useState<{ filters: ReportFilters; rev: number }>({ filters: DEFAULT, rev: 0 });
  const [section, setSection] = useState<ReportSection>('complaints');
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ col: number; dir: 'asc' | 'desc' } | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);

  // Clear every capture/page cache on unmount.
  useEffect(() => () => {
    qc.removeQueries({ queryKey: ['report-capture'] });
    qc.removeQueries({ queryKey: getGetReportPageQueryKey() });
  }, [qc]);

  const options = useGetReportOptions({ request: sameOrigin });
  useAuthErrorWatch(options.error);

  const capture = useQuery<ReportView>({
    queryKey: ['report-capture', applied.rev],
    queryFn: ({ signal }) => createReportPreview(applied.filters, { ...sameOrigin, signal }),
    staleTime: Infinity, gcTime: 0, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  useAuthErrorWatch(capture.error);
  const view = capture.data;

  const apply = (f: ReportFilters) => {
    qc.removeQueries({ queryKey: ['report-capture'] });
    setApplied((a) => ({ filters: clean(f), rev: a.rev + 1 }));
    setPage(1); setSort(null); setPreview(false);
  };
  const refresh = () => apply(applied.filters);

  const isDefaultPage = section === 'complaints' && page === 1 && !sort;
  const pageParams = useMemo<GetReportPageParams>(() => ({
    captureId: view?.captureId ?? '', section, page, size: PAGE_SIZE,
    ...(sort ? { sort: sort.col, direction: sort.dir } : {}),
  }), [view?.captureId, section, page, sort]);
  const pageQ = useGetReportPage(pageParams, {
    query: { queryKey: getGetReportPageQueryKey(pageParams), enabled: !!view && !isDefaultPage, staleTime: Infinity, gcTime: 60_000 },
    request: sameOrigin,
  });
  useAuthErrorWatch(pageQ.error);
  const table: ReportTable | undefined = !view ? undefined : isDefaultPage ? view.table : pageQ.data;
  const tableStale = !isDefaultPage && pageQ.isPlaceholderData;

  const expired = errorStatus(capture.error) === 410 || errorStatus(pageQ.error) === 410;

  const doDownload = async (format: DownloadReportFormat) => {
    if (!view) return;
    setBusy(format);
    try {
      await downloadReportFile(view.captureId, section, format);
      toast({ title: 'Download started', description: `Full ${SECTIONS.find((s) => s.v === section)?.label} report, ${format.toUpperCase()}.` });
    } catch (e) {
      const err = e as ReportDownloadError;
      if (err.status === 401 || err.status === 403) handleAuthError(qc, { status: err.status });
      toast({ variant: 'destructive', title: err.status === 410 ? 'Snapshot expired' : 'Download failed', description: err.message });
    } finally { setBusy(null); }
  };
  const doPrint = () => {
    if (!view) return;
    const w = window.open('', '_blank');
    if (w) {
      w.opener = null;
      w.location.href = getDownloadReportUrl({ captureId: view.captureId, section, format: 'html' });
    }
    if (!w) toast({ variant: 'destructive', title: 'Pop-up blocked', description: 'Allow pop-ups for this site to open the printable report.' });
  };

  const pending = capture.isFetching;
  const headerTitle = preview ? 'Report preview' : 'Reports & export';

  return (
    <div className="mx-auto max-w-[1400px]">
      <header className="lt-rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lt-peach-text">Auditable records</p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-lt-black sm:text-[1.75rem]" data-testid="text-page-title">{headerTitle}</h2>
          <p className="mt-1 max-w-2xl text-sm text-lt-support">
            Every report is drawn from one frozen snapshot. Cards, charts, tables and downloads all describe the same rows. Snapshots expire after 15 minutes.
          </p>
        </div>
        {preview && (
          <button type="button" onClick={() => setPreview(false)} data-testid="button-back-reports"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">
            <ArrowLeft className="h-4 w-4" /> Back to Reports
          </button>
        )}
      </header>

      {!preview && (
        <FilterDisclosure label="Reports" className="mt-5" summary={`${PERIODS.find((p) => p.v === applied.filters.period)?.label ?? 'Reporting period'}${applied.filters.period === 'custom' ? ` · ${applied.filters.from ?? ''} – ${applied.filters.to ?? ''}` : ''} · ${FILTER_LABELS.some(([k]) => applied.filters[k]) ? 'Filters active' : 'Citywide'}${JSON.stringify(clean(draft)) !== JSON.stringify(applied.filters) ? ' · Unapplied changes' : ''}`}>
        <FilterPanel draft={draft} setDraft={setDraft} options={options} pending={pending}
          onApply={() => apply(draft)} onReset={() => { setDraft(DEFAULT); apply(DEFAULT); }}
          dirty={JSON.stringify(clean(draft)) !== JSON.stringify(applied.filters)} limit={view?.limit} />
        </FilterDisclosure>
      )}

      {pending && (
        <div className="mt-5 space-y-4" role="status" aria-live="polite" data-testid="status-capturing">
          <p className="text-sm font-semibold text-lt-support">Capturing a new snapshot for the applied filters...</p>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">{Array.from({ length: 7 }, (_, i) => <div key={i} className="h-24 animate-pulse rounded-xl bg-lt-light-silver" />)}</div>
          <div className="h-64 animate-pulse rounded-xl bg-lt-light-silver" />
        </div>
      )}

      {!pending && capture.isError && (
        <div className="mt-5">
          {errorStatus(capture.error) === 400 || errorStatus(capture.error) === 413 || errorStatus(capture.error) === 422 ? (
            <div className="rounded-xl border border-danger/40 bg-danger/8 p-5 text-sm text-danger-text" role="alert" data-testid="status-capture-rejected">
              <p className="flex items-center gap-2 font-semibold"><AlertTriangle className="h-4 w-4" /> The report could not be generated.</p>
              <p className="mt-1">{apiMessage(capture.error)}</p>
              <p className="mt-2 text-lt-body">Narrow the scope: choose a shorter date range, a single zone or ward, or add a category, priority or status filter, then apply again.</p>
            </div>
          ) : <QueryError error={capture.error} onRetry={refresh} what="the report snapshot" />}
        </div>
      )}

      {!pending && view && (
        <>
          <CaptureMeta view={view} expired={expired} onRefresh={refresh} />
          <MetricCards metrics={view.metrics} />
          <PerformanceStrip perf={view.performance} />

          {preview ? null : (
            <section aria-labelledby="charts-h" className="mt-6">
              <h3 id="charts-h" className="text-base font-bold text-lt-black">Charts</h3>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">{view.charts.map((c, i) => <ReportChartPanel key={`${c.title}-${i}`} chart={c} index={i} />)}</div>
            </section>
          )}

          <section aria-labelledby="table-h" className="mt-6 overflow-hidden rounded-2xl border border-card-border bg-card">
            <div className="flex flex-wrap items-center gap-3 border-b border-lt-light-silver p-4">
              <label className={`${lab} min-w-[220px] flex-1 sm:flex-none`}>Report section
                <select value={section} onChange={(e) => { setSection(e.target.value as ReportSection); setPage(1); setSort(null); }} className={sel} data-testid="select-section">
                  {SECTIONS.map((s) => <option key={s.v} value={s.v}>{s.label}</option>)}
                </select>
              </label>
              <div className="ml-auto flex flex-wrap gap-2">
                {!preview && (
                  <button type="button" onClick={() => setPreview(true)} data-testid="button-preview"
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-lt-black px-3 text-sm font-semibold text-lt-inverse hover:opacity-90 focus-visible:outline-2 focus-visible:outline-lt-orange">
                    <Eye className="h-4 w-4" /> Preview report
                  </button>
                )}
                <DownloadButtons busy={busy} disabled={expired} onDownload={doDownload} onPrint={doPrint} />
              </div>
              <p className="w-full text-xs text-lt-support">Downloads and print contain the <b className="text-lt-body">entire</b> selected report from this snapshot, not just the page shown below.</p>
            </div>
            <DataTable table={table} loading={!table && pageQ.isFetching} stale={tableStale} error={pageQ.isError && !expired ? pageQ.error : null}
              onRetry={() => pageQ.refetch()} sort={sort} onSort={(col) => { setSort((s) => ({ col, dir: s?.col === col && s.dir === 'asc' ? 'desc' : 'asc' })); setPage(1); }}
              page={page} setPage={setPage} />
          </section>

          {preview && (
            <section aria-labelledby="pcharts-h" className="mt-6">
              <h3 id="pcharts-h" className="text-base font-bold text-lt-black">Charts in this report</h3>
              <div className="mt-3 grid gap-4 lg:grid-cols-2">{view.charts.map((c, i) => <ReportChartPanel key={`${c.title}-${i}`} chart={c} index={i} />)}</div>
              <button type="button" onClick={() => setPreview(false)} data-testid="button-back-reports-bottom"
                className="mt-6 inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">
                <ArrowLeft className="h-4 w-4" /> Back to Reports
              </button>
            </section>
          )}
        </>
      )}
    </div>
  );
}

type OptionsQ = { data?: GisOptions; isError: boolean; refetch: () => unknown };
function FilterPanel({ draft, setDraft, options, pending, onApply, onReset, dirty, limit }: {
  draft: ReportFilters; setDraft: (f: ReportFilters) => void; options: OptionsQ; pending: boolean; onApply: () => void; onReset: () => void; dirty: boolean; limit?: number;
}) {
  const o = options.data;
  const locs = o?.locations ?? [];
  const zones = [...new Set(locs.map((l) => l.zone))].sort();
  const wards = [...new Set(locs.filter((l) => !draft.zone || l.zone === draft.zone).map((l) => l.ward))].sort();
  const streets = [...new Set(locs.filter((l) => (!draft.zone || l.zone === draft.zone) && (!draft.ward || l.ward === draft.ward)).map((l) => l.street))].sort();
  const set = (k: keyof ReportFilters, v: string) => {
    const next = { ...draft, [k]: v || undefined } as ReportFilters;
    if (k === 'zone') { next.ward = undefined; next.street = undefined; }
    if (k === 'ward') next.street = undefined;
    setDraft(next);
  };
  const custom = draft.period === 'custom';
  const err = !custom ? null : !draft.from || !draft.to ? 'Choose both a start and end date.'
    : !validDate(draft.from) || !validDate(draft.to) ? 'Dates must be valid calendar days.' : draft.from > draft.to ? 'Start date must be on or before the end date.' : null;
  const poleErr = draft.poleCode && draft.poleCode.trim().length > 100 ? 'Pole ID is too long.' : null;

  return (
    <form aria-label="Report filters" onSubmit={(e) => { e.preventDefault(); if (!err && !poleErr) onApply(); }}>
      <div className="flex flex-wrap items-center gap-2">
        <SlidersHorizontal className="h-4 w-4 text-lt-support" aria-hidden="true" />
        <h3 className="text-sm font-bold text-lt-black">Filters</h3>
        <span className={`ml-auto rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${dirty ? 'bg-lt-orange/20 text-warning-text' : 'bg-lt-light-silver text-lt-support'}`} role="status" data-testid="status-draft">
          {dirty ? 'Draft — not yet applied' : 'Matches applied report'}
        </span>
      </div>
      <div role="group" aria-label="Reporting period" className="mt-3 flex flex-wrap gap-1 rounded-lg bg-lt-off-white p-1">
        {PERIODS.map((p) => (
          <button key={p.v} type="button" aria-pressed={draft.period === p.v} data-testid={`button-period-${p.v}`}
            onClick={() => setDraft({ ...draft, period: p.v })}
            className={`rounded-md px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-lt-focus ${draft.period === p.v ? 'bg-lt-black text-lt-inverse' : 'text-lt-body hover:bg-lt-black/6'}`}>{p.label}</button>
        ))}
      </div>
      {custom && (
        <div className="mt-3 grid grid-cols-2 gap-3 sm:max-w-md">
          <label className={lab}>From (UTC)<input type="date" value={draft.from ?? ''} max={draft.to || undefined} onChange={(e) => set('from', e.target.value)} className={sel} data-testid="input-from" /></label>
          <label className={lab}>To (UTC, inclusive)<input type="date" value={draft.to ?? ''} min={draft.from || undefined} onChange={(e) => set('to', e.target.value)} className={sel} data-testid="input-to" /></label>
        </div>
      )}
      {options.isError && <p className="mt-3 text-sm text-danger-text" role="alert">Could not load filter options. <button type="button" className="font-semibold underline" onClick={() => options.refetch()} data-testid="button-retry-options">Retry</button></p>}
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <label className={lab}>Zone<select value={draft.zone ?? ''} onChange={(e) => set('zone', e.target.value)} className={sel} disabled={!o} data-testid="select-zone"><option value="">All zones</option>{zones.map((z) => <option key={z}>{z}</option>)}</select></label>
        <label className={lab}>Ward<select value={draft.ward ?? ''} onChange={(e) => set('ward', e.target.value)} className={sel} disabled={!o} data-testid="select-ward"><option value="">All wards</option>{wards.map((z) => <option key={z}>{z}</option>)}</select></label>
        <label className={lab}>Street<select value={draft.street ?? ''} onChange={(e) => set('street', e.target.value)} className={sel} disabled={!o} data-testid="select-street"><option value="">All streets</option>{streets.map((z) => <option key={z}>{z}</option>)}</select></label>
        <label className={lab}>Pole ID<input value={draft.poleCode ?? ''} maxLength={100} placeholder="e.g. LP-MH-0041" onChange={(e) => set('poleCode', e.target.value)} className={sel} data-testid="input-pole-code" /></label>
        <label className={lab}>Category<select value={draft.category ?? ''} onChange={(e) => set('category', e.target.value)} className={sel} disabled={!o} data-testid="select-category"><option value="">All categories</option>{o?.categories.map((z) => <option key={z}>{z}</option>)}</select></label>
        <label className={lab}>Priority<select value={draft.priority ?? ''} onChange={(e) => set('priority', e.target.value)} className={sel} disabled={!o} data-testid="select-priority"><option value="">All priorities</option>{o?.priorities.map((z) => <option key={z}>{z}</option>)}</select></label>
        <label className={lab}>Status<select value={draft.status ?? ''} onChange={(e) => set('status', e.target.value)} className={sel} disabled={!o} data-testid="select-status"><option value="">All statuses</option>{o?.statuses.map((z) => <option key={z}>{z}</option>)}</select></label>
        <div className="flex items-end gap-2">
          <button type="submit" disabled={pending || !!err || !!poleErr} data-testid="button-apply"
            className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-lt-black hover:bg-lt-orange-hover focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-50">Apply filters</button>
          <button type="button" onClick={onReset} disabled={pending} data-testid="button-reset"
            className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-50"><RotateCcw className="h-4 w-4" /> Reset</button>
        </div>
      </div>
      {(err || poleErr) && <p className="mt-2 text-sm text-danger-text" role="alert" data-testid="status-filter-error">{err ?? poleErr}</p>}
      <p className="mt-3 text-xs text-lt-support">
        Dates are complaint submission days in UTC, inclusive. Location and Pole ID scope everything; category, priority, status and dates scope complaints only.
        Each snapshot holds at most {(limit ?? 10000).toLocaleString()} complaints and {(limit ?? 10000).toLocaleString()} poles; larger selections are refused, never truncated.
      </p>
    </form>
  );
}

function CaptureMeta({ view, expired, onRefresh }: { view: ReportView; expired: boolean; onRefresh: () => void }) {
  const f = view.filters;
  const active = FILTER_LABELS.filter(([k]) => f[k]);
  const period = PERIODS.find((p) => p.v === f.period)?.label ?? 'Default';
  return (
    <section aria-label="Snapshot details" className="mt-5 rounded-xl bg-lt-black p-5 text-lt-inverse" data-surface="dark" data-testid="section-capture">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-lt-orange">Applied snapshot</p>
          <p className="mt-1 text-lg font-semibold" data-testid="text-window">{day(view.from)} to {day(view.to)} <span className="text-sm font-normal text-lt-silver">inclusive · {view.timezone} · {period}</span></p>
          <ul className="mt-2 flex flex-wrap gap-1.5" aria-label="Applied filters">
            {active.length ? active.map(([k, l]) => <li key={k} className="rounded-full border border-lt-silver/40 px-2.5 py-0.5 text-xs" data-testid={`chip-filter-${k}`}>{l}: <b>{String(f[k])}</b></li>)
              : <li className="text-xs text-lt-silver">No location or complaint filters — citywide.</li>}
          </ul>
          <p className="mt-2 max-w-3xl text-xs text-lt-silver" data-testid="text-scope">{view.scope}</p>
        </div>
        <dl className="grid shrink-0 grid-cols-2 gap-x-5 gap-y-1 font-mono text-xs">
          <dt className="text-lt-silver">Generated</dt><dd data-testid="text-generated">{utc(view.generatedAt)}</dd>
          <dt className="text-lt-silver">Expires</dt><dd data-testid="text-expires">{utc(view.expiresAt)}</dd>
          <dt className="text-lt-silver">Snapshot</dt><dd className="truncate" title={view.captureId}>{view.captureId.slice(0, 8)}</dd>
        </dl>
        {!expired && <button type="button" onClick={onRefresh} data-testid="button-refresh-snapshot"
          className="inline-flex items-center gap-1.5 rounded-lg border border-lt-silver/50 px-3 py-2 text-xs font-semibold text-lt-inverse hover:bg-lt-inverse/10">
          <RotateCw className="h-3.5 w-3.5" /> Refresh snapshot
        </button>}
      </div>
      {expired && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg bg-lt-orange/15 p-3 text-sm" role="alert" data-testid="status-expired">
          <AlertTriangle className="h-4 w-4 text-lt-orange" /> <span className="flex-1">This snapshot has expired. Refresh to capture current data with the same filters; figures may change.</span>
          <button type="button" onClick={onRefresh} data-testid="button-refresh-capture" className="inline-flex items-center gap-1.5 rounded-lg bg-lt-orange px-3 py-1.5 font-semibold text-lt-black"><RotateCw className="h-3.5 w-3.5" /> Refresh snapshot</button>
        </div>
      )}
    </section>
  );
}

function MetricCards({ metrics }: { metrics: ReportMetric[] }) {
  return (
    <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7" aria-label="Summary statistics">
      {metrics.map((m, i) => {
        const inventory = i === 0;
        const pct = /percent|%/i.test(m.label);
        return (
          <li key={m.label} className="lt-rise relative overflow-hidden rounded-2xl border border-card-border bg-card p-4" style={{ animationDelay: `${i * 35}ms` }} data-testid={`card-metric-${i}`}>
            <span className={`absolute inset-x-0 top-0 h-1 ${inventory ? 'bg-lt-black' : 'bg-lt-orange'}`} aria-hidden="true" />
            <p className="text-xs font-semibold text-lt-support">{m.label}</p>
            <p className="mt-1 font-mono text-2xl font-bold tabular-nums text-lt-black">
              {m.value === null ? <span className="text-lg text-lt-support">N/A</span> : pct ? `${m.value.toFixed(1)}%` : m.value.toLocaleString()}
            </p>
            <p className="mt-1 text-[11px] text-lt-support">{inventory ? 'Inventory · location scope only' : m.value === null ? 'No complaints in scope' : 'Complaints · full filters'}</p>
          </li>
        );
      })}
    </ul>
  );
}

function PerformanceStrip({ perf }: { perf: ReportMetric[] }) {
  if (!perf.length) return null;
  return (
    <section aria-labelledby="perf-h" className="mt-4 rounded-2xl border border-card-border bg-card p-4">
      <h3 id="perf-h" className="text-sm font-bold text-lt-black">Resolution performance <span className="font-normal text-lt-support">· durations in hours, created to current resolution</span></h3>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-3 lg:grid-cols-6">
        {perf.map((m, i) => {
          const isHours = /hour|duration|fastest|longest|average/i.test(m.label);
          return (
            <div key={m.label} data-testid={`text-perf-${i}`}>
              <dt className="text-[11px] font-semibold text-lt-support">{m.label}</dt>
              <dd className="font-mono text-lg font-bold text-lt-black">{m.value === null ? <span className="text-sm text-lt-support">N/A</span> : isHours ? `${m.value.toFixed(1)} h` : m.value.toLocaleString()}</dd>
            </div>
          );
        })}
      </dl>
      <p className="mt-2 text-[11px] text-lt-support">Complaints missing a resolution timestamp are excluded from durations and counted separately above. N/A means no qualifying complaints.</p>
    </section>
  );
}

function DownloadButtons({ busy, disabled, onDownload, onPrint }: { busy: string | null; disabled: boolean; onDownload: (f: DownloadReportFormat) => void; onPrint: () => void }) {
  const btn = 'inline-flex h-10 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-50';
  const items: { f: DownloadReportFormat; label: string; Icon: typeof FileText }[] = [
    { f: 'xlsx', label: 'Excel', Icon: FileSpreadsheet }, { f: 'pdf', label: 'PDF', Icon: FileText }, { f: 'csv', label: 'CSV', Icon: FileDown },
  ];
  return (
    <>
      {items.map(({ f, label, Icon }) => (
        <button key={f} type="button" className={btn} disabled={disabled || !!busy} onClick={() => onDownload(f)} data-testid={`button-download-${f}`} aria-label={`Download full report as ${label}`}>
          <Icon className="h-4 w-4" /> {busy === f ? 'Preparing...' : label}
        </button>
      ))}
      <button type="button" className={btn} disabled={disabled} onClick={onPrint} data-testid="button-print" aria-label="Open printable full report in a new tab">
        <Printer className="h-4 w-4" /> Print
      </button>
    </>
  );
}

function DataTable({ table, loading, stale, error, onRetry, sort, onSort, page, setPage }: {
  table?: ReportTable; loading: boolean; stale: boolean; error: unknown; onRetry: () => void;
  sort: { col: number; dir: 'asc' | 'desc' } | null; onSort: (c: number) => void; page: number; setPage: (p: number) => void;
}) {
  if (error) return <div className="p-4"><QueryError error={error} onRetry={onRetry} what="this report page" /></div>;
  if (!table || loading) return <div className="space-y-2 p-4" role="status" aria-label="Loading table">{[0, 1, 2, 3, 4].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-lt-light-silver" />)}</div>;
  const pages = Math.max(1, Math.ceil(table.total / table.size));
  const first = table.total ? (table.page - 1) * table.size + 1 : 0;
  const last = Math.min(table.total, table.page * table.size);
  return (
    <div className={stale ? 'opacity-60 transition-opacity' : ''} aria-busy={stale}>
      <h3 id="table-h" className="px-4 pt-4 text-base font-bold text-lt-black" data-testid="text-table-title">{table.title}</h3>
      {!table.rows.length ? (
        <p className="px-4 py-12 text-center text-sm text-lt-support" data-testid="status-table-empty">No rows match the applied filters for this report.</p>
      ) : (
        <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-label={`${table.title} table`}>
          <table className="w-full min-w-[720px] text-sm" data-testid="table-report">
            <thead className="bg-lt-off-white text-left text-xs text-lt-support">
              <tr>{table.columns.map((c, i) => {
                const active = sort?.col === i;
                return (
                  <th key={i} scope="col" className={`px-3 py-2.5 ${c.type === 'number' ? 'text-right' : ''}`} aria-sort={active ? (sort!.dir === 'asc' ? 'ascending' : 'descending') : 'none'}>
                    <button type="button" onClick={() => onSort(i)} data-testid={`button-sort-${i}`} className="inline-flex items-center gap-1 font-semibold hover:text-lt-black focus-visible:outline-2 focus-visible:outline-lt-focus">
                      {c.label} {!active ? <ArrowUpDown className="h-3 w-3" /> : sort!.dir === 'asc' ? <ArrowUp className="h-3 w-3" /> : <ArrowDown className="h-3 w-3" />}
                    </button>
                  </th>);
              })}</tr>
            </thead>
            <tbody>{table.rows.map((r, ri) => (
              <tr key={ri} className="border-t border-lt-light-silver hover:bg-lt-off-white/60" data-testid={`row-report-${ri}`}>
                {r.cells.map((c, ci) => {
                  const t = table.columns[ci]?.type;
                  return <td key={ci} className={`px-3 py-2 ${t === 'number' ? 'text-right font-mono' : t === 'date' ? 'whitespace-nowrap font-mono text-xs' : ''}`}>
                    {c === null ? <span className="text-lt-support">N/A</span> : t === 'number' && typeof c === 'number' ? c.toLocaleString() : String(c)}
                  </td>;
                })}
              </tr>))}</tbody>
          </table>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3 border-t border-lt-light-silver px-4 py-3 text-sm">
        <span className="text-lt-support" data-testid="text-page-range">Rows {first.toLocaleString()}–{last.toLocaleString()} of {table.total.toLocaleString()} · preview page {page} of {pages}</span>
        <div className="ml-auto flex gap-2">
          <button type="button" disabled={page <= 1 || stale} onClick={() => setPage(page - 1)} data-testid="button-prev-page" aria-label="Previous page"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-border px-3 font-semibold disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-lt-focus"><ChevronLeft className="h-4 w-4" /> Prev</button>
          <button type="button" disabled={page >= pages || stale} onClick={() => setPage(page + 1)} data-testid="button-next-page" aria-label="Next page"
            className="inline-flex h-9 items-center gap-1 rounded-lg border border-border px-3 font-semibold disabled:opacity-40 focus-visible:outline-2 focus-visible:outline-lt-focus">Next <ChevronRight className="h-4 w-4" /></button>
        </div>
      </div>
    </div>
  );
}
