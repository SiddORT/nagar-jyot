import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, Download, Info, Loader2, Printer } from 'lucide-react';
import { useGetPoleQr, getGetPoleQrQueryKey } from '@workspace/api-client-react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { useToast } from '@/hooks/use-toast';
import { sameOrigin } from '@/lib/auth';
import { apiMessage, downloadPoleQrPng, DownloadError, handleAuthError, printSticker, useAuthErrorWatch } from '@/lib/poles';
import { ErrorPanel } from './bits';

export function QrSticker({ code, image }: { code: string; image: string }) {
  return (
    <div className="mx-auto w-[248px] rounded-2xl border-2 border-lt-black bg-card p-4 text-center text-lt-black shadow-[0_18px_40px_-24px_rgb(var(--lt-black-rgb)/0.6)]" data-testid="sticker-qr">
      <div className="text-xl font-extrabold tracking-[0.06em]">LIGHT<span className="text-lt-brand-text">TRACK</span></div>
      <div className="mt-0.5 text-[10px] font-bold tracking-[0.28em]">SMART STREETLIGHT</div>
      <div className="mx-auto my-3 h-1 w-14 rounded-full bg-primary" />
      <img src={image} alt={`QR code for ${code}`} className="mx-auto h-44 w-44 [image-rendering:pixelated]" data-testid="img-qr" />
      <div className="mt-3 font-mono text-sm font-bold">POLE ID: {code}</div>
      <div className="mt-1 text-[11px] text-lt-body">Scan to report a streetlight complaint.</div>
    </div>
  );
}

export function QrPanel({ code }: { code: string }) {
  const qc = useQueryClient();
  const { toast } = useToast();
  const q = useGetPoleQr(code, { query: { queryKey: getGetPoleQrQueryKey(code), enabled: !!code }, request: sameOrigin });
  useAuthErrorWatch(q.error);
  const [downloading, setDownloading] = useState(false);

  if (q.isLoading) return <div className="flex flex-col items-center gap-3 py-4"><Skeleton className="h-[330px] w-[248px] rounded-2xl" /><Skeleton className="h-9 w-56" /></div>;
  if (q.isError || !q.data) return <ErrorPanel title="QR code unavailable" message={apiMessage(q.error)} onRetry={() => q.refetch()} retrying={q.isFetching} />;
  const qr = q.data;

  const download = async () => {
    setDownloading(true);
    try {
      await downloadPoleQrPng(code);
    } catch (e) {
      if (e instanceof DownloadError && handleAuthError(qc, e)) return;
      toast({ variant: 'destructive', title: 'Download failed', description: e instanceof Error ? e.message : 'Please try again.' });
    } finally { setDownloading(false); }
  };
  const print = () => {
    if (qr.isPreview && !window.confirm('This is a PREVIEW QR that points to a temporary development address. Print only for testing, never for field installation. Continue?')) return;
    if (!printSticker(code, qr.imageDataUrl)) toast({ variant: 'destructive', title: 'Print window blocked', description: 'Allow pop-ups for this site to print the sticker.' });
  };

  return (
    <div className="space-y-4">
      {qr.isPreview && (
        <div className="flex gap-2.5 rounded-lg border border-lt-orange/50 bg-lt-orange/12 px-3 py-2.5 text-xs leading-relaxed text-warning-text" role="note" data-testid="status-qr-preview">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
          <span><strong>Preview QR.</strong> The app is not published yet, so this code points to a temporary address. You may download it for testing, but do not print it for permanent field use. Regenerate after publishing.</span>
        </div>
      )}
      <QrSticker code={qr.poleCode} image={qr.imageDataUrl} />
      <p className="break-all text-center font-mono text-[11px] text-lt-support" data-testid="text-qr-url">{qr.url}</p>
      <div className="flex flex-wrap justify-center gap-2">
        <button onClick={download} disabled={downloading} data-testid="button-download-qr"
          className="inline-flex items-center gap-2 rounded-lg border border-border px-3.5 py-2 text-sm font-semibold text-lt-black transition hover:bg-lt-black/6 disabled:opacity-60">
          {downloading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Download PNG
        </button>
        <button onClick={print} data-testid="button-print-sticker"
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-lt-black transition hover:bg-lt-orange-hover active:scale-[.98]">
          <Printer className="h-4 w-4" /> Print sticker
        </button>
      </div>
      <p className="flex gap-2 text-[11px] leading-relaxed text-lt-support">
        <Info className="mt-0.5 h-3.5 w-3.5 shrink-0" />
        Scanning opens a temporary pole information page. The citizen complaint form is upcoming and not yet live. Demo poles are fictional.
      </p>
    </div>
  );
}

export function QrDialog({ code, onOpenChange }: { code: string | null; onOpenChange: (o: boolean) => void }) {
  return (
    <Dialog open={!!code} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[92dvh] max-w-md overflow-y-auto">
        <DialogHeader><DialogTitle className="text-lt-black">QR sticker</DialogTitle><DialogDescription>Permanent QR for {code}. It stays the same even if the address changes.</DialogDescription></DialogHeader>
        {code && <QrPanel code={code} />}
      </DialogContent>
    </Dialog>
  );
}
