import L from 'leaflet';
import type { GisPoleMarker } from '@workspace/api-client-react';

export const MARKER_META: Record<GisPoleMarker, { label: string; detail: string; color: string; hollow?: boolean }> = {
  emergency: { label: 'Emergency unresolved', detail: 'At least one Open or In Progress Emergency complaint', color: '#D9534F' },
  high: { label: 'High unresolved', detail: 'At least one Open or In Progress High complaint', color: '#E99A45' },
  inProgress: { label: 'In Progress', detail: 'Remaining unresolved work is In Progress', color: '#2F7FA8' },
  open: { label: 'Open (Low / Medium)', detail: 'Neutral grey, filled: Open Low or Medium complaints', color: '#647078' },
  resolved: { label: 'Only resolved', detail: 'Every complaint on this pole is Resolved', color: '#2F9E6B' },
  none: { label: 'No complaints', detail: 'Light grey, hollow: no complaints ever recorded', color: '#AEB4BA', hollow: true },
};

export const MARKER_ORDER: GisPoleMarker[] = ['emergency', 'high', 'inProgress', 'open', 'resolved', 'none'];

export function markerSvg(m: GisPoleMarker, size = 26) {
  const meta = MARKER_META[m];
  const h = Math.round(size * 1.36);
  const inner = meta.hollow
    ? `<circle cx="14" cy="14" r="5.5" fill="#FFFFFF" stroke="${meta.color}" stroke-width="2"/>`
    : m === 'open'
      ? `<circle cx="14" cy="14" r="5" fill="#FFFFFF"/><circle cx="14" cy="14" r="2.2" fill="${meta.color}"/>`
      : `<circle cx="14" cy="14" r="5" fill="#FFFFFF"/>`;
  const body = meta.hollow ? '#FFFFFF' : meta.color;
  return `<svg width="${size}" height="${h}" viewBox="0 0 28 38" aria-hidden="true"><path d="M14 1C6.8 1 1 6.8 1 13.9 1 23.8 14 37 14 37s13-13.2 13-23.1C27 6.8 21.2 1 14 1z" fill="${body}" stroke="${meta.hollow ? meta.color : '#17191C'}" stroke-width="${meta.hollow ? 2 : 1.2}"/>${inner}</svg>`;
}

const cache: Partial<Record<GisPoleMarker, L.DivIcon>> = {};
export function markerIcon(m: GisPoleMarker) {
  if (!cache[m]) {
    cache[m] = L.divIcon({ className: '', html: markerSvg(m), iconSize: [26, 35], iconAnchor: [13, 35], popupAnchor: [0, -30] });
  }
  return cache[m]!;
}
