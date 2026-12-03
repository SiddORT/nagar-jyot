import { pool } from "@workspace/db";
import { GetGisQueryParams, GetWardAnalyticsQueryParams } from "@workspace/api-zod";
import type { z } from "zod";

type GisFilters = z.infer<typeof GetGisQueryParams>;
type AnalyticsFilters = z.infer<typeof GetWardAnalyticsQueryParams>;
export const categories = ["Light Not Working", "Light Flickering", "Dim Light", "Pole Damaged", "Exposed Wiring", "Pole Missing", "Other"];
export const priorities = ["Low", "Medium", "High", "Emergency"];
export const statuses = ["Open", "In Progress", "Resolved"];
export const operationalStatuses = ["Active", "Inactive", "Under Maintenance"];
export const scope = "Citywide complaints including archived poles. Inventory counts exclude archived poles. Submission dates in UTC; statuses are current, not historical.";

const connect = async () => pool.connect();
export async function snapshot<T>(fn: (client: Awaited<ReturnType<typeof connect>>) => Promise<T>) {
  const client = await connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const result = await fn(client);
    await client.query("COMMIT");
    return result;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally { client.release(); }
}

export function validCoordinates(latitude: unknown, longitude: unknown) {
  return typeof latitude === "number" && typeof longitude === "number" &&
    Number.isFinite(latitude) && Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 && Math.abs(longitude) <= 180;
}

// Kept separately so EXPLAIN can examine exactly the parameterized production read.
export function gisQuery(p: GisFilters) {
  const args: string[] = [];
  const terms = ["p.deleted_at IS NULL"];
  const bind = (value: string) => { args.push(value); return `$${args.length}`; };
  for (const [key, column] of [["zone", "zone"], ["ward", "ward"], ["street", "street"], ["operationalStatus", "operational_status"]] as const) {
    if (p[key]) terms.push(`p.${column} = ${bind(p[key]!)}`);
  }
  if (p.search?.trim()) terms.push(`p.pole_code ILIKE ${bind(`%${p.search.trim().replace(/[\\%_]/g, "\\$&")}%`)}`);
  const complaintTerms = ["f.pole_id = p.id"];
  for (const key of ["category", "priority", "status"] as const)
    if (p[key]) complaintTerms.push(`f.${key} = ${bind(p[key]!)}`);
  if (complaintTerms.length > 1)
    terms.push(`EXISTS (SELECT 1 FROM complaints f WHERE ${complaintTerms.join(" AND ")})`);
  return {
    values: args,
    text: `WITH counts AS (
      SELECT pole_id, count(*)::int AS total,
        count(*) FILTER (WHERE status='Open')::int AS open,
        bool_or(status <> 'Resolved' AND priority='Emergency') AS emergency,
        bool_or(status <> 'Resolved' AND priority='High') AS high,
        bool_or(status='In Progress') AS progressing,
        bool_or(status='Open') AS pending
      FROM complaints GROUP BY pole_id
    ), latest AS (
      SELECT DISTINCT ON (pole_id) pole_id, priority, status FROM complaints
      ORDER BY pole_id, created_at DESC, id DESC
    )
    SELECT p.pole_code AS "poleCode", p.zone, p.ward, p.street, p.address,
      p.latitude, p.longitude, p.operational_status AS "operationalStatus",
      coalesce(c.total,0) AS "totalComplaints", coalesce(c.open,0) AS "openComplaints",
      l.priority AS "latestPriority", l.status AS "latestStatus",
      CASE WHEN c.emergency THEN 'emergency' WHEN c.high THEN 'high'
        WHEN c.progressing THEN 'inProgress' WHEN c.pending THEN 'open'
        WHEN c.total > 0 THEN 'resolved' ELSE 'none' END AS marker
    FROM light_poles p LEFT JOIN counts c ON c.pole_id=p.id LEFT JOIN latest l ON l.pole_id=p.id
    WHERE ${terms.join(" AND ")} ORDER BY p.id`,
  };
}

export async function getGis(p: GisFilters) {
  const { rows } = await pool.query(gisQuery(p));
  return projectGisRows(rows);
}
export function projectGisRows<T extends { latitude: unknown; longitude: unknown }>(rows: T[]) {
  const items = rows.filter(r => validCoordinates(r.latitude, r.longitude));
  return { items, matchingCount: rows.length, omittedCount: rows.length - items.length };
}
export async function getGisOptions() {
  const { rows: locations } = await pool.query(
    "SELECT DISTINCT zone, ward, street FROM light_poles WHERE deleted_at IS NULL ORDER BY zone, ward, street");
  return { locations, categories, priorities, statuses, operationalStatuses };
}

export function reportingWindow(p: AnalyticsFilters, now = new Date()) {
  const today = now.toISOString().slice(0, 10);
  let from = today, to = today;
  if (p.period === "custom") {
    if (!p.from || !p.to) throw new RangeError("Choose both dates for a custom range.");
    from = p.from; to = p.to;
  } else {
    if (p.from || p.to) throw new RangeError("Custom dates require the custom period.");
    const days = p.period === "today" ? 1 : p.period === "7d" ? 7 : p.period === "90d" ? 90 : 30;
    from = new Date(Date.parse(`${today}T00:00:00Z`) - (days - 1) * 86400000).toISOString().slice(0, 10);
  }
  for (const day of [from, to]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || !Number.isFinite(Date.parse(`${day}T00:00:00Z`)) ||
      new Date(`${day}T00:00:00Z`).toISOString().slice(0, 10) !== day)
      throw new RangeError("Choose real calendar dates.");
  }
  const start = new Date(`${from}T00:00:00Z`);
  const end = new Date(Date.parse(`${to}T00:00:00Z`) + 86400000);
  if (from > to || (end.getTime() - start.getTime()) / 86400000 > 3660)
    throw new RangeError("Choose an ordered date range of at most 3660 days.");
  return { from, to, start, end };
}
const emptyMetrics = () => ({
  totalPoles: 0, total: 0, open: 0, inProgress: 0, resolved: 0,
  high: 0, emergency: 0, unresolvedEmergency: 0, resolutionPercentage: 0,
});
const percentage = (resolved: number, total: number) => total ? resolved / total * 100 : 0;
function leaders(rows: { name: string; count: number }[]) {
  const count = Math.max(0, ...rows.map(r => r.count));
  return { count, names: count ? rows.filter(r => r.count === count).map(r => r.name).sort() : [] };
}
export async function getWardAnalytics(p: AnalyticsFilters) {
  const window = reportingWindow(p);
  const bucket = p.bucket ?? "daily";
  return snapshot(async client => {
    // Inventory is independent of complaint dates and includes zero-complaint wards.
    const inventory = await client.query<{ zone: string; ward: string; count: number }>(
      "SELECT zone, ward, count(*)::int AS count FROM light_poles WHERE deleted_at IS NULL GROUP BY zone, ward ORDER BY zone, ward");
    const grouped = await client.query<{ zone: string; ward: string; priority: string; status: string; category: string; count: number }>(`
      SELECT p.zone,p.ward,c.priority,c.status,c.category,count(*)::int AS count
      FROM complaints c JOIN light_poles p ON p.id=c.pole_id
      WHERE c.created_at >= $1 AND c.created_at < $2
      GROUP BY p.zone,p.ward,c.priority,c.status,c.category`, [window.start, window.end]);
    const submissions = await client.query<{ name: string; count: number }>(`
      WITH actual AS (
        SELECT date_trunc($3::text, created_at AT TIME ZONE 'UTC') AS day, count(*)::int AS count
        FROM complaints WHERE created_at >= $1 AND created_at < $2 GROUP BY 1
      ), buckets AS (
        SELECT generate_series(date_trunc($3::text, $1::timestamptz AT TIME ZONE 'UTC'),
          date_trunc($3::text, ($2::timestamptz - interval '1 millisecond') AT TIME ZONE 'UTC'),
          CASE WHEN $3='month' THEN interval '1 month' ELSE interval '1 day' END) AS day
      )
      SELECT to_char(b.day,'YYYY-MM-DD') AS name, coalesce(a.count,0)::int AS count
      FROM buckets b LEFT JOIN actual a USING(day) ORDER BY b.day`,
    [window.start, window.end, bucket === "monthly" ? "month" : "day"]);
    const wards = new Map<string, ReturnType<typeof emptyMetrics> & { zone: string; ward: string; pending: number }>();
    const ward = (zone: string, name: string) => {
      const key = JSON.stringify([zone, name]);
      if (!wards.has(key)) wards.set(key, { ...emptyMetrics(), zone, ward: name, pending: 0 });
      return wards.get(key)!;
    };
    const metrics = emptyMetrics();
    for (const row of inventory.rows) {
      ward(row.zone, row.ward).totalPoles = row.count; metrics.totalPoles += row.count;
    }
    const priorityCounts = new Map(priorities.map(name => [name, 0]));
    const statusCounts = new Map(statuses.map(name => [name, 0]));
    const categoryCounts = new Map(categories.map(name => [name, 0]));
    for (const row of grouped.rows) {
      const n = row.count;
      for (const target of [metrics, ward(row.zone, row.ward)]) {
        target.total += n;
        if (row.status === "Open") target.open += n;
        if (row.status === "In Progress") target.inProgress += n;
        if (row.status === "Resolved") target.resolved += n;
        if (row.priority === "High") target.high += n;
        if (row.priority === "Emergency") {
          target.emergency += n;
          if (row.status !== "Resolved") target.unresolvedEmergency += n;
        }
      }
      priorityCounts.set(row.priority, (priorityCounts.get(row.priority) ?? 0) + n);
      statusCounts.set(row.status, (statusCounts.get(row.status) ?? 0) + n);
      categoryCounts.set(row.category, (categoryCounts.get(row.category) ?? 0) + n);
    }
    metrics.resolutionPercentage = percentage(metrics.resolved, metrics.total);
    const rows = [...wards.values()].sort((a, b) => a.zone.localeCompare(b.zone) || a.ward.localeCompare(b.ward));
    for (const row of rows) {
      row.pending = row.open + row.inProgress;
      row.resolutionPercentage = percentage(row.resolved, row.total);
    }
    const counts = (m: Map<string, number>) => [...m].map(([name, count]) => ({ name, count }));
    const volume = leaders(rows.map(r => ({ name: `${r.zone} · ${r.ward}`, count: r.total })));
    const pending = leaders(rows.map(r => ({ name: `${r.zone} · ${r.ward}`, count: r.pending })));
    const category = leaders(counts(categoryCounts));
    return {
      from: window.from, to: window.to, timezone: "UTC", scope, bucket, metrics, wards: rows,
      priorities: counts(priorityCounts), statuses: counts(statusCounts), categories: counts(categoryCounts),
      submissions: submissions.rows,
      insights: { highestVolumeWards: volume.names, highestVolume: volume.count,
        mostUnresolvedWards: pending.names, mostUnresolved: pending.count,
        mostCommonCategories: category.names, mostCommonCategory: category.count },
    };
  });
}
