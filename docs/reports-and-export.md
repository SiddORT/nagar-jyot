# Nagarjyot Reports & Export

## Scope and access

The existing `/admin/reports` route is inside the administrator shell. All
`/api/admin/reports/*` routes verify the existing administrator session and role
on the server. Responses, including failures and downloads, are private/no-store.
No public report route exists.

Reports reuse the merged complaint lifecycle, `resolved_at`, immutable history,
pole associations, existing enum values and analytics UTC window calculation.
No migration or new database table was needed. Existing creation-date, pole and
location indexes are retained; no production database operation was performed.

- Submission ranges use UTC inclusive calendar dates with half-open PostgreSQL
  timestamp boundaries. Today, 7/30/90 days, calendar month, previous calendar
  month and validated custom ranges are supported. “This month” includes the
  entire current calendar month; generation time identifies the observation.
- All complaint predicates apply to the same complaint. Pole location/Pole ID
  predicates are combined with them. Pole IDs are exact matches.
- Registered inventory uses location/Pole ID only and excludes archived poles.
  Complaint dates/categories/priorities/statuses do not reduce that inventory.
- Historical complaints on archived poles remain reportable; detail rows
  identify archived poles. Ward groups use the pair **zone, ward**, not a
  duplicate location model or ambiguous ward name alone.
- Status is current. Resolution percentage is current Resolved / matching
  submissions, not a historical completion-rate measure. A zero denominator
  produces null, displayed as N/A.
- Durations use current Resolved records with actual `resolved_at >= created_at`.
  Missing/invalid timestamps are explicitly excluded and counted. Reopened
  complaints are pending; history and `updated_at` do not supply resolution dates.
- The merged schema requires resolution timestamps for current resolved records.
  Defensive handling of legacy missing timestamps remains in report SQL.

## Captures, pagination and limits

`POST /api/admin/reports/preview` takes `ReportFilters`. A repeatable-read,
read-only PostgreSQL transaction captures all seven report selections plus
aggregates and zero-filled daily trend buckets. The response contains generated
time, exact dates/filters, statistics, six chart datasets and a first complaint
page. Draft edits do not change the applied report until Apply. Apply/Reset
replace the capture and reset table pagination and sorting.

`GET /api/admin/reports/page` accepts `captureId`, `section`, `page`, `size`,
`sort` (zero-based column index) and `direction`. Page size is bounded at 100.
Sorting uses a stable original-row tie-breaker. Counts and aggregations are
performed in PostgreSQL without attachment/history joins or per-pole queries.
Detail pages are served from the immutable captured selection, never a changing
database result.

Each capture permits at most **10,000 complaints and 10,000 scoped poles**.
Larger selections fail with 413 before detail generation; no silent truncation
occurs. Narrowing dates alone does not reduce location-scoped pole inventory.
There is a 20-second database statement timeout, a per-IP limit of 12 capture
requests per minute, and bounded memory capacity (25 global / 8 per session).
Capacity exhaustion returns 429 rather than silently evicting a live preview.

Captures expire after **15 minutes**, or on server restart. They are
session-bound, never public/static assets or persistent browser storage.
Expired/missing/wrong-session captures return 410 with an explicit refresh path.
Refresh intentionally generates a new observation whose values may differ.
Logout clears server captures and existing React Query logout handling clears
client caches; leaving Reports also clears capture/page caches.

## Exports and privacy

`GET /api/admin/reports/download?captureId=…&section=…&format=…` exports the
**complete selected report**, not the currently visible table page:

- `xlsx`: real ExcelJS workbook, metadata sheet, formatted/frozen headers,
  widths, literal string values and typed UTC date cells. Resolution reports
  also include a ward worksheet.
- `pdf`: PDFKit A3 landscape paginated tables, Nagarjyot branding, filters,
  summaries, generation metadata, page numbers and applicable chart summaries.
  Bundled OFL Noto Sans Devanagari font supports Latin/Devanagari content.
- `csv`: UTF-8 BOM, quoted/escaped cells and spreadsheet-formula protection,
  including control/whitespace-prefixed formula values.
- `html`: isolated, escaped full-data printable document with metadata, chart
  summaries, repeating table headers and landscape print styling. It has no app
  navigation. Click its Print report control to open the browser print dialog.

Citizen name is present only in authorized complaint-detail table selections.
Phone, email, citizen coordinates, photos, storage paths, complaint remarks and
internal notes are never projected into reporting queries. Errors do not log
query parameters, SQL failures or captured personal data.

## Verification record

Before the user's instruction to stop testing, the following completed:

- `pnpm run typecheck` — passed across workspace libraries and artifacts.
- `pnpm --filter @workspace/scripts run test:reports` — **75 assertions passed**.
  Owned fixtures covered accurate PostgreSQL counts, UTC boundaries/presets,
  combined same-complaint predicates, independent inventory, archived poles,
  zone/ward grouping, history fan-out avoidance, actual/invalid/missing-duration
  semantics, reopened records, enum zeros, empty results, stable pagination,
  preview consistency after database edits, authorization/expired sessions,
  privacy, invalid input, CSV protection, parsed XLSX contents/typed dates, PDF
  text/page numbers, print HTML escaping and explicit oversize rejection.
- `pnpm --filter @workspace/scripts exec tsx src/test-admin-complaints.mjs` —
  **82 assertions passed**.
- `pnpm --filter @workspace/scripts exec tsx src/test-gis-analytics.mjs` —
  **100 checks passed**.
- `node scripts/src/test-light-poles.mjs` — passed.
- `node scripts/src/test-public-poles.mjs` — passed.
- `node scripts/src/test-lighttrack-theme.mjs` — passed.
- `node scripts/src/test-nagarjyot-branding.mjs` — passed.

The unauthenticated screenshot correctly displayed the login gate. A signed-in
browser pass was started but **stopped without a completed result**, following
the user's explicit “do not run any tests” instruction. Signed-in report
rendering, interactive downloads, the native print dialog and mobile layout
were therefore **not browser-verified**. No additional tests were run after
that instruction. The final small change exposing an always-visible Refresh
snapshot button was not retested, also in accordance with that instruction.

The report tests use isolated owned poles/complaints/administrators and the
existing development-only, locked audit-fixture cleanup helper. Temporary
browser fixtures can be created/removed with
`pnpm --filter @workspace/scripts exec tsx src/report-browser-fixture.mjs`
and the same command with `--cleanup`; fixture IDs are kept only in `/tmp`.
