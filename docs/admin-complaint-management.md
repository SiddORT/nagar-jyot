# Administrator complaint management

## Application status and scope

Implemented in the existing LightTrack web and API artifacts. No replacement
authentication, complaint/pole/attachment/administrator tables or public
tracking implementation was introduced. All existing administrators have
citywide access, including reopening. Complaint changes never change the
associated pole's operational status, permanent code or QR destination.

- `/admin/complaints`: live citywide summary, filtered/paginated list.
- `/admin/complaints/:reference`: private detail, photograph preview, pole map,
  internal audit history, confirmed status/priority/team updates.
- `/admin`: existing shell and modules, live complaint cards, five recent
  complaints and View All Complaints.

## Migration and rollout

`lib/db/migrations/0002_admin_complaint_management.sql` is additive, transactional
and rerunnable. It replaces only the Open-only status constraint, adds
`assigned_team`, `resolved_at`, `resolved_by`, `version`, management indexes, and
`complaint_history`. It backfills only missing submission events at each
complaint's original creation timestamp as **System (submission backfill)**.
New submissions insert exactly one **Citizen** submission event in the same
transaction as the complaint and attachment. No existing contact values,
pole association or receipt identity are rewritten.

History uses complaint/administrator foreign keys, bounded values, a unique
partial submission index and an update/delete rejection trigger. No cascade
can silently delete history. Keep history when archiving poles.

Applied and rerun successfully in this task's development database:

```sh
pnpm --filter @workspace/scripts exec tsx src/apply-admin-complaint-migration.mjs
```

Workspace post-merge setup now applies the existing additive baseline and this
migration instead of invoking schema synchronization. The new runner and setup
refuse production mode. **No production migration or deployment was executed.**
For production, review the SQL, take the normal backup and apply it explicitly
through the approved migration process before starting the new API. Do not run
Drizzle push/push-force against this audit schema; SQL owns its immutability
trigger and backfill behavior.

## Protected API

All routes are under `/api/admin/complaints` and require the existing
`lighttrack_session` authenticated administrator cookie. Responses, including
authentication failures and photographs, are private/noncacheable. Mutations
accept only same-origin JSON, reject cross-site requests and reject extra body
properties (including supplied actors and timestamps).

| Method | Path suffix | Behavior |
| --- | --- | --- |
| GET | empty | Joined complaints list and filtered total |
| GET | `/options` | Zones/wards including archived poles, allowed categories/statuses/priorities and configured teams |
| GET | `/summary` | Citywide all-time totals and five most recent complaints; independent of every list filter |
| GET | `/:reference` | Private citizen details, pole fields, current resolution context and attachment metadata |
| GET | `/:reference/history` | Chronological append-only events, timestamp then event ID |
| GET | `/:reference/attachments/:attachmentId` | Complaint-linked private image bytes, not signed URLs |
| PATCH | `/:reference` | Version-checked atomic status, priority and/or team changes |

OpenAPI source: `lib/api-spec/openapi.yaml`; generated React hooks and Zod
validators are committed. No generated output is edited by hand.

### Filters and ordering

Search matches complaint reference, pole code or street case-insensitively;
SQL wildcards in user input are escaped. Search combines with zone, ward,
category, priority, status and submission-date bounds. `from`/`to` are real
inclusive **UTC calendar days** (`YYYY-MM-DD`), implemented as an inclusive
start/exclusive next-day end. Displayed timestamps use the browser's local
time; date controls explicitly say UTC.

`page` is 1–100000 and `pageSize` 1–50 (API default 10, UI uses 20).
Out-of-range pages return an empty list with the real filtered total.
Sorting is allowlisted: `newest` (default), `oldest`, `priority_desc`,
`priority_asc`. Priority uses explicit Low=1, Medium=2, High=3, Emergency=4,
not alphabetical order. Date plus complaint primary key breaks all ties
deterministically. List counts/items and summary counts/recent items use
repeatable-read snapshots.

### Updates, conflicts and history

Example:

```json
{
  "version": 1,
  "status": "In Progress",
  "priority": "High",
  "assignedTeam": "Electrical Maintenance Team A",
  "remarks": "Inspection dispatched"
}
```

Allowed status transitions:

| Current | Allowed next |
| --- | --- |
| Open | In Progress, Resolved |
| In Progress | Open, Resolved |
| Resolved | Open |

All transitions to Resolved require nonblank resolution remarks. All transitions
back to Open require a nonblank reopening reason. Remarks are limited to 2000
characters. Unsupported/no-op status changes and entirely unchanged updates
return 400 without history. Every actual priority/team/status change appends a
separate old/new event with the same server-derived actor, time and remarks.
Configured teams are Electrical Maintenance Team A, Electrical Maintenance Team B,
Emergency Response Team (`artifacts/api-server/src/lib/admin-complaints.ts`).
Explicit `assignedTeam: null` unassigns; omission leaves assignment alone.

A transaction locks and rereads the complaint, checks `version`, updates state
and appends all events atomically. A successful mutation increments the version
once. A stale request returns 409; the UI preserves the pending text and requires
Reload latest. Resolved state records current resolution time and actor.
Reopening clears only current resolution context; previous resolution events
remain visible forever. Contact and internal history never enter public
responses. Private images are joined to both complaint reference and attachment
ID before server-mediated App Storage GET; object keys and signed URLs remain
server-side. Reads are bounded to 5 MiB and have explicit retry/error states.

Registration responses remain immutable receipts (`Open` and originally
submitted priority), including retries after an administrator changes priority
or status. The immutable payload hash still rejects a changed retry payload.
Tracking must read **current** `complaints.status`, not this receipt.

## Verification

All tests use isolated fictional fixture poles/complaints. Teardown removes only
explicit fixture IDs. The owner-only test cleanup temporarily disables the audit
trigger inside an exclusive-table-lock transaction, deletes only fixture events,
and reenables it before commit; rollback restores the trigger on failure.
Application code never has a history update/delete path.

Commands and observed results:

| Command | Result |
| --- | --- |
| `pnpm run typecheck` | Passed across libraries, API, web, sandbox and scripts |
| `pnpm --filter @workspace/scripts exec tsx src/test-admin-complaints.mjs` | Passed, 82 assertions |
| `pnpm --filter @workspace/scripts exec tsx src/test-complaints.mjs` | Passed, 65 checks including 28 category/priority combinations |
| `pnpm --filter @workspace/scripts exec tsx src/test-complaint-photo-edges.mjs` | Passed metadata stripping, oversize dimensions, animated image rejection |
| `pnpm --filter @workspace/scripts exec tsx src/test-complaint-storage-persistence.mjs seed` then API restart then `... verify` | Passed storage/ledger persistence and anonymous-read denial |
| `pnpm --filter @workspace/scripts exec tsx src/test-light-poles.mjs` | Passed inventory, status counts/reasons, concurrency, QR, authentication and archival |
| `pnpm --filter @workspace/scripts exec tsx src/test-public-poles.mjs` | Passed public allowlists, live pole/QR data and login/inventory |
| `node scripts/src/test-lighttrack-theme.mjs` | Passed official palette, aliases and QR print isolation |
| `pnpm --filter @workspace/scripts exec tsx src/test-admin-tracking-compatibility.mjs --revision main-repl/main` | Passed real merged tracking projection through Open → In Progress → Resolved → Open, privacy allowlist, wrong mobile and archived association |

Admin coverage includes combined filters, UTC date validity/inclusivity, all
sorts, bounded/disjoint pages, private images, authenticated actors, every
allowed/rejected transition, required reasons, no-op rejection, unassignment,
priority/team history, immutable registration retries, row-lock concurrency,
stale version conflicts, audit-insert rollback, append-only enforcement, real
summary/recent refresh, archived relationships and expired sessions.

### Browser results and remaining limitations

The authenticated browser journey passed on an isolated fixture: search and
combined status filters; private citizen details; pole map/OSM attribution;
private photograph and larger preview; confirmed status/priority/team changes;
required resolution/reopening remarks; resolution timestamp; retained history
after reopening; dashboard recent-item navigation and View All Complaints.
At 390×844 the list/table and detail/map/photo views had no page-wide overflow.
The mobile review/confirmation dialog was not exercised.

The browser's public registration attempts did **not** confirm a new complaint:
the page displayed its uncertain-submission/retry state and no corresponding
record was found. The cause was not established; the available API logs did not
show those browser POST requests. This is not a passing public browser
registration check. The separate HTTP registration, idempotency, storage and
validation checks above passed. The existing submission client and public
registration page were not changed by this implementation.

The user requested task completion with **no further tests**. The targeted
browser investigation was stopped, and no more tests were run after that
instruction. The public browser submission issue and unexercised mobile
confirmation dialog remain explicit verification limitations.

### Cross-module tracking boundary

During the initial verification, the tracking task had merged into the main
project, but its HTTP route and tracking page were not yet present in this
isolated task checkout. The compatibility
script loads the **actual merged** tracking helper and generated Zod response
validator from the specified Git revision, without copying/reimplementing its
projection or modifying this checkout. It queries the same development
complaint after each admin transition and verifies the public four-field
allowlist. When both modules are in the working tree, omit `--revision`.

**Not run:** combined browser/HTTP tracking verification. The completion merge
subsequently brought in the tracking route/page, simplified citizen flow and
Nagarjyot branding, and preserved both modules' API contracts. Generated clients
were regenerated without running tests. The user requested no further testing,
so the combined result was not retested. The existing tracking test's fixture
cleanup was adapted to append-only audit persistence and its obsolete
missing-admin-module expectation was updated; these edits were not executed.
Do not count the earlier projection check as a passing tracking browser test.
When further testing is authorized, run the existing tracking tests and look up
the same complaint through the public page after resolution and reopening.
Preserve tracking's reference+mobile credential
gate and keep citizen contact, internal remarks, teams and audit events private.

### Changed files

- Persistence: `lib/db/src/schema/{complaints,complaint-history,index}.ts` and
  `lib/db/migrations/0002_admin_complaint_management.sql`.
- API: `artifacts/api-server/src/lib/{admin-complaints,complaints,complaint-storage}.ts`;
  `artifacts/api-server/src/routes/{admin-complaints,auth,index}.ts`.
- Contract/codegen: `lib/api-spec/openapi.yaml`,
  `lib/api-client-react/src/generated/api{,.schemas}.ts`,
  `lib/api-zod/src/generated/api.ts` and generated admin complaint types.
- Web: `artifacts/lighttrack/src/App.tsx`,
  `pages/{admin-pages,admin-complaints,admin-complaint-detail}.tsx`,
  `components/complaint/admin-complaint-ui.tsx`.
- Setup/tests: `scripts/post-merge.sh`,
  `scripts/src/{apply-admin-complaint-migration,complaint-test-cleanup,test-admin-complaints,test-admin-tracking-compatibility}.mjs`,
  updated fixture cleanup in `scripts/src/test-complaints.mjs`.
- Documentation: this file and the citizen complaint scope note.
