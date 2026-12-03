import { useEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as AlertPrimitive from '@radix-ui/react-alert-dialog';
import { AlertTriangle, Download, Loader2, MapPin, Printer, X } from 'lucide-react';
import { useGetPublicPoleQr, getGetPublicPoleQrQueryKey, downloadPublicPoleQr, type PublicPole } from '@workspace/api-client-react';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { apiMessage, printSticker } from '@/lib/poles';
import { DemoTag, StatusBadge } from '@/components/poles/bits';

export function useInView<T extends Element>() {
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

export function usePoleQr(code: string, enabled = true) {
  return useGetPublicPoleQr(code, { query: { queryKey: getGetPublicPoleQrQueryKey(code), enabled: enabled && !!code, staleTime: 5 * 60_000 } });
}

export async function saveQrPng(code: string) {
  const blob = await downloadPublicPoleQr(code);
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href; a.download = `${code}-qr.png`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

/** Card-sized QR: real server image on white with quiet zone; clicking opens the enlarged dialog. */
export function CardQr({ pole, enabled }: { pole: PublicPole; enabled: boolean }) {
  const code = pole.poleCode;
  const q = usePoleQr(code, enabled);
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  return (
    <div className="flex flex-col items-center">
      <div className="grid aspect-square w-full max-w-[200px] place-items-center rounded-xl bg-lt-inverse p-3 ring-1 ring-lt-light-silver">
        {!enabled || q.isLoading ? <Skeleton className="h-full w-full rounded-md" data-testid={`status-qr-loading-${code}`} />
          : q.isError ? (
            <div className="px-2 text-center text-xs text-lt-body" role="alert">
              <AlertTriangle className="mx-auto mb-1.5 h-4 w-4 text-danger-text" />QR unavailable
              <button type="button" onClick={() => q.refetch()} className="mt-2 block w-full font-semibold text-lt-black underline" data-testid={`button-retry-qr-${code}`}>{q.isFetching ? 'Retrying...' : 'Retry'}</button>
            </div>
          ) : q.data ? (
            <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-label={`Enlarge QR code for pole ${code}`} data-testid={`button-enlarge-qr-${code}`}
              className="group/qr relative h-full w-full rounded-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-black focus-visible:ring-offset-2">
              <img src={q.data.imageDataUrl} alt={`QR code for pole ${code}`} className="h-full w-full [image-rendering:pixelated]" data-testid={`img-qr-${code}`} />
            </button>
          ) : null}
      </div>
      {q.data && !q.isError && <p className="mt-1 text-[11px] text-lt-support">Select QR to enlarge</p>}
      {q.data?.isPreview && <p className="mt-2 text-center text-[11px] leading-snug text-warning-text" data-testid={`status-qr-preview-${code}`}>Preview link: this QR will change once the app is published.</p>}
      <QrDialog pole={pole} open={open} onOpenChange={setOpen} onCloseAutoFocus={(event) => { event.preventDefault(); triggerRef.current?.focus(); }} />
    </div>
  );
}

export function QrDialog({ pole, open, onOpenChange, onCloseAutoFocus }: { pole: PublicPole; open: boolean; onOpenChange: (o: boolean) => void; onCloseAutoFocus: (event: Event) => void }) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-[1100] bg-lt-black/70 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0" />
        <DialogPrimitive.Content onCloseAutoFocus={onCloseAutoFocus} data-testid={`dialog-qr-${pole.poleCode}`}
          className="fixed left-1/2 top-1/2 z-[1100] max-h-[92dvh] w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-2xl bg-card p-6 shadow-2xl duration-200 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95">
          <div className="flex items-start justify-between gap-3 pr-8">
            <div>
              <DialogPrimitive.Title className="break-all font-mono text-xl font-bold text-lt-black">{pole.poleCode}</DialogPrimitive.Title>
              <div className="mt-1.5 flex flex-wrap items-center gap-2"><StatusBadge status={pole.operationalStatus} />{pole.isDemo && <DemoTag />}</div>
            </div>
          </div>
          <DialogPrimitive.Description className="mt-3 flex gap-1.5 text-sm text-lt-body">
            <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-lt-orange" />
            <span><span className="font-semibold">{pole.street}</span>, {pole.address} · Ward {pole.ward}, {pole.zone}</span>
          </DialogPrimitive.Description>
          <div className="mt-5"><QrBlock code={pole.poleCode} size="lg" /></div>
          <DialogPrimitive.Close className="absolute right-4 top-4 grid h-9 w-9 place-items-center rounded-lg text-lt-body transition-colors hover:bg-lt-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-lt-black" data-testid="button-close-qr-dialog">
            <X className="h-4 w-4" /><span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** Enlarged QR with download/print tools. Shares the React Query cache with card QRs. */
export function QrBlock({ code, enabled = true, size = 'md' }: { code: string; enabled?: boolean; size?: 'md' | 'lg' }) {
  const { toast } = useToast();
  const q = usePoleQr(code, enabled);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const printRef = useRef<HTMLButtonElement>(null);
  const dim = size === 'lg' ? 'w-full max-w-[300px]' : 'w-full max-w-[200px]';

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
      <div className={`${dim} grid aspect-square place-items-center rounded-xl bg-lt-inverse p-4 ring-1 ring-lt-light-silver`}>
        {!enabled || q.isLoading ? <Skeleton className="h-full w-full rounded-lg" />
          : q.isError ? (
            <div className="px-3 text-center text-sm text-lt-body" role="alert"><AlertTriangle className="mx-auto mb-1.5 h-5 w-5 text-danger-text" />QR unavailable<button type="button" onClick={() => q.refetch()} className="mt-2 block w-full font-semibold text-lt-black underline" data-testid={`button-retry-qr-large-${code}`}>Retry</button></div>
          ) : q.data ? <img src={q.data.imageDataUrl} alt={`QR code for pole ${code}`} className="h-full w-full [image-rendering:pixelated]" data-testid={`img-qr-large-${code}`} /> : null}
      </div>
      {q.data?.isPreview && (
        <p className="mt-3 max-w-[300px] text-center text-xs leading-snug text-warning-text" data-testid={`status-qr-preview-large-${code}`}>Preview link: this QR points to the current preview address and will change once the app is published.</p>
      )}
      {q.data && <p className="mt-1.5 max-w-full truncate font-mono text-[11px] text-lt-support" title={q.data.url}>{q.data.url}</p>}
      <div className="mt-4 grid w-full grid-cols-2 gap-2">
        <button type="button" onClick={download} disabled={busy} data-testid={`button-download-qr-${code}`} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-border text-sm font-semibold text-lt-black transition-colors hover:bg-lt-black/5 disabled:opacity-60">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}Download QR
        </button>
        <button ref={printRef} type="button" onClick={() => setConfirm(true)} disabled={!q.data} data-testid={`button-print-qr-${code}`} className="inline-flex h-11 items-center justify-center gap-1.5 rounded-lg border border-border text-sm font-semibold text-lt-black transition-colors hover:bg-lt-black/5 disabled:opacity-50">
          <Printer className="h-4 w-4" />Print QR
        </button>
      </div>
      <AlertPrimitive.Root open={confirm} onOpenChange={setConfirm}>
        <AlertPrimitive.Portal>
          <AlertPrimitive.Overlay className="fixed inset-0 z-[1200] bg-lt-black/60" />
          <AlertPrimitive.Content onCloseAutoFocus={(event) => { event.preventDefault(); printRef.current?.focus(); }} className="fixed left-1/2 top-1/2 z-[1200] max-h-[92dvh] overflow-y-auto w-[calc(100%-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-2xl bg-card p-6 shadow-2xl">
            <AlertPrimitive.Title className="text-lg font-bold text-lt-black">Print sticker for {code}?</AlertPrimitive.Title>
            <AlertPrimitive.Description className="mt-2 text-sm text-lt-support">
              A print window opens with an 80 x 110 mm sticker for this pole.
              {q.data?.isPreview && ' This QR currently encodes a preview address, so printed stickers will need replacing after the app is published.'}
            </AlertPrimitive.Description>
            <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
              <AlertPrimitive.Cancel className="h-10 rounded-lg border border-border px-4 text-sm font-semibold text-lt-black hover:bg-lt-black/5" data-testid="button-print-cancel">Cancel</AlertPrimitive.Cancel>
              <AlertPrimitive.Action onClick={print} className="h-10 rounded-lg bg-primary px-4 text-sm font-bold text-lt-action-text hover:bg-lt-orange-hover" data-testid="button-print-confirm">Open print view</AlertPrimitive.Action>
            </div>
          </AlertPrimitive.Content>
        </AlertPrimitive.Portal>
      </AlertPrimitive.Root>
    </div>
  );
}
