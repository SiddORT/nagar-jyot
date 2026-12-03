# GIS map and ward analytics

## Routes and contracts

- `/admin/map`: complete, non-paginated GIS inventory projection.
- `/admin/analytics`: ward analytics with six Recharts visualizations.
- `/admin/gis-map` and `/admin/ward-analytics`: compatible redirects preserving query parameters.
- `GET /api/admin/gis`: Pole ID search and combined zone, ward, street, operational status, category, priority, complaint status filters. Complaint predicates match the same complaint; popup lifetime counts and urgency do not change with these filters.
- `GET /api/admin/gis/options`: non-archived inventory geography and filter choices.
- `GET /api/admin/analytics`: `period=today|7d|30d|90d|custom`, optional custom `from`/`to`, and `bucket=daily|monthly`. Custom dates must be valid, ordered, inclusive calendar dates, at most 3660 days.

All three APIs require the existing administrator session, return private/noncacheable responses and exclude citizen details, attachment references, remarks and history.

## Definitions

- Inventory and map: non-archived poles only. Invalid or missing stored coordinates are omitted and counted, never invented.
- Analytics: all complaints, including those on archived poles. This matches existing complaint-list drilldown scope and preserves history. Ward labels use the pole's current ward, as does the existing complaint listing.
- Reporting timezone: **UTC**, matching the complaint module. Inclusive date choices become `[from 00:00 UTC, day after to 00:00 UTC)`. Presets include today.
- Complaint metrics use **submission date** and **current status**, not status as of a historical date.
- Resolution percentage: current Resolved / complaints submitted in the period × 100; zero for an empty denominator (UI labels no complaints).
- Pending: Open + In Progress. Open count excludes In Progress.
- Emergency and High metrics count those priorities regardless of current status; unresolved Emergency is separately reported.
- Pole counts are independent of complaint dates.
- Marker precedence: unresolved Emergency, unresolved High, remaining In Progress, remaining Open Low/Medium, only resolved, no complaints. The last two grey cases (Open and no complaints) have distinct icons and labels.
- Latest complaint uses submission timestamp descending, then ID descending; it is independent of the unresolved complaint that determines marker urgency.
- Insights report all positive-count tied leaders; empty groups produce no leader.

Counts are preaggregated from PostgreSQL current complaint rows without history joins or per-pole calls. Analytics reads use one repeatable-read, read-only snapshot. Geography options come from pole values, not a duplicate ward model.

## Verification and database application

Completed before the request to exclude further testing:

- `pnpm --filter @workspace/api-spec run codegen`
- `pnpm run typecheck`
- `pnpm --filter @workspace/scripts exec tsx src/test-gis-analytics.mjs --seed-browser`: **98 API/database assertions passed**.
- `pnpm --filter @workspace/scripts exec tsx src/test-admin-complaints.mjs`: **82 assertions passed**.
- `pnpm --filter @workspace/scripts exec tsx src/test-light-poles.mjs`: passed.

The GIS suite covers inventory larger than one listing page, zero/multiple complaints, marker precedence, latest-versus-urgent and latest timestamp ties, same-complaint predicates, lifetime popup counts, geographic/status/search filters, archives, independent PostgreSQL aggregate comparisons, UTC midnight boundaries, presets, zero categories/time buckets, monthly buckets, privacy and authentication. Missing, invalid and NaN coordinates are simulated with transaction-local temporary tables, without altering real registered assets.

The exact parameterized map query was inspected with `EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)` on development fixtures: nested-loop top node, approximately 0.13 ms on the small development dataset. This is not a production-scale performance claim.

**Indexes:** no new GIS/analytics index migration. Existing inventory and complaint indexes were sufficient for the inspected plan.

The development database was missing the already-merged complaint-management prerequisite. Existing `lib/db/migrations/0002_admin_complaint_management.sql` was applied explicitly through its existing migration script in development. No production migration or deployment was run.

The remaining authenticated browser pass was cancelled at the user's request. Signed-in map/chart rendering, browser interactions and responsive behavior therefore remain **not browser-verified**. A basic unauthenticated preview capture confirmed the administrator route retains the sign-in gate. The final small URL-search debounce adjustment was not rechecked after the request to exclude further tests.

All GIS browser fixtures were removed with the owned-fixture cleanup mode. No real assets were edited for GIS tests.

Reusable regression script: `pnpm --filter @workspace/scripts run test:gis-analytics`. It creates unique owned fixtures and removes them; `--seed-browser` intentionally keeps them until `--cleanup-browser`.
