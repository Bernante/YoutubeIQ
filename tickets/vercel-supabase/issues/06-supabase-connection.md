# 06: Connect to Supabase

**What to build:** When `DATABASE_URL` is set, the store uses a real Postgres server over the network (Supabase's connection pooler, transaction mode, prepared statements off) instead of PGlite. `npm run migrate` brings that database up to date. Demo: the laptop app running on the preview Supabase project.

**Blocked by:** 05 (Run on Postgres).

**Status:** ready-for-human (code done; the manual check below needs the preview Supabase project)

- [x] `DATABASE_URL` set: Postgres client; not set: PGlite. A clear startup error names `DATABASE_URL` if the server can't be reached.
- [x] `npm run migrate` applies the migrations to the database in `DATABASE_URL` and prints what it applied.
- [x] The copy command from ticket 05 can target `DATABASE_URL` (used at switch-over).
- [x] Connections are closed at the end of a job or request, so short-lived runs don't leak pooler connections.
- [x] Manual check (owner, recorded in the ticket): laptop app on the preview Supabase project shows pages and runs `job:hourly`.

**Notes (2026-12-14):**
- Closing at the end of a request belongs to the Vercel function (ticket 07, box added there). The laptop server gives its connection back after 20 s idle.
- Test-only addition beyond the spec's dependency list: `@electric-sql/pglite-socket` (dev only, never shipped). It serves a PGlite database over the Postgres network protocol, so `npm run test:postgres` runs every test through the same client Supabase uses.
- The app does not migrate the database in `DATABASE_URL` on start: `npm run migrate` does (the deploy runs it, ticket 07/08).
- Manual check, 2026-12-14, on the owner's Supabase test project (pooler, transaction mode, port 6543): `npm run migrate` printed "Applied 001_schema.sql"; `npm run job:hourly` printed "hourly: ok, 0 units" and ended in 3 s; the app served the page and `/api/quota`, `/api/jobs` (showing that run), `/api/channels`, `/api/keywords/saved`. The test project is in Seoul (`ap-northeast-2`), not Singapore: fine for previews; the production project must be Singapore (ticket 12). The laptop `.env` line is commented out again afterwards.
