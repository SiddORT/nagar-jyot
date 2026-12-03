import { Link, useLocation } from 'wouter';
import { ArrowUpRight, ArrowRight, Construction } from 'lucide-react';
import { useGetAdminComplaintSummary, getGetAdminComplaintSummaryQueryKey } from '@workspace/api-client-react';
import { sameOrigin } from '@/lib/auth';
import { SummaryCards, PriorityBadge, StatusBadge, QueryError, fmtDate, type SummaryKey } from '@/components/complaint/admin-complaint-ui';

const AVAILABLE = ['/admin/light-poles', '/admin/complaints', '/admin/map', '/admin/analytics', '/admin/reports'];
const cardHref = (k: SummaryKey) => k === 'total' ? '/admin/complaints' : k === 'emergency' ? '/admin/complaints?priority=Emergency'
  : `/admin/complaints?status=${encodeURIComponent(k === 'open' ? 'Open' : k === 'inProgress' ? 'In Progress' : 'Resolved')}`;

function ComplaintsOverview() {
  const s = useGetAdminComplaintSummary({ query: { queryKey: getGetAdminComplaintSummaryQueryKey() }, request: sameOrigin });
  return (
    <section className="mt-8" aria-labelledby="complaints-overview">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="complaints-overview" className="text-base font-bold text-lt-black">Complaints</h3>
        <Link href="/admin/complaints" data-testid="link-view-all-complaints" className="inline-flex items-center gap-1 text-sm font-semibold text-lt-black underline decoration-lt-orange underline-offset-4">
          View All Complaints <ArrowRight className="h-4 w-4" />
        </Link>
      </div>
      <div className="mt-4">
        {s.isError ? <QueryError error={s.error} onRetry={() => s.refetch()} what="complaint summary" />
          : <SummaryCards data={s.data} loading={s.isLoading} hrefFor={cardHref} />}
      </div>
      {!s.isError && (
        <div className="mt-4 overflow-hidden rounded-2xl border border-card-border bg-card">
          <p className="border-b border-lt-light-silver px-4 py-2.5 text-xs font-semibold uppercase tracking-wide text-lt-support">Recent complaints</p>
          {s.isLoading ? <div className="space-y-2 p-4">{[0, 1, 2].map((i) => <div key={i} className="h-9 animate-pulse rounded bg-lt-light-silver" />)}</div>
            : !s.data?.recent.length ? <p className="px-4 py-8 text-center text-sm text-lt-support">No complaints have been registered yet.</p>
            : <ul>{s.data.recent.map((r) => (
              <li key={r.reference} className="border-t border-lt-light-silver first:border-t-0">
                <Link href={`/admin/complaints/${encodeURIComponent(r.reference)}`} data-testid={`link-recent-${r.reference}`}
                  className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm hover:bg-lt-off-white focus-visible:outline-2 focus-visible:outline-lt-focus">
                  <span className="font-mono text-xs font-medium text-lt-black">{r.reference}</span>
                  <span className="min-w-0 flex-1 truncate text-lt-body">{r.category} · {r.ward}, {r.street}</span>
                  <PriorityBadge value={r.priority} /><StatusBadge value={r.status} />
                  <span className="w-full text-xs text-lt-support sm:w-auto">{fmtDate(r.createdAt, true)}</span>
                </Link>
              </li>))}</ul>}
        </div>
      )}
    </section>
  );
}
import { NAV } from '@/components/admin-shell';
import { useAuth } from '@/lib/auth';

const DESCRIPTIONS: Record<string, string> = {
  '/admin/light-poles': 'Registry of streetlight poles, their locations and status.',
  '/admin/complaints': 'Citizen-reported streetlight faults and their resolution workflow.',
  '/admin/map': 'Locate streetlight faults on a live map, coloured by unresolved complaint urgency.',
  '/admin/analytics': 'Compare ward performance, complaint trends and resolution rates by date range.',
  '/admin/reports': 'Exportable operational reports for municipal review.',
  '/admin/settings': 'Portal configuration and administrator preferences.',
};

export function DashboardPage() {
  const { admin } = useAuth();
  const modules = NAV.filter((n) => n.href !== '/admin');
  return (
    <div className="mx-auto max-w-6xl">
      <section className="lt-rise relative overflow-hidden rounded-2xl border border-card-border bg-card px-6 py-8 sm:px-10 sm:py-10">
        <div className="absolute -right-16 -top-16 h-60 w-60 rounded-full bg-lt-orange/15 blur-3xl" aria-hidden="true" />
        <p className="relative text-[11px] font-semibold uppercase tracking-[0.2em] text-lt-peach-text">Administration portal</p>
        <h2 className="relative mt-3 text-2xl font-bold tracking-tight text-lt-black sm:text-3xl">Welcome, {admin?.name ?? 'Administrator'}</h2>
        <p className="relative mt-2 max-w-xl text-sm text-lt-support">
          You are signed in to Nagarjyot. Review incoming streetlight complaints, manage the pole registry, locate faults on the map and compare ward performance. Further modules will appear here as they become available.
        </p>
      </section>

      <ComplaintsOverview />

      <div className="mt-8 flex items-baseline justify-between">
        <h3 className="text-base font-bold text-lt-black">Modules</h3>
        <span className="text-xs text-lt-support">{AVAILABLE.length} available · {modules.length - AVAILABLE.length} planned</span>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((m, i) => {
          const Icon = m.icon;
          return (
            <li key={m.href} className="lt-rise" style={{ animationDelay: `${80 + i * 50}ms` }}>
              <Link href={m.href} data-testid={`card-module-${m.href.split('/').pop()}`}
                className="group flex h-full gap-4 rounded-2xl border border-card-border bg-card p-5 transition hover:-translate-y-0.5 hover:border-lt-black/30 hover:shadow-[0_12px_30px_-18px_rgb(var(--lt-black-rgb)/0.45)] focus-visible:outline-2 focus-visible:outline-lt-focus">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-sidebar-accent text-lt-peach-text transition group-hover:bg-primary group-hover:text-lt-black">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-lt-body">{m.label}</span>
                    <ArrowUpRight className="ml-auto h-4 w-4 text-lt-support opacity-0 transition group-hover:opacity-100" />
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-lt-support">{DESCRIPTIONS[m.href]}</span>
                  {AVAILABLE.includes(m.href)
                    ? <span className="mt-3 inline-flex rounded-full bg-success/10 px-2 py-0.5 text-[10.5px] font-semibold text-success-text">Available</span>
                    : <span className="mt-3 inline-flex rounded-full bg-warning/12 px-2 py-0.5 text-[10.5px] font-semibold text-warning-text">Not yet implemented</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function PlaceholderPage() {
  const [location] = useLocation();
  const item = NAV.find((n) => n.href === location);
  const Icon = item?.icon ?? Construction;
  return (
    <div className="mx-auto max-w-2xl">
      <div className="lt-rise mt-6 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center sm:px-12" data-testid="status-not-implemented">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-lt-black/8 text-lt-black">
          <Icon className="h-6 w-6" />
        </div>
        <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-warning/12 px-2.5 py-1 text-[11px] font-semibold text-warning-text">
          <Construction className="h-3.5 w-3.5" /> Not yet implemented
        </span>
        <h2 className="mt-4 text-xl font-bold text-lt-black">{item?.label}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-lt-support">
          {DESCRIPTIONS[location]} This module has not been built yet, so no data is shown here.
        </p>
        <Link href="/admin" data-testid="link-back-dashboard"
          className="mt-7 inline-flex items-center rounded-lg border border-border px-4 py-2 text-sm font-semibold text-lt-black transition hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
