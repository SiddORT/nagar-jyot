# Citizen complaint registration

## Scope and navigation

- Public: `/complaint`, `/complaint/:poleId` (permanent printed **pole code**).
- Existing `/pole/:code` destinations and QR associations are unchanged. Active, non-archived pole pages link to registration; other statuses explain why they cannot accept new complaints.
- Legacy `/complaint/register?poleId=CODE` remains supported.
- Existing home, gallery, login and administrator routes remain in place.
- `/track` supports privacy-limited lookup by reference and full registered mobile number.
- Administrator management is now implemented; see [Administrator complaint management](admin-complaint-management.md).

## Database migration

The project previously used Drizzle schema push rather than a migration journal. Do not recreate or destructively synchronize the database.

For development, using the existing configured `DATABASE_URL`:

```sh
node scripts/src/apply-complaint-migration.mjs
```

This first runs `lib/db/migrations/0000_pole_status_baseline.sql`, adding only the two nullable audit columns already expected by the existing pole-status code if missing. It then runs `lib/db/migrations/0001_citizen_complaints.sql`, an additive, rerunnable SQL transaction creating `complaints`, `complaint_attachments`, `complaint_photo_staging`, their sequences, constraints and indexes. Existing poles, operational status/history, sessions and administrator data are untouched. Apply this SQL through the approved migration process for any other environment before running the updated API. This task did not deploy or modify a production database.

Drizzle definitions mirror the SQL. Use this migration for an existing schema-push baseline; do not introduce a new baseline or run `push-force`.

References use the complaint primary-key PostgreSQL sequence and a database-server year default, with a stored generated `CMP-<year>-<at least five digits>` column. References never depend on a count or maximum. Sequence gaps after rollback are normal; numbering does not reset each year. The database's configured timezone determines the year.

Complaints have a pole FK, requested category/priority, immutable initial `Open` status, contact details, optional **paired supplementary GPS**, UUID idempotency key, normalized payload hash, and timestamps. Attachments are one per complaint with private key, verified type, byte count, dimensions and creation time. Files are not stored in PostgreSQL.

## Private durable photos

Uses built-in Replit App Storage (GCS-backed), not a deployment filesystem or an external third-party account. Development storage was configured during implementation. Required server configuration:

- `PRIVATE_OBJECT_DIR`: private bucket/prefix supplied by App Storage setup.
- Replit sidecar signing access, using the official App Storage signed-object protocol exclusively on the server.
- `DEFAULT_OBJECT_STORAGE_BUCKET_ID` and `PUBLIC_OBJECT_SEARCH_PATHS` are also created by App Storage setup, but this module does not serve the public prefix.

Ensure the intended environment has its App Storage private directory configured and sidecar access before using photo submission. There are **no public attachment routes, directory listings, browser presigned upload URLs, contact reads or complaint lists**. The sole public complaint read is the minimal verified lookup documented below. A missing/failing store returns an explicit error and does not silently discard the photo or fall back to local files. No citizen authentication was added: the specification explicitly requires anonymous registration. The general-purpose authenticated upload templates are not mounted.

The server accepts one multipart image <=5 MiB, JPEG (`.jpg` uses `image/jpeg`), PNG or WebP, matching actual decoded type, at most 20 megapixels and non-animated. Sharp fully decodes and re-encodes it, removing embedded metadata including EXIF GPS. Re-encoded output must also fit 5 MiB. User filenames are never used as keys.

A committed staging ledger is created before storage writes. Failed transactions attempt object deletion; failed deletions and uncertain COMMIT outcomes remain queued. Startup and hourly reconciliation remove unattached objects older than 24 hours, 100 per pass; attached objects are preserved. Keep the API running for periodic cleanup. Files remain private and survive app restarts independently of the deployment filesystem. The photo upload occurs server-side so arbitrary bytes cannot bypass validation into permanent attachments.

## Public API contract

Source: `lib/api-spec/openapi.yaml`; regenerate with:

```sh
pnpm --filter @workspace/api-spec run codegen
```

- `GET /api/complaint-poles/options?zone=&ward=&street=&search=` — active, non-archived location choices. Wards need zone; streets need zone and ward; pole choices need all three. Pole search is literal, case-insensitive, bounded to 100 matches; narrow by printed code if needed. Responses use allowlists.
- `GET /api/complaint-poles/:code` — eligible public pole details only; 404 unknown, 409 inactive/maintenance, 410 archived.
- `POST /api/complaints` — multipart form with `poleCode`, `category`, `priority`, `remarks`, `citizenName`, `mobile`, optional `email`, paired `citizenLatitude`/`citizenLongitude`, optional `photo`.
  - Headers: `Idempotency-Key: <UUID>` and `X-LightTrack-Request: complaint`.
  - Same-origin/fetch-site checks mirror the existing API's proxy-aware approach. No permissive CORS is enabled; the custom header prevents cross-site simple-form submissions.
  - Per-process/IP limit: 20 attempts/15 minutes, checked before multipart decoding/storage. All attempts count. Deployment-level shared rate limits are a separate hardening option for multiple replicas.
  - Existing JSON limit remains 8 KiB. Multipart has one-file, per-field, part-count, and file-size limits; server request and header timeouts bound slow uploads.
  - Mobile removes whitespace, parentheses, dots and hyphens, accepting ten local digits or `+` and 7–15 international digits, first digit nonzero. Optional email is validated; text is trimmed and bounded. GPS is optional and never replaces official pole coordinates.
  - Server rechecks eligibility with a row lock inside the complaint transaction. It does not change pole status or automatically escalate citizen-requested priority.
  - PostgreSQL advisory transaction locks and unique UUID/reference constraints serialize retries and parallel submissions across processes.
  - Identical normalized details and original photo bytes return the original confirmation even if the pole later becomes ineligible. Changed payload under the same key returns 409.
  - A 200 response contains only `reference`, `poleCode`, `category`, `priority`, `createdAt`, `status`. A reference or UUID alone cannot retrieve a complaint.
  - Validation errors may include `fields: {fieldName: string[]}`. Contact values, request bodies, multipart data, SQL errors and private object keys are not logged by submission handlers.

## Visual theme

Complaint registration inherits Nagarjyot's central semantic theme: pale gray workspace, white softly
rounded cards, subtle borders, charcoal headings and clean sans-serif body copy. The approved reference
uses peach `#F29F67` and charcoal `#1E1E2C`, with blue `#3B8FF3`, teal `#34B1AA` and yellow `#E0B50F`
supporting accents. Peach controls have charcoal text; small accent text uses accessible darker variants.
Public navigation is light, consistent with the administrator shell and login. This visual direction
supersedes earlier official palettes and dark-sidebar guidance. Status, validation, and failure messages retain their
text labels and icons rather than depending on colour alone. Third-party map tiles, uploaded photos,
and black/white QR matrices are not recoloured.

## Client retries and privacy

The browser keeps the UUID, frozen payload and photo only in component memory. While pending or after an uncertain network/server result, the form locks and offers **Retry same submission** using exactly the same key and payload. A synchronous guard prevents double clicks from generating parallel keys. Leaving/reloading the page loses that memory; a before-unload warning is shown while pending or uncertain. Explicitly unlocking for a new submission warns about duplicate risk. Do not place PII or retry data in URLs, localStorage or sessionStorage.

Confirmation renders only the successful server response. Save the reference before navigating away. Contact fields are not retained on the confirmation screen.

## Privacy-limited tracking

`POST /api/complaints/lookup` accepts JSON `{ "reference": "CMP-2026-00001", "mobile": "9876543210" }`.
It requires both values in the body; query parameters, extra fields, arrays, invalid
types, malformed references, invalid mobiles and unsupported methods are rejected.
Raw fields are bounded to 40 characters each; the tracking-only JSON parser is capped
at 1 KiB. It is mounted before the general parser so decoding failures also receive
noncacheable responses and the IP attempt limit. Non-POST methods return 405 and
`Allow: POST`; the endpoint has no public GET equivalent.

Reference matching is exact and case-sensitive after trimming surrounding whitespace.
Mobile matching uses the **same server normalization as registration**: trim and remove
whitespace, parentheses, dots and hyphens; accept ten local digits or `+` followed by
7–15 international digits beginning with a nonzero digit. It does not infer country
codes or equate local and international representations. Registration stores this
normalized value; old saved references and normalized mobiles need no migration.
The registration form, confirmation reference and existing `/track` link remain unchanged.

**Security limitation:** reference plus full mobile is knowledge-based verification,
not proof of phone ownership. Registration does not verify ownership. Anyone knowing
both can see the minimal status. Do not describe this as authentication or OTP verification.
No accounts, SMS/OTP, email verification or notifications were introduced.

The parameterized ORM query joins the existing complaint and pole and selects only
`reference`, `poleCode`, `createdAt`, `status`. A second strict response allowlist
validates the output. No names, contact values, citizen GPS, descriptions, internal
remarks, resolution/reopening reasons, teams, administrator identity, audit records,
attachment metadata, private photos, object keys or signed URLs are selected or returned.
There is no tracking table or copied state. Each new lookup reads the current record;
the response supports `Open`, `In Progress`, `Resolved`, and reopened `Open`.
Unknown reference and incorrect mobile both return identical 404 JSON:
`{"error":"No matching complaint found. Check the reference and registered mobile number."}`.
No phone number is echoed, including error responses.

All responses (including parser/method/limit failures) use `Cache-Control: no-store, private`
and `Pragma: no-cache`. All attempts count toward 60 requests per IP per 15 minutes,
including malformed inputs. Validated references also have a shared-across-IPs budget
of 10 attempts per reference per 15 minutes; rotating references cannot evade the IP budget.
429 includes `Retry-After`. Reference limiter keys are SHA-256 digests, never phone numbers.
These limits use per-process in-memory stores with automatic expiration; restarts reset
them, and multiple replicas do not share budgets. Use a shared store or upstream controls
before horizontal scaling. A targeted attacker can temporarily exhaust a reference's
budget; the small response allowlist limits the consequences of credential guessing but
does not make sequential references secret or provide phone ownership.

The request logger omits bodies/headers and replaces tracking URLs, including queries
and attempted subpaths, with the fixed endpoint path. Database and decoding errors
never log original exception objects or credentials. Unexpected database/schema/status
failures return a generic retryable 503 rather than a private row or SQL error.
Any infrastructure/access logging outside this app must likewise avoid bodies and
query credentials; clients must never put lookup credentials in URLs.

The UI calls the generated POST helper directly with `cache: no-store`, rather than
putting credentials/results in the shared React Query cache. Values live only in
component memory, never browser storage, URLs or persisted navigation state. Editing
either field, clearing details, starting any lookup (even invalid), or unmounting aborts
the old request and invalidates its response generation, preventing late results from
restoring cleared information. Pending, field errors, generic no-match, rate limits,
retryable failures and minimal results have accessible labels/focus handling.
The public layout/theme and registration behavior are not redesigned.

### Tracking verification and integration boundary

```sh
pnpm --filter @workspace/scripts run test:complaint-tracking
# To inspect credential-safe production-format logs:
NODE_ENV=production pnpm --filter @workspace/scripts exec tsx src/test-complaint-tracking.mjs > /tmp/tracking-check.log 2>&1
```

Tests create/delete only labelled fixtures. They run the real app on an ephemeral
test listener, exercise HTTP validation/normalization, identical no-match behavior,
field allowlists (including a private attachment fixture), malformed/oversized JSON,
POST-only behavior, no public lists/photos, cache headers, both limit layers, safe
503 responses, and fresh reads after persisted changes. Session-local temporary
tables additionally exercise the **production reader** against persisted
Open → In Progress → Resolved → Open transitions without altering shared constraints
or real records. This is reader verification, **not** administrator workflow verification.

The default tracking command also captures real production-format logs and asserts
that query credentials, malformed JSON credentials and simulated SQL secrets are absent.

The current branch's complaint database constraint still allows only `Open`, and no
administrator complaint routes are mounted. The separate administrator module owns
its lifecycle migration, mandatory resolution remarks and reopening reason rules.
After that module is merged, run a fixture-only submission → administrator In Progress
→ Resolved (mandatory remarks) → reopened Open (mandatory reason) → public fresh lookup
check, asserting the same four-field response after every transition. Do not change
administrator authorization or shared schema in the tracking task to simulate completion.

Verified for this tracking change: root typecheck; tracking privacy checks; existing
public-pole regression script; all 65 registration checks including real private uploads;
mobile-width `/track` screenshot with no browser errors. Production-format tracking logs
were checked for malformed-body and database-error credential leakage and contained none.
Interactive browser result/reset/retry states were inspected in code, not browser-driven;
the screenshot confirms the initial mobile form only. Full administrator lifecycle
integration remains blocked as above. No production deployment or real complaint changes.

Tracking implementation files: `artifacts/api-server/src/routes/complaint-tracking.ts`,
`src/lib/complaint-tracking.ts`, `src/lib/mobile.ts`, `src/app.ts`; existing registration
validation reuses the mobile helper. UI: `artifacts/lighttrack/src/pages/track.tsx`,
plus obsolete tracking-copy corrections in `src/pages/home.tsx` and
`src/components/public/layout.tsx`. Contract: `lib/api-spec/openapi.yaml` and regenerated
client/Zod output. Tests: `scripts/src/test-complaint-tracking.mjs`.

## Verification commands and coverage

```sh
pnpm run typecheck
node scripts/src/test-lighttrack-theme.mjs
node scripts/src/test-public-poles.mjs
node scripts/src/test-light-poles.mjs
pnpm --filter @workspace/scripts exec tsx src/test-complaints.mjs
pnpm --filter @workspace/scripts exec tsx src/test-complaint-photo-edges.mjs
# Optional explicit restart check:
pnpm --filter @workspace/scripts exec tsx src/test-complaint-storage-persistence.mjs seed
# Restart the managed API workflow, then:
pnpm --filter @workspace/scripts exec tsx src/test-complaint-storage-persistence.mjs verify
```

Complaint integration checks create/delete only their own clearly labelled fixtures. They exercise normalization and limits, all 28 category/priority combinations in parallel, unique references, identical/mismatched concurrent retries, eligibility changes and locking, rollback after attachment failure, storage failure/orphan cleanup, cascading options, private-field allowlists, same-origin/UUID checks, real durable uploads for JPEG/PNG/WebP, spoofed/disallowed/corrupt/oversized images, paired GPS, and rate limiting. The test intentionally exhausts its development IP rate-limit window; restart the API or wait 15 minutes before manually submitting from that same IP. It deletes its real uploaded test files afterward.

Browser-only checks and actual results belong in the final handoff; the commands above describe available checks, not a claim that every check has run.

## Results verified in development

- Workspace `pnpm run typecheck`: passed across shared libraries, API, web, mockup sandbox and scripts.
- Existing public-pole and light-pole integration scripts: passed, including authentication, all pole status transitions, private audit context, immutable QR associations and QR downloads.
- Complaint integration script: **65 assertions passed**, including all 28 category/priority combinations, parallel unique references and idempotent retries, transactional eligibility locking, real JPEG/PNG/WebP private uploads, rejection cases, cleanup, privacy and rate limits.
- Supplemental image checks: embedded metadata was stripped; animated WebP and >20-megapixel images were rejected.
- Explicit storage persistence probe: object bytes and committed PostgreSQL staging metadata survived restarting the API; anonymous direct object reads were denied. The probe was deleted afterward.
- Browser: public navigation, partial-form errors, QR-prefilled/invalid-code entry, keyboard priority selection, 2,000-character limit, simulated GPS denial, and desktop/402px layout passed. Manual cascading selection initially exposed a native-select replacement crash; keeping selects mounted during loading fixed it, and the same tester rechecked only that flow at both widths.
- Browser: a server-successful submission with an intentionally dropped response locked the form; retry returned the original confirmation. PostgreSQL contained exactly one matching complaint. Tracking showed the explicit unavailable notice.
- Browser: page-generated PNG selection, single preview, replacement and removal passed at 402px. Contact data was absent from URLs, localStorage and sessionStorage.
- Not physically verified: a device camera, the real OS file chooser, and a real GPS permission grant. GPS denial was simulated; actual image decoding/storage was independently covered through the API. The map loaded in the preview; its tile-error fallback was implemented but not tested by forcing a tile outage.

## Main changed files

- Public routes and registration: `artifacts/lighttrack/src/App.tsx`, `src/pages/complaint-register.tsx`, `src/components/complaint/complaint-map.tsx`.
- Public integration/copy: `src/pages/public-pole.tsx`, `src/pages/home.tsx`, `src/pages/track.tsx`, `src/components/public/layout.tsx` in the same web artifact.
- API: `artifacts/api-server/src/routes/complaints.ts`, `src/lib/complaints.ts`, `src/lib/complaint-validation.ts`, `src/lib/complaint-storage.ts`, plus router/startup/error-handler wiring.
- Database: `lib/db/src/schema/complaints.ts`, `complaint-attachments.ts`, schema exports, and the two additive SQL migrations.
- Contracts: `lib/api-spec/openapi.yaml` and regenerated React client/Zod validators and types. The validator package includes DOM types because generated multipart schemas reference Node's available `Blob` global.
- Checks/setup: the complaint migration runner and three `test-complaint*.mjs` scripts in `scripts/src/`; this guide and `replit.md`.
