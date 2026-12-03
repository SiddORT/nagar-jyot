import { z } from "zod/v4";
import sharp from "sharp";
import { SubmitComplaintBody } from "@workspace/api-zod";
import { normalizeMobile, validMobile } from "./mobile";

export class ComplaintError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string[] | undefined>) { super(message); }
}
export const MAX_PHOTO = 5 * 1024 * 1024;
export function parseComplaint(body: Record<string, unknown>) {
  const clean = Object.fromEntries(Object.entries(body).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
  const keys = ["poleCode","category","priority","remarks","citizenName","mobile","email","citizenLatitude","citizenLongitude"];
  if (Object.keys(clean).some(k => !keys.includes(k))) throw new ComplaintError(400, "Unexpected complaint field.");
  for (const k of ["citizenLatitude", "citizenLongitude"]) {
    if (clean[k] !== undefined) {
      if (typeof clean[k] !== "string" || !/^-?\d+(\.\d+)?$/.test(clean[k] as string)) throw new ComplaintError(400, "GPS must contain a valid latitude and longitude.");
      clean[k] = Number(clean[k]);
    }
  }
  if (typeof clean.mobile === "string") clean.mobile = normalizeMobile(clean.mobile);
  if (clean.email === "") delete clean.email;
  if (typeof clean.email === "string") clean.email = clean.email.toLowerCase();
  const parsed = SubmitComplaintBody.safeParse(clean);
  if (!parsed.success) throw new ComplaintError(400, "Please check the highlighted complaint fields.", z.flattenError(parsed.error).fieldErrors);
  const v = parsed.data;
  if (!validMobile(v.mobile)) throw new ComplaintError(400, "Enter a local 10-digit mobile number or an international number starting with + and country code.", { mobile: ["Use 10 local digits, or + followed by country code and number (7–15 digits)."] });
  if (v.email && !z.email().safeParse(v.email).success) throw new ComplaintError(400, "Enter a valid email address.", { email: ["Enter a valid email address."] });
  if ((v.citizenLatitude === undefined) !== (v.citizenLongitude === undefined)) throw new ComplaintError(400, "GPS latitude and longitude must be supplied together.");
  // Explicit ordered shape gives stable hashing regardless of multipart field order.
  return { poleCode:v.poleCode,category:v.category,priority:v.priority,remarks:v.remarks,citizenName:v.citizenName,mobile:v.mobile,email:v.email ?? null,citizenLatitude:v.citizenLatitude ?? null,citizenLongitude:v.citizenLongitude ?? null };
}
export type ComplaintValues = ReturnType<typeof parseComplaint>;
export type ValidPhoto = { bytes: Buffer; originalHash: string; contentType: string; width: number; height: number };

export async function validatePhoto(file?: Express.Multer.File): Promise<Omit<ValidPhoto, "originalHash"> | undefined> {
  if (!file) return;
  if (file.size > MAX_PHOTO) throw new ComplaintError(413, "Photo must be 5 MiB or smaller.");
  if (!["image/jpeg","image/png","image/webp"].includes(file.mimetype)) throw new ComplaintError(400, "Choose a JPEG, PNG or WebP photo.");
  try {
    const image = sharp(file.buffer, { limitInputPixels: 20_000_000, failOn: "warning", animated: true });
    const meta = await image.metadata();
    const type = { jpeg:"image/jpeg",png:"image/png",webp:"image/webp" }[meta.format as "jpeg" | "png" | "webp"];
    if (!type || type !== file.mimetype || (meta.pages ?? 1) !== 1) throw new Error("Invalid or animated image");
    // Force a complete decode and re-encode, stripping EXIF/GPS and other metadata.
    const { data, info } = await image.rotate().toBuffer({ resolveWithObject: true });
    if (data.length > MAX_PHOTO) throw new ComplaintError(413, "Decoded photo is too large. Please choose a smaller photo.");
    return { bytes: data, contentType: type, width: info.width, height: info.height };
  } catch (err) {
    if (err instanceof ComplaintError) throw err;
    throw new ComplaintError(400, "The photo could not be decoded. Choose a valid, non-animated JPEG, PNG or WebP image up to 20 megapixels.");
  }
}
