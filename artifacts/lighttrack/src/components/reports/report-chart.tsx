import type { ReportChart } from '@workspace/api-client-react';
import { Bar, BarChart, CartesianGrid, Cell, Line, LineChart, Pie, PieChart, XAxis, YAxis } from 'recharts';
import { ChartContainer, ChartTooltip, ChartTooltipContent, ChartLegend, ChartLegendContent, type ChartConfig } from '@/components/ui/chart';

const PALETTE: Record<string, string> = {
  Low: '#C9CCD6', Medium: '#3B8FF3', High: '#F29F67', Emergency: '#E35D52',
  Open: '#8A8D9C', 'In Progress': '#E0B50F', Resolved: '#34B1AA',
};
const SERIES = ['#1E1E2C', '#F29F67', '#8A8D9C', '#C9CCD6', '#3B8FF3', '#34B1AA', '#B4352C'];

const fmt = (kind: string, v: number | null) => v === null ? 'N/A' : kind === 'percentage' ? `${v.toFixed(1)}%` : v.toLocaleString();

export function ReportChartPanel({ chart, index }: { chart: ReportChart; index: number }) {
  const pts = chart.points.filter((p) => p.count !== null) as { name: string; count: number }[];
  const missing = chart.points.length - pts.length;
  const hasData = chart.kind === 'line' ? pts.length > 0 : pts.some((p) => p.count > 0);
  const config = { count: { label: chart.kind === 'percentage' ? 'Resolution %' : 'Complaints', color: chart.kind === 'percentage' ? '#34B1AA' : chart.kind === 'line' ? '#1E1E2C' : '#F29F67' } } satisfies ChartConfig;
  const many = pts.length > 8;
  const id = `report-chart-${index}`;

  let body;
  if (!hasData) {
    body = <div className="grid h-[240px] place-items-center rounded-lg border border-dashed border-border px-4 text-center text-xs text-lt-support" data-testid={`status-chart-empty-${index}`}>
      <p className="max-w-[240px]">{chart.points.length ? 'Every value in this captured scope is zero or not applicable.' : 'Nothing to plot for this captured scope.'}</p></div>;
  } else if (chart.kind === 'pie') {
    const pieCfg = Object.fromEntries(pts.map((p, i) => [p.name, { label: p.name, color: PALETTE[p.name] ?? SERIES[i % SERIES.length] }])) as ChartConfig;
    body = (
      <ChartContainer config={pieCfg} className="aspect-auto h-[260px] w-full" aria-hidden="true">
        <PieChart>
          <ChartTooltip content={<ChartTooltipContent nameKey="name" hideLabel />} />
          <Pie data={pts} dataKey="count" nameKey="name" innerRadius="52%" outerRadius="82%" paddingAngle={2} strokeWidth={2}>
            {pts.map((p, i) => <Cell key={p.name} fill={PALETTE[p.name] ?? SERIES[i % SERIES.length]} />)}
          </Pie>
          <ChartLegend content={<ChartLegendContent nameKey="name" />} className="flex-wrap" />
        </PieChart>
      </ChartContainer>);
  } else if (chart.kind === 'line') {
    body = (
      <ChartContainer config={config} className="aspect-auto h-[260px] w-full" aria-hidden="true">
        <LineChart data={pts} margin={{ left: -16, right: 12 }}>
          <CartesianGrid vertical={false} />
          <XAxis dataKey="name" tickLine={false} axisLine={false} minTickGap={24} fontSize={10} />
          <YAxis allowDecimals={false} tickLine={false} axisLine={false} />
          <ChartTooltip content={<ChartTooltipContent />} />
          <Line dataKey="count" type="linear" stroke="var(--color-count)" strokeWidth={2} dot={pts.length < 40 ? { r: 2.5, fill: '#F29F67', strokeWidth: 0 } : false} />
        </LineChart>
      </ChartContainer>);
  } else {
    const pct = chart.kind === 'percentage';
    const h = Math.max(240, many ? pts.length * 26 + 40 : 260);
    body = (
      <div className={many ? 'max-h-[420px] overflow-y-auto pr-1' : ''}>
        <ChartContainer config={config} className="aspect-auto w-full" style={{ height: h }} aria-hidden="true">
          <BarChart data={pts} layout="vertical" margin={{ left: 4, right: 20 }}>
            <CartesianGrid horizontal={false} />
            <XAxis type="number" allowDecimals={pct} domain={pct ? [0, 100] : [0, 'auto']} tickLine={false} axisLine={false} tickFormatter={(v: number) => pct ? `${v}%` : String(v)} />
            <YAxis type="category" dataKey="name" width={120} tickLine={false} axisLine={false} fontSize={10} interval={0} />
            <ChartTooltip content={<ChartTooltipContent />} />
            <Bar dataKey="count" fill="var(--color-count)" radius={[0, 4, 4, 0]} />
          </BarChart>
        </ChartContainer>
      </div>);
  }

  return (
    <section className="flex min-w-0 flex-col rounded-2xl border border-card-border bg-card p-4" aria-labelledby={`${id}-t`} data-testid={`chart-${index}`}>
      <div className="flex items-baseline justify-between gap-2">
        <h3 id={`${id}-t`} className="text-sm font-bold text-lt-black">{chart.title}</h3>
        <span className="font-mono text-[10px] uppercase tracking-wider text-lt-support">{pts.length} pts</span>
      </div>
      {missing > 0 && <p className="mt-0.5 text-xs text-lt-support">{missing} not applicable (N/A) — listed in the data table, not plotted.</p>}
      <div className="mt-3 flex-1">{body}</div>
      <details className="mt-2 text-xs">
        <summary className="cursor-pointer rounded font-semibold text-lt-support hover:text-lt-black focus-visible:outline-2 focus-visible:outline-lt-focus" data-testid={`button-chart-data-${index}`}>
          Data table ({chart.points.length} rows, complete)
        </summary>
        <div className="mt-2 max-h-64 overflow-auto" tabIndex={0} role="region" aria-label={`${chart.title} data`}>
          <table className="w-full text-left">
            <caption className="sr-only">{chart.title}</caption>
            <thead><tr className="text-lt-support"><th scope="col" className="py-1 font-semibold">Name</th><th scope="col" className="py-1 text-right font-semibold">{chart.kind === 'percentage' ? 'Percent' : 'Count'}</th></tr></thead>
            <tbody>{chart.points.map((p, i) => (
              <tr key={`${p.name}-${i}`} className="border-t border-lt-light-silver">
                <td className="break-words py-1 pr-2">{p.name}</td>
                <td className="py-1 text-right font-mono">{fmt(chart.kind, p.count)}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </details>
    </section>
  );
}
