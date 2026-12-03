import { createHash, randomUUID } from "node:crypto";
import type { ReportCapture } from "./reports";
import { ReportError } from "./reports";

const captures = new Map<string, { owner: string; expires: number; capture: ReportCapture }>();
const ownerHash = (token: string) => createHash("sha256").update(token).digest("hex");
function sweep() {
  for (const [id,item] of captures) if (item.expires <= Date.now()) captures.delete(id);
}
const cleanup = setInterval(sweep,60000);
cleanup.unref();
export function storeReport(token: string, capture: ReportCapture) {
  sweep();
  const owner = ownerHash(token);
  // Reject rather than silently evicting a capture the administrator is still previewing.
  if (captures.size >= 25 || [...captures.values()].filter(c => c.owner === owner).length >= 8)
    throw new ReportError("Report capture capacity reached. Retry after older previews expire (15 minutes).",429);
  const id = randomUUID();
  capture.view.captureId = id;
  captures.set(id,{ owner, expires: Date.parse(capture.view.expiresAt), capture });
  return capture;
}
export function readReport(token: string, id: string) {
  sweep();
  const item = captures.get(id);
  if (!item || item.owner !== ownerHash(token)) throw new ReportError("This report preview expired or belongs to another session. Refresh the preview and retry.",410);
  return item.capture;
}
export function clearReports(token: string) {
  const owner = ownerHash(token);
  for (const [id,item] of captures) if (item.owner === owner) captures.delete(id);
}
