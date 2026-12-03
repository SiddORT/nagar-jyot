import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'wouter';
import { MapContainer, Marker, Popup, TileLayer, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  useGetGis, getGetGisQueryKey, useGetGisOptions, getGetGisOptionsQueryKey,
  type GetGisParams, type GisPole, type GisPoleMarker,
} from '@workspace/api-client-react';
import { AlertTriangle, ArrowRight, Crosshair, Maximize2, MapPinOff, Minimize2, RefreshCw, RotateCcw, Search, Siren, X } from 'lucide-react';
import { sameOrigin } from '@/lib/auth';
import { useAuthErrorWatch, MUMBAI_CENTER } from '@/lib/poles';
import { useUrlParams } from '@/lib/url-state';
import { QueryError } from '@/components/complaint/admin-complaint-ui';
import { FilterDisclosure } from '@/components/filter-disclosure';
import { MARKER_META, MARKER_ORDER, markerIcon, markerSvg } from '@/components/gis/markers';

const TILE = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';
const FILTER_KEYS = ['search', 'zone', 'ward', 'street', 'operationalStatus', 'category', 'priority', 'status'] as const;

const selectCls = 'h-10 min-w-0 w-full rounded-lg border border-input bg-card px-3 text-sm text-lt-body focus-visible:outline-2 focus-visible:outline-lt-focus disabled:opacity-60';

function FitController({ points, fitKey, nonce }: { points: [number, number][]; fitKey: string | null; nonce: number }) {
  const map = useMap();
  const lastKey = useRef<string | null>(null);
  const lastNonce = useRef(nonce);
  useEffect(() => {
    const explicit = nonce !== lastNonce.current;
    lastNonce.current = nonce;
    if (fitKey === null) return; // data not ready
    if (!explicit && lastKey.current === fitKey) return; // ordinary refetch: keep viewport
    lastKey.current = fitKey;
    if (points.length === 0) return;
    if (points.length === 1) { map.setView(points[0], 17, { animate: true }); return; }
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40], maxZoom: 17, animate: true });
  }, [fitKey, nonce, points, map]);
  return null;
}

function ResizeWatcher({ target }: { target: React.RefObject<HTMLDivElement | null> }) {
  const map = useMap();
  useEffect(() => {
    const el = target.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => map.invalidateSize({ pan: false })); });
    ro.observe(el);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
  }, [map, target]);
  return null;
}

function Field({ label, id, children }: { label: string; id: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[11px] font-semibold uppercase tracking-wide text-lt-support">{label}</label>
      {children}
    </div>
  );
}

function PolePopup({ p }: { p: GisPole }) {
  const meta = MARKER_META[p.marker];
  return (
    <div className="min-w-[220px] text-lt-body" data-testid={`popup-pole-${p.poleCode}`}>
      <div className="font-mono text-sm font-bold text-lt-black">{p.poleCode}</div>
      <div className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-semibold" style={{ color: meta.text }}>
        <span dangerouslySetInnerHTML={{ __html: markerSvg(p.marker, 12) }} /> Marker: {meta.label}
      </div>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        <dt className="text-lt-support">Zone</dt><dd>{p.zone}</dd>
        <dt className="text-lt-support">Ward</dt><dd>{p.ward}</dd>
        <dt className="text-lt-support">Street</dt><dd>{p.street}</dd>
        <dt className="text-lt-support">Address</dt><dd>{p.address}</dd>
        <dt className="text-lt-support">Operational</dt><dd>{p.operationalStatus}</dd>
        <dt className="text-lt-support">Total complaints</dt><dd className="font-semibold">{p.totalComplaints}</dd>
        <dt className="text-lt-support">Open complaints</dt><dd className="font-semibold">{p.openComplaints}</dd>
        <dt className="text-lt-support">Latest priority</dt><dd>{p.latestPriority ?? 'None'}</dd>
        <dt className="text-lt-support">Latest status</dt><dd>{p.latestStatus ?? 'None'}</dd>
      </dl>
      <p className="mt-1.5 text-[10.5px] text-lt-support">Latest = most recently submitted complaint. Marker colour = most urgent unresolved work.</p>
      <Link href={`/admin/light-poles/${encodeURIComponent(p.poleCode)}`} data-testid={`link-pole-detail-${p.poleCode}`}
        className="mt-2 inline-flex items-center gap-1 rounded-md bg-lt-black px-2.5 py-1.5 text-xs font-semibold !text-lt-inverse hover:bg-lt-black/85">
        View Details <ArrowRight className="h-3.5 w-3.5" />
      </Link>
    </div>
  );
}

export default function AdminMapPage() {
  return <GisMapPanel />;
}

/** Shared GIS map. Standalone at /admin/map; embedded uses prefixed URL params to avoid collisions. */
export function GisMapPanel({ basePath = '/admin/map', prefix = '', embedded = false, embeddedHeading }: { basePath?: string; prefix?: string; embedded?: boolean; embeddedHeading?: ReactNode }) {
  const { params, update: rawUpdate, reset: rawReset } = useUrlParams(basePath);
  const pk = (k: string) => prefix + k;
  const update = (patch: Record<string, string | null | undefined>, replace = false) =>
    rawUpdate(Object.fromEntries(Object.entries(patch).map(([k, v]) => [pk(k), v])), replace);
  const reset = () => (prefix ? rawUpdate(Object.fromEntries(FILTER_KEYS.map((k) => [pk(k), null]))) : rawReset());
  const filters = useMemo(() => {
    const f: GetGisParams = {};
    for (const k of FILTER_KEYS) { const v = params.get(prefix + k); if (v) (f as Record<string, string>)[k] = v; }
    return f;
  }, [params, prefix]);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [cssFull, setCssFull] = useState(false);
  const [nativeFull, setNativeFull] = useState(false);
  useEffect(() => {
    const on = () => setNativeFull(!!document.fullscreenElement && document.fullscreenElement === wrapRef.current);
    document.addEventListener('fullscreenchange', on);
    return () => document.removeEventListener('fullscreenchange', on);
  }, []);
  useEffect(() => {
    if (!cssFull) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setCssFull(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [cssFull]);
  const isFull = cssFull || nativeFull;
  const toggleFull = async () => {
    if (nativeFull) { await document.exitFullscreen().catch(() => undefined); return; }
    if (cssFull) { setCssFull(false); return; }
    const el = wrapRef.current;
    if (el && document.fullscreenEnabled && el.requestFullscreen) {
      try { await el.requestFullscreen(); return; } catch { /* fall back */ }
    }
    setCssFull(true);
  };

  const [searchText, setSearchText] = useState(filters.search ?? '');
  useEffect(() => setSearchText(filters.search ?? ''), [filters.search]);
  const timer = useRef<number | undefined>(undefined);
  const updateRef = useRef(update); updateRef.current = update;
  const onSearch = (v: string) => {
    setSearchText(v);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => updateRef.current({ search: v.trim() || null }, true), 350);
  };
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const opts = useGetGisOptions({ query: { queryKey: getGetGisOptionsQueryKey(), staleTime: 0, refetchOnMount: 'always' }, request: sameOrigin });
  const gis = useGetGis(filters, { query: { queryKey: getGetGisQueryKey(filters), staleTime: 0, refetchOnMount: 'always', placeholderData: (prev) => prev }, request: sameOrigin });
  useAuthErrorWatch(opts.error);
  useAuthErrorWatch(gis.error);

  const locs = opts.data?.locations ?? [];
  const zones = useMemo(() => [...new Set(locs.map((l) => l.zone))].sort(), [locs]);
  const wards = useMemo(() => [...new Set(locs.filter((l) => !filters.zone || l.zone === filters.zone).map((l) => l.ward))].sort(), [locs, filters.zone]);
  const streets = useMemo(() => [...new Set(locs.filter((l) => (!filters.zone || l.zone === filters.zone) && (!filters.ward || l.ward === filters.ward)).map((l) => l.street))].sort(), [locs, filters.zone, filters.ward]);

  const items = gis.data?.items;
  const points = useMemo<[number, number][]>(() => (items ?? []).map((p) => [p.latitude, p.longitude]), [items]);
  const counts = useMemo(() => {
    const c = Object.fromEntries(MARKER_ORDER.map((m) => [m, 0])) as Record<GisPoleMarker, number>;
    for (const p of items ?? []) c[p.marker]++;
    return c;
  }, [items]);

  // Auto-fit on initial load and when the ward changes; never on ordinary refetch.
  const fitKey = gis.data && !gis.isPlaceholderData ? `zone:${filters.zone ?? ''}|ward:${filters.ward ?? ''}` : null;
  const [nonce, setNonce] = useState(0);
  const [tileErrors, setTileErrors] = useState(0);
  const activeCount = FILTER_KEYS.filter((k) => params.get(prefix + k)).length;
  const idp = prefix ? 'dash-' : '';

  const set = (k: string, v: string) => {
    if (k === 'zone') update({ zone: v || null, ward: null, street: null });
    else if (k === 'ward') update({ ward: v || null, street: null });
    else update({ [k]: v || null });
  };

  const mapActions = (trigger?: ReactNode) => (
    <>
      <div className={embedded ? 'flex items-center gap-2' : 'contents'}>
      {trigger}
      <button type="button" onClick={() => { void gis.refetch(); void opts.refetch(); }}
        disabled={gis.isFetching || opts.isFetching} aria-label="Refresh GIS map" data-testid="button-refresh-gis"
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-lt-black hover:bg-lt-black/6 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-lt-focus">
        <RefreshCw className={`h-4 w-4 ${gis.isFetching || opts.isFetching ? 'animate-spin' : ''}`} aria-hidden="true" />
        {gis.isFetching || opts.isFetching ? 'Refreshing…' : 'Refresh'}
      </button>
      </div>
      <button type="button" onClick={() => setNonce((n) => n + 1)} disabled={!points.length} data-testid="button-fit-markers"
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-lt-black hover:bg-lt-orange-hover disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-lt-focus">
        <Crosshair className="h-4 w-4" /> Fit All Matching Poles
      </button>
      <button type="button" onClick={toggleFull} aria-pressed={isFull} data-testid="button-fullscreen"
        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-lt-black hover:bg-lt-black/6 focus-visible:outline-2 focus-visible:outline-lt-focus">
        {isFull ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />} {isFull ? 'Exit full screen' : 'Full screen'}
      </button>
    </>
  );

  const overview = (
      <div className="lt-rise flex flex-wrap items-end justify-between gap-3">
        {!embedded ? (
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-lt-peach-text">Field operations</p>
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-lt-black sm:text-[1.75rem]">Streetlight fault map</h2>
          <p className="mt-1 max-w-2xl text-sm text-lt-support">Every registered, non-archived pole with valid coordinates. Marker colour reflects lifetime unresolved urgency regardless of filters.</p>
        </div>) : <p className="max-w-xl text-xs text-lt-support">All-time scope, independent of the chart date window. Every non-archived pole with valid stored coordinates; marker colour is lifetime unresolved urgency.</p>}
        <div className="flex flex-wrap gap-2 text-sm" role="status" aria-live="polite">
          <span className="rounded-lg border border-card-border bg-card px-3 py-2" data-testid="text-visible-count"><b className="text-lt-black">{gis.data?.items.length ?? '...'}</b> <span className="text-lt-support">on map</span></span>
          <span className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 ${counts.emergency ? 'border-danger/40 bg-danger/8' : 'border-card-border bg-card'}`} data-testid="text-emergency-count"><Siren className="h-3.5 w-3.5 text-danger-text" aria-hidden="true" /><b className="text-lt-black">{items ? counts.emergency : '...'}</b> <span className="text-lt-support">unresolved emergency locations</span></span>
          <span className="rounded-lg border border-card-border bg-card px-3 py-2" data-testid="text-matching-count"><b className="text-lt-black">{gis.data?.matchingCount ?? '...'}</b> <span className="text-lt-support">matching</span></span>
          <span className={`rounded-lg border px-3 py-2 ${gis.data?.omittedCount ? 'border-warning/50 bg-warning/10' : 'border-card-border bg-card'}`} data-testid="text-omitted-count">
            <b className="text-lt-black">{gis.data?.omittedCount ?? '...'}</b> <span className="text-lt-support">omitted (no valid coordinates)</span>
          </span>
        </div>
      </div>
  );

  return (
    <div className={embedded ? '' : 'mx-auto max-w-[1400px]'}>
      {!embedded && overview}
      <FilterDisclosure label={embedded ? 'Command map' : 'GIS map'} className={embedded ? '' : 'mt-5'}
        toolbar={embedded ? (trigger) => (
          <div className="flex flex-wrap items-end justify-between gap-3">
            {embeddedHeading}
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              {mapActions(trigger)}
            </div>
          </div>
        ) : undefined}
        summary={`${activeCount ? `${activeCount} active filter${activeCount === 1 ? '' : 's'}` : 'All poles'}${searchText.trim() !== (filters.search ?? '') ? ' · Search update pending' : ''}`}>
        <div className={`grid gap-3 sm:grid-cols-2 ${embedded ? '' : 'xl:grid-cols-4'}`}>
          <div className="sm:col-span-2">
            <Field label="Pole ID" id={`${idp}gis-search`}>
              <div className="relative">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-lt-support" aria-hidden="true" />
                <input id={`${idp}gis-search`} value={searchText} onChange={(e) => onSearch(e.target.value)} maxLength={100} placeholder="Search Pole ID"
                  data-testid="input-gis-search" className={`${selectCls} pl-9 pr-8`} />
                {searchText && <button type="button" aria-label="Clear Pole ID search" onClick={() => { window.clearTimeout(timer.current); setSearchText(''); update({ search: null }, true); }}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-lt-support hover:text-lt-black" data-testid="button-clear-search"><X className="h-3.5 w-3.5" /></button>}
              </div>
            </Field>
          </div>
          <Field label="Zone" id={`${idp}gis-zone`}>
            <select id={`${idp}gis-zone`} className={selectCls} value={filters.zone ?? ''} onChange={(e) => set('zone', e.target.value)} disabled={opts.isLoading} data-testid="select-zone">
              <option value="">All zones</option>
              {filters.zone && !zones.includes(filters.zone) && <option value={filters.zone}>{filters.zone}</option>}
              {zones.map((z) => <option key={z} value={z}>{z}</option>)}
            </select>
          </Field>
          <Field label="Ward" id={`${idp}gis-ward`}>
            <select id={`${idp}gis-ward`} className={selectCls} value={filters.ward ?? ''} onChange={(e) => set('ward', e.target.value)} disabled={opts.isLoading} data-testid="select-ward">
              <option value="">All wards</option>
              {filters.ward && !wards.includes(filters.ward) && <option value={filters.ward}>{filters.ward}</option>}
              {wards.map((w) => <option key={w} value={w}>{w}</option>)}
            </select>
          </Field>
          <Field label="Street" id={`${idp}gis-street`}>
            <select id={`${idp}gis-street`} className={selectCls} value={filters.street ?? ''} onChange={(e) => set('street', e.target.value)} disabled={opts.isLoading} data-testid="select-street">
              <option value="">All streets</option>
              {filters.street && !streets.includes(filters.street) && <option value={filters.street}>{filters.street}</option>}
              {streets.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Pole status" id={`${idp}gis-op`}>
            <select id={`${idp}gis-op`} className={selectCls} value={filters.operationalStatus ?? ''} onChange={(e) => set('operationalStatus', e.target.value)} data-testid="select-operational-status">
              <option value="">Any</option>
              {(opts.data?.operationalStatuses ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Category" id={`${idp}gis-cat`}>
            <select id={`${idp}gis-cat`} className={selectCls} value={filters.category ?? ''} onChange={(e) => set('category', e.target.value)} data-testid="select-category">
              <option value="">Any</option>
              {(opts.data?.categories ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Priority" id={`${idp}gis-pri`}>
            <select id={`${idp}gis-pri`} className={selectCls} value={filters.priority ?? ''} onChange={(e) => set('priority', e.target.value)} data-testid="select-priority">
              <option value="">Any</option>
              {(opts.data?.priorities ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Complaint status" id={`${idp}gis-st`}>
            <select id={`${idp}gis-st`} className={selectCls} value={filters.status ?? ''} onChange={(e) => set('status', e.target.value)} data-testid="select-status">
              <option value="">Any</option>
              {(opts.data?.statuses ?? []).map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <p className="mr-auto text-xs text-lt-support">Category, priority and complaint status must all match the same complaint.</p>
          <button type="button" onClick={() => { window.clearTimeout(timer.current); setSearchText(''); reset(); }} disabled={!activeCount && !searchText} data-testid="button-reset-filters"
            className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm font-semibold text-lt-black hover:bg-lt-black/6 disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-lt-focus">
            <RotateCcw className="h-4 w-4" /> Reset{activeCount ? ` (${activeCount})` : ''}
          </button>
        </div>
      </FilterDisclosure>
      {embedded && <div className="mt-3">{overview}</div>}
      {opts.isError && <p className="mt-2 text-xs text-danger-text" data-testid="status-options-error">Filter options could not be loaded. <button className="font-semibold underline" onClick={() => opts.refetch()}>Retry</button></p>}
        {!embedded && <div className="mt-3 flex flex-wrap items-center justify-end gap-2">{mapActions()}</div>}

      {gis.isError && !gis.data && <div className="mt-4"><QueryError error={gis.error} onRetry={() => gis.refetch()} what="map data" /></div>}
      {gis.isError && gis.data && <p className="mt-3 text-sm text-danger-text" data-testid="status-refresh-error">Showing previous results; the latest refresh failed. <button className="font-semibold underline" onClick={() => gis.refetch()}>Retry</button></p>}

      <div className="mt-4 grid gap-4">
        <div ref={wrapRef} className={`overflow-hidden bg-lt-light-silver ${cssFull ? 'fixed inset-0 z-[1000]' : 'relative rounded-xl border border-card-border'}`} data-testid="map-gis">
          {isFull && <button type="button" onClick={toggleFull} data-testid="button-exit-fullscreen" className="absolute right-3 top-3 z-[600] inline-flex items-center gap-1.5 rounded-lg bg-lt-black px-3 py-2 text-xs font-semibold text-lt-inverse focus-visible:outline-2 focus-visible:outline-lt-orange"><Minimize2 className="h-3.5 w-3.5" /> Exit full screen</button>}
          <MapContainer center={MUMBAI_CENTER} zoom={12} scrollWheelZoom={!embedded || isFull} className={`${isFull ? 'h-full min-h-[100dvh]' : embedded ? 'h-[480px]' : 'h-[62dvh] min-h-[380px]'} w-full`} style={{ zIndex: 0 }}>
            <ResizeWatcher target={wrapRef} />
            <TileLayer url={TILE} attribution={ATTR} eventHandlers={{ tileerror: () => setTileErrors((n) => n + 1), tileload: () => setTileErrors((n) => (n ? 0 : n)) }} />
            <FitController points={points} fitKey={fitKey} nonce={nonce} />
            {(items ?? []).map((p) => (
              <Marker key={p.poleCode} position={[p.latitude, p.longitude]} icon={markerIcon(p.marker)} title={`${p.poleCode}: ${MARKER_META[p.marker].label}`}
                alt={`${p.poleCode}, ${MARKER_META[p.marker].label}`}>
                <Popup><PolePopup p={p} /></Popup>
              </Marker>
            ))}
          </MapContainer>
          {gis.isLoading && (
            <div className="absolute inset-0 z-[500] grid place-items-center bg-lt-off-white/70" role="status" data-testid="status-map-loading">
              <div className="w-56 space-y-2"><div className="h-3 animate-pulse rounded bg-lt-silver" /><div className="h-3 w-2/3 animate-pulse rounded bg-lt-silver" /><p className="text-xs text-lt-support">Loading poles...</p></div>
            </div>
          )}
          {gis.isFetching && !gis.isLoading && <span className="absolute left-14 top-3 z-[500] rounded-full bg-lt-black px-2.5 py-1 text-[11px] font-semibold text-lt-inverse" role="status">Updating...</span>}
          {gis.data && !gis.data.items.length && (
            <div className="pointer-events-none absolute inset-x-0 top-1/3 z-[500] mx-auto w-fit max-w-sm rounded-2xl border border-card-border bg-card px-5 py-4 text-center shadow-lg" data-testid="status-map-empty">
              <MapPinOff className="mx-auto h-6 w-6 text-lt-support" />
              <p className="mt-2 text-sm font-semibold text-lt-black">No poles to show</p>
              <p className="mt-1 text-xs text-lt-support">{gis.data.matchingCount ? 'Matching poles exist but none have valid coordinates.' : 'No registered pole matches these filters.'}</p>
            </div>
          )}
          {tileErrors > 0 && (
            <div className="absolute inset-x-3 bottom-8 z-[500] flex items-center gap-2 rounded-lg border border-warning/50 bg-card px-3 py-2 text-xs text-warning-text shadow" role="alert" data-testid="status-tile-error">
              <AlertTriangle className="h-4 w-4 shrink-0" /> Map background tiles failed to load. Markers and popups still work; check your connection.
            </div>
          )}
        </div>

        <aside aria-labelledby={`${idp}legend-title`} className="rounded-2xl border border-card-border bg-card p-4" data-testid="legend-map">
          <h3 id={`${idp}legend-title`} className="text-sm font-bold text-lt-black">Legend</h3>
          <p className="mt-1 text-[11px] text-lt-support">Highest matching rule wins, top to bottom.</p>
          <ul className={`mt-3 grid gap-3 ${embedded ? '' : 'sm:grid-cols-2 xl:grid-cols-3'}`}>
            {MARKER_ORDER.map((m) => (
              <li key={m} className="flex gap-2.5" data-testid={`legend-${m}`}>
                <span className="shrink-0" dangerouslySetInnerHTML={{ __html: markerSvg(m, 18) }} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline justify-between gap-2 text-sm font-semibold text-lt-body">{MARKER_META[m].label}<span className="font-mono text-xs text-lt-support">{items ? counts[m] : '-'}</span></span>
                  <span className="block text-[11px] leading-snug text-lt-support">{MARKER_META[m].detail}</span>
                </span>
              </li>
            ))}
          </ul>
        </aside>
      </div>
    </div>
  );
}
