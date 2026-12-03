import { pool } from "@workspace/db";
import type { ReportFilters, ReportTable, ReportView, ReportSection } from "@workspace/api-zod";
import { categories, priorities, statuses, reportingWindow, scope } from "./gis-analytics";

export const REPORT_LIMIT = 10000;
export class ReportError extends Error {
  constructor(message: string, readonly status = 400) { super(message); }
}
export function reportWindow(filters: ReportFilters, now = new Date()) {
  if (filters.period === "month" || filters.period === "lastMonth") {
    if (filters.from || filters.to) throw new RangeError("Custom dates require the custom period.");
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - (filters.period === "lastMonth" ? 1 : 0), 1));
    const end = filters.period === "lastMonth"
      ? new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 0)) : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 0));
    return reportingWindow({ period: "custom", bucket: "daily", from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) }, now);
  }
  return reportingWindow({ period: filters.period ?? "30d", bucket: "daily", from: filters.from, to: filters.to }, now);
}
export function reportScope(filters: ReportFilters, now = new Date()) {
  const window = reportWindow(filters, now);
  const values: (string | Date)[] = [window.start, window.end];
  const bind = (value: string) => { values.push(value); return `$${values.length}`; };
  const location: string[] = [];
  for (const [key, column] of [["zone", "zone"], ["ward", "ward"], ["street", "street"], ["poleCode", "pole_code"]] as const)
    if (filters[key]) location.push(`p.${column} = ${bind(filters[key]!)}`);
  const complaint = ["c.created_at >= $1", "c.created_at < $2"];
  for (const key of ["category", "priority", "status"] as const)
    if (filters[key]) complaint.push(`c.${key} = ${bind(filters[key]!)}`);
  // No citizen/private columns are projected except name for complaint-detail reports.
  const cte = `WITH poles AS (
    SELECT p.id,p.pole_code,p.zone,p.ward,p.street,p.operational_status,p.deleted_at
    FROM light_poles p WHERE ${location.join(" AND ") || "true"}
  ), filtered AS (
    SELECT c.id,c.complaint_code,c.pole_id,c.category,c.priority,c.status,c.citizen_name,c.created_at,c.resolved_at,
      p.pole_code,p.zone,p.ward,p.street,p.deleted_at
    FROM complaints c JOIN poles p ON p.id=c.pole_id WHERE ${complaint.join(" AND ")}
  )`;
  return { window, values, cte };
}
type Group = { zone: string; ward: string; totalPoles: number; total: number; open: number; inProgress: number; resolved: number; high: number; emergency: number };
type Distribution = { kind: string; name: string; count: number };
type Cell = string | number | null;
const col = (label: string, type: "text" | "number" | "date" = "text") => ({ label, type });
function table(title: string, columns: ReportTable["columns"], rows: Cell[][]): ReportTable {
  return { title, columns, rows: rows.map(cells => ({ cells })), total: rows.length, page: 1, size: rows.length };
}
export type ReportCapture = { view: ReportView; tables: Record<ReportSection, ReportTable> };
export async function captureReport(filters: ReportFilters, generatedAt = new Date()): Promise<ReportCapture> {
  const { window, cte, values } = reportScope(filters, generatedAt);
  const client = await pool.connect();
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    await client.query("SET LOCAL statement_timeout = '20s'");
    const { rows: [counts] } = await client.query(`${cte}
      SELECT (SELECT count(*)::int FROM poles) AS poles, (SELECT count(*)::int FROM filtered) AS complaints`, values);
    if (counts.poles > REPORT_LIMIT || counts.complaints > REPORT_LIMIT)
      throw new ReportError(`Selection exceeds ${REPORT_LIMIT.toLocaleString()} complaints or scoped poles. Narrow the dates, location or Pole ID and retry; no rows were truncated.`, 413);
    const { rows: [summary] } = await client.query(`${cte}
      SELECT count(*)::int AS total,
      (SELECT count(*)::int FROM poles WHERE deleted_at IS NULL) AS "totalPoles",
      count(*) FILTER (WHERE status='Open')::int AS open,
      count(*) FILTER (WHERE status='In Progress')::int AS "inProgress",
      count(*) FILTER (WHERE status='Resolved')::int AS resolved,
      count(*) FILTER (WHERE priority='Emergency')::int AS emergency,
      count(*) FILTER (WHERE status<>'Resolved')::int AS pending,
      count(*) FILTER (WHERE priority='Emergency' AND status<>'Resolved')::int AS "unresolvedEmergency",
      count(*) FILTER (WHERE status='Resolved' AND (resolved_at IS NULL OR resolved_at<created_at))::int AS excluded,
      avg(extract(epoch FROM (resolved_at-created_at))/3600) FILTER (WHERE status='Resolved' AND resolved_at>=created_at)::float8 AS average,
      min(extract(epoch FROM (resolved_at-created_at))/3600) FILTER (WHERE status='Resolved' AND resolved_at>=created_at)::float8 AS fastest,
      max(extract(epoch FROM (resolved_at-created_at))/3600) FILTER (WHERE status='Resolved' AND resolved_at>=created_at)::float8 AS longest
      FROM filtered`, values);
    const { rows: wards } = await client.query<Group>(`${cte}, inventory AS (
      SELECT zone,ward,count(*) FILTER (WHERE deleted_at IS NULL)::int AS "totalPoles" FROM poles GROUP BY zone,ward
    ), grouped AS (
      SELECT zone,ward,count(*)::int AS total,
      count(*) FILTER (WHERE status='Open')::int AS open,
      count(*) FILTER (WHERE status='In Progress')::int AS "inProgress",
      count(*) FILTER (WHERE status='Resolved')::int AS resolved,
      count(*) FILTER (WHERE priority='High')::int AS high,
      count(*) FILTER (WHERE priority='Emergency')::int AS emergency
      FROM filtered GROUP BY zone,ward
    ) SELECT i.zone,i.ward,i."totalPoles",coalesce(g.total,0) AS total,coalesce(g.open,0) AS open,
      coalesce(g."inProgress",0) AS "inProgress",coalesce(g.resolved,0) AS resolved,
      coalesce(g.high,0) AS high,coalesce(g.emergency,0) AS emergency
      FROM inventory i LEFT JOIN grouped g USING(zone,ward)
      WHERE i."totalPoles">0 OR g.total>0 ORDER BY i.zone,i.ward`, values);
    const { rows: distributions } = await client.query<Distribution>(`${cte}
      SELECT 'priorities' AS kind,priority AS name,count(*)::int AS count FROM filtered GROUP BY priority
      UNION ALL SELECT 'statuses',status,count(*)::int FROM filtered GROUP BY status
      UNION ALL SELECT 'categories',category,count(*)::int FROM filtered GROUP BY category`, values);
    const { rows: trends } = await client.query<{ name: string; count: number }>(`${cte}, actual AS (
      SELECT (created_at AT TIME ZONE 'UTC')::date AS day,count(*)::int AS count FROM filtered GROUP BY 1
    ) SELECT to_char(d.day,'YYYY-MM-DD') AS name,coalesce(a.count,0)::int AS count
      FROM generate_series($1::timestamptz AT TIME ZONE 'UTC',($2::timestamptz AT TIME ZONE 'UTC')-interval '1 day',interval '1 day') d(day)
      LEFT JOIN actual a ON a.day=d.day::date ORDER BY d.day`, values);
    const { rows: complaints } = await client.query(`${cte}
      SELECT complaint_code,pole_code,ward,zone,street,category,priority,citizen_name,created_at,status,
      CASE WHEN status='Resolved' THEN resolved_at END AS resolved_at,deleted_at IS NOT NULL AS archived
      FROM filtered ORDER BY created_at DESC,id DESC`, values);
    const { rows: poles } = await client.query(`${cte}, grouped AS (
      SELECT pole_id,count(*)::int AS total,count(*) FILTER (WHERE status='Open')::int AS open,
      count(*) FILTER (WHERE status='Resolved')::int AS resolved,max(created_at) AS latest
      FROM filtered GROUP BY pole_id
    ) SELECT p.pole_code,p.zone,p.ward,p.street,coalesce(g.total,0) AS total,coalesce(g.open,0) AS open,
      coalesce(g.resolved,0) AS resolved,g.latest,p.operational_status,p.deleted_at IS NOT NULL AS archived
      FROM poles p LEFT JOIN grouped g ON p.id=g.pole_id
      WHERE p.deleted_at IS NULL OR g.total>0 ORDER BY p.pole_code`, values);
    await client.query("COMMIT");
    const percentage = (resolved: number, total: number) => total ? resolved / total * 100 : null;
    const iso = (d: Date | null) => d?.toISOString() ?? null;
    const distribution = (kind: string, names: string[]) => names.map(name => ({
      name, count: distributions.find(d => d.kind === kind && d.name === name)?.count ?? 0,
    }));
    const priorityPoints = distribution("priorities", priorities);
    const statusPoints = distribution("statuses", statuses);
    const categoryPoints = distribution("categories", categories);
    const performance = [
      { label: "Total resolved complaints", value: summary.resolved },
      { label: "Average resolution (hours)", value: summary.average },
      { label: "Fastest resolution (hours)", value: summary.fastest },
      { label: "Longest resolution (hours)", value: summary.longest },
      { label: "Excluded missing/invalid resolution timestamps", value: summary.excluded },
      { label: "Pending (Open + In Progress)", value: summary.pending },
      { label: "Unresolved Emergency complaints", value: summary.unresolvedEmergency },
    ];
    const tables: Record<ReportSection, ReportTable> = {
      complaints: table("Complaint Summary", [
        col("Reference"), col("Pole ID"), col("Ward"), col("Zone"), col("Street"), col("Category"), col("Priority"),
        col("Citizen name (admin only)"), col("Submitted (UTC)", "date"), col("Current status"),
        col("Actual resolution (UTC)", "date"), col("Pole registration"),
      ], complaints.map(r => [r.complaint_code,r.pole_code,r.ward,r.zone,r.street,r.category,r.priority,r.citizen_name,
        iso(r.created_at),r.status,iso(r.resolved_at),r.archived ? "Archived" : "Registered"])),
      wards: table("Ward-wise Report", [
        col("Zone"), col("Ward"), col("Registered poles (location scope)", "number"), col("Complaints", "number"),
        col("Open", "number"), col("In Progress", "number"), col("Resolved", "number"), col("High", "number"),
        col("Emergency", "number"), col("Resolution %", "number"),
      ], wards.map(r => [r.zone,r.ward,r.totalPoles,r.total,r.open,r.inProgress,r.resolved,r.high,r.emergency,percentage(r.resolved,r.total)])),
      priorities: table("Priority-wise Report", [col("Priority"),col("Complaints","number")], priorityPoints.map(r => [r.name,r.count])),
      statuses: table("Status-wise Report", [col("Current status"),col("Complaints","number")], statusPoints.map(r => [r.name,r.count])),
      categories: table("Category-wise Report", [col("Category"),col("Complaints","number")], categoryPoints.map(r => [r.name,r.count])),
      poles: table("Pole-wise Report", [
        col("Pole ID"),col("Zone"),col("Ward"),col("Street"),col("Complaints","number"),col("Open","number"),col("Resolved","number"),
        col("Latest matching submission (UTC)","date"),col("Current operational status"),col("Pole registration"),
      ], poles.map(r => [r.pole_code,r.zone,r.ward,r.street,r.total,r.open,r.resolved,iso(r.latest),r.operational_status,r.archived ? "Archived (not inventory)" : "Registered (location scope)"])),
      resolution: table("Resolution Performance", [col("Zone"),col("Ward"),col("Resolved","number"),col("Total complaints","number"),col("Resolution %","number")],
        wards.map(r => [r.zone,r.ward,r.resolved,r.total,percentage(r.resolved,r.total)])),
    };
    return {
      tables,
      view: {
        captureId: "", generatedAt: generatedAt.toISOString(), expiresAt: new Date(generatedAt.getTime() + 15 * 60000).toISOString(),
        from: window.from, to: window.to, timezone: "UTC",
        scope: `${scope} Inventory uses only location/Pole ID filters. All complaint metrics use every applied filter. Null percentages mean no matching complaints; null durations mean N/A. Durations use only current valid resolution timestamps.`,
        filters, limit: REPORT_LIMIT, performance,
        metrics: [
          { label: "Total Light Poles (location scope)", value: summary.totalPoles },
          { label: "Total Complaints", value: summary.total }, { label: "Open", value: summary.open },
          { label: "In Progress", value: summary.inProgress }, { label: "Resolved", value: summary.resolved },
          { label: "Emergency", value: summary.emergency },
          { label: "Resolution Percentage", value: percentage(summary.resolved,summary.total) },
        ],
        charts: [
          { title: "Complaints by ward", kind: "bar", points: wards.map(r => ({ name: `${r.zone} / ${r.ward}`, count: r.total })) },
          { title: "Complaints by status", kind: "pie", points: statusPoints },
          { title: "Complaints by priority", kind: "bar", points: priorityPoints },
          { title: "Complaints by category", kind: "bar", points: categoryPoints },
          { title: "Submission trends (UTC)", kind: "line", points: trends },
          { title: "Ward resolution percentage", kind: "percentage", points: wards.map(r => ({ name: `${r.zone} / ${r.ward}`, count: percentage(r.resolved,r.total) })) },
        ],
        table: pageTable(tables.complaints, 1, 25, 8, "desc"),
      },
    };
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally { client.release(); }
}
export function pageTable(source: ReportTable, page: number, size: number, sort: number, direction: "asc" | "desc"): ReportTable {
  if (sort >= source.columns.length) throw new ReportError("Choose a column in this report to sort.");
  const rows = source.rows.map((row, index) => ({ row, index })).sort((a,b) => {
    const x = a.row.cells[sort], y = b.row.cells[sort];
    const order = x == null ? (y == null ? 0 : 1) : y == null ? -1
      : typeof x === "number" && typeof y === "number" ? x-y : String(x).localeCompare(String(y), "en");
    return (direction === "desc" ? -order : order) || a.index-b.index;
  }).slice((page-1)*size,page*size).map(x => x.row);
  return { ...source, rows, page, size };
}
