import { type ReactNode } from 'react';
import { Link, useLocation } from 'wouter';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from 'recharts';
import type { AnalyticsCount, AnalyticsWard, WardAnalytics } from '@workspace/api-client-react';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent, type ChartConfig } from '@/components/ui/chart';
import { buildHref } from '@/lib/url-state';

const PRIORITY_COLORS: Record<string, string> = { Low: '#C9CCD6', Medium: '#3B8FF3', High: '#F29F67', Emergency: '#E35D52' };
const STATUS_COLORS: Record<string, string> = { Open: '#8A8D9C', 'In Progress': '#E0B50F', Resolved: '#34B1AA' };
const day = (s: string) => s.slice(0, 10);
export const wardKey = (w: { zone: string; ward: string }) => `${w.zone}\u0000${w.ward}`;
export const wardLabel = (w: { zone: string; ward: string }) => `${w.ward} (${w.zone})`;

function Panel({ title, sub, children, table, testId, className = '' }: { title: string; sub?: string; children: ReactNode; table: ReactNode; testId: string; className?: string }) {
  return (
    <section className={`flex min-w-0 flex-col rounded-2xl border border-card-border bg-card p-4 ${className}`} aria-label={title} data-testid={testId}>
      <h4 className="text-[15px] font-bold tracking-tight text-lt-black">{title}</h4>
      {sub && <p className="mt-0.5 text-[11px] text-lt-support">{sub}</p>}
      <div className="mt-3 flex-1">{children}</div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer font-semibold text-lt-support hover:text-lt-black">Data table</summary>
        <div className="mt-2 max-h-56 overflow-auto">{table}</div>
      </details>
    </section>
  );
}

function Empty({ text = 'No complaints were submitted in this window.' }: { text?: string }) {
  return <div className="grid h-[230px] place-items-center rounded-lg border border-dashed border-border text-center text-xs text-lt-support" data-testid="status-chart-empty"><p className="max-w-[220px]">{text}</p></div>;
}

function CountTable({ rows, label, hrefFor }: { rows: AnalyticsCount[]; label: string; hrefFor?: (n: string) => string | null }) {
  return (
    <table className="w-full text-left">
      <thead><tr className="text-lt-support"><th className="py-1 font-semibold">{label}</th><th className="py-1 text-right font-semibold">Complaints</th></tr></thead>
      <tbody>{rows.map((r) => {
        const h = hrefFor?.(r.name);
        return (
          <tr key={r.name} className="border-t border-lt-hairline">
            <td className="py-1">{h ? <Link href={h} className="underline decoration-lt-orange underline-offset-2">{r.name}</Link> : r.name}</td>
            <td className="py-1 text-right font-mono">{r.count}</td>
          </tr>);
      })}</tbody>
    </table>
  );
}

/** Six dashboard charts. `drill` is false when data is stale so drilldowns cannot mislead. */
export function DashboardCharts({ d, drill }: { d: WardAnalytics; drill: boolean }) {
  const [, setLocation] = useLocation();
  const win = { from: day(d.from), to: day(d.to) };
  const cHref = (extra: Record<string, string>) => (drill ? buildHref('/admin/complaints', { ...win, ...extra }) : null);
  const go = (extra: Record<string, string>) => { const h = cHref(extra); if (h) setLocation(h); };
  const has = d.metrics.total > 0;
  const wards = d.wards.map((w) => ({ ...w, key: wardKey(w), label: wardLabel(w), unresolved: w.open + w.inProgress }));
  const byLoad = [...wards].sort((a, b) => b.unresolved - a.unresolved || b.total - a.total || a.label.localeCompare(b.label)).filter((w) => w.total > 0).slice(0, 12);
  const byRate = [...wards].filter((w) => w.total > 0).sort((a, b) => b.resolutionPercentage - a.resolutionPercentage || b.total - a.total).slice(0, 12);
  const wardHref = (w: AnalyticsWard) => cHref({ zone: w.zone, ward: w.ward });
  const statusCfg = Object.fromEntries(d.statuses.map((r) => [r.name, { label: r.name, color: STATUS_COLORS[r.name] ?? '#C9CCD6' }])) as ChartConfig;
  const pointer = drill ? 'cursor-pointer' : '';

  return (
    <div className="grid gap-4 xl:grid-cols-6">
      <Panel className="xl:col-span-4" title={`Submission trend (${d.bucket})`} sub={`Complaints submitted per ${d.bucket === 'monthly' ? 'month' : 'day'}, ${d.timezone}. Empty buckets are zero.`} testId="chart-trend"
        table={<CountTable label={d.bucket === 'monthly' ? 'Month' : 'Day'} rows={d.submissions} hrefFor={d.bucket === 'daily' ? (n) => cHref({ from: n, to: n }) : undefined} />}>
        {!d.submissions.length ? <Empty text="No time buckets in this window." /> : (
          <ChartContainer config={{ count: { label: 'Submissions', color: '#1E1E2C' } }} className="aspect-auto h-[230px] w-full" role="img" aria-label={`Line chart of submissions, ${d.metrics.total} total`}>
            <LineChart data={d.submissions} margin={{ left: -16, right: 12 }}
              onClick={(e: { activeLabel?: string | number } | null) => { const n = e?.activeLabel; if (d.bucket === 'daily' && typeof n === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(n)) go({ from: n, to: n }); }}>
              <CartesianGrid vertical={false} stroke="#ECEEF2" />
              <XAxis dataKey="name" tickLine={false} axisLine={false} minTickGap={24} fontSize={10} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Line dataKey="count" type="linear" stroke="#F29F67" strokeWidth={2.5} isAnimationActive={false} dot={d.submissions.length < 40 ? { r: 3, fill: '#1E1E2C', strokeWidth: 0 } : false} className={d.bucket === 'daily' ? pointer : ''} />
            </LineChart>
          </ChartContainer>)}
        {d.bucket === 'daily' && drill && has && <p className="mt-1 text-[11px] text-lt-support">Select a day to open that day's complaints.</p>}
      </Panel>

      <Panel className="xl:col-span-2" title="Current status" sub="Current status of complaints submitted in the window" testId="chart-status"
        table={<CountTable label="Status" rows={d.statuses} hrefFor={(n) => cHref({ status: n })} />}>
        {!has ? <Empty /> : (
          <ChartContainer config={statusCfg} className="aspect-auto h-[230px] w-full" role="img" aria-label={`Status donut: ${d.statuses.map((r) => `${r.name} ${r.count}`).join(', ')}`}>
            <PieChart>
              <ChartTooltip content={<ChartTooltipContent nameKey="name" hideLabel />} />
              <Pie data={d.statuses} dataKey="count" nameKey="name" innerRadius="55%" outerRadius="85%" paddingAngle={2} strokeWidth={2} isAnimationActive={false}
                onClick={(x: { name?: string }) => x.name && go({ status: x.name })} className={pointer}>
                {d.statuses.map((r) => <Cell key={r.name} fill={STATUS_COLORS[r.name] ?? '#C9CCD6'} />)}
              </Pie>
              <ChartLegend content={<ChartLegendContent nameKey="name" />} className="flex-wrap" />
            </PieChart>
          </ChartContainer>)}
      </Panel>

      <Panel className="xl:col-span-2" title="Priority mix" sub="Complaints by priority in the window" testId="chart-priority"
        table={<CountTable label="Priority" rows={d.priorities} hrefFor={(n) => cHref({ priority: n })} />}>
        {!has ? <Empty /> : (
          <ChartContainer config={{ count: { label: 'Complaints', color: '#8A8D9C' } }} className="aspect-auto h-[230px] w-full" role="img" aria-label={`Priority bars: ${d.priorities.map((r) => `${r.name} ${r.count}`).join(', ')}`}>
            <BarChart data={d.priorities} layout="vertical" margin={{ left: 4, right: 16 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="name" width={74} tickLine={false} axisLine={false} fontSize={11} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="count" radius={[0, 4, 4, 0]} isAnimationActive={false} className={pointer} onClick={(x: { name?: string }) => x.name && go({ priority: x.name })}>
                {d.priorities.map((r) => <Cell key={r.name} fill={PRIORITY_COLORS[r.name] ?? '#C9CCD6'} />)}
              </Bar>
            </BarChart>
          </ChartContainer>)}
      </Panel>

      <Panel className="xl:col-span-4" title="Ward unresolved load" sub="Top 12 wards by unresolved (Open + In Progress) complaints submitted in the window; resolved stacked for context" testId="chart-ward-load"
        table={<table className="w-full text-left"><thead><tr className="text-lt-support"><th>Ward</th><th className="text-right">Unresolved</th><th className="text-right">Resolved</th><th className="text-right">Total</th></tr></thead>
          <tbody>{wards.map((w) => { const h = wardHref(w); return <tr key={w.key} className="border-t border-lt-light-silver"><td className="py-1">{h ? <Link href={h} className="underline decoration-lt-orange underline-offset-2">{w.label}</Link> : w.label}</td><td className="text-right font-mono">{w.unresolved}</td><td className="text-right font-mono">{w.resolved}</td><td className="text-right font-mono">{w.total}</td></tr>; })}</tbody></table>}>
        {!byLoad.length ? <Empty /> : (
          <ChartContainer config={{ unresolved: { label: 'Unresolved', color: '#F29F67' }, resolved: { label: 'Resolved', color: '#E6E8EC' } }} className="aspect-auto h-[250px] w-full" role="img" aria-label="Stacked bars of unresolved and resolved complaints by ward">
            <BarChart data={byLoad} margin={{ left: -16, right: 8 }}>
              <CartesianGrid vertical={false} />
              <XAxis dataKey="label" tickLine={false} axisLine={false} interval={0} angle={-28} textAnchor="end" height={70} fontSize={10} />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
              <ChartTooltip content={<ChartTooltipContent labelFormatter={(_, p) => (p?.[0]?.payload as { label?: string })?.label ?? ''} />} />
              <ChartLegend content={<ChartLegendContent />} />
              <Bar dataKey="unresolved" stackId="a" fill="var(--color-unresolved)" isAnimationActive={false} className={pointer} onClick={(x: AnalyticsWard) => go({ zone: x.zone, ward: x.ward })} />
              <Bar dataKey="resolved" stackId="a" fill="var(--color-resolved)" radius={[4, 4, 0, 0]} isAnimationActive={false} className={pointer} onClick={(x: AnalyticsWard) => go({ zone: x.zone, ward: x.ward })} />
            </BarChart>
          </ChartContainer>)}
      </Panel>

      <Panel className="xl:col-span-3" title="Category analysis" sub="What is failing: complaints by category in the window" testId="chart-category"
        table={<CountTable label="Category" rows={d.categories} hrefFor={(n) => cHref({ category: n })} />}>
        {!has ? <Empty /> : (
          <ChartContainer config={{ count: { label: 'Complaints', color: '#1E1E2C' } }} className="aspect-auto h-[240px] w-full" role="img" aria-label={`Category bars: ${d.categories.map((c) => `${c.name} ${c.count}`).join(', ')}`}>
            <BarChart data={d.categories} layout="vertical" margin={{ left: 4, right: 16 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" allowDecimals={false} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="name" width={112} tickLine={false} axisLine={false} fontSize={10} />
              <ChartTooltip content={<ChartTooltipContent />} />
              <Bar dataKey="count" fill="var(--color-count)" radius={[0, 4, 4, 0]} isAnimationActive={false} className={pointer} onClick={(x: { name?: string }) => x.name && go({ category: x.name })} />
            </BarChart>
          </ChartContainer>)}
      </Panel>

      <Panel className="xl:col-span-3" title="Ward resolution rate" sub="Current Resolved / complaints submitted in the window. Top 12 wards with complaints." testId="chart-resolution"
        table={<table className="w-full text-left"><thead><tr className="text-lt-support"><th>Ward</th><th className="text-right">Resolved / total</th><th className="text-right">Rate</th></tr></thead>
          <tbody>{wards.map((w) => <tr key={w.key} className="border-t border-lt-light-silver"><td className="py-1">{w.label}</td><td className="text-right font-mono">{w.resolved} / {w.total}</td><td className="text-right font-mono">{w.total ? `${w.resolutionPercentage.toFixed(1)}%` : 'n/a'}</td></tr>)}</tbody></table>}>
        {!byRate.length ? <Empty /> : (
          <ChartContainer config={{ resolutionPercentage: { label: 'Resolution %', color: '#34B1AA' } }} className="aspect-auto h-[240px] w-full" role="img" aria-label="Bars of resolution percentage by ward">
            <BarChart data={byRate} layout="vertical" margin={{ left: 4, right: 20 }}>
              <CartesianGrid horizontal={false} />
              <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="label" width={115} tickLine={false} axisLine={false} fontSize={10} />
              <ChartTooltip content={({ active, payload }) => {
                const w = payload?.[0]?.payload as (typeof byRate)[number] | undefined;
                if (!active || !w) return null;
                return (
                  <div className="rounded-lg border border-card-border bg-card px-3 py-2 text-xs shadow-lg">
                    <p className="font-semibold text-lt-black">{w.label}</p>
                    <p className="mt-0.5 font-mono">{w.resolutionPercentage.toFixed(1)}%</p>
                    <p className="text-lt-support">{w.resolved} resolved of {w.total} submitted</p>
                  </div>);
              }} />
              <Bar dataKey="resolutionPercentage" fill="var(--color-resolutionPercentage)" radius={[0, 4, 4, 0]} isAnimationActive={false} className={pointer} onClick={(x: AnalyticsWard) => go({ zone: x.zone, ward: x.ward })} />
            </BarChart>
          </ChartContainer>)}
      </Panel>
    </div>
  );
}
