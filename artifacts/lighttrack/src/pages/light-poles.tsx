import { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { keepPreviousData, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, Download, Eye, Lightbulb, Loader2, Pencil, Plus, QrCode, RefreshCw, ToggleLeft, Search, Trash2, X } from 'lucide-react';
import {
  useListPoles, getListPolesQueryKey, useGetPoleOptions, getGetPoleOptionsQueryKey, type ListPolesParams, type Pole,
} from '@workspace/api-client-react';
import { Checkbox } from '@/components/ui/checkbox';
import { Skeleton } from '@/components/ui/skeleton';
import { FilterDisclosure } from '@/components/filter-disclosure';
import { useToast } from '@/hooks/use-toast';
import { sameOrigin } from '@/lib/auth';
import { apiMessage, coord, STATUS_STYLES, downloadPoleQrZip, DownloadError, handleAuthError, useAuthErrorWatch } from '@/lib/poles';
import { DemoTag, ErrorPanel, StatusBadge } from '@/components/poles/bits';
import { PoleFormDialog } from '@/components/poles/pole-form-dialog';
import { QrDialog } from '@/components/poles/qr-panel';
import { DeletePoleDialog } from '@/components/poles/delete-pole-dialog';
import { ChangeStatusDialog } from '@/components/poles/change-status-dialog';
import { useUrlParams } from '@/lib/url-state';

const PAGE_SIZE = 10;

function FilterSelect({ value, onChange, placeholder, items, testId }: { value: string; onChange: (v: string) => void; placeholder: string; items: string[]; testId: string }) {
  return (
    <select value={value} onChange={(e) => onChange(e.target.value)} aria-label={placeholder}
      className="h-10 w-full rounded-md border border-input bg-card px-3 text-sm text-lt-body outline-none focus:ring-2 focus:ring-lt-black/20 sm:w-44" data-testid={testId}>
      <option value="">{placeholder}</option>
      {items.map((i) => <option key={i} value={i}>{i}</option>)}
    </select>
  );
}

function IconAction({ label, onClick, children, danger, testId }: { label: string; onClick: () => void; children: React.ReactNode; danger?: boolean; testId: string }) {
  return (
    <button onClick={onClick} title={label} aria-label={label} data-testid={testId}
      className={`grid h-8 w-8 place-items-center rounded-md text-lt-support transition hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-lt-focus ${danger ? 'hover:bg-danger/10 hover:text-danger-text' : 'hover:bg-lt-black/8 hover:text-lt-black'}`}>
      {children}
    </button>
  );
}

export default function LightPolesPage() {
  const qc = useQueryClient();
  const { toast } = useToast();
  const { params: url, update, reset } = useUrlParams('/admin/light-poles');
  const search = url.get('search') ?? '';
  const zone = url.get('zone') ?? '';
  const ward = url.get('ward') ?? '';
  const status = url.get('status') ?? '';
  const page = Math.max(1, Number(url.get('page')) || 1);
  const [searchInput, setSearchInput] = useState(search);
  const setPage = (next: number | ((p: number) => number)) => update({ page: String(typeof next === 'function' ? next(page) : next) });
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<Pole | null>(null);
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [zipping, setZipping] = useState(false);
  const [statusPole, setStatusPole] = useState<Pole | null>(null);

  const timer = useRef<number | undefined>(undefined);
  const updateRef = useRef(update); updateRef.current = update;
  useEffect(() => { setSearchInput(search); }, [search]);
  useEffect(() => { if (url.get('create') === '1') { setEditing(null); setFormOpen(true); } }, [url]);
  useEffect(() => {
    window.clearTimeout(timer.current);
    if (searchInput.trim() === search) return;
    timer.current = window.setTimeout(() => updateRef.current({ search: searchInput.trim() || null, page: null }), 300);
    return () => window.clearTimeout(timer.current);
  }, [searchInput, search]);

  const params = useMemo<ListPolesParams>(() => ({
    ...(search ? { search } : {}), ...(zone ? { zone } : {}), ...(ward ? { ward } : {}), ...(status ? { status } : {}), page, pageSize: PAGE_SIZE,
  }), [search, zone, ward, status, page]);

  const list = useListPoles(params, { query: { queryKey: getListPolesQueryKey(params), placeholderData: keepPreviousData }, request: sameOrigin });
  const opts = useGetPoleOptions({ query: { queryKey: getGetPoleOptionsQueryKey(), staleTime: 60_000 }, request: sameOrigin });
  useAuthErrorWatch(list.error);
  useAuthErrorWatch(opts.error);

  const data = list.data;
  const items = data?.items ?? [];
  const totalPages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  useEffect(() => { if (data && page > totalPages) setPage(totalPages); }, [data, page, totalPages]);

  const wardItems = (opts.data?.wards ?? []).filter((w) => !zone || w.zone === zone).map((w) => w.name);
  const filtered = !!(search || zone || ward || status);
  const allOnPage = items.length > 0 && items.every((p) => selected.has(p.poleCode));

  const toggle = (code: string) => setSelected((s) => { const n = new Set(s); n.has(code) ? n.delete(code) : n.add(code); return n; });
  const togglePage = () => setSelected((s) => { const n = new Set(s); items.forEach((p) => (allOnPage ? n.delete(p.poleCode) : n.add(p.poleCode))); return n; });
  const resetFilters = () => { window.clearTimeout(timer.current); setSearchInput(''); reset(); };

  const bulkZip = async () => {
    const codes = [...selected];
    if (codes.length > 100) { toast({ variant: 'destructive', title: 'Too many poles selected', description: 'Bulk download supports up to 100 poles at a time.' }); return; }
    setZipping(true);
    try {
      await downloadPoleQrZip(codes);
      toast({ title: 'QR bundle downloaded', description: `${codes.length} QR code${codes.length === 1 ? '' : 's'} in a zip file.` });
    } catch (e) {
      if (e instanceof DownloadError && handleAuthError(qc, e)) return;
      toast({ variant: 'destructive', title: 'Bulk download failed', description: e instanceof Error ? e.message : 'Please try again.' });
    } finally { setZipping(false); }
  };

  return (
    <div className="mx-auto max-w-7xl">
      <div className="lt-rise flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-lt-support">Asset registry</p>
          <h2 className="mt-1 font-serif text-2xl text-lt-black sm:text-3xl">Light Pole Master</h2>
          <p className="mt-1 text-sm text-lt-support">Manage registered streetlight assets and their unique QR codes.</p>
        </div>
        <button onClick={() => { setEditing(null); setFormOpen(true); }} data-testid="button-add-pole"
          className="group inline-flex items-center justify-center gap-2 rounded-xl bg-primary px-5 py-3 text-sm font-bold text-lt-body shadow-[0_10px_24px_-12px_rgb(var(--lt-orange-rgb)/0.9)] transition hover:-translate-y-0.5 hover:bg-primary active:translate-y-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-black">
          <Plus className="h-4 w-4 transition-transform group-hover:rotate-90" /> Add New Light Pole
        </button>
      </div>

      <div className="lt-rise mt-6 grid grid-cols-1 items-stretch gap-3 sm:grid-cols-2 lg:grid-cols-4" style={{ animationDelay: '60ms' }} aria-label="Pole summary">
        <div className="flex min-h-28 min-w-0 items-center gap-3 rounded-xl border border-card-border bg-card px-5 py-4 text-lt-body">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-lg bg-secondary"><Lightbulb className="h-5 w-5 text-lt-black" /></div>
          <div className="min-w-0 break-words">
            <div className="text-[10.5px] font-semibold uppercase tracking-[0.16em] text-lt-support">Total registered poles</div>
            {data ? <div className="text-2xl font-extrabold tabular-nums text-lt-black" data-testid="text-total-registered">{data.totalRegistered.toLocaleString('en-IN')}</div> : list.isError ? <div className="text-sm">Unavailable</div> : <Skeleton className="mt-1 h-7 w-16 bg-secondary" />}
            {data && filtered && <div className="mt-1 text-sm text-lt-support" data-testid="text-filtered-total">{data.total} matching filters</div>}
          </div>
        </div>

        {([['Active', 'active'], ['Inactive', 'inactive'], ['Under Maintenance', 'underMaintenance']] as const).map(([label, key]) => {
          const n = data?.statusCounts?.[key];
          const on = status === label;
          return (
            <button key={key} type="button" onClick={() => update({ status: on ? null : label, page: null })} aria-pressed={on} data-testid={`card-status-${key}`}
              className={`flex min-h-28 min-w-0 items-center gap-3 rounded-xl border bg-card px-4 py-3 text-left transition hover:-translate-y-px focus-visible:outline-2 focus-visible:outline-lt-focus ${on ? 'border-lt-orange ring-2 ring-lt-orange/30' : 'border-card-border hover:border-lt-black/30'}`}>
              <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${STATUS_STYLES[label].dot}`} />
              <span className="min-w-0 flex-1 break-words">
                <span className="block text-[10.5px] font-semibold uppercase tracking-[0.14em] text-lt-support">{label}</span>
                {n !== undefined
                  ? <span className="block text-xl font-extrabold tabular-nums text-lt-black" data-testid={`text-count-${key}`}>{n.toLocaleString('en-IN')}</span>
                  : list.isError ? <span className="block text-sm font-semibold text-danger-text" data-testid={`text-count-${key}`}>Unavailable</span>
                  : <Skeleton className="mt-1 h-6 w-12" />}
                {on && <span className="mt-1 block text-[10px] font-semibold uppercase tracking-wider text-lt-black">Filtered</span>}
              </span>
            </button>
          );
        })}
      </div>
      {data && list.isError && (
        <div className="mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-danger/30 bg-danger/6 px-4 py-2.5 text-sm text-danger-text" role="alert" data-testid="status-refetch-error">
          <span>Showing last loaded data. Refresh failed: {apiMessage(list.error)}</span>
          <button onClick={() => list.refetch()} disabled={list.isFetching} className="ml-auto inline-flex items-center gap-1.5 font-semibold hover:underline disabled:opacity-60" data-testid="button-retry-refetch">
            <RefreshCw className={`h-3.5 w-3.5 ${list.isFetching ? 'animate-spin' : ''}`} /> Retry
          </button>
        </div>
      )}

      <FilterDisclosure label="Light Pole Master" summary={`${filtered ? 'Filters active' : 'All poles'}${searchInput.trim() !== search ? ' · Search update pending' : ''}`}
        className="mt-4" contentClassName="flex flex-col gap-3 lg:flex-row lg:items-center">
        <label className="relative flex-1">
          <span className="sr-only">Search poles</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lt-support" />
          <input type="search" value={searchInput} onChange={(e) => setSearchInput(e.target.value)} maxLength={100} placeholder="Search by Pole ID or street" data-testid="input-search-poles"
            className="h-10 w-full rounded-md border border-input bg-card pl-9 pr-3 text-sm outline-none transition focus:border-lt-black focus:ring-2 focus:ring-lt-black/15" />
        </label>
        <div className="grid grid-cols-1 gap-3 sm:flex">
          <FilterSelect value={zone} onChange={(v) => update({ zone: v, ward: null, page: null })} placeholder="All zones" items={opts.data?.zones ?? []} testId="select-filter-zone" />
          <FilterSelect value={ward} onChange={(v) => update({ ward: v, page: null })} placeholder="All wards" items={wardItems} testId="select-filter-ward" />
          <FilterSelect value={status} onChange={(v) => update({ status: v, page: null })} placeholder="All statuses" items={[...(opts.data?.statuses ?? ['Active', 'Inactive', 'Under Maintenance']), 'Non-Operational']} testId="select-filter-status" />
        </div>
      </FilterDisclosure>
      {status === 'Non-Operational' && <p className="mt-2 text-xs text-lt-support">Non-Operational includes Inactive and Under Maintenance poles.</p>}

      {selected.size > 0 && (
        <div className="lt-rise mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-lt-orange/50 bg-lt-orange/10 px-4 py-2.5 text-sm" data-testid="bar-bulk">
          <span className="font-semibold text-lt-body">{selected.size} selected</span>
          {selected.size > 100 && <span className="text-xs text-danger-text">Max 100 per download</span>}
          <button onClick={bulkZip} disabled={zipping || selected.size > 100} data-testid="button-bulk-qr"
            className="inline-flex items-center gap-2 rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-lt-black transition hover:bg-lt-orange-hover disabled:opacity-60">
            {zipping ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Download className="h-3.5 w-3.5" />} Download QR zip
          </button>
          <button onClick={() => setSelected(new Set())} className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-lt-support hover:text-lt-body" data-testid="button-clear-selection"><X className="h-3.5 w-3.5" /> Clear</button>
        </div>
      )}

      <div className="lt-rise mt-4 overflow-hidden rounded-xl border border-card-border bg-card" style={{ animationDelay: '140ms' }}>
        {list.isLoading ? (
          <div className="divide-y divide-border">{Array.from({ length: 6 }).map((_, i) => <div key={i} className="flex gap-4 px-4 py-4"><Skeleton className="h-4 w-24" /><Skeleton className="h-4 flex-1" /><Skeleton className="h-4 w-20" /></div>)}</div>
        ) : list.isError && !data ? (
          <div className="p-4"><ErrorPanel title="Couldn't load light poles" message={apiMessage(list.error)} onRetry={() => list.refetch()} retrying={list.isFetching} /></div>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center px-6 py-16 text-center" data-testid="status-empty">
            <div className="relative grid h-14 w-14 place-items-center rounded-2xl bg-lt-black/8 text-lt-black"><Lightbulb className="h-6 w-6" /></div>
            <p className="mt-4 font-semibold text-lt-body">{filtered ? 'No poles match these filters' : 'No poles registered yet'}</p>
            <p className="mt-1 max-w-sm text-sm text-lt-support">{filtered ? 'Try a different Pole ID, street, or clear the filters.' : 'Register the first streetlight to generate its permanent QR code.'}</p>
            {filtered
              ? <button onClick={resetFilters} className="mt-5 rounded-lg border border-border px-4 py-2 text-sm font-semibold text-lt-black hover:bg-lt-black/6" data-testid="button-reset-filters">Clear filters</button>
              : <button onClick={() => setFormOpen(true)} className="mt-5 rounded-lg bg-primary px-4 py-2 text-sm font-bold text-lt-body" data-testid="button-add-first">Add New Light Pole</button>}
          </div>
        ) : (
          <div className={`overflow-x-auto transition-opacity ${list.isFetching && list.isPlaceholderData ? 'opacity-60' : ''}`}>
            <table className="w-full min-w-[1100px] text-sm">
              <thead className="border-b border-border bg-secondary text-left text-[11px] font-semibold uppercase tracking-[0.08em] text-lt-black">
                <tr>
                  <th className="w-10 px-4 py-3"><Checkbox checked={allOnPage} onCheckedChange={togglePage} aria-label="Select all on page" data-testid="checkbox-select-page" /></th>
                  <th className="px-3 py-3">Pole ID</th><th className="px-3 py-3">Zone</th><th className="px-3 py-3">Ward</th><th className="px-3 py-3">Street / Area</th>
                  <th className="px-3 py-3">Address</th><th className="px-3 py-3">Latitude</th><th className="px-3 py-3">Longitude</th>
                  <th className="px-3 py-3">Operational Status</th><th className="px-3 py-3">QR Code</th><th className="px-3 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {items.map((p) => (
                  <tr key={p.poleCode} className={`group transition-colors hover:bg-lt-off-white/70 ${selected.has(p.poleCode) ? 'bg-lt-orange/6' : ''}`} data-testid={`row-pole-${p.poleCode}`}>
                    <td className="px-4 py-3"><Checkbox checked={selected.has(p.poleCode)} onCheckedChange={() => toggle(p.poleCode)} aria-label={`Select ${p.poleCode}`} data-testid={`checkbox-pole-${p.poleCode}`} /></td>
                    <td className="px-3 py-3">
                      <Link href={`/admin/light-poles/${p.poleCode}`} className="font-mono font-semibold text-lt-black hover:underline" data-testid={`link-pole-${p.poleCode}`}>{p.poleCode}</Link>
                      {p.isDemo && <div className="mt-1"><DemoTag /></div>}
                    </td>
                    <td className="px-3 py-3 text-lt-body">{p.zone}</td>
                    <td className="px-3 py-3 whitespace-nowrap text-lt-body">{p.ward}</td>
                    <td className="px-3 py-3 text-lt-body">{p.street}</td>
                    <td className="max-w-[220px] px-3 py-3 text-lt-support"><span className="line-clamp-2" title={p.address}>{p.address}</span></td>
                    <td className="px-3 py-3 font-mono text-xs tabular-nums text-lt-body">{coord(p.latitude)}</td>
                    <td className="px-3 py-3 font-mono text-xs tabular-nums text-lt-body">{coord(p.longitude)}</td>
                    <td className="px-3 py-3"><StatusBadge status={p.operationalStatus} /></td>
                    <td className="px-3 py-3">
                      <button onClick={() => setQrCode(p.poleCode)} data-testid={`button-qr-${p.poleCode}`}
                        className="inline-flex items-center gap-1.5 rounded-md border border-border px-2 py-1 text-xs font-semibold text-lt-black transition hover:border-lt-orange hover:bg-lt-orange/10">
                        <QrCode className="h-3.5 w-3.5" /> View QR
                      </button>
                    </td>
                    <td className="px-3 py-3">
                      <div className="flex justify-end gap-0.5">
                        <Link href={`/admin/light-poles/${p.poleCode}`} title="View" aria-label="View" data-testid={`button-view-${p.poleCode}`}
                          className="grid h-8 w-8 place-items-center rounded-md text-lt-support transition hover:-translate-y-px hover:bg-lt-black/8 hover:text-lt-black"><Eye className="h-4 w-4" /></Link>
                        <IconAction label="Edit" onClick={() => { setEditing(p); setFormOpen(true); }} testId={`button-edit-${p.poleCode}`}><Pencil className="h-4 w-4" /></IconAction>
                        <IconAction label={`Change status of ${p.poleCode}`} onClick={() => setStatusPole(p)} testId={`button-status-${p.poleCode}`}><ToggleLeft className="h-4 w-4" /></IconAction>
                        <IconAction label="Generate / view QR" onClick={() => setQrCode(p.poleCode)} testId={`button-qr-action-${p.poleCode}`}><QrCode className="h-4 w-4" /></IconAction>
                        <IconAction label="Delete" danger onClick={() => setDeleting(p.poleCode)} testId={`button-delete-${p.poleCode}`}><Trash2 className="h-4 w-4" /></IconAction>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {data && data.total > 0 && (
          <div className="flex flex-col items-center justify-between gap-3 border-t border-border px-4 py-3 text-sm text-lt-support sm:flex-row">
            <span data-testid="text-pagination">Showing {(data.page - 1) * data.pageSize + 1} to {Math.min(data.page * data.pageSize, data.total)} of {data.total}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page <= 1} data-testid="button-prev-page" aria-label="Previous page"
                className="grid h-8 w-8 place-items-center rounded-md border border-border transition hover:bg-background disabled:opacity-40"><ChevronLeft className="h-4 w-4" /></button>
              <span className="tabular-nums text-lt-body">Page {page} of {totalPages}</span>
              <button onClick={() => setPage((p) => Math.min(totalPages, p + 1))} disabled={page >= totalPages} data-testid="button-next-page" aria-label="Next page"
                className="grid h-8 w-8 place-items-center rounded-md border border-border transition hover:bg-background disabled:opacity-40"><ChevronRight className="h-4 w-4" /></button>
            </div>
          </div>
        )}
      </div>
      <p className="mt-3 text-xs text-lt-support">Records tagged Fictional demo are demonstration data with representative Mumbai coordinates, not actual municipal assets.</p>

      <PoleFormDialog open={formOpen} onOpenChange={(open) => { setFormOpen(open); if (!open && url.has('create')) update({ create: null }, true); }} pole={editing} />
      <ChangeStatusDialog pole={statusPole} onOpenChange={(o) => !o && setStatusPole(null)} />
      <QrDialog code={qrCode} onOpenChange={(o) => !o && setQrCode(null)} />
      <DeletePoleDialog code={deleting} onOpenChange={(o) => !o && setDeleting(null)}
        onDeleted={(c) => setSelected((s) => { const n = new Set(s); n.delete(c); return n; })} />
    </div>
  );
}
