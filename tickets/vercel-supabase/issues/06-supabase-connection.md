# 06: Connect to Supabase

**What to build:** When `DATABASE_URL` is set, the store uses a real Postgres server over the network (Supabase's connection pooler, transaction mode, prepared statements off) instead of PGlite. `npm run migrate` brings that database up to date. Demo: the laptop app running on the preview Supabase project.

**Blocked by:** 05 (Run on Postgres).

**Status:** ready-for-agent

- [ ] `DATABASE_URL` set: Postgres client; not set: PGlite. A clear startup error names `DATABASE_URL` if the server can't be reached.
- [ ] `npm run migrate` applies the migrations to the database in `DATABASE_URL` and prints what it applied.
- [ ] The copy command from ticket 05 can target `DATABASE_URL` (used at switch-over).
- [ ] Connections are closed at the end of a job or request, so short-lived runs don't leak pooler connections.
- [ ] Manual check (owner, recorded in the ticket): laptop app on the preview Supabase project shows pages and runs `job:hourly`.
