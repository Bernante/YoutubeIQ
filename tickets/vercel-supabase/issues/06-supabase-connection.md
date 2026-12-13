# 06: Connect to Supabase

**What to build:** When `DATABASE_URL` is set, the store uses a real Postgres server over the network (Supabase's connection pooler, transaction mode, prepared statements off) instead of PGlite. `npm run migrate` brings that database up to date. Demo: the laptop app running on the preview Supabase project.

**Blocked by:** 05 (Run on Postgres).

**Status:** ready-for-human (code done; the manual check below needs the preview Supabase project)

- [x] `DATABASE_URL` set: Postgres client; not set: PGlite. A clear startup error names `DATABASE_URL` if the server can't be reached.
- [x] `npm run migrate` applies the migrations to the database in `DATABASE_URL` and prints what it applied.
- [x] The copy command from ticket 05 can target `DATABASE_URL` (used at switch-over).
- [x] Connections are closed at the end of a job or request, so short-lived runs don't leak pooler connections.
- [ ] Manual check (owner, recorded in the ticket): laptop app on the preview Supabase project shows pages and runs `job:hourly`.
