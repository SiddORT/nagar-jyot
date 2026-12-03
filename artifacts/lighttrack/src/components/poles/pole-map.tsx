import { useEffect, useMemo } from 'react';
import { MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { MUMBAI_CENTER } from '@/lib/poles';

const pinIcon = L.divIcon({
  className: '',
  html: `<div style="position:relative;width:28px;height:38px"><svg width="28" height="38" viewBox="0 0 28 38"><path d="M14 0C6.3 0 0 6.2 0 13.9 0 24.3 14 38 14 38s14-13.7 14-24.1C28 6.2 21.7 0 14 0z" fill="var(--lt-black)"/><circle cx="14" cy="14" r="6" fill="var(--lt-orange)"/></svg></div>`,
  iconSize: [28, 38],
  iconAnchor: [14, 38],
  popupAnchor: [0, -34],
});

const TILE = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTR = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

function valid(lat?: number | null, lng?: number | null): lat is number {
  return typeof lat === 'number' && typeof lng === 'number' && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function Recenter({ pos }: { pos: [number, number] | null }) {
  const map = useMap();
  useEffect(() => {
    if (pos) map.setView(pos, Math.max(map.getZoom(), 16), { animate: true });
  }, [pos?.[0], pos?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function ClickCapture({ onPick }: { onPick: (lat: number, lng: number) => void }) {
  useMapEvents({ click: (e) => onPick(+e.latlng.lat.toFixed(6), +e.latlng.lng.toFixed(6)) });
  return null;
}

export function LocationPicker({ lat, lng, onPick }: { lat: number | null; lng: number | null; onPick: (lat: number, lng: number) => void }) {
  const pos = useMemo<[number, number] | null>(() => (valid(lat, lng) ? [lat, lng as number] : null), [lat, lng]);
  return (
    <div className="relative overflow-hidden rounded-lg border border-border" data-testid="map-picker">
      <MapContainer center={pos ?? MUMBAI_CENTER} zoom={pos ? 16 : 14} scrollWheelZoom className="h-56 w-full sm:h-64" style={{ zIndex: 0 }}>
        <TileLayer url={TILE} attribution={ATTR} />
        <ClickCapture onPick={onPick} />
        <Recenter pos={pos} />
        {pos && (
          <Marker position={pos} icon={pinIcon} draggable eventHandlers={{
            dragend: (e) => { const ll = (e.target as L.Marker).getLatLng(); onPick(+ll.lat.toFixed(6), +ll.lng.toFixed(6)); },
          }} />
        )}
      </MapContainer>
      <div className="pointer-events-none absolute left-2 top-2 z-[400] rounded-md bg-lt-inverse/90 px-2 py-1 text-[11px] font-medium text-lt-black shadow-sm">
        {pos ? 'Drag the pin or click to move it' : 'Click the map to drop the pole pin'}
      </div>
    </div>
  );
}

export function PoleLocationMap({ lat, lng, code, ward, street }: { lat: number; lng: number; code: string; ward: string; street: string }) {
  if (!valid(lat, lng)) {
    return <div className="grid h-64 place-items-center rounded-xl border border-dashed border-border bg-background text-sm text-lt-support">No valid coordinates recorded.</div>;
  }
  return (
    <div className="overflow-hidden rounded-xl border border-border" data-testid="map-pole">
      <MapContainer center={[lat, lng]} zoom={17} scrollWheelZoom={false} className="h-64 w-full sm:h-80" style={{ zIndex: 0 }}>
        <TileLayer url={TILE} attribution={ATTR} />
        <Marker position={[lat, lng]} icon={pinIcon}>
          <Popup>
            <div className="font-mono text-[13px] font-bold text-lt-black">{code}</div>
            <div className="text-xs text-lt-body">{ward}</div>
            <div className="text-xs text-lt-support">{street}</div>
          </Popup>
        </Marker>
      </MapContainer>
    </div>
  );
}
