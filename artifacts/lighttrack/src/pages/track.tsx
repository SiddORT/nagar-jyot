import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link } from 'wouter';
import { AlertTriangle, CheckCircle2, CircleDot, Clock, Info, Loader2, Phone, RotateCcw, Search, ShieldCheck, WifiOff } from 'lucide-react';
import { lookupComplaint, type ComplaintTracking } from '@workspace/api-client-react';
import { PageHeading, PublicLayout, usePageMeta } from '@/components/public/layout';

const REF_RE = /^CMP-[0-9]{4}-[0-9]{5,}$/;
const MOBILE_RE = /^(?:[0-9]{10}|\+[1-9][0-9]{6,14})$/;
const NOT_FOUND = 'No matching complaint found. Check the reference and registered mobile number.';

type Errors = { reference?: string; mobile?: string };
type Outcome =
  | { kind: 'idle' }
  | { kind: 'pending' }
  | { kind: 'found'; data: ComplaintTracking }
  | { kind: 'notFound' }
  | { kind: 'rateLimited'; seconds: number | null }
  | { kind: 'retryable'; message: string }
  | { kind: 'failed'; message: string };

const normMobile = (v: string) => v.trim().replace(/[\s().-]/g, '');

function validate(ref: string, mob: string): Errors {
  const e: Errors = {};
  const r = ref.trim();
  if (!r) e.reference = 'Enter your complaint reference.';
  else if (ref.length > 40 || !REF_RE.test(r)) e.reference = 'Use the format CMP-YYYY-NNNNN, for example CMP-2025-00042 (uppercase letters).';
  const m = normMobile(mob);
  if (!mob.trim()) e.mobile = 'Enter the mobile number used when registering.';
  else if (mob.length > 40 || !MOBILE_RE.test(m)) e.mobile = 'Enter a 10-digit mobile number, or an international number starting with + and country code.';
  return e;
}

function parseRetryAfter(h: string | null): number | null {
  if (!h) return null;
  const n = Number(h);
  if (Number.isFinite(n) && n >= 0) return Math.ceil(n);
  const d = Date.parse(h);
  return Number.isNaN(d) ? null : Math.max(0, Math.ceil((d - Date.now()) / 1000));
}

function classify(err: unknown): Outcome {
  const e = err as { status?: unknown; headers?: unknown } | null;
  const status = e && typeof e.status === 'number' ? e.status : null;
  if (status === 404) return { kind: 'notFound' };
  if (status === 429) {
    const h = e?.headers instanceof Headers ? e.headers.get('Retry-After') : null;
    return { kind: 'rateLimited', seconds: parseRetryAfter(h) };
  }
  if (status === 503 || status === 502 || status === 504) return { kind: 'retryable', message: 'The tracking service is temporarily unavailable. Your details were not changed. Please try again shortly.' };
  if (status === 400 || status === 422) return { kind: 'failed', message: 'The details could not be accepted. Check the reference format and mobile number, then try again.' };
  if (status === null) return { kind: 'retryable', message: 'We could not reach Nagarjyot. Check your connection and try again.' };
  return { kind: 'failed', message: 'Something went wrong while checking status. Please try again later.' };
}

const STATUS_STEPS = ['Open', 'In Progress', 'Resolved'] as const;
const STATUS_COPY: Record<string, string> = {
  Open: 'The complaint is open for the municipal team to review.',
  'In Progress': 'The municipal team has marked this complaint as in progress.',
  Resolved: 'The municipal team has marked this complaint as resolved.',
};

function fmtDate(s: string) {
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? s : d.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

const inputCls = (bad: boolean) =>
  `mt-1.5 block h-12 w-full rounded-xl border bg-card px-4 text-base text-lt-body transition-colors placeholder:text-lt-support/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus ${bad ? 'border-danger-text' : 'border-border'}`;

export default function TrackPage() {
  usePageMeta('Track Complaint · Nagarjyot', 'Check the current status of a streetlight complaint using your reference and registered mobile number.');
  const [reference, setReference] = useState('');
  const [mobile, setMobile] = useState('');
  const [errors, setErrors] = useState<Errors>({});
  const [outcome, setOutcome] = useState<Outcome>({ kind: 'idle' });
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const resultRef = useRef<HTMLDivElement>(null);
  const refInput = useRef<HTMLInputElement>(null);
  const mobInput = useRef<HTMLInputElement>(null);

  const invalidate = () => {
    gen.current += 1;
    ctrl.current?.abort();
    ctrl.current = null;
  };

  useEffect(() => () => invalidate(), []);

  useEffect(() => {
    if (outcome.kind !== 'idle' && outcome.kind !== 'pending') resultRef.current?.focus();
  }, [outcome]);

  const clearOutcome = () => { invalidate(); setOutcome({ kind: 'idle' }); };

  const onRef = (v: string) => { clearOutcome(); setReference(v); if (errors.reference) setErrors((e) => ({ ...e, reference: undefined })); };
  const onMob = (v: string) => { clearOutcome(); setMobile(v); if (errors.mobile) setErrors((e) => ({ ...e, mobile: undefined })); };

  const reset = () => {
    clearOutcome();
    setReference('');
    setMobile('');
    setErrors({});
    refInput.current?.focus();
  };

  const submit = async (ev?: FormEvent) => {
    ev?.preventDefault();
    clearOutcome();
    const e = validate(reference, mobile);
    setErrors(e);
    if (e.reference || e.mobile) {
      (e.reference ? refInput : mobInput).current?.focus();
      return;
    }
    const my = gen.current;
    const ac = new AbortController();
    ctrl.current = ac;
    setOutcome({ kind: 'pending' });
    try {
      const data = await lookupComplaint({ reference: reference.trim(), mobile: normMobile(mobile) }, { signal: ac.signal, cache: 'no-store' });
      if (my !== gen.current) return;
      setOutcome({ kind: 'found', data });
    } catch (err) {
      if (my !== gen.current || ac.signal.aborted) return;
      setOutcome(classify(err));
    } finally {
      if (ctrl.current === ac) ctrl.current = null;
    }
  };

  const pending = outcome.kind === 'pending';
  const hasAnything = reference !== '' || mobile !== '' || outcome.kind !== 'idle';

  return (
    <PublicLayout>
      <PageHeading eyebrow="Complaint status" title="Track Your Complaint" sub="Enter the reference you received after registering, together with the same mobile number you gave. We show only the current status." />
      <div className="mx-auto grid max-w-5xl gap-6 px-5 py-10 lg:grid-cols-[1.3fr_1fr] lg:px-8">
        <div className="space-y-6">
          <section className="lt-rise rounded-2xl border border-border bg-card p-6 sm:p-8" aria-labelledby="track-form-title">
            <h2 id="track-form-title" className="text-xl font-bold text-lt-black">Check complaint status</h2>
            <p className="mt-1 text-sm text-lt-support">Both fields are required and must match your registration exactly.</p>
            <form className="mt-6 space-y-5" onSubmit={submit} noValidate aria-busy={pending} data-testid="form-track">
              <div>
                <label htmlFor="track-reference" className="text-sm font-semibold text-lt-black">Complaint reference</label>
                <input
                  ref={refInput} id="track-reference" name="reference" value={reference} maxLength={40}
                  onChange={(e) => onRef(e.target.value)} placeholder="CMP-2025-00042"
                  autoComplete="off" autoCapitalize="characters" spellCheck={false} disabled={pending}
                  aria-invalid={!!errors.reference} aria-describedby={errors.reference ? 'track-reference-hint track-reference-error' : 'track-reference-hint'}
                  className={`${inputCls(!!errors.reference)} font-mono tracking-wide`} data-testid="input-reference"
                />
                <p id="track-reference-hint" className="mt-1.5 text-xs text-lt-support">Format: CMP-year-number, as shown on your confirmation.</p>
                {errors.reference && <p id="track-reference-error" className="mt-1 flex items-start gap-1.5 text-sm font-medium text-danger-text" data-testid="error-reference"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{errors.reference}</p>}
              </div>
              <div>
                <label htmlFor="track-mobile" className="text-sm font-semibold text-lt-black">Registered mobile number</label>
                <input
                  ref={mobInput} id="track-mobile" name="mobile" type="tel" inputMode="tel" value={mobile} maxLength={40}
                  onChange={(e) => onMob(e.target.value)} placeholder="10-digit number or +country code"
                  autoComplete="off" disabled={pending}
                  aria-invalid={!!errors.mobile} aria-describedby={errors.mobile ? 'track-mobile-hint track-mobile-error' : 'track-mobile-hint'}
                  className={inputCls(!!errors.mobile)} data-testid="input-mobile"
                />
                <p id="track-mobile-hint" className="mt-1.5 text-xs text-lt-support">Spaces, dashes, dots and brackets are ignored.</p>
                {errors.mobile && <p id="track-mobile-error" className="mt-1 flex items-start gap-1.5 text-sm font-medium text-danger-text" data-testid="error-mobile"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />{errors.mobile}</p>}
              </div>
              <div className="flex flex-col gap-3 sm:flex-row">
                <button type="submit" disabled={pending} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-bold text-lt-black transition hover:bg-lt-orange-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus focus-visible:ring-offset-2 disabled:cursor-wait disabled:opacity-70" data-testid="button-track-submit">
                  {pending ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Search className="h-4 w-4" aria-hidden />}
                  {pending ? 'Checking status…' : 'Check status'}
                </button>
                <button type="button" onClick={reset} disabled={!hasAnything} className="inline-flex h-12 items-center justify-center gap-2 rounded-xl border border-border px-5 text-sm font-semibold text-lt-black transition hover:bg-lt-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus disabled:opacity-50" data-testid="button-track-clear">
                  <RotateCcw className="h-4 w-4" aria-hidden />Clear details
                </button>
              </div>
            </form>
          </section>

          <div aria-live="polite" className="sr-only" data-testid="status-track-live">
            {pending ? 'Checking complaint status.' : ''}
          </div>

          {pending && (
            <div className="rounded-2xl border border-border bg-card p-6" aria-hidden data-testid="status-track-pending">
              <div className="h-4 w-32 animate-pulse rounded bg-lt-light-silver" />
              <div className="mt-4 h-7 w-56 animate-pulse rounded bg-lt-light-silver" />
              <div className="mt-6 grid grid-cols-3 gap-2">{[0, 1, 2].map((i) => <div key={i} className="h-2 animate-pulse rounded-full bg-lt-light-silver" />)}</div>
            </div>
          )}

          {outcome.kind === 'found' && (
            <section ref={resultRef} tabIndex={-1} role="region" aria-labelledby="track-result-title" className="lt-rise rounded-2xl border-2 border-success bg-card p-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus sm:p-8" data-testid="result-track">
              <p className="flex items-center gap-2 text-sm font-semibold text-success-text"><CheckCircle2 className="h-4 w-4" aria-hidden />Complaint found</p>
              <h2 id="track-result-title" className="mt-2 text-2xl font-extrabold text-lt-black">Current status: <span data-testid="text-result-status">{outcome.data.status}</span></h2>
              <p className="mt-1 text-sm text-lt-support">{STATUS_COPY[outcome.data.status]}</p>
              <ol className="mt-6 grid grid-cols-3 gap-2" aria-label="Progress">
                {STATUS_STEPS.map((s, i) => {
                  const idx = STATUS_STEPS.indexOf(outcome.data.status as (typeof STATUS_STEPS)[number]);
                  const done = i <= idx;
                  return (
                    <li key={s} aria-current={i === idx ? 'step' : undefined}>
                      <div className={`h-1.5 rounded-full ${done ? 'bg-success' : 'bg-lt-light-silver'}`} />
                      <p className={`mt-2 flex items-center gap-1 text-xs ${i === idx ? 'font-bold text-lt-black' : done ? 'text-lt-body' : 'text-lt-support'}`}>
                        {i === idx ? <CircleDot className="h-3 w-3" aria-hidden /> : null}{s}{done && i !== idx ? <span className="sr-only"> (completed)</span> : null}
                      </p>
                    </li>
                  );
                })}
              </ol>
              <dl className="mt-6 grid gap-4 border-t border-lt-light-silver pt-5 text-sm sm:grid-cols-3">
                <div><dt className="text-lt-support">Reference</dt><dd className="mt-0.5 font-mono font-medium text-lt-black" data-testid="text-result-reference">{outcome.data.reference}</dd></div>
                <div><dt className="text-lt-support">Pole</dt><dd className="mt-0.5 font-mono font-medium text-lt-black" data-testid="text-result-pole">{outcome.data.poleCode}</dd></div>
                <div><dt className="text-lt-support">Registered</dt><dd className="mt-0.5 font-medium text-lt-black" data-testid="text-result-created">{fmtDate(outcome.data.createdAt)}</dd></div>
              </dl>
              <button type="button" onClick={reset} className="mt-6 inline-flex h-11 items-center gap-2 rounded-xl border border-border px-4 text-sm font-semibold text-lt-black transition hover:bg-lt-black/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus" data-testid="button-result-clear">
                <RotateCcw className="h-4 w-4" aria-hidden />Clear result and details
              </button>
            </section>
          )}

          {(outcome.kind === 'notFound' || outcome.kind === 'rateLimited' || outcome.kind === 'retryable' || outcome.kind === 'failed') && (
            <div ref={resultRef} tabIndex={-1} role="alert" className={`lt-rise rounded-2xl border-2 bg-card p-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus ${outcome.kind === 'notFound' || outcome.kind === 'failed' ? 'border-danger' : 'border-warning'}`} data-testid={`error-track-${outcome.kind}`}>
              <p className="flex items-start gap-2 font-bold text-lt-black">
                {outcome.kind === 'rateLimited' ? <Clock className="mt-0.5 h-5 w-5 shrink-0 text-warning-text" aria-hidden /> : outcome.kind === 'retryable' ? <WifiOff className="mt-0.5 h-5 w-5 shrink-0 text-warning-text" aria-hidden /> : <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-danger-text" aria-hidden />}
                <span>
                  {outcome.kind === 'notFound' && NOT_FOUND}
                  {outcome.kind === 'rateLimited' && (outcome.seconds ? `Too many attempts. Please wait about ${outcome.seconds < 90 ? `${outcome.seconds} seconds` : `${Math.ceil(outcome.seconds / 60)} minutes`} before trying again.` : 'Too many attempts. Please wait a few minutes before trying again.')}
                  {(outcome.kind === 'retryable' || outcome.kind === 'failed') && outcome.message}
                </span>
              </p>
              {outcome.kind === 'retryable' && (
                <button type="button" onClick={() => void submit()} className="mt-4 inline-flex h-11 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-lt-black transition hover:bg-lt-orange-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-focus" data-testid="button-track-retry">
                  <RotateCcw className="h-4 w-4" aria-hidden />Try again
                </button>
              )}
            </div>
          )}
        </div>

        <aside className="h-fit rounded-2xl bg-lt-black/[0.04] p-6">
          <h2 className="flex items-center gap-2 font-bold text-lt-black"><Info className="h-4 w-4" aria-hidden />About tracking</h2>
          <ul className="mt-4 space-y-3 text-sm text-lt-support">
            <li className="flex gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-lt-black" aria-hidden />Only the status, pole and registration date are shown. Your name, mobile and remarks are never displayed.</li>
            <li className="flex gap-2"><Info className="mt-0.5 h-4 w-4 shrink-0 text-lt-black" aria-hidden />Your reference was shown once, right after you submitted the complaint.</li>
            <li className="flex gap-2"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-lt-black" aria-hidden />For dangerous faults such as exposed wiring, contact your ward office or emergency services directly.</li>
          </ul>
          <Link href="/complaint" className="mt-6 inline-flex h-11 items-center rounded-xl bg-primary px-5 text-sm font-bold text-lt-black transition hover:bg-lt-orange-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-orange" data-testid="link-track-report">Register a new complaint</Link>
        </aside>
      </div>
    </PublicLayout>
  );
}
