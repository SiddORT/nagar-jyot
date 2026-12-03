import { useState } from 'react';
import { MapContainer, Marker, Popup, TileLayer } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

const poleIcon = L.divIcon({
  className: '',
  html: `<svg width="28" height="38" viewBox="0 0 28 38"><path d="M14 0C6.3 0 0 6.2 0 13.9 0 24.3 14 38 14 38s14-13.7 14-24.1C28 6.2 21.7 0 14 0z" fill="var(--lt-black)"/><circle cx="14" cy="14" r="6" fill="var(--lt-orange)"/></svg>`,
  iconSize: [28, 38], iconAnchor: [14, 38], popupAnchor: [0, -34],
});
const youIcon = L.divIcon({
  className: '',
  html: `<div style="width:18px;height:18px;border-radius:50%;background:var(--lt-info);border:3px solid var(--lt-white);box-shadow:0 0 0 2px var(--lt-info)"></div>`,
  iconSize: [18, 18], iconAnchor: [9, 9],
});

export function ComplaintMap({ lat, lng, code, you }: { lat: number; lng: number; code: string; you: { lat: number; lng: number } | null }) {
  const [tileError, setTileError] = useState(false);
  const ok = Number.isFinite(lat) && Number.isFinite(lng);
  if (!ok) return <div className="grid h-56 place-items-center rounded-xl border border-dashed border-border bg-background text-sm text-lt-support">No valid coordinates recorded.</div>;
  const bounds = you ? L.latLngBounds([[lat, lng], [you.lat, you.lng]]).pad(0.3) : undefined;
  return (
    <div className="overflow-hidden rounded-xl border border-border" data-testid="map-complaint">
      <MapContainer key={you ? `${you.lat},${you.lng}` : 'pole'} center={[lat, lng]} zoom={17} bounds={bounds} scrollWheelZoom={false} className="h-56 w-full sm:h-64" style={{ zIndex: 0 }}>
        <TileLayer eventHandlers={{ tileerror: () => setTileError(true) }} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' />
        <Marker position={[lat, lng]} icon={poleIcon}><Popup><span className="font-mono font-bold text-lt-black">{code}</span><br />Official pole location</Popup></Marker>
        {you && <Marker position={[you.lat, you.lng]} icon={youIcon}><Popup>Your shared location</Popup></Marker>}
      </MapContainer>
      <div className="flex flex-wrap gap-4 border-t border-border bg-card px-3 py-2 text-xs text-lt-support">
        <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-lt-black ring-2 ring-lt-orange" />Official pole location</span>
        {you && <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-info" />Your location (optional)</span>}
      </div>
      {tileError && <p role="status" className="border-t border-border bg-background px-3 py-2 text-xs text-lt-support">Map tiles could not load. The official coordinates above are still available, and you can submit without the map.</p>}
    </div>
  );
}
