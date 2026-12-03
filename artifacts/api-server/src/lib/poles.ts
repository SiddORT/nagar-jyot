import QRCode from "qrcode";
import type { Request } from "express";
import { db, lightPoles, type LightPole } from "@workspace/db";

export const wards = [
  { name: "Ward 10 – Fort", zone: "South Mumbai – East" },
  { name: "Ward 11 – Colaba", zone: "South Mumbai – South" },
  { name: "Ward 12 – Marine Lines", zone: "South Mumbai – West" },
  { name: "Ward 13 – Churchgate", zone: "South Mumbai – West" },
];
export const statuses = ["Active", "Inactive", "Under Maintenance"];

export function serializePole(pole: LightPole) {
  return {
    ...pole, createdAt: pole.createdAt.toISOString(), updatedAt: pole.updatedAt.toISOString(),
    statusChangedAt: pole.statusChangedAt?.toISOString() ?? null,
    // Complaint submission does not exist in this stage: no complaint records yet.
    complaintsCount: 0,
  };
}

export function poleDestination(req: Request, pole: LightPole) {
  // PUBLIC_APP_URL is an optional canonical published origin, never a guessed URL.
  // Without it, the same origin serving the app is authoritative (preview or live).
  const forwarded = req.get("x-forwarded-host")?.split(",")[0]?.trim();
  const origin = process.env.PUBLIC_APP_URL || `${req.protocol}://${forwarded || req.get("host")}`;
  const url = new URL(pole.qrUrl, origin);
  const isPreview = url.hostname.endsWith(".replit.dev") ||
    ["localhost", "127.0.0.1"].includes(url.hostname);
  return { url: url.toString(), isPreview };
}

export function qrPng(url: string) {
  return QRCode.toBuffer(url, {
    type: "png", width: 800, margin: 4, errorCorrectionLevel: "M",
    color: { dark: "#164E50", light: "#FFFFFF" },
  });
}

export async function seedPoles(): Promise<void> {
  const existing = await db.select({ demoKey: lightPoles.demoKey }).from(lightPoles);
  const keys = new Set(existing.map((p) => p.demoKey));
  const locations = [
    { lat: 18.9345, lng: 72.8355, streets: ["Dr. Dadabhai Naoroji Road", "Perin Nariman Street", "Shahid Bhagat Singh Road"] },
    { lat: 18.9155, lng: 72.8265, streets: ["Colaba Causeway", "Merewether Road", "Nathalal Parekh Marg"] },
    { lat: 18.9430, lng: 72.8230, streets: ["Marine Drive", "Princess Street", "Maharshi Karve Road"] },
    { lat: 18.9322, lng: 72.8264, streets: ["Veer Nariman Road", "Jamshedji Tata Road", "Maharshi Karve Road"] },
  ];
  for (let i = 0; i < 25; i++) {
    const demoKey = `mumbai-demo-${i + 1}`;
    if (keys.has(demoKey)) continue;
    const w = i % wards.length;
    const location = locations[w]!;
    const street = location.streets[Math.floor(i / 4) % 3]!;
    await db.insert(lightPoles).values({
      ward: wards[w]!.name, zone: wards[w]!.zone,
      street, address: `Fictional demonstration asset ${i + 1}, ${street}, Mumbai, Maharashtra`,
      latitude: location.lat + Math.floor(i / 4) * 0.00035,
      longitude: location.lng + Math.floor(i / 4) * 0.00028,
      installationDate: `2025-${String(i % 12 + 1).padStart(2, "0")}-15`,
      operationalStatus: statuses[i % 5 === 0 ? 2 : i % 7 === 0 ? 1 : 0]!,
      remarks: "Fictional demonstration record. Not an actual municipal asset.",
      isDemo: true, demoKey,
    }).onConflictDoNothing();
  }
}
