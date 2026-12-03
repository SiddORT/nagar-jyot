import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import {
  useGetWardAnalytics, getGetWardAnalyticsQueryKey,
  type GetWardAnalyticsParams, type GetWardAnalyticsPeriod, type AnalyticsCount, type AnalyticsWard,
} from '@workspace/api-client-react';
import {
  Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis,
} from 'recharts';
import { ArrowDown, ArrowUp, ArrowUpDown, BarChart3, CalendarRange, Map as MapIcon } from 'lucide-react';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent, type ChartConfig } from '@/components/ui/chart';
import { sameOrigin } from '@/lib/auth';
import { FilterDisclosure } from '@/components/filter-disclosure';
import { useAuthErrorWatch } from '@/lib/poles';
import { buildHref, useUrlParams } from '@/lib/url-state';
import { QueryError } from '@/components/complaint/admin-complaint-ui';

const PERIODS: { v: GetWardAnalyticsPeriod; label: string }[] = [
  { v: 'today', label: 'Today' }, { v: '7d', label: 'Last 7 Days' }, { v: '30d', label: 'Last 30 Days' }, { v: '90d', label: 'Last 90 Days' }, { v: 'custom', label: 'Custom' },
];
const PRIORITY_COLORS: Record<string, string> = { Low: '#C9CCD6', Medium: '#3B8FF3', High: '#F29F67', Emergency: '#E35D52' };
const STATUS_COLORS: Record<string, string> = { Open: '#8A8D9C', 'In Progress': '#E0B50F', Resolved: '#34B1AA' };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const day = (s: string) => s.slice(0, 10);
const wKey = (w: { zone: string; ward: string }) => `${w.zone}\u0000${w.ward}`;
const wLabel = (w: { zone: string; ward: string }) => `${w.ward} (${w.zone})`;
const validDate = (s: string) => DATE_RE.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`)) && new Date(`${s}T00:00:00Z`).toISOString().slice(0, 10) === s;

function Panel({ title, sub, children, table, testId }: { title: string; sub?: string; children: ReactNode; table: ReactNode; testId: string }) {
  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-card-border bg-card p-4" aria-label={title} data-testid={testId}>
      <h3 className="text-sm font-bold text-lt-black">{title}</h3>
      {sub && <p className="mt-0.5 text-xs text-lt-support">{sub}</p>}
      <div className="mt-3 flex-1">{children}</div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-semibold text-lt-support hover:text-lt-black">Show data table</summary>
        <div className="mt-2 max-h-56 overflow-auto">{table}</div>
      </details>
    </section>
  );
}

function CountTable({ rows, label, hrefFor }: { rows: AnalyticsCount[]; label: string; hrefFor?: (n: string) => string }) {
  return (
    <table className="w-full text-left">
      <thead><tr className="text-lt-support"><th className="py-1 font-semibold">{label}</th><th className="py-1 text-right font-semibold">Complaints</th></tr></thead>
      <tbody>{rows.map((r) => (
        <tr key={r.name} className="border-t border-lt-light-silver">
          <td className="py-1">{hrefFor ? <Link href={hrefFor(r.name)} className="underline decoration-lt-orange underline-offset-2">{r.name}</Link> : r.name}</td>
          <td className="py-1 text-right font-mono">{r.count}</td>
        </tr>))}</tbody>
    </table>
  );
}

function NoData({ text = 'No complaints were submitted in this period.' }: { text?: string }) {
  return <div className="grid h-[240px] place-items-center rounded-lg border border-dashed border-border text-center text-xs text-lt-support" data-testid="status-chart-empty"><p className="max-w-[220px]">{text}</p></div>;
}

function Donut({ rows, colors, onSelect, label }: { rows: AnalyticsCount[]; colors: Record<string, string>; onSelect?: (n: string) => void; label: string }) {
  const config = Object.fromEntries(rows.map((r) => [r.name, { label: r.name, color: colors[r.name] ?? '#C9CCD6' }])) as ChartConfig;
  const total = rows.reduce((a, r) => a + r.count, 0);
  if (!total) return <NoData />;
  return (
    <ChartContainer config={config} className="aspect-auto h-[240px] w-full" role="img" aria-label={`${label}: ${rows.map((r) => `${r.name} ${r.count}`).join(', ')}`}>
      <PieChart>
        <ChartTooltip content={<ChartTooltipContent nameKey="name" hideLabel />} />
        <Pie data={rows} dataKey="count" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} strokeWidth={2}
          onClick={onSelect ? (d: { name?: string }) => d.name && onSelect(d.name) : undefined} className={onSelect ? 'cursor-pointer' : ''}>
          {rows.map((r) => <Cell key={r.name} fill={colors[r.name] ?? '#C9CCD6'} />)}
        </Pie>
        <ChartLegend content={<ChartLegendContent nameKey="name" />} className="flex-wrap" />
      </PieChart>
    </ChartContainer>
  );
}

type SortKey = 'total' | 'resolutionPercentage' | 'ward';

export default function AdminAnalyticsPage() {
  const [, setLocation] = useLocation();
  const { params, update } = useUrlParams('/admin/analytics');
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

  const q = useMemo<GetWardAnalyticsParams>(() => (period === 'custom' ? { period, from: urlFrom, to: urlTo, bucket } : { period, bucket }), [period, urlFrom, urlTo, bucket]);
  const a = useGetWardAnalytics(q, { query: { queryKey: getGetWardAnalyticsQueryKey(q), enabled: !customErr, staleTime: 0, refetchOnMount: 'always', placeholderData: (p) => p }, request: sameOrigin });
  useAuthErrorWatch(a.error);
  const d = a.data;

  const window = d ? { from: day(d.from), to: day(d.to) } : null;
  const cHref = (extra: Record<string, string>) => buildHref('/admin/complaints', { ...(window ?? {}), ...extra });

  const [sort, setSort] = useState<{ key: SortKey; dir: 'asc' | 'desc' }>({ key: 'total', dir: 'desc' });
  const wards = useMemo(() => {
    const w = [...(d?.wards ?? [])];
    w.sort((x, y) => {
      const v = sort.key === 'ward' ? wLabel(x).localeCompare(wLabel(y)) : (x[sort.key] - y[sort.key]) || wLabel(x).localeCompare(wLabel(y));
      return sort.dir === 'asc' ? v : -v;
    });
    return w;
  }, [d?.wards, sort]);
  const toggleSort = (key: SortKey) => setSort((s) => ({ key, dir: s.key === key && s.dir === 'desc' ? 'asc' : 'desc' }));
  const SortIcon = ({ k }: { k: SortKey }) => sort.key !== k ? <ArrowUpDown className="h-3 w-3" /> : sort.dir === 'desc' ? <ArrowDown className="h-3 w-3" /> : <ArrowUp className="h-3 w-3" />;

  const m = d?.metrics;
  const cards: { label: string; value?: number; href: string; tone: string; note: string }[] = [
    { label: 'Total Light Poles', value: m?.totalPoles, href: '/admin/light-poles', tone: 'bg-lt-black', note: 'Inventory, not date-filtered' },
    { label: 'Total Complaints', value: m?.total, href: cHref({}), tone: 'bg-lt-silver', note: 'Submitted in period' },
    { label: 'Open Complaints', value: m?.open, href: cHref({ status: 'Open' }), tone: 'bg-lt-support', note: 'Current status Open' },
    { label: 'In Progress', value: m?.inProgress, href: cHref({ status: 'In Progress' }), tone: 'bg-warning', note: 'Current status' },
    { label: 'Resolved', value: m?.resolved, href: cHref({ status: 'Resolved' }), tone: 'bg-success', note: m ? `${m.resolutionPercentage.toFixed(1)}% of period complaints` : '' },
    { label: 'Emergency Complaints', value: m?.emergency, href: cHref({ priority: 'Emergency' }), tone: 'bg-danger', note: m ? `${m.unresolvedEmergency} still unresolved` : '' },
  ];

  const wardCfg = { total: { label: 'Complaints', color: '#1E1E2C' } } satisfies ChartConfig;
  const rvpCfg = { resolved: { label: 'Resolved', color: '#34B1AA' }, pending: { label: 'Pending (Open + In Progress)', color: '#F29F67' } } satisfies ChartConfig;
  const catCfg = { count: { label: 'Complaints', color: '#F29F67' } } satisfies ChartConfig;
  const subCfg = { count: { label: 'Submissions', color: '#1E1E2C' } } satisfies ChartConfig;
  const hasComplaints = !!m?.total;
  const chartWards = useMemo(() => (d?.wards ?? []).map((w) => ({ ...w, label: wLabel(w) })), [d?.wards]);
  const ins = d?.insights;
  const listNames = (n: string[]) => n.length <= 1 ? n[0] : `${n.slice(0, -1).join(', ')} and ${n[n.length - 1]} (tied)`;

  return (
    <div className="mx-auto max-w-[1400px]">
      <div className="lt-rise flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lt-peach-text">Performance review</p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-lt-black sm:text-[1.75rem]">Ward analytics</h2>
          <p className="mt-1 text-sm text-lt-support" data-testid="text-window">
            {d ? <>Complaints submitted <b className="text-lt-body">{day(d.from)}</b> to <b className="text-lt-body">{day(d.to)}</b> inclusive · Reporting timezone <b className="text-lt-body">{d.timezone}</b></> : 'Resolving reporting window...'}
          </p>
          {d?.scope && <p className="mt-0.5 max-w-3xl text-xs text-lt-support" data-testid="text-scope">Scope: {d.scope}</p>}
        </div>
      </div>

      <FilterDisclosure label="Ward analytics" className="mt-5" contentClassName="flex flex-wrap items-end gap-3"
        summary={`${period === 'custom' ? `${urlFrom || 'Start date needed'} – ${urlTo || 'End date needed'}` : PERIODS.find((p) => p.v === period)?.label} · ${bucket}${from !== urlFrom || to !== urlTo ? ' · Unapplied dates' : ''}${formErr || customErr ? ' · Check dates' : ''}`}>
        <div role="group" aria-label="Reporting period" className="flex flex-wrap gap-1 rounded-lg bg-lt-off-white p-1">
          {PERIODS.map((p) => (
            <button key={p.v} type="button" aria-pressed={period === p.v} data-testid={`button-period-${p.v}`}
              onClick={() => update(p.v === 'custom' ? { period: 'custom', from: from || window?.from, to: to || window?.to } : { period: p.v === '30d' ? null : p.v, from: null, to: null })}
              className={`rounded-md px-3 py-1.5 text-sm font-semibold transition focus-visible:outline-2 focus-visible:outline-lt-focus ${period === p.v ? 'bg-lt-black text-lt-inverse' : 'text-lt-body hover:bg-lt-black/6'}`}>{p.label}</button>
          ))}
        </div>
        {period === 'custom' && (
          <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (from && to && !formErr) update({ from, to }); }}>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-lt-support">From
              <input type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} required data-testid="input-from"
                className="mt-1 block h-9 rounded-lg border border-input bg-card px-2 text-sm text-lt-body" /></label>
            <label className="text-[11px] font-semibold uppercase tracking-wide text-lt-support">To
              <input type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} required data-testid="input-to"
                className="mt-1 block h-9 rounded-lg border border-input bg-card px-2 text-sm text-lt-body" /></label>
            <button type="submit" disabled={!from || !to || !!formErr} data-testid="button-apply-range"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-semibold text-lt-black hover:bg-lt-orange-hover disabled:opacity-50"><CalendarRange className="h-4 w-4" /> Apply</button>
          </form>
        )}
        <label className="ml-auto text-[11px] font-semibold uppercase tracking-wide text-lt-support">Trend bucket
          <select value={bucket} onChange={(e) => update({ bucket: e.target.value === 'daily' ? null : e.target.value })} data-testid="select-bucket"
            className="mt-1 block h-9 rounded-lg border border-input bg-card px-2 text-sm text-lt-body">
            <option value="daily">Daily</option><option value="monthly">Monthly</option>
          </select></label>
        {(formErr || customErr) && <p className="w-full text-sm text-danger-text" role="alert" data-testid="status-date-error">{formErr ?? customErr}</p>}
      </FilterDisclosure>

      {a.isError && <div className="mt-4"><QueryError error={a.error} onRetry={() => a.refetch()} what="ward analytics" />
        {d && <p className="mt-2 text-sm text-danger-text">Showing the last loaded reporting window; the selected window could not be refreshed.</p>}
      </div>}
      {a.isFetching && d && <p className="mt-2 text-xs text-lt-support" role="status">Refreshing...</p>}

      {(a.isLoading || d) && !customErr && (
        <>
          <ul className="mt-5 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
            {cards.map((c, i) => (
              <li key={c.label} className="lt-rise" style={{ animationDelay: `${i * 40}ms` }}>
                <Link href={c.href} data-testid={`card-metric-${i}`}
                  className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-card-border bg-card p-4 transition hover:-translate-y-0.5 hover:border-lt-black/40 focus-visible:outline-2 focus-visible:outline-lt-focus">
                  <span className={`absolute inset-x-0 top-0 h-1 ${c.tone}`} aria-hidden="true" />
                  <span className="text-xs font-semibold text-lt-support">{c.label}</span>
                  {c.value === undefined ? <span className="mt-2 h-8 w-16 animate-pulse rounded bg-lt-light-silver" />
                    : <span className="mt-1 font-mono text-3xl font-bold tabular-nums text-lt-black">{c.value.toLocaleString()}</span>}
                  <span className="mt-1 text-[11px] text-lt-support">{c.note}</span>
                </Link>
              </li>
            ))}
          </ul>

          {d && (
            <section aria-label="Insights" className="mt-5 grid gap-3 rounded-xl bg-lt-black p-5 text-lt-inverse sm:grid-cols-2 xl:grid-cols-5" data-surface="dark" data-testid="section-insights">
              {[
                ['Highest volume ward', !ins || !ins.highestVolume ? 'No complaints in this period' : `${listNames(ins.highestVolumeWards)} · ${ins.highestVolume}`],
                ['Most unresolved', !ins || !ins.mostUnresolved ? 'No unresolved complaints' : `${listNames(ins.mostUnresolvedWards)} · ${ins.mostUnresolved}`],
                ['Most common category', !ins || !ins.mostCommonCategory ? 'No complaints in this period' : `${listNames(ins.mostCommonCategories)} · ${ins.mostCommonCategory}`],
                ['Unresolved emergencies', `${d.metrics.unresolvedEmergency}`],
                ['Resolution rate', d.metrics.total ? `${d.metrics.resolutionPercentage.toFixed(1)}% currently resolved` : 'Not applicable (no complaints)'],
              ].map(([k, v], i) => (
                <div key={k} data-testid={`text-insight-${i}`}>
                  <p className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-lt-orange">{k}</p>
                  <p className="mt-1 text-sm font-semibold leading-snug">{v}</p>
                </div>
              ))}
            </section>
          )}

          {a.isLoading && <div className="mt-5 grid gap-4 lg:grid-cols-2">{[0, 1, 2, 3].map((i) => <div key={i} className="h-72 animate-pulse rounded-xl bg-lt-light-silver" />)}</div>}

          {d && (
            <div className="mt-5 grid gap-4 lg:grid-cols-2">
              <Panel title="Complaints by ward" testId="chart-wards" table={<CountTable label="Ward" rows={d.wards.map((w) => ({ name: wLabel(w), count: w.total }))} />}>
                {!hasComplaints ? <NoData /> : (
                  <ChartContainer config={wardCfg} className="aspect-auto h-[260px] w-full" role="img" aria-label="Bar chart of complaints by ward">
                    <BarChart data={chartWards} margin={{ left: -16, right: 8 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} angle={-30} textAnchor="end" height={60} fontSize={10} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="total" fill="var(--color-total)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ChartContainer>)}
              </Panel>

              <Panel title="Resolved vs pending by ward" sub="Pending = Open + In Progress (current status)" testId="chart-resolved-pending"
                table={<table className="w-full text-left"><thead><tr className="text-lt-support"><th>Ward</th><th className="text-right">Resolved</th><th className="text-right">Pending</th></tr></thead>
                  <tbody>{d.wards.map((w) => <tr key={wKey(w)} className="border-t border-lt-light-silver"><td className="py-1"><Link href={cHref({ zone: w.zone, ward: w.ward })} className="underline decoration-lt-orange underline-offset-2">{wLabel(w)}</Link></td><td className="text-right font-mono">{w.resolved}</td><td className="text-right font-mono">{w.pending}</td></tr>)}</tbody></table>}>
                {!hasComplaints ? <NoData /> : (
                  <ChartContainer config={rvpCfg} className="aspect-auto h-[260px] w-full" role="img" aria-label="Stacked bar chart of resolved and pending complaints by ward">
                    <BarChart data={chartWards} margin={{ left: -16, right: 8 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} angle={-30} textAnchor="end" height={60} fontSize={10} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <ChartLegend content={<ChartLegendContent />} />
                      <Bar dataKey="resolved" stackId="a" fill="var(--color-resolved)" />
                      <Bar dataKey="pending" stackId="a" fill="var(--color-pending)" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ChartContainer>)}
              </Panel>

              <Panel title="Complaints by priority" sub="Select a slice or link to open matching complaints" testId="chart-priority"
                table={<CountTable label="Priority" rows={d.priorities} hrefFor={(n) => cHref({ priority: n })} />}>
                <Donut rows={d.priorities} colors={PRIORITY_COLORS} label="Complaints by priority" onSelect={(n) => setLocation(cHref({ priority: n }))} />
                <nav aria-label="Priority drilldowns" className="mt-2 flex flex-wrap gap-1.5">
                  {d.priorities.map((p) => <Link key={p.name} href={cHref({ priority: p.name })} data-testid={`link-priority-${p.name}`}
                    className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-lt-body hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">{p.name} · {p.count}</Link>)}
                </nav>
              </Panel>

              <Panel title="Complaints by status" sub="Current status of complaints submitted in the period" testId="chart-status"
                table={<CountTable label="Status" rows={d.statuses} hrefFor={(n) => cHref({ status: n })} />}>
                <Donut rows={d.statuses} colors={STATUS_COLORS} label="Complaints by status" onSelect={(n) => setLocation(cHref({ status: n }))} />
              </Panel>

              <Panel title="Complaints by category" sub="Select a bar or link to open matching complaints" testId="chart-category"
                table={<CountTable label="Category" rows={d.categories} hrefFor={(n) => cHref({ category: n })} />}>
                {!hasComplaints ? <NoData /> : (
                  <ChartContainer config={catCfg} className="aspect-auto h-[260px] w-full" role="img" aria-label={`Bar chart of complaints by category: ${d.categories.map((c) => `${c.name} ${c.count}`).join(', ')}`}>
                    <BarChart data={d.categories} layout="vertical" margin={{ left: 8, right: 16 }}>
                      <CartesianGrid horizontal={false} />
                      <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
                      <YAxis type="category" dataKey="name" width={110} tickLine={false} axisLine={false} fontSize={10} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Bar dataKey="count" fill="var(--color-count)" radius={[0, 4, 4, 0]} className="cursor-pointer"
                        onClick={(e: { name?: string }) => e.name && setLocation(cHref({ category: e.name }))} />
                    </BarChart>
                  </ChartContainer>)}
                <nav aria-label="Category drilldowns" className="mt-2 flex flex-wrap gap-1.5">
                  {d.categories.map((c) => <Link key={c.name} href={cHref({ category: c.name })} data-testid={`link-category-${c.name}`}
                    className="rounded-full border border-border px-2.5 py-1 text-xs font-semibold text-lt-body hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">{c.name} · {c.count}</Link>)}
                </nav>
              </Panel>

              <Panel title={`Submissions over time (${d.bucket})`} sub={`Buckets in ${d.timezone}; empty buckets shown as zero`} testId="chart-submissions"
                table={<CountTable label={d.bucket === 'monthly' ? 'Month' : 'Day'} rows={d.submissions} />}>
                {!d.submissions.length ? <NoData text="No time buckets in this window." /> : (
                  <ChartContainer config={subCfg} className="aspect-auto h-[260px] w-full" role="img" aria-label={`Line chart of submissions, ${d.metrics.total} total`}>
                    <LineChart data={d.submissions} margin={{ left: -16, right: 12 }}>
                      <CartesianGrid vertical={false} />
                      <XAxis dataKey="name" tickLine={false} axisLine={false} minTickGap={24} fontSize={10} />
                      <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
                      <ChartTooltip content={<ChartTooltipContent />} />
                      <Line dataKey="count" type="linear" stroke="var(--color-count)" strokeWidth={2} dot={d.submissions.length < 40 ? { r: 2.5, fill: '#F29F67', strokeWidth: 0 } : false} />
                    </LineChart>
                  </ChartContainer>)}
              </Panel>
            </div>
          )}

          {d && <WardTable wards={wards} toggleSort={toggleSort} SortIcon={SortIcon} sort={sort} />}
        </>
      )}
    </div>
  );
}

function WardTable({ wards, toggleSort, SortIcon, sort }: { wards: AnalyticsWard[]; toggleSort: (k: SortKey) => void; SortIcon: (p: { k: SortKey }) => ReactNode; sort: { key: SortKey; dir: string } }) {
  const ariaSort = (k: SortKey) => (sort.key === k ? (sort.dir === 'asc' ? 'ascending' : 'descending') : 'none');
  const sortBtn = (k: SortKey, label: string) => (
    <button type="button" onClick={() => toggleSort(k)} data-testid={`button-sort-${k}`} className="inline-flex items-center gap-1 font-semibold hover:text-lt-black focus-visible:outline-2 focus-visible:outline-lt-focus">{label} <SortIcon k={k} /></button>
  );
  return (
    <section className="mt-5 overflow-hidden rounded-2xl border border-card-border bg-card" aria-labelledby="ward-table-title">
      <div className="flex items-center gap-2 border-b border-lt-light-silver px-4 py-3">
        <BarChart3 className="h-4 w-4 text-lt-support" /><h3 id="ward-table-title" className="text-sm font-bold text-lt-black">Ward comparison</h3>
        <span className="ml-auto text-xs text-lt-support">Total Poles is inventory; other columns are complaints in period</span>
      </div>
      {!wards.length ? <p className="px-4 py-10 text-center text-sm text-lt-support" data-testid="status-wards-empty">No wards to compare.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[920px] text-sm" data-testid="table-wards">
            <thead className="bg-lt-off-white text-left text-xs text-lt-support">
              <tr>
                <th className="px-4 py-2.5" aria-sort={ariaSort('ward')}>{sortBtn('ward', 'Ward')}</th>
                <th className="px-3 py-2.5 text-right">Total Poles</th>
                <th className="px-3 py-2.5 text-right" aria-sort={ariaSort('total')}>{sortBtn('total', 'Total Complaints')}</th>
                <th className="px-3 py-2.5 text-right">Open</th>
                <th className="px-3 py-2.5 text-right">In Progress</th>
                <th className="px-3 py-2.5 text-right">Resolved</th>
                <th className="px-3 py-2.5 text-right">High Priority</th>
                <th className="px-3 py-2.5 text-right">Emergency</th>
                <th className="px-3 py-2.5 text-right" aria-sort={ariaSort('resolutionPercentage')}>{sortBtn('resolutionPercentage', 'Resolution %')}</th>
                <th className="px-4 py-2.5"><span className="sr-only">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              {wards.map((w) => (
                <tr key={wKey(w)} className="border-t border-lt-light-silver hover:bg-lt-off-white/60" data-testid={`row-ward-${w.zone}-${w.ward}`}>
                  <td className="px-4 py-2.5"><span className="font-semibold text-lt-black">{w.ward}</span> <span className="text-xs text-lt-support">{w.zone}</span></td>
                  <td className="px-3 py-2.5 text-right font-mono">{w.totalPoles}</td>
                  <td className="px-3 py-2.5 text-right font-mono font-semibold">{w.total}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{w.open}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{w.inProgress}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{w.resolved}</td>
                  <td className="px-3 py-2.5 text-right font-mono">{w.high}</td>
                  <td className={`px-3 py-2.5 text-right font-mono ${w.emergency ? 'text-danger-text font-semibold' : ''}`}>{w.emergency}</td>
                  <td className="px-3 py-2.5 text-right">
                    {w.total ? (
                      <span className="inline-flex items-center gap-2">
                        <span className="h-1.5 w-14 overflow-hidden rounded-full bg-lt-light-silver" aria-hidden="true"><span className="block h-full origin-left bg-success" style={{ transform: `scaleX(${w.resolutionPercentage / 100})` }} /></span>
                        <span className="font-mono">{w.resolutionPercentage.toFixed(1)}%</span>
                      </span>) : <span className="text-xs text-lt-support">No complaints</span>}
                  </td>
                  <td className="px-4 py-2.5 text-right">
                    <Link href={buildHref('/admin/map', { zone: w.zone, ward: w.ward })} data-testid={`link-ward-map-${w.zone}-${w.ward}`}
                      className="inline-flex items-center gap-1 whitespace-nowrap rounded-md border border-border px-2.5 py-1 text-xs font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">
                      <MapIcon className="h-3.5 w-3.5" /> View on Map
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>)}
    </section>
  );
}
