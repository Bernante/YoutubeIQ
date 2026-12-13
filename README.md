# youtubeIQ

Personal YouTube research tool for the Agent Desk channel. Plan and decisions: `docs/`.

## Setup

1. One-time accounts and keys (Google Cloud, Telegram bot, `.env`): run the setup wizard in Git Bash from the project folder:

   ```bash
   bash scripts/setup-wizard.sh
   ```

   It is safe to re-run: values already in `.env` are offered as defaults.

   Optional: `QUOTA_WARN_UNITS=8000` in `.env` sets when Telegram gets the daily quota warning (1 to 10000, default 8000).
2. `npm install`
3. `npm start` (builds the page, starts http://localhost:4545 and opens it)

Tests: `npm test` (on PGlite), `npm run test:postgres` (the same tests through the Postgres network client, as on Supabase). Typecheck: `npm run typecheck`.

## Database

youtubeIQ runs on Postgres. On the laptop it is PGlite, a Postgres that runs inside Node and keeps its files in `data/pglite`. Only one program can have that folder open at a time: while `npm start` is open, the server runs the hourly and daily jobs itself, and the Task Scheduler runs print "skipped". With the app closed, Task Scheduler runs them as before.

### Supabase (`DATABASE_URL`)

With `DATABASE_URL` set (in `.env` or the deploy's secrets), youtubeIQ uses that Postgres server instead of PGlite. Use Supabase's connection pooler address in **transaction mode** (port 6543). Then:

- `npm run migrate` brings that database up to date and prints each migration it applied. The app does not migrate it on start: run this first, and after any change that adds a migration.
- `npm run copy-sqlite` copies into that database (used once, at switch-over).
- If the server can't be reached, youtubeIQ stops with a message naming `DATABASE_URL`.

### Copy the old SQLite data (once)

Before ticket 05, everything was in `data/youtubeiq.db`. Copy it into the new database once:

1. Close youtubeIQ (stop `npm start`) so nothing else has the database open.
2. In the project folder, run:

   ```bash
   npm run copy-sqlite
   ```

3. It prints a table with the rows in the old file (`source`), the rows it added (`copied`) and the rows now in the new database (`target`). If any table has fewer rows than the old file, it stops and saves nothing.
4. Running it again is safe: rows already copied are skipped, so `copied` shows 0.
5. Start youtubeIQ and press "Connect my channel" again: the analytics sign-in is not copied (it was locked with a laptop-only key).

Keep `data/youtubeiq.db` until the online version has run a full day without errors.
