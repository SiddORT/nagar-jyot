import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import {
  useGetDashboardOperations, getGetDashboardOperationsQueryKey,
  useGetDashboardRecent, getGetDashboardRecentQueryKey,
  useGetWardAnalytics, getGetWardAnalyticsQueryKey,
  type GetWardAnalyticsParams, type GetWardAnalyticsPeriod, type DashboardAlertGroup, type WardAnalytics, type DashboardOperations, type DashboardComplaint,
} from '@workspace/api-client-react';
import {
  Activity, ArrowDown, ArrowRight, ArrowUp, ArrowUpDown, BarChart3, CalendarRange, CheckCircle2, ChevronLeft, ChevronRight,
  CircleDot, FileText, Inbox, Lightbulb, LightbulbOff, Loader2, Map as MapIcon, MessageSquareWarning, Plus, RotateCw, Search, Siren, Timer, Wrench, X,
} from 'lucide-react';
import { sameOrigin } from '@/lib/auth';
import { FilterDisclosure } from '@/components/filter-disclosure';
import { useAuthErrorWatch } from '@/lib/poles';
import { buildHref, useUrlParams } from '@/lib/url-state';
import { PriorityBadge, StatusBadge, fmtDate } from '@/components/complaint/admin-complaint-ui';
import { GisMapPanel } from '@/pages/admin-map';
import { DashboardCharts, wardKey, wardLabel } from '@/components/dashboard/dash-charts';
import { DASH_QUERY_ROOTS, Freshness, SectionHead, Skel, fmtTime, useDashboardHealth } from '@/components/dashboard/dash-ui';

const PERIODS: { v: GetWardAnalyticsPeriod; label: string }[] = [
  { v: 'today', label: 'Today' }, { v: '7d', label: '7 days' }, { v: '30d', label: '30 days' }, { v: '90d', label: '90 days' }, { v: 'custom', label: 'Custom' },
];
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;
const day = (s: string) => s.slice(0, 10);
const PAGE_SIZE = 10;
const ctl = 'h-9 rounded-lg border border-input bg-card px-2.5 text-sm text-lt-body focus-visible:outline-2 focus-visible:outline-lt-focus';
const card = 'rounded-2xl border border-card-border bg-card';

export default function CommandDashboardPage() {
  const [location] = useLocation();
  const base = location === '/admin/dashboard' ? '/admin/dashboard' : '/admin';
  const { params, update } = useUrlParams(base);
  const qc = useQueryClient();

  // Shared complaint date window (KPIs, charts, ward metrics only)
  const rawPeriod = params.get('period') as GetWardAnalyticsPeriod | null;
  const period: GetWardAnalyticsPeriod = PERIODS.some((p) => p.v === rawPeriod) ? rawPeriod! : '30d';
  const bucket = params.get('bucket') === 'monthly' ? 'monthly' : 'daily';
  const urlFrom = params.get('from') ?? '';
  const urlTo = params.get('to') ?? '';
  const [from, setFrom] = useState(urlFrom);
  const [to, setTo] = useState(urlTo);
  useEffect(() => { setFrom(urlFrom); setTo(urlTo); }, [urlFrom, urlTo]);
  const customErr = period !== 'custom' ? null
    : !urlFrom || !urlTo ? 'Choose a start and end date, then apply.'
    : !validDate(urlFrom) || !validDate(urlTo) ? 'Dates must be valid calendar days.'
    : urlFrom > urlTo ? 'Start date must be on or before the end date.' : null;
  const formErr = from && to && from > to ? 'Start date must be on or before the end date.' : null;
  const aq = useMemo<GetWardAnalyticsParams>(() => (period === 'custom' ? { period, from: urlFrom, to: urlTo, bucket } : { period, bucket }), [period, urlFrom, urlTo, bucket]);
  const a = useGetWardAnalytics(aq, { query: { queryKey: getGetWardAnalyticsQueryKey(aq), enabled: !customErr, placeholderData: (p) => p }, request: sameOrigin });

  // Operations (inventory + all-time alerts)
  const rawDays = Number(params.get('pendingDays'));
  const pendingDays = Number.isInteger(rawDays) && rawDays >= 1 && rawDays <= 365 ? rawDays : 7;
  const oq = useMemo(() => ({ longPendingDays: pendingDays }), [pendingDays]);
  const ops = useGetDashboardOperations(oq, { query: { queryKey: getGetDashboardOperationsQueryKey(oq), placeholderData: (p) => p }, request: sameOrigin });

  // Latest ten (server search)
  const q = params.get('q') ?? '';
  const rq = useMemo(() => (q ? { search: q } : {}), [q]);
  const recent = useGetDashboardRecent(rq, { query: { queryKey: getGetDashboardRecentQueryKey(rq), placeholderData: (p) => p }, request: sameOrigin });

  useAuthErrorWatch(a.error);
  useAuthErrorWatch(ops.error);
  useAuthErrorWatch(recent.error);

  const health = useDashboardHealth();
  const [refreshing, setRefreshing] = useState(false);
  const refreshAll = async () => {
    setRefreshing(true);
    try {
      await qc.refetchQueries({ type: 'active', predicate: (x) => DASH_QUERY_ROOTS.includes(String(x.queryKey[0])) });
    } finally { setRefreshing(false); }
  };

  const [now, setNow] = useState(() => new Date());
  useEffect(() => { const t = window.setInterval(() => setNow(new Date()), 60_000); return () => window.clearInterval(t); }, []);

  const d = a.data;
  const aStale = a.isError || a.isPlaceholderData;
  const win = d ? { from: day(d.from), to: day(d.to) } : null;
  const cHref = (extra: Record<string, string>) => buildHref('/admin/complaints', { ...(win ?? {}), ...extra });

  const busy = refreshing || health.fetching > 0;
  const failedCount = health.failed.length;
  const statusText = customErr ? 'Complaint window needs attention' : failedCount ? `${failedCount} section${failedCount > 1 ? 's' : ''} failed to refresh`
    : health.pending > 0 ? 'Loading data' : busy ? 'Refreshing' : 'All sections loaded';

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <FilterDisclosure label="Complaint date window"
        contentClassName={`${card} flex flex-wrap items-end gap-3 p-4`}
        summary={`${period === 'custom' ? `${urlFrom || 'Start date needed'} – ${urlTo || 'End date needed'}` : PERIODS.find((p) => p.v === period)?.label} · ${bucket}${from !== urlFrom || to !== urlTo ? ' · Unapplied dates' : ''}${formErr || customErr ? ' · Check dates' : ''}`}
        toolbar={(trigger) => (
      <header className="lt-rise flex flex-wrap items-end gap-x-6 gap-y-4">
        <div className="min-w-0 flex-1 basis-72">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lt-peach-text">Streetlight Infrastructure &amp; Complaint Monitoring</p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-lt-black sm:text-[1.75rem]" data-testid="text-dashboard-title">Smart City Command Centre</h2>
          <dl className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs">
            <div className="flex gap-1.5"><dt className="text-lt-support">Today</dt><dd className="font-semibold text-lt-black" data-testid="text-current-date">{now.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>
            <div className="flex gap-1.5">
              <dt className="text-lt-support">{failedCount ? 'Oldest data shown' : 'Last full refresh'}</dt>
              <dd className="font-mono font-semibold text-lt-black" data-testid="text-last-refresh">
                {failedCount || health.pending ? (health.oldest ? fmtTime(health.oldest) : 'None yet') : health.oldest ? fmtTime(health.oldest) : 'None yet'}
              </dd>
            </div>
          </dl>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="status" aria-live="polite" data-testid="status-dashboard"
            className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${failedCount || customErr ? 'border-danger/30 bg-danger/10 text-danger-text' : busy || health.pending ? 'border-lt-hairline bg-card text-lt-body' : 'border-success/30 bg-success/10 text-success-text'}`}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" /> : failedCount ? <Siren className="h-3.5 w-3.5" /> : <CheckCircle2 className="h-3.5 w-3.5" />}
            {statusText}
          </div>
          <div className="flex items-center gap-2">
          {trigger}
          <button type="button" onClick={refreshAll} disabled={refreshing} data-testid="button-refresh"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-lt-black px-3.5 text-sm font-semibold text-lt-inverse transition-colors hover:bg-lt-text disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus">
            <RotateCw className={`h-4 w-4 ${refreshing ? 'animate-spin motion-reduce:animate-none' : ''}`} /> Refresh
          </button>
          </div>
        </div>
      </header>
        )}>
          <div className="min-w-0">
            <p className="text-[10.5px] font-semibold uppercase tracking-wide text-lt-support">Complaint window (KPIs, charts, ward metrics)</p>
            <div role="group" aria-label="Reporting period" className="mt-1 flex flex-wrap gap-1 rounded-lg bg-background p-1 ring-1 ring-lt-hairline">
              {PERIODS.map((p) => (
                <button key={p.v} type="button" aria-pressed={period === p.v} data-testid={`button-period-${p.v}`}
                  onClick={() => update(p.v === 'custom' ? { period: 'custom', from: from || win?.from, to: to || win?.to } : { period: p.v === '30d' ? null : p.v, from: null, to: null })}
                  className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-lt-focus ${period === p.v ? 'bg-card text-lt-black shadow-xs ring-1 ring-lt-hairline' : 'text-lt-support hover:text-lt-black'}`}>{p.label}</button>
              ))}
            </div>
          </div>
          {period === 'custom' && (
            <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (from && to && !formErr) update({ from, to }); }}>
              <label className="text-[10.5px] font-semibold uppercase tracking-wide text-lt-support">From
                <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} required data-testid="input-from" className={`mt-1 block ${ctl}`} /></label>
              <label className="text-[10.5px] font-semibold uppercase tracking-wide text-lt-support">To
                <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} required data-testid="input-to" className={`mt-1 block ${ctl}`} /></label>
              <button type="submit" disabled={!from || !to || !!formErr} data-testid="button-apply-range"
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-lt-black px-3 text-sm font-semibold text-lt-inverse disabled:opacity-50"><CalendarRange className="h-4 w-4" /> Apply</button>
            </form>
          )}
          <label className="text-[10.5px] font-semibold uppercase tracking-wide text-lt-support">Trend
            <select value={bucket} onChange={(e) => update({ bucket: e.target.value === 'daily' ? null : e.target.value })} data-testid="select-bucket" className={`mt-1 block ${ctl}`}>
              <option value="daily">Daily</option><option value="monthly">Monthly</option>
            </select></label>
          <p className="ml-auto text-xs text-lt-support" data-testid="text-window">
            {d ? <>Submitted <b className="text-lt-body">{day(d.from)}</b> to <b className="text-lt-body">{day(d.to)}</b> inclusive, {d.timezone}{aStale && <span className="ml-1.5 rounded bg-warning/15 px-1.5 py-0.5 font-semibold text-warning-text">stale</span>}</> : customErr ? '' : 'Resolving window...'}
          </p>
          {(formErr || customErr) && <p className="w-full text-sm text-danger-text" role="alert" data-testid="status-date-error">{formErr ?? customErr}</p>}
        </FilterDisclosure>

      <Kpis ops={ops} a={a} cHref={cHref} stale={aStale} />

      {/* Map + alerts */}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <section className={`${card} min-w-0 p-4`} aria-labelledby="map-h">
          <GisMapPanel basePath={base} prefix="map_" embedded
            embeddedHeading={<SectionHead id="map-h" eyebrow="All time, current" title="Command map" />} />
        </section>
        <div className="flex min-w-0 flex-col gap-5">
          <ResolutionSummary a={a} stale={aStale} />
          <Alerts ops={ops} pendingDays={pendingDays} setDays={(n) => update({ pendingDays: n === 7 ? null : String(n) }, true)} />
        </div>
      </div>

      {/* Charts */}
      <section aria-labelledby="charts-h" className="space-y-3">
        <SectionHead id="charts-h" eyebrow="Complaint window" title="Complaint analysis"
          sub="Includes complaints on archived poles. Submission dates; current status."
          right={<Freshness what="analytics" updatedAt={a.dataUpdatedAt} isError={a.isError} isFetching={a.isFetching} hasData={!!d} onRetry={() => a.refetch()} />} />
        {customErr ? null : !d ? (a.isError ? null : <div className="grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-72" />)}</div>)
          : <>
            {aStale && <p className="text-xs text-warning-text" data-testid="status-drill-disabled">Chart drilldowns are paused until the selected window loads; labels show the window actually displayed.</p>}
            <DashboardCharts d={d} drill={!aStale} />
          </>}
      </section>

      <WardTable a={a} params={params} update={update} stale={aStale} />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
        <Latest recent={recent} q={q} setQ={(v) => update({ q: v || null }, true)} />
        <QuickActions />
      </div>
    </div>
  );
}

/* ---------- KPIs ---------- */
type AQ = UseQueryResult<WardAnalytics, unknown>;
type OQ = UseQueryResult<DashboardOperations, unknown>;

function Kpis({ ops, a, cHref, stale }: { ops: OQ; a: AQ; cHref: (e: Record<string, string>) => string; stale: boolean }) {
  const o = ops.data; const m = a.data?.metrics;
  const inv: Kpi[] = [
    { label: 'Total Light Poles', icon: Lightbulb, value: o?.totalPoles, href: '/admin/light-poles', note: 'Registered, non-archived' },
    { label: 'Operational Poles', icon: CircleDot, value: o?.operational, href: '/admin/light-poles?status=Active', note: 'Status Active', tone: 'text-success-text' },
    { label: 'Non-Operational Poles', icon: LightbulbOff, value: o?.nonOperational, href: '/admin/light-poles?status=Non-Operational', note: 'Inactive + Under Maintenance', tone: o?.nonOperational ? 'text-warning-text' : undefined },
  ];
  const cmp: Kpi[] = [
    { label: 'Total Complaints', icon: Inbox, value: m?.total, href: cHref({}), note: 'Submitted in window' },
    { label: 'Open', icon: MessageSquareWarning, value: m?.open, href: cHref({ status: 'Open' }), note: 'Current status' },
    { label: 'In Progress', icon: Wrench, value: m?.inProgress, href: cHref({ status: 'In Progress' }), note: 'Current status', tone: 'text-info-text' },
    { label: 'Resolved', icon: CheckCircle2, value: m?.resolved, href: cHref({ status: 'Resolved' }), note: m ? (m.total ? `${m.resolutionPercentage.toFixed(1)}% (${m.resolved}/${m.total})` : 'No complaints') : '', tone: 'text-success-text' },
    { label: 'Emergency Complaints', icon: Siren, value: m?.emergency, href: cHref({ priority: 'Emergency' }), note: m ? `All statuses; ${m.unresolvedEmergency} unresolved` : '', tone: m?.emergency ? 'text-danger-text' : undefined },
  ];
  return (
    <section aria-label="Key indicators" className="grid gap-3 2xl:grid-cols-[3fr_5fr]">
      <div className={`${card} p-3`}>
        <div className="flex items-center justify-between px-1 pb-2">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-lt-support">Inventory, current</p>
          <Freshness what="operations" updatedAt={ops.dataUpdatedAt} isError={ops.isError} isFetching={ops.isFetching} hasData={!!o} onRetry={() => ops.refetch()} />
        </div>
        <ul className="grid grid-cols-1 gap-2 sm:grid-cols-3">{inv.map((k, i) => <KpiCard key={k.label} k={k} i={i} />)}</ul>
        <p className="px-1 pt-2 text-[11px] text-lt-support">Not affected by the date window. Non-Operational groups Inactive and Under Maintenance.</p>
      </div>
      <div className={`${card} p-3`}>
        <div className="flex items-center justify-between px-1 pb-2">
          <p className="text-[10.5px] font-semibold uppercase tracking-[0.18em] text-lt-support">Complaints in window{stale && a.data ? ' (stale)' : ''}</p>
        </div>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">{cmp.map((k, i) => <KpiCard key={k.label} k={k} i={i + 3} disabled={stale || !a.data} />)}</ul>
      </div>
    </section>
  );
}
type Kpi = { label: string; icon: typeof Inbox; value?: number; href: string; note: string; tone?: string };
function KpiCard({ k, i, dark, disabled }: { k: Kpi; i: number; dark?: boolean; disabled?: boolean }) {
  const Icon = k.icon;
  const body = (
    <>
      <span className="flex items-center gap-1.5 text-[11.5px] font-semibold">
        <Icon className={`h-4 w-4 ${dark ? 'text-lt-orange' : k.tone ?? 'text-lt-support'}`} aria-hidden="true" />
        <span className={dark ? 'text-lt-inverse/80' : 'text-lt-body'}>{k.label}</span>
      </span>
      {k.value === undefined ? <Skel className={`mt-2 h-7 w-14 ${dark ? 'opacity-20' : ''}`} />
        : <span className={`mt-1 block font-mono text-2xl font-bold tabular-nums ${dark ? 'text-lt-inverse' : k.tone ?? 'text-lt-black'}`}>{k.value.toLocaleString()}</span>}
      <span className={`mt-0.5 block text-[10.5px] leading-snug ${dark ? 'text-lt-inverse/55' : 'text-lt-support'}`}>{k.note}</span>
    </>
  );
  const cls = `block h-full rounded-xl border border-transparent bg-background/70 p-3.5 transition-colors hover:border-lt-hairline hover:bg-card focus-visible:outline-2 focus-visible:outline-lt-focus`;
  return (
    <li className="lt-rise" style={{ animationDelay: `${i * 35}ms` }}>
      {disabled ? <div className={cls} data-testid={`card-kpi-${i}`} aria-disabled="true">{body}</div>
        : <Link href={k.href} className={cls} data-testid={`card-kpi-${i}`}>{body}</Link>}
    </li>
  );
}

/* ---------- Resolution summary (restrained dark accent; existing window metrics only) ---------- */
function ResolutionSummary({ a, stale }: { a: AQ; stale: boolean }) {
  const m = a.data?.metrics;
  const pct = m && m.total ? m.resolutionPercentage : 0;
  const r = 26; const c = 2 * Math.PI * r;
  return (
    <section data-surface="dark" aria-labelledby="summary-h" className="rounded-2xl bg-lt-black p-5 text-lt-inverse" data-testid="section-resolution-summary">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 id="summary-h" className="text-sm font-semibold">Status Summary</h3>
          <p className="mt-0.5 text-[11px] text-lt-inverse/65">Complaints in window{stale && a.data ? ' (stale)' : ''}</p>
        </div>
      </div>
      {!m ? <Skel className="mt-4 h-16 opacity-20" /> : (
        <div className="mt-4 flex items-center gap-4">
          <svg viewBox="0 0 64 64" className="h-16 w-16 shrink-0 -rotate-90" aria-hidden="true">
            <circle cx="32" cy="32" r={r} fill="none" stroke="currentColor" strokeOpacity="0.14" strokeWidth="7" />
            <circle cx="32" cy="32" r={r} fill="none" stroke="var(--lt-teal)" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(pct / 100) * c} ${c}`} />
          </svg>
          <div className="min-w-0">
            <p className="text-[11px] text-lt-inverse/65">Resolution rate</p>
            <p className="font-mono text-3xl font-bold tabular-nums text-lt-teal" data-testid="text-summary-rate">{m.total ? `${m.resolutionPercentage.toFixed(1)}%` : '—'}</p>
            <p className="text-[11px] text-lt-inverse/65">{m.total ? `${m.resolved} of ${m.total} resolved` : 'No complaints'} · {m.unresolvedEmergency} unresolved emergency</p>
          </div>
        </div>
      )}
    </section>
  );
}

/* ---------- Alerts ---------- */
function Alerts({ ops, pendingDays, setDays }: { ops: OQ; pendingDays: number; setDays: (n: number) => void }) {
  const o = ops.data;
  const [draft, setDraft] = useState(String(pendingDays));
  useEffect(() => setDraft(String(pendingDays)), [pendingDays]);
  const n = Number(draft); const ok = Number.isInteger(n) && n >= 1 && n <= 365;
  return (
    <section className={`${card} flex min-w-0 flex-col p-4`} aria-labelledby="alerts-h">
      <FilterDisclosure label="Long-pending alerts"
        toolbar={(trigger) => <SectionHead id="alerts-h" eyebrow="All time, current" title="Attention Required"
          right={<div className="flex flex-wrap items-center gap-2">
            <Freshness what="alerts" updatedAt={ops.dataUpdatedAt} isError={ops.isError} isFetching={ops.isFetching} hasData={!!o} onRetry={() => ops.refetch()} />
            {trigger}
          </div>} />}
        summary={`Older than ${pendingDays} days${draft !== String(pendingDays) ? ' · Unapplied threshold' : ''}${!ok ? ' · Enter 1–365 days' : ''}`}>
      <form className="flex flex-wrap items-end gap-2 text-xs" onSubmit={(e) => { e.preventDefault(); if (ok) setDays(n); }}>
        <label className="text-lt-support">Long-pending age threshold (days, not an SLA)
          <span className="mt-1 flex gap-1.5">
            <input type="number" min={1} max={365} value={draft} onChange={(e) => setDraft(e.target.value)} className={`${ctl} w-20`} data-testid="input-pending-days" aria-invalid={!ok} />
            <button type="submit" disabled={!ok || n === pendingDays} className="rounded-lg border border-border px-2.5 font-semibold text-lt-black hover:bg-lt-black/6 disabled:opacity-50" data-testid="button-apply-pending">Apply</button>
          </span>
        </label>
        {o && <span className="text-lt-support">Unresolved before {fmtDate(o.pendingBefore, true)}</span>}
      </form>
      </FilterDisclosure>
      <div className="mt-3 flex-1 space-y-3 overflow-y-auto xl:max-h-[560px]">
        {!o ? (ops.isError ? null : [0, 1, 2, 3].map((i) => <Skel key={i} className="h-20" />))
          : o.alerts.map((g) => <AlertGroup key={g.type} g={g} limit={o.previewLimit} />)}
      </div>
    </section>
  );
}
function AlertGroup({ g, limit }: { g: DashboardAlertGroup; limit: number }) {
  const hot = /emergency/i.test(g.type);
  return (
    <div className={`rounded-lg border ${hot && g.total ? 'border-danger/40' : 'border-lt-hairline'}`} data-testid={`alert-group-${g.type}`}>
      <div className={`flex items-center gap-2 px-3 py-2 ${hot && g.total ? 'bg-danger/8' : 'bg-background'}`}>
        {hot ? <Siren className="h-4 w-4 text-danger-text" aria-hidden="true" /> : /pending/i.test(g.type) ? <Timer className="h-4 w-4 text-lt-support" aria-hidden="true" /> : /pole|operational/i.test(g.type) ? <LightbulbOff className="h-4 w-4 text-lt-support" aria-hidden="true" /> : <Activity className="h-4 w-4 text-lt-support" aria-hidden="true" />}
        <span className="text-sm font-semibold text-lt-black">{g.type}</span>
        <span className="ml-auto font-mono text-sm font-bold">{g.total}</span>
      </div>
      {!g.items.length ? <p className="px-3 py-2.5 text-xs text-lt-support">None at present.</p> : (
        <ul>
          {g.items.map((it) => (
            <li key={it.identifier} className="border-t border-lt-hairline">
              <Link href={it.href} className="block px-3 py-2 text-xs hover:bg-background focus-visible:outline-2 focus-visible:outline-lt-focus" data-testid={`link-alert-${it.identifier}`}>
                <span className="flex items-center gap-2"><span className="font-mono font-semibold text-lt-black">{it.identifier}</span>
                  <span className="ml-auto flex gap-1">{it.priority && <PriorityBadge value={it.priority} />}<StatusBadge value={it.status} /></span></span>
                <span className="mt-0.5 block truncate text-lt-support">{it.ward} ({it.zone}), {it.street}</span>
                <span className="block text-lt-support">{it.reportedAt ? `Reported ${fmtDate(it.reportedAt, true)}` : 'Report date unavailable'}</span>
              </Link>
            </li>))}
        </ul>)}
      {g.total > 0 && (
        <Link href={g.href} className="flex items-center justify-between border-t border-lt-hairline px-3 py-2 text-xs font-semibold text-lt-black hover:bg-background" data-testid={`link-alert-all-${g.type}`}>
          <span>{g.total > g.items.length ? `Showing ${g.items.length} of ${g.total} (preview limit ${limit})` : `All ${g.total} shown`}</span>
          <span className="inline-flex items-center gap-1">View all <ArrowRight className="h-3.5 w-3.5" /></span>
        </Link>)}
    </div>
  );
}

/* ---------- Ward table ---------- */
type SortKey = 'ward' | 'totalPoles' | 'total' | 'open' | 'inProgress' | 'resolved' | 'emergency' | 'resolutionPercentage';
const COLS: { k: SortKey; label: string }[] = [
  { k: 'totalPoles', label: 'Total Poles' }, { k: 'total', label: 'Total Complaints' }, { k: 'open', label: 'Open' }, { k: 'inProgress', label: 'In Progress' },
  { k: 'resolved', label: 'Resolved' }, { k: 'emergency', label: 'Emergency' }, { k: 'resolutionPercentage', label: 'Resolution Rate' },
];
function WardTable({ a, params, update, stale }: { a: AQ; params: URLSearchParams; update: (p: Record<string, string | null>, r?: boolean) => void; stale: boolean }) {
  const d = a.data;
  const wq = params.get('wq') ?? '';
  const wzone = params.get('wzone') ?? '';
  const sk = (COLS.some((c) => c.k === params.get('wsort')) || params.get('wsort') === 'ward' ? params.get('wsort') : 'total') as SortKey;
  const dir = params.get('wdir') === 'asc' ? 'asc' : 'desc';
  const [text, setText] = useState(wq);
  useEffect(() => setText(wq), [wq]);
  const t = useRef<number | undefined>(undefined);
  const upRef = useRef(update); upRef.current = update;
  useEffect(() => () => window.clearTimeout(t.current), []);
  const zones = useMemo(() => [...new Set((d?.wards ?? []).map((w) => w.zone))].sort(), [d?.wards]);
  const rows = useMemo(() => {
    const s = wq.trim().toLowerCase();
    const r = (d?.wards ?? []).filter((w) => (!wzone || w.zone === wzone) && (!s || w.ward.toLowerCase().includes(s) || w.zone.toLowerCase().includes(s)));
    r.sort((x, y) => {
      const v = sk === 'ward' ? wardLabel(x).localeCompare(wardLabel(y)) : (x[sk] - y[sk]) || wardLabel(x).localeCompare(wardLabel(y));
      return dir === 'asc' ? v : -v;
    });
    return r;
  }, [d?.wards, wq, wzone, sk, dir]);
  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const page = Math.min(pages, Math.max(1, Number(params.get('wpage')) || 1));
  const view = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const sortBy = (k: SortKey) => update({ wsort: k === 'total' ? null : k, wdir: sk === k && dir === 'desc' ? 'asc' : null, wpage: null }, true);
  const aria = (k: SortKey) => (sk === k ? (dir === 'asc' ? 'ascending' : 'descending') : 'none');
  const Icon = ({ k }: { k: SortKey }) => sk !== k ? <ArrowUpDown className="h-3 w-3" /> : dir === 'desc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />;
  const win = d ? { from: day(d.from), to: day(d.to) } : {};

  return (
    <section className={`${card} overflow-hidden`} aria-labelledby="wards-h">
        <FilterDisclosure label="Ward table" className="border-b border-lt-hairline px-4 py-3" contentClassName="flex flex-wrap items-center gap-2"
          toolbar={(trigger) => <SectionHead id="wards-h" eyebrow="Complaint window" title="Ward Performance Overview" sub="Total Poles is current inventory; complaint columns use the window."
            right={<div className="flex flex-wrap items-center gap-2">
              <Freshness what="wards" updatedAt={a.dataUpdatedAt} isError={a.isError} isFetching={a.isFetching} hasData={!!d} onRetry={() => a.refetch()} />
              {trigger}
            </div>} />}
          summary={`${wq || wzone ? 'Filters active' : 'All wards'}${text.trim() !== wq ? ' · Search update pending' : ''}`}>
          <div className="relative min-w-0 max-w-full">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-lt-support" aria-hidden="true" />
            <input value={text} aria-label="Search wards" placeholder="Search ward or zone" maxLength={100} data-testid="input-ward-search" className={`${ctl} w-52 max-w-full pl-8`}
              onChange={(e) => { const v = e.target.value; setText(v); window.clearTimeout(t.current); t.current = window.setTimeout(() => upRef.current({ wq: v.trim() || null, wpage: null }, true), 300); }} />
          </div>
          <select value={wzone} onChange={(e) => update({ wzone: e.target.value || null, wpage: null }, true)} aria-label="Filter by zone" data-testid="select-ward-zone" className={`${ctl} min-w-0 max-w-full`}>
            <option value="">All zones</option>
            {wzone && !zones.includes(wzone) && <option value={wzone}>{wzone}</option>}
            {zones.map((z) => <option key={z} value={z}>{z}</option>)}
          </select>
        </FilterDisclosure>
      {!d ? (a.isError ? <p className="px-4 py-8 text-center text-sm text-lt-support">Ward metrics unavailable.</p> : <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-9" />)}</div>)
        : !rows.length ? <p className="px-4 py-10 text-center text-sm text-lt-support" data-testid="status-wards-empty">{d.wards.length ? 'No wards match this search or zone.' : 'No wards to show.'}</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-sm" data-testid="table-wards">
              <thead className="bg-background text-left text-xs text-lt-support">
                <tr>
                  <th className="px-4 py-2.5" aria-sort={aria('ward')}><button type="button" onClick={() => sortBy('ward')} className="inline-flex items-center gap-1 font-semibold hover:text-lt-black" data-testid="button-sort-ward">Ward <Icon k="ward" /></button></th>
                  {COLS.map((c) => <th key={c.k} className="px-3 py-2.5 text-right" aria-sort={aria(c.k)}><button type="button" onClick={() => sortBy(c.k)} className="inline-flex items-center gap-1 font-semibold hover:text-lt-black" data-testid={`button-sort-${c.k}`}>{c.label} <Icon k={c.k} /></button></th>)}
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {view.map((w) => {
                  const hot = w.unresolvedEmergency > 0;
                  return (
                    <tr key={wardKey(w)} className={`border-t border-lt-hairline ${hot ? 'bg-danger/5' : 'hover:bg-background/60'}`} data-testid={`row-ward-${w.zone}-${w.ward}`}>
                      <td className={`px-4 py-2.5 ${hot ? 'border-l-2 border-danger' : ''}`}><span className="font-semibold text-lt-black">{w.ward}</span> <span className="text-xs text-lt-support">{w.zone}</span></td>
                      <td className="px-3 py-2.5 text-right font-mono">{w.totalPoles}</td>
                      <td className="px-3 py-2.5 text-right font-mono font-semibold">{w.total}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{w.open}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{w.inProgress}</td>
                      <td className="px-3 py-2.5 text-right font-mono">{w.resolved}</td>
                      <td className={`px-3 py-2.5 text-right font-mono ${hot ? 'font-semibold text-danger-text' : ''}`}>{w.emergency}{hot && <span className="ml-1 text-[10px]">({w.unresolvedEmergency} unresolved)</span>}</td>
                      <td className="px-3 py-2.5 text-right">
                        {w.total ? (
                          <span className="inline-flex items-center gap-2" title={`${w.resolved} resolved of ${w.total}`}>
                            <span className="h-1.5 w-14 overflow-hidden rounded-full bg-lt-light-silver" aria-hidden="true"><span className="block h-full origin-left bg-success" style={{ transform: `scaleX(${w.resolutionPercentage / 100})` }} /></span>
                            <span className="font-mono">{w.resolutionPercentage.toFixed(1)}%</span>
                          </span>) : <span className="text-xs text-lt-support">No complaints</span>}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="flex justify-end gap-1.5">
                          <Link href={buildHref('/admin/map', { zone: w.zone, ward: w.ward })} data-testid={`link-ward-map-${w.zone}-${w.ward}`}
                            className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs font-semibold text-lt-black hover:bg-lt-black/6"><MapIcon className="h-3.5 w-3.5" /> Map</Link>
                          {stale ? <span className="rounded-md border border-border px-2 py-1 text-xs text-lt-support opacity-60" aria-disabled="true">Complaints</span>
                            : <Link href={buildHref('/admin/complaints', { ...win, zone: w.zone, ward: w.ward })} data-testid={`link-ward-complaints-${w.zone}-${w.ward}`}
                              className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border px-2 py-1 text-xs font-semibold text-lt-black hover:bg-lt-black/6"><MessageSquareWarning className="h-3.5 w-3.5" /> Complaints</Link>}
                        </span>
                      </td>
                    </tr>);
                })}
              </tbody>
            </table>
          </div>)}
      {d && rows.length > 0 && (
        <div className="flex items-center gap-2 border-t border-lt-hairline px-4 py-2.5 text-xs text-lt-support">
          <span data-testid="text-ward-range">{(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, rows.length)} of {rows.length} wards</span>
          <span className="ml-auto flex items-center gap-1">
            <button type="button" disabled={page <= 1} onClick={() => update({ wpage: page - 1 <= 1 ? null : String(page - 1) }, true)} aria-label="Previous page" data-testid="button-ward-prev" className="rounded-md border border-border p-1 disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
            <span className="px-1 font-mono">{page}/{pages}</span>
            <button type="button" disabled={page >= pages} onClick={() => update({ wpage: String(page + 1) }, true)} aria-label="Next page" data-testid="button-ward-next" className="rounded-md border border-border p-1 disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
          </span>
        </div>)}
    </section>
  );
}

/* ---------- Latest complaints ---------- */
type RQ = UseQueryResult<DashboardComplaint[], unknown>;
function Latest({ recent, q, setQ }: { recent: RQ; q: string; setQ: (v: string) => void }) {
  const [text, setText] = useState(q);
  useEffect(() => setText(q), [q]);
  const t = useRef<number | undefined>(undefined);
  const setRef = useRef(setQ); setRef.current = setQ;
  useEffect(() => () => window.clearTimeout(t.current), []);
  const rows = recent.data;
  return (
    <section className={`${card} min-w-0 overflow-hidden`} aria-labelledby="latest-h">
        <FilterDisclosure label="Latest complaints" className="border-b border-lt-hairline px-4 py-3"
          toolbar={(trigger) => <SectionHead id="latest-h" eyebrow="All time" title="Latest Citizen Complaints" sub="Newest ten matching complaints, server-side search."
            right={<div className="flex flex-wrap items-center gap-2">
              <Freshness what="recent" updatedAt={recent.dataUpdatedAt} isError={recent.isError} isFetching={recent.isFetching} hasData={!!rows} onRetry={() => recent.refetch()} />
              <div className="flex flex-wrap items-center gap-2">
                {trigger}
                <Link href="/admin/complaints" className="inline-flex items-center gap-1 text-sm font-semibold text-lt-black underline decoration-lt-orange underline-offset-4" data-testid="link-view-all-complaints">View All Complaints <ArrowRight className="h-4 w-4" /></Link>
              </div>
            </div>} />}
          summary={`${q ? 'Search active' : 'All complaints'}${text.trim() !== q ? ' · Search update pending' : ''}`}>
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-lt-support" aria-hidden="true" />
            <input value={text} aria-label="Search latest complaints" placeholder="Reference, pole, ward" maxLength={100} data-testid="input-recent-search" className={`${ctl} w-full max-w-56 pl-8 pr-7`}
              onChange={(e) => { const v = e.target.value; setText(v); window.clearTimeout(t.current); t.current = window.setTimeout(() => setRef.current(v.trim()), 350); }} />
            {text && <button type="button" aria-label="Clear search" onClick={() => { window.clearTimeout(t.current); setText(''); setQ(''); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-lt-support hover:text-lt-black" data-testid="button-clear-recent"><X className="h-3.5 w-3.5" /></button>}
          </div>
        </FilterDisclosure>
      {!rows ? (recent.isError ? <p className="px-4 py-8 text-center text-sm text-lt-support">Latest complaints unavailable.</p> : <div className="space-y-2 p-4">{[0, 1, 2, 3].map((i) => <Skel key={i} className="h-9" />)}</div>)
        : !rows.length ? <p className="px-4 py-10 text-center text-sm text-lt-support" data-testid="status-recent-empty">{q ? `No complaints match "${q}".` : 'No complaints have been registered yet.'}</p> : (
          <div className="overflow-x-auto">
            <table className={`w-full min-w-[860px] text-sm ${recent.isPlaceholderData ? 'opacity-60' : ''}`} data-testid="table-recent">
              <thead className="bg-background text-left text-xs text-lt-support">
                <tr><th className="px-4 py-2">Reference</th><th className="px-3 py-2">Pole ID</th><th className="px-3 py-2">Ward</th><th className="px-3 py-2">Category</th><th className="px-3 py-2">Priority</th><th className="px-3 py-2">Submitted</th><th className="px-3 py-2">Status</th><th className="px-4 py-2"><span className="sr-only">Actions</span></th></tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const em = r.priority === 'Emergency' && r.status !== 'Resolved';
                  return (
                    <tr key={r.reference} className={`border-t border-lt-hairline ${em ? 'bg-danger/5' : ''}`} data-testid={`row-recent-${r.reference}`}>
                      <td className={`px-4 py-2 font-mono text-xs font-semibold text-lt-black ${em ? 'border-l-2 border-danger' : ''}`}>{r.reference}</td>
                      <td className="px-3 py-2 font-mono text-xs">{r.poleCode}</td>
                      <td className="px-3 py-2">{r.ward} <span className="text-xs text-lt-support">{r.zone}</span></td>
                      <td className="px-3 py-2">{r.category}</td>
                      <td className="px-3 py-2"><PriorityBadge value={r.priority} /></td>
                      <td className="px-3 py-2 text-xs text-lt-support">{fmtDate(r.createdAt, true)}</td>
                      <td className="px-3 py-2"><StatusBadge value={r.status} /></td>
                      <td className="px-4 py-2 text-right"><Link href={`/admin/complaints/${encodeURIComponent(r.reference)}`} data-testid={`link-recent-${r.reference}`} className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-semibold text-lt-black hover:bg-lt-black/6">Details <ArrowRight className="h-3.5 w-3.5" /></Link></td>
                    </tr>);
                })}
              </tbody>
            </table>
          </div>)}
    </section>
  );
}

/* ---------- Quick actions ---------- */
function QuickActions() {
  const items: { href: string; label: string; icon: typeof Inbox; primary?: boolean }[] = [
    { href: '/admin/light-poles?create=1', label: 'Register New Light Pole', icon: Plus, primary: true },
    { href: '/admin/light-poles', label: 'Manage Light Poles', icon: Lightbulb },
    { href: '/admin/complaints', label: 'Manage Complaints', icon: MessageSquareWarning },
    { href: '/admin/map', label: 'Open GIS Map', icon: MapIcon },
    { href: '/admin/analytics', label: 'Ward Analytics', icon: BarChart3 },
    { href: '/admin/reports', label: 'Generate Reports', icon: FileText },
  ];
  return (
    <nav aria-labelledby="qa-h" className={`${card} p-4`}>
      <SectionHead id="qa-h" title="Quick actions" />
      <ul className="mt-3 grid grid-cols-2 gap-2 xl:grid-cols-1">
        {items.map((it) => <QA key={it.href} {...it} />)}
      </ul>
    </nav>
  );
}
function QA({ href, label, icon: Icon, primary }: { href: string; label: string; icon: typeof Inbox; primary?: boolean }): ReactNode {
  return (
    <li>
      <Link href={href} data-testid={`link-quick-${label.toLowerCase().replace(/\s+/g, '-')}`}
        className={`group flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-semibold transition-colors focus-visible:outline-2 focus-visible:outline-lt-focus ${primary ? 'bg-primary text-lt-black hover:bg-lt-orange-hover' : 'border border-lt-hairline text-lt-black hover:bg-background'}`}>
        <Icon className="h-4 w-4 shrink-0" aria-hidden="true" /><span className="min-w-0 flex-1">{label}</span>
        <ArrowRight className="h-3.5 w-3.5 opacity-50 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" aria-hidden="true" />
      </Link>
    </li>
  );
}
