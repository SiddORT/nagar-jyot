import { pool } from "@workspace/db";
import { snapshot } from "./gis-analytics";

const PREVIEW_LIMIT = 5;
const href = (path: string, params: Record<string, string>) => `${path}?${new URLSearchParams(params)}`;

/** Strict allowlist: no contacts, citizen GPS, remarks, images, or joined history. */
export async function getDashboardRecent(search?: string) {
  const term = search?.trim();
  const { rows } = await pool.query(`
    SELECT c.complaint_code AS reference, p.pole_code AS "poleCode",
      p.zone, p.ward, p.street, c.category, c.priority, c.status, c.created_at AS "createdAt"
    FROM complaints c JOIN light_poles p ON p.id=c.pole_id
    ${term ? `WHERE c.complaint_code ILIKE $1 OR p.pole_code ILIKE $1 OR p.ward ILIKE $1
      OR p.street ILIKE $1 OR c.category ILIKE $1` : ""}
    ORDER BY c.created_at DESC,c.id DESC LIMIT 10`,
  term ? [`%${term.replace(/[\\%_]/g, "\\$&")}%`] : []);
  return rows;
}

export async function getDashboardOperations(longPendingDays = 7, now = new Date()) {
  const pendingBefore = new Date(now.getTime() - longPendingDays * 86_400_000).toISOString();
  return snapshot(async client => {
    const { rows: [inventory] } = await client.query(`
      SELECT count(*)::int AS "totalPoles",
        count(*) FILTER (WHERE operational_status='Active')::int AS operational,
        count(*) FILTER (WHERE operational_status IN ('Inactive','Under Maintenance'))::int AS "nonOperational"
      FROM light_poles WHERE deleted_at IS NULL`);
    const groups: { type: string; where: string; params: Record<string, string> }[] = [
      { type: "Unresolved Emergency", where: "c.priority='Emergency' AND c.status<>'Resolved'",
        params: { priority: "Emergency", statusGroup: "unresolved" } },
      { type: "High-priority Open", where: "c.priority='High' AND c.status='Open'",
        params: { priority: "High", status: "Open" } },
      { type: "Long-pending unresolved", where: "c.status<>'Resolved' AND c.created_at < $1::timestamptz",
        params: { statusGroup: "unresolved", pendingBefore } },
    ];
    const alerts = [];
    for (const group of groups) {
      const args = group.where.includes("$1") ? [pendingBefore] : [];
      const { rows: [{ total }] } = await client.query(
        `SELECT count(*)::int AS total FROM complaints c WHERE ${group.where}`, args);
      const { rows: items } = await client.query(`
        SELECT c.complaint_code AS identifier,p.zone,p.ward,p.street,c.priority,c.status,
          c.created_at AS "reportedAt", '/admin/complaints/' || c.complaint_code AS href
        FROM complaints c JOIN light_poles p ON p.id=c.pole_id WHERE ${group.where}
        ORDER BY c.created_at ASC,c.id ASC LIMIT ${PREVIEW_LIMIT}`, args);
      alerts.push({ type: group.type, total, href: href("/admin/complaints", group.params), items });
    }
    const { rows: poles } = await client.query(`
      SELECT pole_code AS identifier,zone,ward,street,NULL::text AS priority,operational_status AS status,
        status_changed_at AS "reportedAt", '/admin/light-poles/' || pole_code AS href
      FROM light_poles WHERE deleted_at IS NULL AND operational_status IN ('Inactive','Under Maintenance')
      ORDER BY status_changed_at ASC NULLS LAST,id ASC LIMIT ${PREVIEW_LIMIT}`);
    alerts.push({ type: "Non-operational poles", total: inventory.nonOperational,
      href: href("/admin/light-poles", { status: "Non-Operational" }), items: poles });
    return { ...inventory, longPendingDays, pendingBefore, previewLimit: PREVIEW_LIMIT, alerts };
  });
}
