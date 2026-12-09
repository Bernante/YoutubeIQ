# 05: Run on Postgres: tests and the laptop on PGlite, plus the laptop data copy

**What to build:** youtubeIQ runs on Postgres. On the laptop and in the tests the engine is PGlite (Postgres running inside Node), so `npm start` still works offline and the tests check real Postgres SQL. The schema becomes numbered migration files. A one-time copy command moves everything from the laptop's old SQLite file into the new database, so no history is lost.

**Blocked by:** 04 (Remove direct database use outside the store).

**Status:** ready-for-agent

- [ ] Schema as numbered migrations in Postgres: same tables and columns; ISO date strings stay text; identity columns for auto-numbered ids; saved keywords get an explicit added-order column (replaces `rowid`); no `PRAGMA`, `sqlite_schema`, `VACUUM INTO` or `rowid` left.
- [ ] A migrate step applies only the migrations not yet applied and records them; running it twice changes nothing (test).
- [ ] The test harness runs every test on a fresh in-memory PGlite database with the migrations applied; all existing tests pass.
- [ ] `npm start` and the scheduled jobs on the laptop use a PGlite database in the `data/` folder.
- [ ] Copy command: reads `data/youtubeiq.db` (SQLite) and inserts every row into the target database in one transaction, skipping rows that already exist; prints row counts for both sides per table and fails on a mismatch. The analytics connection is skipped (laptop-only key: reconnect). Test: a small SQLite file with known rows is copied, checked through the API, and a rerun adds nothing.
- [ ] The Telegram warning for quota, alerts and the 30-day cleanup work on Postgres (existing tests).
- [ ] The README says how to run the copy once on the laptop.
