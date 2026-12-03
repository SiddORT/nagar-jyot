import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Camera, ImagePlus, Loader2, ScanLine, X } from 'lucide-react';
import { Dialog, DialogClose, DialogDescription, DialogOverlay, DialogPortal, DialogTitle } from '@/components/ui/dialog';

function scannedPoleCode(value: string): string | null {
  const text = value.trim();
  if (/^LP-MH-\d{4,}$/.test(text) && text.length <= 40) return text;
  try {
    const url = new URL(text, window.location.origin);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const path = base && url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length) : url.pathname;
    const code = /^\/(?:pole|complaint)\/(LP-MH-\d{4,})\/?$/.exec(path)?.[1];
    return code && code.length <= 40 ? code : null;
  } catch {
    return null;
  }
}

/** Decode locally; a QR can select a pole, but can never navigate to another site. */
export function ScanPoleButton({ className = '', label = 'Scan another QR' }: { className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const [, navigate] = useLocation();
  const onCode = useCallback((code: string) => {
    setOpen(false);
    navigate(`/pole/${encodeURIComponent(code)}`);
  }, [navigate]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <button type="button" onClick={() => setOpen(true)} data-testid="button-scan-another-qr"
        className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-border bg-card px-3 text-sm font-semibold text-lt-black hover:bg-background focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-lt-focus ${className}`}>
        <ScanLine className="h-5 w-5 shrink-0" aria-hidden="true" />{label}
      </button>
      {open && (
        <DialogPortal>
          <DialogOverlay className="z-[1200]" />
          <DialogPrimitive.Content className="fixed left-1/2 top-1/2 z-[1201] max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 space-y-4 overflow-y-auto rounded-2xl border border-border bg-card p-5 shadow-xl">
            <DialogTitle className="pr-8 text-lt-black">Scan another pole QR</DialogTitle>
            <DialogDescription>Point your camera at a Nagarjyot pole sticker, or choose a QR image. The scanned pole will open with its identity already selected.</DialogDescription>
            <DialogClose asChild>
              <button type="button" aria-label="Close scanner" className="absolute right-3 top-2 grid h-10 w-10 place-items-center rounded-lg text-lt-support hover:bg-background"><X className="h-5 w-5" /></button>
            </DialogClose>
            <PoleQrReader onCode={onCode} />
          </DialogPrimitive.Content>
        </DialogPortal>
      )}
    </Dialog>
  );
}

function PoleQrReader({ onCode }: { onCode: (code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const mounted = useRef(true);
  const [camera, setCamera] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!camera) return;
    let cancelled = false;
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const element = video.current;
    const stop = () => stream?.getTracks().forEach((track) => track.stop());
    const start = async () => {
      setBusy(true);
      setError('');
      try {
        if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera is unavailable. Open this page over HTTPS in a browser tab, or choose a QR image instead.');
        const decode = (await import('jsqr')).default;
        if (cancelled) return;
        stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } } });
        if (cancelled || !element) { stop(); return; }
        element.srcObject = stream;
        await element.play();
        if (cancelled) { stop(); return; }
        setBusy(false);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) throw new Error('Camera scanning is unavailable in this browser. Please choose a QR image.');
        const read = () => {
          if (cancelled) return;
          if (element.readyState >= 2 && element.videoWidth > 0 && element.videoHeight > 0) {
            canvas.width = Math.min(720, element.videoWidth);
            canvas.height = Math.max(1, Math.round(element.videoHeight * canvas.width / element.videoWidth));
            ctx.drawImage(element, 0, 0, canvas.width, canvas.height);
            const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const result = decode(frame.data, frame.width, frame.height, { inversionAttempts: 'attemptBoth' });
            if (result) {
              const code = scannedPoleCode(result.data);
              if (code) { cancelled = true; stop(); onCode(code); return; }
              setError('That QR is not a Nagarjyot pole code. Please scan the QR on a light pole sticker.');
            }
          }
          timer = setTimeout(read, 250);
        };
        read();
      } catch (e) {
        stop();
        if (cancelled) return;
        const denied = e instanceof DOMException && ['NotAllowedError', 'SecurityError'].includes(e.name);
        setError(denied ? 'Camera access was blocked. Allow camera access in your browser, or choose a QR image instead.' : e instanceof Error ? e.message : 'Could not start the camera. Please choose a QR image instead.');
        setBusy(false);
        setCamera(false);
      }
    };
    void start();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      stop();
      if (element) element.srcObject = null;
    };
  }, [camera, onCode]);

  const readImage = async (file?: File) => {
    if (!file) return;
    setCamera(false);
    setError('');
    if (file.size > 15 * 1024 * 1024) { setError('Choose a QR image smaller than 15 MB.'); return; }
    setBusy(true);
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.src = url;
      await image.decode();
      const decode = (await import('jsqr')).default;
      if (!mounted.current) return;
      const scale = Math.min(1, 1800 / Math.max(image.naturalWidth, image.naturalHeight));
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
      canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Could not read this image in your browser.');
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const result = decode(pixels.data, pixels.width, pixels.height, { inversionAttempts: 'attemptBoth' });
      const code = result ? scannedPoleCode(result.data) : null;
      if (!code) throw new Error('No Nagarjyot pole QR was found. Choose a clear, close-up image of the sticker.');
      onCode(code);
    } catch (e) {
      if (mounted.current) setError(e instanceof Error ? e.message : 'Could not read the QR image. Please try another image.');
    } finally {
      URL.revokeObjectURL(url);
      if (mounted.current) setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-xl bg-lt-black text-lt-inverse">
        <video ref={video} muted autoPlay playsInline className={`max-h-72 w-full object-cover ${camera ? '' : 'hidden'}`} aria-label="QR camera preview" />
        {!camera && <div className="p-6 text-center"><ScanLine className="mx-auto h-12 w-12" /><p className="mt-3 text-sm">Keep the entire QR code inside the camera view.</p></div>}
        {busy && <div className="absolute inset-0 grid place-items-center bg-lt-black/60" role="status" aria-label="Preparing QR reader"><Loader2 className="h-7 w-7 animate-spin" /></div>}
      </div>
      {error && <p role="alert" className="text-sm text-danger-text">{error}</p>}
      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={() => { setBusy(false); setCamera((v) => !v); }} disabled={busy && !camera}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-3 text-sm font-semibold text-lt-action-text disabled:opacity-50">
          <Camera className="h-4 w-4" />{camera ? 'Stop camera' : 'Start camera'}
        </button>
        <label className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border border-border px-3 text-sm font-semibold text-lt-black focus-within:outline-2 focus-within:outline-lt-focus ${busy ? 'opacity-50' : ''}`}>
          <ImagePlus className="h-4 w-4" />Choose QR image
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => { const file = e.target.files?.[0]; e.target.value = ''; void readImage(file); }} />
        </label>
      </div>
      <p className="text-xs text-lt-support">Camera frames and QR images are processed on your device, not uploaded.</p>
    </div>
  );
}
