import { useEffect, useRef, useState } from 'react';
import { Link } from 'wouter';
import { AlertTriangle, Download, Eye, Loader2, MapPin, Printer, ScanLine, Search, Lightbulb } from 'lucide-react';
import { useListPublicPoles, getListPublicPolesQueryKey, useGetPublicPoleQr, getGetPublicPoleQrQueryKey, downloadPublicPoleQr, type PublicPole } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from '@/components/ui/alert-dialog';
import { useToast } from '@/hooks/use-toast';
import { apiMessage, printSticker } from '@/lib/poles';
import { DemoTag, ErrorPanel, StatusBadge } from '@/components/poles/bits';
import { PageHeading, PoleVisual, PublicLayout, usePageMeta } from '@/components/public/layout';

function useInView<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (seen || !ref.current) return;
    if (typeof IntersectionObserver === 'undefined') { setSeen(true); return; }
    const o = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { setSeen(true); o.disconnect(); } }, { rootMargin: '200px' });
    o.observe(ref.current);
    return () => o.disconnect();
  }, [seen]);
  return [ref, seen] as const;
}

export async function saveQrPng(code: string) {
  const blob = await downloadPublicPoleQr(code);
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href; a.download = `${code}-qr.png`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export function QrBlock({ code, enabled = true, size = 'md' }: { code: string; enabled?: boolean; size?: 'md' | 'lg' }) {
  const { toast } = useToast();
  const q = useGetPublicPoleQr(code, { query: { queryKey: getGetPublicPoleQrQueryKey(code), enabled: enabled && !!code, staleTime: 5 * 60_000 } });
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const dim = size === 'lg' ? 'h-[220px] w-[220px]' : 'h-[196px] w-[196px]';

  const download = async () => {
    setBusy(true);
    try { await saveQrPng(code); toast({ title: 'QR downloaded', description: `${code}-qr.png saved.` }); }
    catch (e) { toast({ title: 'Download failed', description: apiMessage(e), variant: 'destructive' }); }
    finally { setBusy(false); }
  };
  const print = () => {
    if (!q.data) return;
    if (!printSticker(code, q.data.imageDataUrl)) toast({ title: 'Pop-up blocked', description: 'Allow pop-ups for this site to print the sticker.', variant: 'destructive' });
  };

  return (
    <div className="flex flex-col items-center">
      <div className={`${dim} grid place-items-center rounded-xl bg-card p-2 ring-1 ring-lt-light-silver`}>
        {!enabled || q.isLoading ? <Skeleton className="h-full w-full rounded-lg" />
          : q.isError ? (
            <div className="px-3 text-center text-xs text-lt-support"><AlertTriangle className="mx-auto mb-1.5 h-4 w-4 text-danger-text" />QR unavailable<button type="button" onClick={() => q.refetch()} className="mt-2 block w-full font-semibold text-lt-black underline" data-testid={`button-retry-qr-${code}`}>Retry</button></div>
          ) : q.data ? <img src={q.data.imageDataUrl} alt={`QR code for pole ${code}`} className="h-full w-full [image-rendering:pixelated]" data-testid={`img-qr-${code}`} /> : null}
      </div>
      {q.data?.isPreview && (
        <p className="mt-2 max-w-[220px] text-center text-[11px] leading-snug text-warning-text" data-testid={`status-qr-preview-${code}`}>Preview link: this QR points to the current preview address and will change once the app is published.</p>
      )}
      {q.data && <p className="mt-1 max-w-[220px] truncate font-mono text-[10px] text-lt-support" title={q.data.url}>{q.data.url}</p>}
      <div className="mt-3 grid w-full grid-cols-2 gap-2">
        <button type="button" onClick={download} disabled={busy} data-testid={`button-download-qr-${code}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border text-sm font-semibold text-lt-black transition hover:bg-lt-black/5 disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Download QR
        </button>
        <button type="button" onClick={() => setConfirm(true)} disabled={!q.data} data-testid={`button-print-qr-${code}`} className="inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border text-sm font-semibold text-lt-black transition hover:bg-lt-black/5 disabled:opacity-50">
          <Printer className="h-4 w-4" />Print QR
        </button>
      </div>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Print sticker for {code}?</AlertDialogTitle>
            <AlertDialogDescription>
              A print window opens with an 80 x 110 mm sticker for this pole.
              {q.data?.isPreview && ' This QR currently encodes a preview address, so printed stickers will need replacing after the app is published.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel data-testid="button-print-cancel">Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={print} className="bg-primary text-lt-action-text hover:bg-lt-orange-hover" data-testid="button-print-confirm">Open print view</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function PoleCard({ p, i }: { p: PublicPole; i: number }) {
  const [ref, seen] = useInView<HTMLElement>();
  return (
    <article ref={ref} data-testid={`card-pole-${p.poleCode}`} style={{ animationDelay: `${Math.min(i, 8) * 50}ms` }}
      className="lt-rise group flex flex-col overflow-hidden rounded-2xl border border-border bg-card shadow-[0_14px_34px_-26px_rgb(var(--lt-black-rgb)/0.6)] transition duration-300 hover:-translate-y-1 hover:shadow-[0_22px_44px_-24px_rgb(var(--lt-black-rgb)/0.55)]">
      <div className="relative">
        <PoleVisual seed={p.poleCode} status={p.operationalStatus} />
        {p.isDemo && <div className="absolute right-3 top-3"><DemoTag /></div>}
      </div>
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <h2 className="font-mono text-lg font-bold text-lt-black" data-testid={`text-pole-code-${p.poleCode}`}>{p.poleCode}</h2>
          <StatusBadge status={p.operationalStatus} />
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-sm">
          <div><dt className="text-[10.5px] font-bold uppercase tracking-wider text-lt-support">Ward</dt><dd className="font-semibold">{p.ward}</dd></div>
          <div><dt className="text-[10.5px] font-bold uppercase tracking-wider text-lt-support">Zone</dt><dd className="font-semibold">{p.zone}</dd></div>
          <div className="col-span-2"><dt className="text-[10.5px] font-bold uppercase tracking-wider text-lt-support">Street / Area</dt><dd className="font-semibold">{p.street}</dd></div>
          <div className="col-span-2 flex gap-1.5 text-[13px] text-lt-support"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0 text-lt-orange" /><span className="line-clamp-2">{p.address}</span></div>
        </dl>
        <div className="mt-5 border-t border-dashed border-border pt-5"><QrBlock code={p.poleCode} enabled={seen} /></div>
        <div className="mt-3 grid gap-2">
          <Link href={`/pole/${encodeURIComponent(p.poleCode)}`} data-testid={`link-view-${p.poleCode}`} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-primary text-sm font-bold text-lt-black transition hover:bg-lt-orange-hover"><Eye className="h-4 w-4" />View Details</Link>
          <Link href={`/pole/${encodeURIComponent(p.poleCode)}`} data-testid={`link-scan-${p.poleCode}`} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg bg-lt-orange/15 text-sm font-bold text-warning-text transition hover:bg-lt-orange/25"><ScanLine className="h-4 w-4" />Scan / Open Complaint Page</Link>
        </div>
      </div>
    </article>
  );
}

export default function PublicPolesPage() {
  usePageMeta('Explore Registered Light Poles · LightTrack', 'Every light pole has a unique identity. Scan its QR code to report an issue directly from its location.');
  const q = useListPublicPoles({ query: { queryKey: getListPublicPolesQueryKey(), staleTime: 30_000, refetchOnMount: true, refetchOnWindowFocus: true } });
  const [term, setTerm] = useState('');
  const all = q.data ?? [];
  const t = term.trim().toLowerCase();
  const list = t ? all.filter((p) => [p.poleCode, p.ward, p.zone, p.street, p.address].some((v) => v.toLowerCase().includes(t))) : all;

  return (
    <PublicLayout>
      <PageHeading eyebrow="Light pole QR gallery" title="Explore Registered Light Poles" sub="Every light pole has a unique identity. Scan its QR code to report an issue directly from its location.">
        {all.length > 0 && (
          <div className="lt-rise mt-7 flex max-w-xl items-center gap-2 rounded-xl bg-card px-4 ring-1 ring-lt-inverse/20" style={{ animationDelay: '180ms' }}>
            <Search className="h-4 w-4 text-lt-support" />
            <input value={term} onChange={(e) => setTerm(e.target.value)} placeholder="Search by Pole ID, ward, zone or street" className="h-12 flex-1 bg-transparent text-sm text-lt-body outline-none placeholder:text-lt-support" data-testid="input-search-poles" aria-label="Search poles" />
          </div>
        )}
      </PageHeading>
      <section className="mx-auto max-w-7xl px-5 py-10 lg:px-8">
        {q.isLoading ? (
          <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-[640px] rounded-2xl" />)}</div>
        ) : q.isError ? (
          <ErrorPanel title="Couldn't load light poles" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />
        ) : all.length === 0 ? (
          <div className="mx-auto max-w-lg rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center" data-testid="status-poles-empty">
            <div className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-lt-black/8 text-lt-black"><Lightbulb className="h-6 w-6" /></div>
            <h2 className="mt-4 text-lg font-bold text-lt-black">No active light poles yet</h2>
            <p className="mt-2 text-sm text-lt-support">Poles appear here once an administrator registers them in the Light Pole Master and marks them active.</p>
            <Link href="/login" className="mt-6 inline-flex h-11 items-center rounded-lg bg-primary px-5 text-sm font-bold text-lt-action-text hover:bg-lt-orange-hover" data-testid="link-empty-admin">Administrator? Add light poles</Link>
          </div>
        ) : (
          <>
            <p className="mb-5 text-sm text-lt-support" data-testid="text-pole-count">Showing {list.length} of {all.length} active registered {all.length === 1 ? 'pole' : 'poles'}{all.some((p) => p.isDemo) && ' · Poles tagged Demo are fictional'}</p>
            {list.length === 0 ? <p className="py-16 text-center text-lt-support">No poles match "{term}".</p> : (
              <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{list.map((p, i) => <PoleCard key={p.poleCode} p={p} i={i} />)}</div>
            )}
          </>
        )}
      </section>
    </PublicLayout>
  );
}
