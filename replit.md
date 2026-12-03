# Nagarjyot

Light Pole Complaint Management System — Smart Streetlight Monitoring & Complaint Resolution.

## Run & Operate

- `pnpm --filter @workspace/api-server run dev` — run the API server (port 5000)
- `pnpm run typecheck` — full typecheck across all packages
- `pnpm run build` — typecheck + build all packages
- `pnpm --filter @workspace/api-spec run codegen` — regenerate API hooks and Zod schemas from the OpenAPI spec
- `pnpm --filter @workspace/db run push` — push DB schema changes (dev only)
- `pnpm --filter @workspace/lighttrack run dev` — frontend (use the managed workflow)
- Required env: `DATABASE_URL` — provisioned Postgres connection string

## Stack

- pnpm workspaces, Node.js 24, TypeScript 5.9
- API: Express 5
- DB: PostgreSQL + Drizzle ORM
- Validation: Zod (`zod/v4`), `drizzle-zod`
- API codegen: Orval (from OpenAPI spec)
- Build: esbuild (CJS bundle)

## Where things live

- `artifacts/lighttrack` — React + Vite frontend
- `artifacts/api-server/src/routes/auth.ts` — authentication API
- `artifacts/api-server/src/lib/auth.ts` — administrator seeding and opaque cookie sessions
- `lib/db/src/schema/auth.ts` — administrator and session persistence
- `lib/api-spec/openapi.yaml` — API source of truth

## Architecture decisions

- The user explicitly required local bcrypt authentication rather than an external identity provider.
- Keep the existing PostgreSQL configuration: the brief requests SQLite only if already configured.
- Store only hashed session tokens in the database; HTTP-only cookies contain opaque random tokens.
- This is a demo administrator portal, not a citizen sign-in system. Do not add citizen access to admin routes.

## Product

Current scope: administrator login/logout, protected dashboard shell, and Light Pole Master:
inventory CRUD, immutable IDs/QR associations, QR PNG/ZIP downloads, printed stickers,
Leaflet pole location selection/previews, and public read-only pole information.
Citizen complaint registration/tracking, administrator complaint management and history,
GIS Map, Ward Analytics and the Smart City Command Centre are implemented.
Reports belongs to its separate module; Settings remains an explicit placeholder.
Public website scope includes the homepage, active-pole QR gallery, read-only pole details/map,
complaint registration carrying the permanent printed Pole ID, and knowledge-based tracking.
Preserve the existing login and authenticated shell when extending administrator modules.
The public tagline is “Brighter Streets. Better Communities.” Keep the existing admin login copy unchanged.
The public gallery lists only operationally `Active`, non-archived poles; scanned non-archived poles remain viewable even when under maintenance or inactive.
Do not introduce SQLite, duplicate records, or a replacement database. Reuse the existing PostgreSQL tables and QR associations.

## User preferences

Use the official palette consistently: Silver Grey `#AEB4BA`, Light Silver `#DDE1E4`, Deep Black `#17191C`,
Muted Orange `#E99A45`, Off White `#F3F4F5`, White `#FFFFFF`, Primary Text `#25282B`, Secondary Text `#647078`.
This palette supersedes older branding guidance, including the teal instruction in the separate summary-card layout draft.
Use the central semantic theme tokens for surfaces, text, borders, actions, focus, and labeled status states.
Admin sidebars are Deep Black; top navigation and cards are White; workspaces are Off White;
table headers and secondary surfaces are Light Silver; borders are Silver Grey.
Orange is a restrained action/active-navigation accent, never a dominant page background. Orange buttons use dark text.
Keep explicit error/destructive labels and icons, and preserve high-contrast black/white QR matrices and quiet zones.
The user wants a working application, not static mockups. Follow the current Product scope above.
Filter panels should start collapsed and use an icon-only funnel toggle rather than visible Show/Hide text.
On mobile public pages, keep Register Complaint fixed at the bottom without covering content; omit this navigation action on the registration flow itself.

## Gotchas

- Regenerate clients after any OpenAPI changes.
- Apply schema changes in development with Drizzle; production schema is handled by the Publish flow.
- Demo credentials from the product brief must never appear in frontend source.
- Before public real-world use, replace the intentionally public demo administrator account with privately provisioned credentials.
- Deleting a pole archives it. Never recycle pole codes or remove history: printed stickers must keep referring to the original asset.
- QR associations store permanent relative pole paths; complete QR destinations use the current serving origin, or `PUBLIC_APP_URL` when configured to a verified published URL.
- Preview QR codes are test-only. Publish before printing permanent field stickers, and retain the published origin for already printed codes.
- `node scripts/src/test-light-poles.mjs` — checks API CRUD, ID concurrency, validation, QR decoding/downloads, and unauthorized access; creates and archives only its own test poles.
- `node scripts/src/test-public-poles.mjs` — read-only public API/QR decoding checks and existing admin-access regression check.
- `node scripts/src/test-lighttrack-theme.mjs` — checks official palette aliases, dark defaults, legacy colours, and isolated QR print generation without touching records.
- Citizen complaint migration, private App Storage configuration, API contracts, and test commands: `docs/citizen-complaints.md`.
- Command dashboard endpoints, scope, operational thresholds and verification: `docs/command-dashboard.md`.

## Pointers

- Nagarjyot administrator Reports & Export is implemented at `/admin/reports`;
  contracts, UTC/inventory scope rules, capture limits, export privacy and
  verification limitations are documented in `docs/reports-and-export.md`.

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
