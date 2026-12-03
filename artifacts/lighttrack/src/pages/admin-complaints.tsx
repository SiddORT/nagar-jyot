import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useSearch, useLocation } from 'wouter';
import { ChevronLeft, ChevronRight, Eye, Pencil, RotateCcw, Search, Inbox } from 'lucide-react';
import {
  useGetAdminComplaintOptions, getGetAdminComplaintOptionsQueryKey,
  useGetAdminComplaintSummary, getGetAdminComplaintSummaryQueryKey,
  useListAdminComplaints, getListAdminComplaintsQueryKey,
  type ListAdminComplaintsParams, type ComplaintCategory, type ComplaintPriority,
  type AdminComplaintStatus, type ListAdminComplaintsSort,
} from '@workspace/api-client-react';
import { sameOrigin } from '@/lib/auth';
import { FilterDisclosure } from '@/components/filter-disclosure';
import { PriorityBadge, StatusBadge, SummaryCards, QueryError, fmtDate, type SummaryKey } from '@/components/complaint/admin-complaint-ui';

const PAGE_SIZE = 20;
const FALLBACK = {
  categories: ['Light Not Working', 'Light Flickering', 'Dim Light', 'Pole Damaged', 'Exposed Wiring', 'Pole Missing', 'Other'],
  priorities: ['Low', 'Medium', 'High', 'Emergency'],
  statuses: ['Open', 'In Progress', 'Resolved'],
};

type Filters = { search: string; zone: string; ward: string; category: string; priority: string; status: string; from: string; to: string; sort: string; statusGroup: string; pendingBefore: string };
const EMPTY: Filters = { search: '', zone: '', ward: '', category: '', priority: '', status: '', from: '', to: '', sort: 'newest', statusGroup: '', pendingBefore: '' };

const field = 'h-9 w-full rounded-lg border border-input bg-card px-2.5 text-sm text-lt-body focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-60';

export default function AdminComplaintsPage() {
  const qs = useSearch();
  const [, setLocation] = useLocation();
  const f = useMemo<Filters>(() => {
    const p = new URLSearchParams(qs);
    return Object.fromEntries(Object.entries(EMPTY).map(([key, fallback]) => [key, p.get(key) ?? fallback])) as Filters;
  }, [qs]);
  const setF = (change: Filters | ((previous: Filters) => Filters), replace = false) => {
    const next = typeof change === 'function' ? change(f) : change;
    const p = new URLSearchParams();
    for (const [key, value] of Object.entries(next)) if (value && value !== EMPTY[key as keyof Filters]) p.set(key, value);
    setLocation(`/admin/complaints${p.size ? `?${p}` : ''}`, { replace });
  };
  const [searchInput, setSearchText] = useState(f.search);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const setFiltersRef = useRef(setF);
  setFiltersRef.current = setF;
  const setSearchInput = (search: string) => {
    setSearchText(search);
    clearTimeout(searchTimer.current);
    searchTimer.current = setTimeout(() => {
      setFiltersRef.current(previous => ({ ...previous, search: search.trim() }), true);
      setPage(1);
    }, 300);
  };
  const [page, setPage] = useState(1);

  useEffect(() => {
    clearTimeout(searchTimer.current);
    setSearchText(f.search);
    setPage(1);
    return () => clearTimeout(searchTimer.current);
  }, [qs, f.search]);

  const opts = useGetAdminComplaintOptions({ query: { queryKey: getGetAdminComplaintOptionsQueryKey(), staleTime: 300_000 }, request: sameOrigin });
  const summary = useGetAdminComplaintSummary({ query: { queryKey: getGetAdminComplaintSummaryQueryKey() }, request: sameOrigin });

  const params = useMemo<ListAdminComplaintsParams>(() => {
    const p: ListAdminComplaintsParams = { page, pageSize: PAGE_SIZE, sort: f.sort as ListAdminComplaintsSort };
    if (f.search) p.search = f.search;
    if (f.zone) p.zone = f.zone;
    if (f.ward) p.ward = f.ward;
    if (f.category) p.category = f.category as ComplaintCategory;
    if (f.priority) p.priority = f.priority as ComplaintPriority;
    if (f.status) p.status = f.status as AdminComplaintStatus;
    if (f.from) p.from = f.from;
    if (f.to) p.to = f.to;
    if (f.statusGroup) p.statusGroup = f.statusGroup as 'unresolved';
    if (f.pendingBefore) p.pendingBefore = f.pendingBefore;
    return p;
  }, [f, page]);
  const list = useListAdminComplaints(params, { query: { queryKey: getListAdminComplaintsQueryKey(params), placeholderData: (prev) => prev }, request: sameOrigin });

  const set = (k: keyof Filters, v: string) => {
    setF((x) => ({ ...x, [k]: v, ...(k === 'zone' ? { ward: '' } : {}) }));
    setPage(1);
  };
  const reset = () => { clearTimeout(searchTimer.current); setSearchText(''); setF(EMPTY); setPage(1); };

  const activeCard: SummaryKey | null = f.priority === 'Emergency' && !f.status ? 'emergency'
    : !f.priority ? (f.status === 'Open' ? 'open' : f.status === 'In Progress' ? 'inProgress' : f.status === 'Resolved' ? 'resolved' : null) : null;
  const onCard = (k: SummaryKey) => {
    setF((x) => ({ ...x, status: k === 'open' ? 'Open' : k === 'inProgress' ? 'In Progress' : k === 'resolved' ? 'Resolved' : '', priority: k === 'emergency' ? 'Emergency' : '' }));
    setPage(1);
  };

  const o = opts.data;
  const zones = o?.zones ?? [];
  const wards = (o?.wards ?? []).filter((w) => !f.zone || w.zone === f.zone);
  const cats = o?.categories?.length ? o.categories : FALLBACK.categories;
  const pris = o?.priorities?.length ? o.priorities : FALLBACK.priorities;
  const stats = o?.statuses?.length ? o.statuses : FALLBACK.statuses;
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const dateInvalid = f.from && f.to && f.from > f.to;
  const filtered = JSON.stringify({ ...f, sort: 'newest' }) !== JSON.stringify(EMPTY) || !!searchInput;

  return (
    <div className="mx-auto max-w-7xl">
      <header className="lt-rise">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lt-peach-text">Operations</p>
        <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-lt-black sm:text-[1.75rem]" data-testid="text-page-title">Complaint Management</h2>
        <p className="mt-1 text-sm text-lt-support" data-testid="text-page-subtitle">Monitor, assign and resolve streetlight complaints.</p>
      </header>
      {(f.statusGroup || f.pendingBefore) && <p className="mt-3 rounded-lg border border-warning/30 bg-warning/5 p-3 text-sm">
        {f.statusGroup === 'unresolved' ? 'Unresolved complaints (Open + In Progress). ' : ''}
        {f.pendingBefore ? `Submitted before ${f.pendingBefore}. ` : ''}
        <button className="font-semibold underline" onClick={() => setF((x) => ({ ...x, statusGroup: '', pendingBefore: '' }))}>Clear alert filters</button>
      </p>}

      <section className="mt-6">
        {summary.isError ? <QueryError error={summary.error} onRetry={() => summary.refetch()} what="complaint summary" />
          : <SummaryCards data={summary.data} loading={summary.isLoading} active={activeCard} onSelect={onCard} />}
      </section>

      <FilterDisclosure label="Complaints" className="mt-6"
        summary={`${filtered ? 'Filters active' : 'All complaints'}${f.sort !== 'newest' ? ' · Custom sorting' : ''}${searchInput.trim() !== f.search ? ' · Search update pending' : ''}${dateInvalid ? ' · Check dates' : ''}`}>
        {opts.isError && <div className="mb-3"><QueryError error={opts.error} onRetry={() => opts.refetch()} what="location filter options" /></div>}
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="relative sm:col-span-2">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-lt-support" />
            <input value={searchInput} onChange={(e) => setSearchInput(e.target.value)} maxLength={200} placeholder="Search complaint ID, pole ID or street"
              className={`${field} pl-8`} data-testid="input-search" />
          </label>
          <Sel label="Zones" value={f.zone} onChange={(v) => set('zone', v)} items={zones} disabled={opts.isLoading} testId="select-zone" />
          <Sel label="Wards" value={f.ward} onChange={(v) => set('ward', v)} items={[...new Set(wards.map((w) => w.name))]} disabled={opts.isLoading} testId="select-ward" />
          <Sel label="Categories" value={f.category} onChange={(v) => set('category', v)} items={cats} testId="select-category" />
          <Sel label="Priorities" value={f.priority} onChange={(v) => set('priority', v)} items={pris} testId="select-priority" />
          <Sel label="Statuses" value={f.status} onChange={(v) => set('status', v)} items={stats} testId="select-status" />
          <label className="block">
            <span className="sr-only">Sort</span>
            <select value={f.sort} onChange={(e) => set('sort', e.target.value)} className={field} data-testid="select-sort">
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
              <option value="priority_desc">Priority: highest first</option>
              <option value="priority_asc">Priority: lowest first</option>
            </select>
          </label>
          <label className="block text-[11px] font-semibold text-lt-support">From (UTC)
            <input type="date" value={f.from} max={f.to || undefined} onChange={(e) => set('from', e.target.value)} className={`${field} mt-1`} data-testid="input-date-from" />
          </label>
          <label className="block text-[11px] font-semibold text-lt-support">To (UTC)
            <input type="date" value={f.to} min={f.from || undefined} onChange={(e) => set('to', e.target.value)} className={`${field} mt-1`} data-testid="input-date-to" />
          </label>
          <div className="flex items-end sm:col-span-2">
            <button type="button" onClick={reset} disabled={!filtered} data-testid="button-reset-filters"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold text-lt-black hover:bg-lt-black/6 disabled:opacity-50">
              <RotateCcw className="h-3.5 w-3.5" /> Reset filters
            </button>
          </div>
        </div>
        {dateInvalid && <p className="mt-2 text-xs font-medium text-danger-text" role="alert">"From" date must be on or before the "To" date.</p>}
      </FilterDisclosure>

      <section className="mt-4">
        {list.isError && !list.data ? <QueryError error={list.error} onRetry={() => list.refetch()} what="complaints" /> : (
          <div className="overflow-hidden rounded-2xl border border-card-border bg-card">
            <div className="max-h-[65vh] overflow-auto">
              <table className="w-full min-w-[1080px] text-left text-sm">
                <thead className="sticky top-0 z-10 border-b border-lt-hairline bg-background text-[11px] uppercase tracking-[0.08em] text-lt-support">
                  <tr>
                    {['Complaint ID', 'Pole ID', 'Ward', 'Street / Location', 'Complaint Category', 'Priority', 'Citizen Name', 'Submission Date', 'Status', 'Actions'].map((h) => (
                      <th key={h} className="whitespace-nowrap px-3 py-2.5 font-semibold">{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className={list.isFetching && list.data ? 'opacity-60 transition' : ''}>
                  {list.isLoading ? Array.from({ length: 6 }).map((_, i) => (
                    <tr key={i} className="border-t border-lt-light-silver">
                      {Array.from({ length: 10 }).map((__, j) => <td key={j} className="px-3 py-3"><span className="block h-4 animate-pulse rounded bg-lt-light-silver" /></td>)}
                    </tr>
                  )) : list.data?.items.map((r) => (
                    <tr key={r.reference} className="border-t border-lt-light-silver hover:bg-lt-off-white" data-testid={`row-complaint-${r.reference}`}>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs font-medium text-lt-black">{r.reference}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 font-mono text-xs">{r.poleCode}</td>
                      <td className="px-3 py-2.5">{r.ward}</td>
                      <td className="max-w-[220px] truncate px-3 py-2.5" title={r.street}>{r.street}</td>
                      <td className="px-3 py-2.5">{r.category}</td>
                      <td className="px-3 py-2.5"><PriorityBadge value={r.priority} /></td>
                      <td className="max-w-[160px] truncate px-3 py-2.5">{r.citizenName}</td>
                      <td className="whitespace-nowrap px-3 py-2.5 text-xs">{fmtDate(r.createdAt, true)}</td>
                      <td className="px-3 py-2.5"><StatusBadge value={r.status} /></td>
                      <td className="whitespace-nowrap px-3 py-2.5">
                        <div className="flex gap-1.5">
                          <Link href={`/admin/complaints/${encodeURIComponent(r.reference)}`} data-testid={`link-view-${r.reference}`}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-1 text-xs font-semibold text-lt-black hover:bg-lt-black/6">
                            <Eye className="h-3.5 w-3.5" /> View Details
                          </Link>
                          <Link href={`/admin/complaints/${encodeURIComponent(r.reference)}#update`} data-testid={`link-update-${r.reference}`}
                            className="inline-flex items-center gap-1 rounded-md bg-lt-orange px-2 py-1 text-xs font-semibold text-lt-black hover:bg-lt-orange-hover">
                            <Pencil className="h-3.5 w-3.5" /> Update Status
                          </Link>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {!list.isLoading && list.data?.items.length === 0 && (
                <div className="px-6 py-14 text-center" data-testid="status-empty">
                  <Inbox className="mx-auto h-8 w-8 text-lt-silver" />
                  <p className="mt-3 font-semibold text-lt-black">{filtered ? 'No complaints match these filters' : 'No complaints registered yet'}</p>
                  <p className="mt-1 text-sm text-lt-support">{filtered ? 'Adjust or reset the filters to widen the search.' : 'Citizen reports will appear here as they arrive.'}</p>
                </div>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-lt-light-silver px-4 py-3 text-xs text-lt-support">
              <span data-testid="text-result-count">
                {total === 0 ? '0 results' : `${(page - 1) * PAGE_SIZE + 1}–${Math.min(page * PAGE_SIZE, total)} of ${total}`}
                {list.isError && list.data && <span className="ml-2 text-danger-text">Refresh failed. <button className="underline" onClick={() => list.refetch()}>Retry</button></span>}
              </span>
              <div className="flex items-center gap-2">
                <button type="button" disabled={page <= 1 || list.isFetching} onClick={() => setPage((p) => p - 1)} data-testid="button-prev-page" aria-label="Previous page"
                  className="grid h-8 w-8 place-items-center rounded-md border border-border disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
                <span>Page {Math.min(page, pages)} of {pages}</span>
                <button type="button" disabled={page >= pages || list.isFetching} onClick={() => setPage((p) => p + 1)} data-testid="button-next-page" aria-label="Next page"
                  className="grid h-8 w-8 place-items-center rounded-md border border-border disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function Sel({ label, value, onChange, items, disabled, testId }: { label: string; value: string; onChange: (v: string) => void; items: string[]; disabled?: boolean; testId: string }) {
  const all = value && !items.includes(value) ? [value, ...items] : items;
  return (
    <label className="block">
      <span className="sr-only">{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled} className={field} data-testid={testId}>
        <option value="">All {label.toLowerCase()}</option>
        {all.map((i) => <option key={i} value={i}>{i}</option>)}
      </select>
    </label>
  );
}
