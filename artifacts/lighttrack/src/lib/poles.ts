import { useEffect } from 'react';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { getGetCurrentAdminQueryKey } from '@workspace/api-client-react';
import { errorStatus, isUnauthorized } from '@/lib/auth';

export const STATUS_STYLES: Record<string, { dot: string; chip: string }> = {
  Active: { dot: 'bg-[#2F9E6B]', chip: 'bg-[#2F9E6B]/10 text-[#1F7A50] ring-[#2F9E6B]/20' },
  Inactive: { dot: 'bg-[#8A9591]', chip: 'bg-[#64716D]/10 text-[#4C5754] ring-[#64716D]/20' },
  'Under Maintenance': { dot: 'bg-[#E08A2E]', chip: 'bg-[#F3A65A]/15 text-[#9a5a12] ring-[#F3A65A]/35' },
};

export const MUMBAI_CENTER: [number, number] = [18.9322, 72.8264];

/** Human message from an ApiError-ish value. */
export function apiMessage(err: unknown, fallback = 'Something went wrong. Please try again.') {
  const s = errorStatus(err);
  if (s === null) return 'Could not reach the server. Check your connection and try again.';
  if (err && typeof err === 'object' && 'data' in err) {
    const d = (err as { data: unknown }).data;
    if (d && typeof d === 'object') {
      for (const k of ['error', 'message', 'detail']) {
        const v = (d as Record<string, unknown>)[k];
        if (typeof v === 'string' && v.trim()) return v;
      }
    }
    if (typeof d === 'string' && d.trim() && d.length < 300) return d;
  }
  return fallback;
}

export function handleAuthError(qc: QueryClient, err: unknown) {
  if (isUnauthorized(err)) {
    void qc.invalidateQueries({ queryKey: getGetCurrentAdminQueryKey() });
    return true;
  }
  return false;
}

/** Recheck session whenever a query surfaces 401/403; the admin shell then redirects. */
export function useAuthErrorWatch(err: unknown) {
  const qc = useQueryClient();
  useEffect(() => {
    if (err) handleAuthError(qc, err);
  }, [err, qc]);
}

export function invalidatePoleCaches(qc: QueryClient, code?: string) {
  void qc.invalidateQueries({ queryKey: ['/api/admin/poles'] });
  void qc.invalidateQueries({
    predicate: (q) => {
      const k = q.queryKey[0];
      return typeof k === 'string' && (k.startsWith('/api/admin/poles') || (!!code && k.includes(`/poles/${code}`)) || k.startsWith('/api/poles'));
    },
  });
}

export function formatDate(iso: string) {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}

export function formatDateTime(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true });
}

export function coord(n: number) {
  return Number.isFinite(n) ? n.toFixed(6) : '';
}

export class DownloadError extends Error {
  constructor(message: string, readonly status: number | null) { super(message); }
}

async function fetchBlob(url: string) {
  let res: Response;
  try {
    res = await fetch(url, { credentials: 'same-origin' });
  } catch {
    throw new DownloadError('Could not reach the server. Check your connection and try again.', null);
  }
  if (!res.ok) {
    let msg = `Download failed (HTTP ${res.status}).`;
    try {
      const j = await res.clone().json();
      if (j && typeof j.error === 'string') msg = j.error;
      else if (j && typeof j.message === 'string') msg = j.message;
    } catch { /* not json */ }
    throw new DownloadError(msg, res.status);
  }
  return res.blob();
}

function saveBlob(blob: Blob, name: string) {
  const href = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = href;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(href), 2000);
}

export async function downloadPoleQrPng(code: string) {
  const blob = await fetchBlob(`/api/admin/poles/${encodeURIComponent(code)}/qr.png`);
  saveBlob(blob, `${code}-qr.png`);
}

export async function downloadPoleQrZip(codes: string[]) {
  const list = codes.slice(0, 100).map(encodeURIComponent).join(',');
  const blob = await fetchBlob(`/api/admin/poles/qr.zip?codes=${list}`);
  saveBlob(blob, `lighttrack-qr-${codes.length}-poles.zip`);
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** Opens an isolated print window containing only the sticker; prints after QR image load. */
export function printSticker(code: string, imageDataUrl: string) {
  const w = window.open('', '_blank', 'width=480,height=640');
  if (!w) return false;
  w.document.write(`<!doctype html><html><head><title>${esc(code)} sticker</title>
<style>
@page{size:80mm 110mm;margin:0}
*{box-sizing:border-box}body{margin:0;display:grid;place-items:center;min-height:100vh;background:#fff;font-family:'Plus Jakarta Sans',Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.s{width:76mm;border:2px solid #164E50;border-radius:5mm;padding:5mm;text-align:center;background:#fff;color:#164E50}
.b{font-weight:800;font-size:18pt;letter-spacing:.06em}.b span{color:#F3A65A}
.t{font-size:8pt;font-weight:700;letter-spacing:.28em;margin-top:1mm}
.bar{height:1.2mm;width:18mm;background:#F3A65A;border-radius:1mm;margin:3mm auto}
img{width:52mm;height:52mm;image-rendering:pixelated;display:block;margin:0 auto}
.id{margin-top:3mm;font-family:'JetBrains Mono',monospace;font-weight:700;font-size:12pt}
.c{margin-top:2mm;font-size:8.5pt;color:#263238}
</style></head><body><div class="s"><div class="b">LIGHT<span>TRACK</span></div><div class="t">SMART STREETLIGHT</div><div class="bar"></div>
<img id="q" alt="QR code for ${esc(code)}" src="${imageDataUrl}"/><div class="id">POLE ID: ${esc(code)}</div><div class="c">Scan to report a streetlight complaint.</div></div>
<script>var i=document.getElementById('q');function p(){setTimeout(function(){window.focus();window.print();},150)}if(i.complete)p();else i.onload=p;</script></body></html>`);
  w.document.close();
  return true;
}
