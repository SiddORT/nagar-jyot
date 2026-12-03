import { Link, useLocation } from 'wouter';
import { ArrowUpRight, Construction } from 'lucide-react';
import { NAV } from '@/components/admin-shell';
import { useAuth } from '@/lib/auth';

const DESCRIPTIONS: Record<string, string> = {
  '/admin/light-poles': 'Registry of streetlight poles, their locations and status.',
  '/admin/complaints': 'Citizen-reported streetlight faults and their resolution workflow.',
  '/admin/gis-map': 'Geographic view of streetlight infrastructure across the city.',
  '/admin/ward-analytics': 'Ward-level breakdowns of streetlight performance and complaints.',
  '/admin/reports': 'Exportable operational reports for municipal review.',
  '/admin/settings': 'Portal configuration and administrator preferences.',
};

export function DashboardPage() {
  const { admin } = useAuth();
  const modules = NAV.filter((n) => n.href !== '/admin');
  return (
    <div className="mx-auto max-w-6xl">
      <section className="lt-rise relative overflow-hidden rounded-2xl bg-[#164E50] px-6 py-8 text-white sm:px-10 sm:py-10">
        <div className="lt-glow absolute -right-16 -top-16 h-60 w-60 rounded-full bg-[#F3A65A]/25 blur-3xl" aria-hidden="true" />
        <p className="relative text-[11px] font-semibold uppercase tracking-[0.2em] text-[#F3A65A]">Administration portal</p>
        <h2 className="relative mt-3 font-serif text-2xl sm:text-3xl">Welcome, {admin?.name ?? 'Administrator'}</h2>
        <p className="relative mt-2 max-w-xl text-sm text-white/75">
          You are signed in to LightTrack. Operational modules are being built and will appear here as they become available.
        </p>
      </section>

      <div className="mt-8 flex items-baseline justify-between">
        <h3 className="text-base font-bold text-[#164E50]">Modules</h3>
        <span className="text-xs text-[#64716D]">1 available · {modules.length - 1} planned</span>
      </div>
      <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {modules.map((m, i) => {
          const Icon = m.icon;
          return (
            <li key={m.href} className="lt-rise" style={{ animationDelay: `${80 + i * 50}ms` }}>
              <Link href={m.href} data-testid={`card-module-${m.href.split('/').pop()}`}
                className="group flex h-full gap-4 rounded-xl border border-card-border bg-white p-5 transition hover:-translate-y-0.5 hover:border-[#164E50]/30 hover:shadow-[0_12px_30px_-18px_rgba(22,78,80,0.45)] focus-visible:outline-2 focus-visible:outline-[#F3A65A]">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-[#164E50]/8 text-[#164E50] transition group-hover:bg-[#164E50] group-hover:text-[#F3A65A]">
                  <Icon className="h-5 w-5" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="font-semibold text-[#263238]">{m.label}</span>
                    <ArrowUpRight className="ml-auto h-4 w-4 text-[#64716D] opacity-0 transition group-hover:opacity-100" />
                  </span>
                  <span className="mt-1 block text-xs leading-relaxed text-[#64716D]">{DESCRIPTIONS[m.href]}</span>
                  {m.href === '/admin/light-poles'
                    ? <span className="mt-3 inline-flex rounded-full bg-[#2F9E6B]/10 px-2 py-0.5 text-[10.5px] font-semibold text-[#1F7A50]">Available</span>
                    : <span className="mt-3 inline-flex rounded-full bg-[#E6A23C]/12 px-2 py-0.5 text-[10.5px] font-semibold text-[#9a6612]">Not yet implemented</span>}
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
      <div className="lt-rise mt-6 rounded-2xl border border-dashed border-[#164E50]/25 bg-white px-6 py-14 text-center sm:px-12" data-testid="status-not-implemented">
        <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-[#164E50]/8 text-[#164E50]">
          <Icon className="h-6 w-6" />
        </div>
        <span className="mt-5 inline-flex items-center gap-1.5 rounded-full bg-[#E6A23C]/12 px-2.5 py-1 text-[11px] font-semibold text-[#9a6612]">
          <Construction className="h-3.5 w-3.5" /> Not yet implemented
        </span>
        <h2 className="mt-4 text-xl font-bold text-[#164E50]">{item?.label}</h2>
        <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-[#64716D]">
          {DESCRIPTIONS[location]} This module has not been built yet, so no data is shown here.
        </p>
        <Link href="/admin" data-testid="link-back-dashboard"
          className="mt-7 inline-flex items-center rounded-lg border border-[#164E50]/20 px-4 py-2 text-sm font-semibold text-[#164E50] transition hover:bg-[#164E50]/6 focus-visible:outline-2 focus-visible:outline-[#F3A65A]">
          Back to dashboard
        </Link>
      </div>
    </div>
  );
}
