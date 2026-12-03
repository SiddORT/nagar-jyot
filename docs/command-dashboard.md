# Smart City Command Centre

The existing authenticated Nagarjyot app serves the command centre at
`/admin/dashboard` and the compatible `/admin` entry. Reports remains owned by the
separate Reports module; the dashboard links to `/admin/reports` only.

## Shared contracts and scope

- Reuses `/api/admin/analytics`, `/api/admin/gis`, and `/api/admin/gis/options`.
  Analytics wards are now grouped by **zone and ward**, not ward name alone.
- Complaint date presets/custom bounds follow the shared inclusive UTC calendar
  submission window. Current status determines counts and resolution percentage.
  Archived assets' complaints remain included. Inventory is independent of dates.
- Operational = `Active`; Non-Operational = `Inactive` + `Under Maintenance`.
  Current inventory and map exclude archived assets.
- Map, latest complaints and attention alerts use labelled current/all-time scopes.
  GIS predicates match the same complaint while popup totals/urgency use lifetime
  complaints. Coordinate validation and marker precedence are unchanged.
- Long-pending is an age threshold, **not a municipal SLA**. Default seven elapsed
  days, configurable 1–365 days in the dashboard. Strictly older unresolved
  submissions qualify. Non-operational pole dates use `status_changed_at`, with
  missing dates explicitly unavailable.

## New protected reads

Both endpoints require existing server administrator authentication and return
`Cache-Control: no-store, private`, `Pragma: no-cache`, `Vary: Cookie`.

- `GET /api/admin/dashboard/operations?longPendingDays=7`: snapshot of current
  inventory totals and four alert groups. Each group includes an exact total,
  at most five oldest matching records and an exact filtered-list link.
  An individual record can legitimately belong to multiple alert groups.
- `GET /api/admin/dashboard/recent?search=...`: latest ten **matching** records,
  submission timestamp descending, then internal ID descending. Search covers
  reference, Pole ID, ward, street and category. Projection excludes citizen
  name/contact/GPS, remarks and attachment metadata.

No database replacement, schema migration or new indexes were introduced.
The existing pole/complaint indexes are retained. GIS regression checks inspect
the actual parameterized map query plan and print its observed runtime; this is
a small development-fixture observation, not a city-scale performance claim.
No production migrations or deployment were performed.

## Destination and cache changes

- `/admin/light-poles` initializes filters and pagination from URL state and
  supports `status=Non-Operational`; `?create=1` opens the existing pole form.
- `/api/admin/complaints` and its existing list UI support
  `statusGroup=unresolved` and `pendingBefore=<ISO timestamp>` for precise alert
  drilldowns. These filters are visible and clearable in the list.
- Existing pole/complaint mutations invalidate dashboard reads alongside shared
  GIS/analytics reads. Shell logout/session-expiry cache clearing is retained.
- Refresh refetches active sections without navigation. Each failed section has
  a stale/error state and retry; the header derives health from active queries.
  Failed reads do not replace data with zero counts. Complaint drilldowns are
  paused while a different reporting window is still loading or has failed.

## Verification commands

```sh
pnpm run typecheck
pnpm --filter @workspace/scripts run test:dashboard
pnpm --filter @workspace/scripts run test:gis-analytics
node --test artifacts/lighttrack/tests/pole-summary.test.mjs
node scripts/src/test-lighttrack-theme.mjs
```

Database/API scripts create and remove only their own fixtures. History teardown
uses the existing owner-allowlisted helper with an exclusive transaction lock;
application audit immutability remains enabled. Optional dashboard browser setup:

```sh
pnpm --filter @workspace/scripts exec tsx src/test-dashboard.mjs --seed-browser
# fixture identifiers are written to /tmp/dashboard-browser-fixture.json
pnpm --filter @workspace/scripts exec tsx src/test-dashboard.mjs --cleanup-browser
```

Read-only dashboard browser checks must use those owned fixtures for assertions,
never change unrelated records, and report any unverified interactions honestly.

### Completion verification record

Before the instruction to stop testing: the new dashboard database/API suite
passed 89 checks, the existing GIS/analytics suite passed 98 checks, root
typechecking passed, four inventory-summary checks passed, and the theme/QR
regression script passed. The basic unauthenticated screenshot rendered the
existing login gate.

Browser verification was then stopped at the user's request; no completed
signed-in browser verdict is claimed. No further tests or validation commands
were run after that instruction, including after the final small cache/UI edits.
Owned browser fixtures were removed, and both application services were restarted
successfully. The resulting startup logs showed the API and frontend serving.
