import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useParams, useSearch } from 'wouter';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import {
  AlertTriangle, ArrowLeft, Camera, CheckCircle2, ImagePlus, Loader2, Lock, LocateFixed, MapPin, RefreshCw, SearchX, ShieldCheck, X,
} from 'lucide-react';
import {
  ComplaintInputCategory, ComplaintInputPriority, getGetComplaintPoleOptionsQueryKey, getGetComplaintPoleQueryKey,
  submitComplaint, useGetComplaintPole, useGetComplaintPoleOptions,
  type ComplaintConfirmation, type ComplaintSubmission, type GetComplaintPoleOptionsParams, type PublicPole,
} from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { errorStatus } from '@/lib/auth';
import { apiMessage, coord, formatDateTime } from '@/lib/poles';
import { DemoTag, ErrorPanel } from '@/components/poles/bits';
import { PageHeading, PublicLayout, usePageMeta } from '@/components/public/layout';
import { ComplaintMap } from '@/components/complaint/complaint-map';
import { Notice } from '@/pages/public-pole';

const CODE_RE = /^[A-Za-z0-9-]{1,40}$/;
const CATEGORIES = Object.values(ComplaintInputCategory) as string[];
const PRIORITIES = Object.values(ComplaintInputPriority) as string[];
const PHOTO_TYPES = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
const PHOTO_MAX = 5 * 1024 * 1024;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

function photoMessage(m: string) {
  if (/animat/i.test(m)) return 'Animated images are not accepted. Please use a still JPEG, PNG or WebP photo.';
  if (/megapixel|pixel|dimension/i.test(m)) return 'That image is too large in resolution (over 20 megapixels). Please use a smaller photo or a screenshot of it.';
  return m || 'Please choose a different JPEG, PNG or WebP photo up to 5 MB.';
}

export const normalizeMobile = (v: string) => v.trim().replace(/[\s().\-]/g, '');
const validMobile = (v: string) => /^\+[1-9]\d{6,14}$/.test(v) || /^\d{10}$/.test(v);

const schema = z.object({
  category: z.string().refine((v) => CATEGORIES.includes(v), 'Choose what is wrong with the light.'),
  priority: z.string().refine((v) => PRIORITIES.includes(v), 'Choose a priority.'),
  remarks: z.string().trim().min(1, 'Please describe the issue.').max(2000, 'Keep the description under 2000 characters.'),
  citizenName: z.string().trim().min(1, 'Enter your name.').max(120, 'Name must be 120 characters or fewer.'),
  mobile: z.string().trim().min(1, 'Enter your mobile number.').refine((v) => validMobile(normalizeMobile(v)), 'Use a 10-digit number, or + country code followed by 7 to 15 digits.'),
  email: z.string().trim().max(254, 'Email must be 254 characters or fewer.').refine((v) => !v || EMAIL_RE.test(v), 'Enter a valid email address, or leave it blank.'),
});
type Values = z.infer<typeof schema>;

type Gps = { state: 'idle' | 'locating' | 'ok' | 'denied' | 'unavailable' | 'timeout' | 'unsupported'; lat?: number; lng?: number };
type Attempt = { key: string; payload: ComplaintSubmission };

const inputCls = (err?: boolean) =>
  `w-full rounded-xl border bg-white px-4 text-[15px] text-[#263238] outline-none transition placeholder:text-[#9AA7A3] focus:border-[#164E50] focus:ring-2 focus:ring-[#164E50]/15 disabled:cursor-not-allowed disabled:bg-[#F4F7F5] ${err ? 'border-[#C0504A]' : 'border-[#D5DFDA]'}`;

function FieldErr({ id, msg }: { id: string; msg?: string }) {
  if (!msg) return null;
  return <p id={id} role="alert" className="mt-1.5 flex items-center gap-1 text-sm text-[#B4433D]" data-testid={`error-${id}`}><AlertTriangle className="h-3.5 w-3.5 shrink-0" />{msg}</p>;
}

function Card({ step, title, children, hint }: { step: number; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="lt-rise rounded-2xl border border-[#E1E8E4] bg-white p-5 shadow-[0_14px_34px_-28px_rgba(22,78,80,0.5)] sm:p-7" aria-labelledby={`step-${step}`}>
      <div className="mb-5 flex items-start gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#164E50] text-xs font-bold text-white" aria-hidden>{step}</span>
        <div><h2 id={`step-${step}`} className="font-bold text-[#164E50]">{title}</h2>{hint && <p className="mt-0.5 text-sm text-[#64716D]">{hint}</p>}</div>
      </div>
      {children}
    </section>
  );
}

function ReadOnly({ label, value, mono, wide }: { label: string; value: string; mono?: boolean; wide?: boolean }) {
  const id = `ro-${label.toLowerCase().replace(/\s+/g, '-')}`;
  return (
    <div className={wide ? 'sm:col-span-2' : ''}>
      <label htmlFor={id} className="flex items-center gap-1 text-xs font-bold uppercase tracking-wider text-[#64716D]"><Lock className="h-3 w-3" />{label}</label>
      <input id={id} readOnly value={value} className={`mt-1 h-10 w-full cursor-default rounded-lg border border-[#E1E8E4] bg-[#F4F7F5] px-3 text-sm text-[#263238] outline-none focus:ring-2 focus:ring-[#164E50]/15 ${mono ? 'font-mono font-semibold text-[#164E50]' : ''}`} data-testid={`input-${id}`} />
    </div>
  );
}

/* ---------------- Cascading pole picker ---------------- */

function FilterSelect({ id, label, value, onChange, options, disabled, loading, error, onRetry, placeholder }: {
  id: string; label: string; value: string; onChange: (v: string) => void; options: string[]; disabled?: boolean; loading?: boolean; error?: unknown; onRetry?: () => void; placeholder: string;
}) {
  const [filter, setFilter] = useState('');
  useEffect(() => { setFilter(''); }, [options.join('\u0000')]);
  const shown = useMemo(() => {
    const f = filter.trim().toLowerCase();
    const list = f ? options.filter((o) => o.toLowerCase().includes(f)) : options;
    return value && !list.includes(value) ? [value, ...list] : list;
  }, [options, filter, value]);
  const off = disabled || loading;
  return (
    <div aria-busy={!!loading}>
      <label htmlFor={id} className="text-sm font-bold text-[#164E50]">{label}</label>
      <input type="search" disabled={off} aria-label={`Filter ${label.toLowerCase()} list`} value={filter} onChange={(e) => setFilter(e.target.value)} placeholder={`Type to filter ${label.toLowerCase()}s`} className={`${inputCls()} mt-1.5 h-10 text-sm`} data-testid={`input-filter-${id}`} />
        <select id={id} value={value} disabled={off} onChange={(e) => onChange(e.target.value)} className={`${inputCls()} mt-1.5 h-12`} data-testid={`select-${id}`}>
          <option value="">{loading ? `Loading ${label.toLowerCase()}s…` : disabled ? placeholder : options.length ? `Select ${label.toLowerCase()}` : `No ${label.toLowerCase()}s available`}</option>
          {shown.map((o) => <option key={o} value={o}>{o}</option>)}
        </select>
      {!!error && (
        <p role="alert" className="mt-1.5 flex items-center gap-2 text-sm text-[#B4433D]">Could not load {label.toLowerCase()}s.
          {onRetry && <button type="button" onClick={onRetry} className="font-semibold underline" data-testid={`button-retry-${id}`}>Retry</button>}</p>
      )}
      {filter && !shown.length && <p className="mt-1.5 text-sm text-[#64716D]">No match for "{filter}".</p>}
    </div>
  );
}

function PolePicker({ onPick, disabled }: { onPick: (p: PublicPole | null) => void; disabled: boolean }) {
  const [zone, setZone] = useState('');
  const [ward, setWard] = useState('');
  const [street, setStreet] = useState('');
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [code, setCode] = useState('');
  useEffect(() => { const t = setTimeout(() => setDebounced(search.trim()), 300); return () => clearTimeout(t); }, [search]);

  const zq = useGetComplaintPoleOptions(undefined, { query: { queryKey: getGetComplaintPoleOptionsQueryKey(), staleTime: 60_000 } });
  const wp: GetComplaintPoleOptionsParams = { zone };
  const wq = useGetComplaintPoleOptions(wp, { query: { queryKey: getGetComplaintPoleOptionsQueryKey(wp), enabled: !!zone, staleTime: 60_000 } });
  const sp: GetComplaintPoleOptionsParams = { zone, ward };
  const sq = useGetComplaintPoleOptions(sp, { query: { queryKey: getGetComplaintPoleOptionsQueryKey(sp), enabled: !!zone && !!ward, staleTime: 60_000 } });
  const pp: GetComplaintPoleOptionsParams = { zone, ward, street, ...(debounced ? { search: debounced } : {}) };
  const pq = useGetComplaintPoleOptions(pp, { query: { queryKey: getGetComplaintPoleOptionsQueryKey(pp), enabled: !!zone && !!ward && !!street, staleTime: 30_000 } });
  const poles = pq.data?.poles ?? [];

  const onPickRef = useRef(onPick); onPickRef.current = onPick;
  const reset = (lvl: number) => {
    if (lvl <= 0) setWard('');
    if (lvl <= 1) setStreet('');
    setSearch(''); setDebounced(''); setCode(''); onPickRef.current(null);
  };

  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2" data-testid="pole-picker">
      <legend className="sr-only">Find your pole by area</legend>
      <FilterSelect id="zone" label="Zone" value={zone} onChange={(v) => { setZone(v); reset(0); }} options={zq.data?.zones ?? []} loading={zq.isLoading} error={zq.isError ? zq.error : null} onRetry={() => zq.refetch()} placeholder="" />
      <FilterSelect id="ward" label="Ward" value={ward} onChange={(v) => { setWard(v); reset(1); }} options={wq.data?.wards ?? []} disabled={!zone} loading={!!zone && wq.isLoading} error={wq.isError ? wq.error : null} onRetry={() => wq.refetch()} placeholder="Select a zone first" />
      <div className="sm:col-span-2">
        <FilterSelect id="street" label="Street" value={street} onChange={(v) => { setStreet(v); reset(2); }} options={sq.data?.streets ?? []} disabled={!ward} loading={!!ward && sq.isLoading} error={sq.isError ? sq.error : null} onRetry={() => sq.refetch()} placeholder="Select a ward first" />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="pole" className="text-sm font-bold text-[#164E50]">Pole</label>
        <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} disabled={!street} maxLength={100} placeholder={street ? 'Search by pole code (optional)' : 'Select a street first'} aria-label="Search poles by code" className={`${inputCls()} mt-1.5 h-10 text-sm`} data-testid="input-pole-search" />
          <select id="pole" value={code} disabled={!street || pq.isLoading || !poles.length} aria-busy={pq.isLoading} onChange={(e) => { setCode(e.target.value); onPickRef.current(poles.find((p) => p.poleCode === e.target.value) ?? null); }} className={`${inputCls()} mt-2 h-12 font-mono`} data-testid="select-pole">
            <option value="">{!street ? 'Select a street first' : pq.isLoading ? 'Loading poles…' : poles.length ? `Select pole (${poles.length} found)` : 'No active poles match'}</option>
            {poles.map((p) => <option key={p.poleCode} value={p.poleCode}>{p.poleCode} · {p.address}</option>)}
          </select>
        {pq.isError && <p role="alert" className="mt-1.5 text-sm text-[#B4433D]">Could not load poles. <button type="button" onClick={() => pq.refetch()} className="font-semibold underline" data-testid="button-retry-pole">Retry</button></p>}
        {street && !pq.isLoading && !pq.isError && !poles.length && <p className="mt-1.5 text-sm text-[#64716D]" data-testid="text-no-poles">No active poles on this street{debounced ? ` match "${debounced}"` : ''}. Inactive or maintenance poles cannot take new complaints.</p>}
        <p className="mt-2 text-xs text-[#64716D]">Tip: the code is printed on the sticker on the pole. Scanning its QR opens this form with the pole already chosen.</p>
      </div>
    </fieldset>
  );
}

/* ---------------- Page ---------------- */

export default function ComplaintRegisterPage() {
  const params = useParams<{ poleId?: string }>();
  const legacy = new URLSearchParams(useSearch()).get('poleId') ?? '';
  const routeCode = (params.poleId ?? legacy).trim();
  const codeOk = CODE_RE.test(routeCode);
  usePageMeta('Register a Streetlight Complaint · LightTrack', 'Help us keep your neighbourhood safe and well illuminated. Report a fault against a registered streetlight pole.');

  const q = useGetComplaintPole(routeCode, { query: { queryKey: getGetComplaintPoleQueryKey(routeCode), enabled: !!routeCode && codeOk } });
  const [picked, setPicked] = useState<PublicPole | null>(null);
  const [confirmation, setConfirmation] = useState<ComplaintConfirmation | null>(null);
  const s = q.isError ? errorStatus(q.error) : null;

  let body: ReactNode;
  if (confirmation) body = <Confirmation c={confirmation} />;
  else if (routeCode && (!codeOk || (!q.data && (s === 404 || s === 400)))) body = <Notice icon={SearchX} testId="status-pole-missing" title="Light pole not found" text={`We could not find an active registered streetlight with code ${routeCode}. Check the sticker, or choose the pole from the list.`} />;
  else if (routeCode && !q.data && (s === 410 || s === 409 || s === 422)) body = <Notice icon={SearchX} testId="status-pole-unavailable" title="Complaints are not accepted for this pole" text={`Pole ${routeCode} is inactive, under maintenance or archived, so a new complaint cannot be registered online. For an urgent hazard, contact your ward office.`} />;
  else if (routeCode && q.isLoading) body = <div className="space-y-4" aria-busy="true" aria-label="Loading pole"><Skeleton className="h-56 rounded-2xl" /><Skeleton className="h-72 rounded-2xl" /></div>;
  else if (routeCode && q.isError && !q.data) body = <ErrorPanel title="Couldn't load this pole" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />;
  else body = <ComplaintForm fixedPole={routeCode ? q.data ?? null : null} picked={picked} onPick={setPicked} onDone={setConfirmation} />;

  return (
    <PublicLayout>
      <PageHeading eyebrow="Citizen complaint" title="Register a Streetlight Complaint" sub="Help us keep your neighbourhood safe and well illuminated." />
      <div className="mx-auto max-w-3xl px-5 py-10">
        {routeCode && codeOk && !confirmation && <Link href={`/pole/${encodeURIComponent(routeCode)}`} className="mb-5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#64716D] hover:text-[#164E50]" data-testid="link-back-pole"><ArrowLeft className="h-4 w-4" />Back to pole {routeCode}</Link>}
        {q.data && q.isError && !confirmation && <p role="status" className="mb-4 rounded-xl border border-[#F3A65A]/60 bg-white p-4 text-sm text-[#64716D]">{s === 409 || s === 410 ? 'This pole no longer accepts new complaints. Your entries and any pending submission have been kept.' : 'Pole information could not be refreshed. Your entries have been kept; eligibility will be checked again when you submit.'}</p>}
        {body}
      </div>
    </PublicLayout>
  );
}

function ComplaintForm({ fixedPole, picked, onPick, onDone }: { fixedPole: PublicPole | null; picked: PublicPole | null; onPick: (p: PublicPole | null) => void; onDone: (c: ComplaintConfirmation) => void }) {
  const pole = fixedPole ?? picked;
  const form = useForm<Values>({ resolver: zodResolver(schema), mode: 'onTouched', defaultValues: { category: '', priority: 'Medium', remarks: '', citizenName: '', mobile: '', email: '' } });
  const { register, handleSubmit, watch, setError, formState: { errors } } = form;
  const remarksLen = watch('remarks').length;
  const priority = watch('priority');

  const [poleErr, setPoleErr] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoErr, setPhotoErr] = useState('');
  const [preview, setPreview] = useState<string | null>(null);
  const [gps, setGps] = useState<Gps>({ state: 'idle' });
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [phase, setPhase] = useState<'idle' | 'sending' | 'uncertain'>('idle');
  const [submitErr, setSubmitErr] = useState('');
  const [confirmAbandon, setConfirmAbandon] = useState(false);
  const uploadRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const bannerRef = useRef<HTMLDivElement>(null);
  const inFlight = useRef(false);

  useEffect(() => {
    if (!photo) { setPreview(null); return; }
    const url = URL.createObjectURL(photo);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [photo]);

  useEffect(() => { if (pole) setPoleErr(''); }, [pole]);
  useEffect(() => { if (submitErr || phase === 'uncertain') bannerRef.current?.focus(); }, [submitErr, phase]);

  const locked = phase !== 'idle';
  useEffect(() => {
    if (!locked) return;
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ''; };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [locked]);

  const choosePhoto = (f?: File | null) => {
    if (!f) return;
    if (!PHOTO_TYPES.includes(f.type.toLowerCase())) { setPhotoErr('Use a JPEG, PNG or WebP image.'); return; }
    if (f.size > PHOTO_MAX) { setPhotoErr(`That image is ${(f.size / 1048576).toFixed(1)} MB. The limit is 5 MB.`); return; }
    setPhotoErr(''); setPhoto(f);
  };

  const locate = () => {
    if (!('geolocation' in navigator)) { setGps({ state: 'unsupported' }); return; }
    setGps({ state: 'locating' });
    navigator.geolocation.getCurrentPosition(
      (p) => setGps({ state: 'ok', lat: +p.coords.latitude.toFixed(6), lng: +p.coords.longitude.toFixed(6) }),
      (e) => setGps({ state: e.code === 1 ? 'denied' : e.code === 3 ? 'timeout' : 'unavailable' }),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  };

  const send = async (a: Attempt) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setPhase('sending'); setSubmitErr(''); setConfirmAbandon(false);
    try {
      const res = await submitComplaint(a.payload, { headers: { 'Idempotency-Key': a.key, 'X-LightTrack-Request': 'complaint' } });
      setAttempt(null);
      onDone(res);
    } catch (err) {
      const st = errorStatus(err);
      if (st === null || st >= 500 || st === 408 || st === 429) {
        setPhase('uncertain');
      } else {
        setAttempt(null); setPhase('idle');
        const data = (err as { data?: unknown }).data as { error?: unknown; fields?: Record<string, unknown> } | null | undefined;
        const fields = data && typeof data === 'object' && data.fields && typeof data.fields === 'object' ? data.fields : null;
        if (fields) {
          const formKeys = ['category', 'priority', 'remarks', 'citizenName', 'mobile', 'email'] as const;
          for (const [k, v] of Object.entries(fields)) {
            const msg = Array.isArray(v) && typeof v[0] === 'string' ? v[0] : 'This value was rejected.';
            if ((formKeys as readonly string[]).includes(k)) setError(k as (typeof formKeys)[number], { type: 'server', message: msg });
            else if (k === 'photo') setPhotoErr(photoMessage(msg));
            else if (k === 'poleCode') setPoleErr(msg);
            else if (k === 'citizenLatitude' || k === 'citizenLongitude') setGps({ state: 'unavailable' });
          }
        }
        const top = data && typeof data.error === 'string' ? data.error : '';
        if (fields && 'photo' in fields) setSubmitErr('The photo was not accepted. ' + photoMessage(top));
        else if (fields) setSubmitErr('Some details need attention; see the highlighted fields.');
        else if (st !== 409 && /animat|megapixel|pixel/i.test(top)) { setPhotoErr(photoMessage(top)); setSubmitErr('The photo was not accepted. ' + photoMessage(top)); }
        else setSubmitErr(st === 409
          ? apiMessage(err, 'This pole is no longer eligible. Please choose another Active pole.')
          : apiMessage(err, 'We could not accept this complaint. Please review the details and try again.'));
      }
    } finally { inFlight.current = false; }
  };

  const onValid = (v: Values) => {
    if (locked || inFlight.current) return;
    if (!pole) { setPoleErr('Choose the pole you are reporting.'); return; }
    const payload: ComplaintSubmission = {
      poleCode: pole.poleCode,
      category: v.category as ComplaintSubmission['category'],
      priority: v.priority as ComplaintSubmission['priority'],
      remarks: v.remarks.trim(),
      citizenName: v.citizenName.trim(),
      mobile: normalizeMobile(v.mobile),
      ...(v.email.trim() ? { email: v.email.trim() } : {}),
      ...(gps.state === 'ok' && gps.lat !== undefined && gps.lng !== undefined ? { citizenLatitude: gps.lat, citizenLongitude: gps.lng } : {}),
      ...(photo ? { photo } : {}),
    };
    const a: Attempt = { key: crypto.randomUUID(), payload: Object.freeze(payload) };
    setAttempt(a);
    void send(a);
  };
  const onInvalid = () => { if (!pole) setPoleErr('Choose the pole you are reporting.'); };

  return (
    <form onSubmit={handleSubmit(onValid, onInvalid)} noValidate className="space-y-5" data-testid="form-complaint">
      <Card step={1} title="Which pole?" hint={fixedPole ? 'Identified from the printed pole code. These official details cannot be edited.' : 'Narrow down by zone, ward and street, then choose the pole.'}>
        {!fixedPole && <PolePicker onPick={onPick} disabled={locked} />}
        <FieldErr id="pole" msg={poleErr} />
        {pole && (
          <div className={`${fixedPole ? '' : 'mt-6 border-t border-[#E1E8E4] pt-6'} space-y-4`} data-testid="pole-selected">
            <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-2xl font-bold text-[#164E50]" data-testid="text-pole-code">{pole.poleCode}</span>{pole.isDemo && <DemoTag />}</div>
            <div className="grid gap-3 sm:grid-cols-2">
              <ReadOnly label="Pole code" value={pole.poleCode} mono />
              <ReadOnly label="Zone" value={pole.zone} />
              <ReadOnly label="Ward" value={pole.ward} />
              <ReadOnly label="Street" value={pole.street} />
              <ReadOnly label="Address" value={pole.address} wide />
              <ReadOnly label="Latitude" value={coord(pole.latitude)} mono />
              <ReadOnly label="Longitude" value={coord(pole.longitude)} mono />
            </div>
            <ComplaintMap key={pole.poleCode} lat={pole.latitude} lng={pole.longitude} code={pole.poleCode} you={gps.state === 'ok' && gps.lat !== undefined && gps.lng !== undefined ? { lat: gps.lat, lng: gps.lng } : null} />
            <div className="rounded-xl bg-[#F4F7F5] p-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="text-sm font-bold text-[#164E50]">Share where you are (optional)</p>
                  <p className="text-xs text-[#64716D]">Shown as a separate blue dot. It never changes the official pole location and is not required.</p>
                </div>
                <div className="flex gap-2">
                  {gps.state === 'ok' && <button type="button" disabled={locked} onClick={() => setGps({ state: 'idle' })} className="h-10 rounded-lg border border-[#D5DFDA] bg-white px-3 text-sm font-semibold text-[#64716D] hover:text-[#164E50]" data-testid="button-clear-location">Remove</button>}
                  <button type="button" disabled={locked || gps.state === 'locating'} onClick={locate} className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#164E50]/30 bg-white px-3 text-sm font-semibold text-[#164E50] transition hover:border-[#164E50] disabled:opacity-60" data-testid="button-use-location">
                    {gps.state === 'locating' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
                    {gps.state === 'ok' ? 'Update location' : gps.state === 'locating' ? 'Locating' : 'Use my location'}
                  </button>
                </div>
              </div>
              <p aria-live="polite" className="mt-2 text-xs text-[#64716D]" data-testid="status-gps">
                {gps.state === 'ok' && <>Location attached: <span className="font-mono">{coord(gps.lat!)}, {coord(gps.lng!)}</span></>}
                {gps.state === 'denied' && 'Location permission was denied. That is fine; you can still submit.'}
                {gps.state === 'unavailable' && 'Your location could not be determined. You can still submit.'}
                {gps.state === 'timeout' && 'Finding your location took too long. You can try again or submit without it.'}
                {gps.state === 'unsupported' && 'This browser cannot share location. You can still submit.'}
              </p>
            </div>
          </div>
        )}
      </Card>

      <fieldset disabled={locked} className="space-y-5">
        <Card step={2} title="What is wrong?">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="category" className="text-sm font-bold text-[#164E50]">Issue category</label>
              <select id="category" {...register('category')} aria-invalid={!!errors.category} aria-describedby={errors.category ? 'category-err' : undefined} className={`${inputCls(!!errors.category)} mt-1.5 h-12`} data-testid="select-category">
                <option value="">Select a category</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </select>
              <FieldErr id="category-err" msg={errors.category?.message} />
            </div>
            <div className="sm:col-span-2" role="radiogroup" aria-labelledby="priority-label">
              <p id="priority-label" className="text-sm font-bold text-[#164E50]">Requested priority</p>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {PRIORITIES.map((p) => (
                  <label key={p} className={`flex h-11 cursor-pointer items-center justify-center rounded-xl border text-sm font-semibold transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-[#164E50]/30 ${priority === p ? (p === 'Emergency' ? 'border-[#B4433D] bg-[#B4433D]/8 text-[#B4433D]' : 'border-[#164E50] bg-[#164E50] text-white') : 'border-[#D5DFDA] text-[#64716D] hover:border-[#164E50]/50'}`}>
                    <input type="radio" value={p} {...register('priority')} className="sr-only" data-testid={`radio-priority-${p.toLowerCase()}`} />{p}
                  </label>
                ))}
              </div>
              <FieldErr id="priority-err" msg={errors.priority?.message} />
              <p className="mt-2 text-xs text-[#64716D]" data-testid="text-priority-note">This is your requested priority; ward administrators may review and adjust it. LightTrack is not an emergency response service. For immediate danger such as live wires, call your local emergency number.</p>
            </div>
            <div className="sm:col-span-2">
              <div className="flex items-baseline justify-between">
                <label htmlFor="remarks" className="text-sm font-bold text-[#164E50]">Description</label>
                <span className={`text-xs tabular-nums ${remarksLen > 2000 ? 'font-bold text-[#B4433D]' : 'text-[#64716D]'}`} aria-live="polite" data-testid="text-remarks-count">{remarksLen}/2000</span>
              </div>
              <textarea id="remarks" rows={5} maxLength={2000} {...register('remarks')} placeholder="Please describe the issue in detail..." aria-invalid={!!errors.remarks} aria-describedby={errors.remarks ? 'remarks-err' : undefined} className={`${inputCls(!!errors.remarks)} mt-1.5 resize-y py-3`} data-testid="input-remarks" />
              <FieldErr id="remarks-err" msg={errors.remarks?.message} />
            </div>
          </div>
        </Card>

        <Card step={3} title="Add a photo (optional)" hint="One JPEG, PNG or WebP image up to 5 MB.">
          <input ref={uploadRef} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { choosePhoto(e.target.files?.[0]); e.target.value = ''; }} data-testid="input-photo-upload" />
          <input ref={cameraRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" tabIndex={-1} aria-hidden onChange={(e) => { choosePhoto(e.target.files?.[0]); e.target.value = ''; }} data-testid="input-photo-camera" />
          {preview && photo ? (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <img src={preview} alt="Selected photo of the fault" className="h-40 w-full rounded-xl object-cover sm:w-56" data-testid="img-photo-preview" />
              <div className="space-y-2">
                <p className="text-sm font-semibold text-[#263238] break-all">{photo.name}</p>
                <p className="text-xs text-[#64716D]">{(photo.size / 1024).toFixed(0)} KB</p>
                <div className="flex gap-2">
                  <button type="button" onClick={() => uploadRef.current?.click()} className="h-10 rounded-lg border border-[#D5DFDA] px-3 text-sm font-semibold text-[#164E50] hover:border-[#164E50]" data-testid="button-replace-photo">Replace</button>
                  <button type="button" onClick={() => { setPhoto(null); setPhotoErr(''); }} className="inline-flex h-10 items-center gap-1 rounded-lg border border-[#D5DFDA] px-3 text-sm font-semibold text-[#B4433D] hover:border-[#B4433D]" data-testid="button-remove-photo"><X className="h-4 w-4" />Remove</button>
                </div>
              </div>
            </div>
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              <button type="button" onClick={() => uploadRef.current?.click()} className="flex h-24 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[#D5DFDA] text-sm font-semibold text-[#164E50] transition hover:border-[#164E50] hover:bg-[#F4F7F5]" data-testid="button-upload-photo"><ImagePlus className="h-5 w-5" />Upload a photo</button>
              <button type="button" onClick={() => cameraRef.current?.click()} className="flex h-24 flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-[#D5DFDA] text-sm font-semibold text-[#164E50] transition hover:border-[#164E50] hover:bg-[#F4F7F5]" data-testid="button-camera-photo"><Camera className="h-5 w-5" />Take a photo</button>
            </div>
          )}
          <FieldErr id="photo-err" msg={photoErr} />
        </Card>

        <Card step={4} title="Your contact details" hint="So the ward team can reach you about this fault.">
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <label htmlFor="citizenName" className="text-sm font-bold text-[#164E50]">Full name</label>
              <input id="citizenName" autoComplete="name" maxLength={160} {...register('citizenName')} aria-invalid={!!errors.citizenName} aria-describedby={errors.citizenName ? 'name-err' : undefined} className={`${inputCls(!!errors.citizenName)} mt-1.5 h-12`} data-testid="input-name" />
              <FieldErr id="name-err" msg={errors.citizenName?.message} />
            </div>
            <div>
              <label htmlFor="mobile" className="text-sm font-bold text-[#164E50]">Mobile number</label>
              <input id="mobile" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} placeholder="98765 43210 or +91 98765 43210" {...register('mobile')} aria-invalid={!!errors.mobile} aria-describedby={errors.mobile ? 'mobile-err' : undefined} className={`${inputCls(!!errors.mobile)} mt-1.5 h-12`} data-testid="input-mobile" />
              <FieldErr id="mobile-err" msg={errors.mobile?.message} />
            </div>
            <div>
              <label htmlFor="email" className="text-sm font-bold text-[#164E50]">Email <span className="font-normal text-[#64716D]">(optional)</span></label>
              <input id="email" type="email" autoComplete="email" maxLength={254} {...register('email')} aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-err' : undefined} className={`${inputCls(!!errors.email)} mt-1.5 h-12`} data-testid="input-email" />
              <FieldErr id="email-err" msg={errors.email?.message} />
            </div>
          </div>
          <p className="mt-5 flex gap-2 rounded-xl bg-[#164E50]/[0.05] p-3 text-xs leading-relaxed text-[#40514D]" data-testid="text-privacy">
            <ShieldCheck className="h-4 w-4 shrink-0 text-[#164E50]" />
            Your contact details are used only by municipal staff to follow up on this complaint. They are not shown publicly and are not saved on this device.
          </p>
        </Card>
      </fieldset>

      {submitErr && (
        <div ref={bannerRef} tabIndex={-1} role="alert" className="lt-rise flex gap-3 rounded-2xl border border-[#B4433D]/30 bg-[#B4433D]/[0.06] p-4 text-sm text-[#7E2E2A] outline-none" data-testid="status-submit-error">
          <AlertTriangle className="h-5 w-5 shrink-0" /><div><p className="font-bold">Complaint not submitted</p><p className="mt-0.5">{submitErr} Your entries have been kept.</p></div>
        </div>
      )}

      {phase === 'uncertain' && attempt && (
        <div ref={bannerRef} tabIndex={-1} role="alert" className="lt-rise rounded-2xl border border-[#F3A65A]/70 bg-[#F3A65A]/10 p-5 outline-none" data-testid="status-submit-uncertain">
          <div className="flex gap-3">
            <AlertTriangle className="h-5 w-5 shrink-0 text-[#9a5a12]" />
            <div>
              <p className="font-bold text-[#164E50]">We could not confirm your complaint</p>
              <p className="mt-1 text-sm text-[#40514D]">The connection failed or the server did not respond, so it may or may not have been received. Retrying sends exactly the same details safely and will not create a duplicate. The form is locked until this is resolved.</p>
            </div>
          </div>
          <div className="mt-4 flex flex-col gap-2 sm:flex-row">
            <button type="button" onClick={() => void send(attempt)} className="inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-[#164E50] px-5 text-sm font-bold text-white hover:bg-[#123F41]" data-testid="button-retry-submit"><RefreshCw className="h-4 w-4" />Retry same submission</button>
            {!confirmAbandon ? (
              <button type="button" onClick={() => setConfirmAbandon(true)} className="h-11 rounded-xl border border-[#D5DFDA] bg-white px-5 text-sm font-semibold text-[#64716D] hover:text-[#164E50]" data-testid="button-abandon">Edit and start over</button>
            ) : null}
          </div>
          {confirmAbandon && (
            <div className="mt-4 rounded-xl border border-[#B4433D]/30 bg-white p-4 text-sm" data-testid="panel-abandon-warning">
              <p className="font-semibold text-[#7E2E2A]">Starting over may create a duplicate complaint.</p>
              <p className="mt-1 text-[#40514D]">If the earlier attempt reached the server, a new submission will be registered separately.</p>
              <div className="mt-3 flex gap-2">
                <button type="button" onClick={() => { setAttempt(null); setPhase('idle'); setConfirmAbandon(false); }} className="h-10 rounded-lg bg-[#B4433D] px-4 font-semibold text-white" data-testid="button-confirm-abandon">Unlock form anyway</button>
                <button type="button" onClick={() => setConfirmAbandon(false)} className="h-10 rounded-lg border border-[#D5DFDA] px-4 font-semibold text-[#164E50]" data-testid="button-cancel-abandon">Keep waiting</button>
              </div>
            </div>
          )}
        </div>
      )}

      {phase !== 'uncertain' && (
        <button type="submit" disabled={phase === 'sending'} aria-busy={phase === 'sending'} className="group inline-flex h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#F3A65A] text-base font-bold text-[#123F41] shadow-[0_10px_24px_-14px_#c97a2c] transition hover:-translate-y-0.5 hover:bg-[#F0994A] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#164E50] focus-visible:ring-offset-2 disabled:translate-y-0 disabled:opacity-75" data-testid="button-submit-complaint">
          {phase === 'sending' ? <><Loader2 className="h-5 w-5 animate-spin" />Submitting complaint</> : <><MapPin className="h-5 w-5" />Submit Complaint</>}
        </button>
      )}
    </form>
  );
}

function Confirmation({ c }: { c: ComplaintConfirmation }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => { ref.current?.focus(); }, []);
  const rows: [string, string, boolean?][] = [
    ['Pole code', c.poleCode, true], ['Category', c.category], ['Requested priority', c.priority], ['Registered', formatDateTime(c.createdAt)], ['Status', c.status],
  ];
  return (
    <section className="lt-rise rounded-2xl border border-[#E1E8E4] bg-white p-6 text-center shadow-[0_18px_40px_-26px_rgba(22,78,80,0.5)] sm:p-10" data-testid="panel-confirmation">
      <div className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-[#164E50] text-[#F3A65A]"><CheckCircle2 className="h-8 w-8" /></div>
      <h2 ref={ref} tabIndex={-1} className="mt-5 text-2xl font-extrabold text-[#164E50] outline-none">Complaint Registered Successfully!</h2>
      <p className="mt-6 text-xs font-bold uppercase tracking-[0.22em] text-[#64716D]">Reference number</p>
      <p className="mt-1 select-all font-mono text-3xl font-bold text-[#164E50]" data-testid="text-reference">{c.reference}</p>
      <dl className="mx-auto mt-6 grid max-w-md gap-px overflow-hidden rounded-xl border border-[#E1E8E4] bg-[#E1E8E4] text-left text-sm">
        {rows.map(([k, v, mono]) => (
          <div key={k} className="flex justify-between gap-4 bg-white px-4 py-2.5"><dt className="text-[#64716D]">{k}</dt><dd className={`text-right font-semibold text-[#263238] ${mono ? 'font-mono' : ''}`} data-testid={`text-confirm-${k.toLowerCase().replace(/\s+/g, '-')}`}>{v}</dd></div>
        ))}
      </dl>
      <p className="mt-6 text-sm text-[#40514D]" data-testid="text-save-reference">Please save your complaint reference number for future tracking.</p>
      <div className="mt-6 flex flex-col justify-center gap-3 sm:flex-row">
        <Link href="/track" className="inline-flex h-12 items-center justify-center rounded-xl bg-[#164E50] px-6 font-bold text-white hover:bg-[#123F41]" data-testid="link-track-complaint">Track My Complaint</Link>
        <Link href="/" className="inline-flex h-12 items-center justify-center rounded-xl border border-[#D5DFDA] px-6 font-semibold text-[#164E50] hover:border-[#164E50]" data-testid="link-back-home">Back to Home</Link>
      </div>
    </section>
  );
}
