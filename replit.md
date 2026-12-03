# LightTrack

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
Citizen complaint registration is available publicly; administrator complaint management,
GIS Map, Ward Analytics, Reports, and Settings remain explicit placeholders.
Public website scope includes the homepage, active-pole QR gallery, read-only pole details/map,
complaint registration carrying the permanent printed Pole ID, and honest tracking placeholder.
Do not implement administrator complaint management, the full GIS module, or analytics until requested.
The user specifically requires preserving the existing login/dashboard appearance while adding this module.
The public tagline is “Brighter Streets. Better Communities.” Keep the existing admin login copy unchanged.
The public gallery lists only operationally `Active`, non-archived poles; scanned non-archived poles remain viewable even when under maintenance or inactive.
Do not introduce SQLite, duplicate records, or a replacement database. Reuse the existing PostgreSQL tables and QR associations.

## User preferences

Use the official palette consistently: Forest Teal `#164E50`, Light Orange `#F3A65A`, page `#F4F7F5`, card white,
primary text `#263238`, secondary `#64716D`, success `#26966F`, warning `#E6A23C`, danger `#D9534F`.
Teal is the primary brand/navigation color; orange is restrained and must not form large background areas.
The user wants a working application, not static mockups. Follow the current Product scope above.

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
- Citizen complaint migration, private App Storage configuration, API contracts, and test commands: `docs/citizen-complaints.md`.

## Pointers

- See the `pnpm-workspace` skill for workspace structure, TypeScript setup, and package details
