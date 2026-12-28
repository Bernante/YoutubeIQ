# youtubeIQ

Our own YouTube research tool for our YouTube channels: each signed-in account sees the channel it connected in **Channel Settings**: keywords, outlier videos, trending videos, competitors and the channel's own numbers. Everything comes from YouTube's Data API, its Analytics API and our own formulas (`docs/calibration.md`); there are no credits or paid plans. The one limit is Google's: 100 searches and 10,000 other units a day (**Account Settings** > **Daily limits**).

Decisions: `docs/DECISIONS.md`. What is built and what comes next: `docs/PARITY.md`, `tickets/ORDER.md`.

## Setup

1. One-time accounts and keys (Google Cloud, Telegram bot, `.env`): run the setup wizard in Git Bash from the project folder:

   ```bash
   bash scripts/setup-wizard.sh
   ```

   It is safe to re-run: values already in `.env` are offered as defaults.

   Optional: `QUOTA_WARN_UNITS=8000` in `.env` sets when Telegram gets the daily quota warning (1 to 10000, default 8000).
   Optional: `GROQ_API_KEY` in `.env` (free, from https://console.groq.com/keys) answers the AI jobs while the laptop's AI is off (see **AI on the laptop**). Without it they wait. `GROQ_MODEL_SMALL` replaces the built-in model (`openai/gpt-oss-20b`) if Groq retires it.
2. `npm install`
3. `npm start` (builds the page, starts http://localhost:4545 and opens it)

Tests: `npm test` (on PGlite), `npm run test:postgres` (the same tests through the Postgres network client, as on Supabase). Typecheck: `npm run typecheck`.

## Chrome extension

`extension/` is our own Chrome extension (DECISIONS #64). `npm run build` builds it into `dist-extension/` and into the zip the site offers under **Install extension**; `npm run build:extension` builds only it. Its types are checked with `extension/tsconfig.json`, its tests are in `extension/test/`. Raise `VERSION` in `extension/src/about.ts` with every change.

## AI on the laptop

The AI tools put their questions in the database (`ai_jobs`). A worker on the owner's laptop answers them with Claude Code (`claude -p`), on the owner's own Claude plan: no API key, no tools, no project files, at most 3 minutes per try. Only owners can start AI jobs.

- **Start it at every Windows sign-in (once):** `npm run ai-worker:install` in the project folder. Undo: `npm run ai-worker:remove`. After an update of `server/ai-worker.ts`, `server/ai-jobs.ts`, `server/claude.ts` or `server/pictures.ts`, run the install again so the new code is used.
- **By hand:** `npm run ai-worker`, until the window is closed. It serves the live site (`DATABASE_URL_PRODUCTION` in `server.env`), or the database in `DATABASE_URL` when that is set. The laptop's own database (`npm start` without `DATABASE_URL`) can't be shared with it.
- **Is it on?** Account Settings > **AI on your laptop**. With it off, jobs wait, or Groq answers them if `GROQ_API_KEY` is set (not the ones with a picture: Groq can't see it).
- **Claude's limit reached:** jobs wait, one try an hour, one Telegram message.
- `CLAUDE_MODEL` in `.env` picks another model (default `sonnet`).

## Database

youtubeIQ runs on Postgres. On the laptop it is PGlite, a Postgres that runs inside Node and keeps its files in `data/pglite`. Only one program can have that folder open at a time: while `npm start` is open, the server runs the hourly and daily jobs itself, and the Task Scheduler runs print "skipped". With the app closed, Task Scheduler runs them as before.

### Supabase (`DATABASE_URL`)

With `DATABASE_URL` set (in `.env` on the laptop, or Vercel's and GitHub's secrets online), youtubeIQ uses that Postgres server instead of PGlite. Use Supabase's connection pooler address in **transaction mode** (port 6543). Then:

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
5. Start youtubeIQ and open the account menu > **Channel Settings** > **Connect your YouTube channel** (later: **Re-authenticate**): the analytics sign-in is not copied (it was locked with a laptop-only key).

Keep `data/youtubeiq.db` until the online version has run a full day without errors.

## Online (Vercel)

youtubeIQ runs on Vercel (pages and server code, `vercel.json`) with its database on Supabase. To set it up, run `bash scripts/online-setup-wizard.sh` in Git Bash from this folder: it walks through Supabase, Vercel, Google and GitHub, writes every setting and secret, and copies the laptop's data in (`npm run copy-to-supabase`). Its answers stay in `server.env` (gitignored).

- **Live:** every push to `main` builds a new version. Once the setup wizard (ticket 12) switches on Vercel's Deployment Checks, it goes live only after GitHub's **Check** workflow (`.github/workflows/check.yml`) passes: typecheck, tests, build, then `npm run migrate` on the live database (secret `DATABASE_URL_PRODUCTION`). For Vercel to wait for it: Vercel project > **Settings** > **Build and Deployment** > **Deployment Checks** > **Add Checks** > **GitHub** > select **check**. Renaming that job in the workflow breaks the link.
- **Previews:** every other branch gets its own address, behind Vercel's login, on the preview database (secret `DATABASE_URL_PREVIEW`). Vercel doesn't wait for the check on previews.
- **Roll back (one click):** Vercel project > **Deployments** > the ⋮ next to the previous production deployment > **Instant Rollback** > **Continue** > **Confirm Rollback**. The free plan rolls back to the version just before only. After a rollback, new pushes don't go live until you bring them back: on the **Production Deployment** tile click **Manage**, pick the newest deployment, **Confirm**. A rollback doesn't undo a database migration.
- **The hourly job:** Vercel starts it every hour, 0 to 15 minutes after the full hour (`schedules` in `vercel.json`, function `api/hourly.ts`). The function is private: only Vercel's scheduler can call it, so it needs no secret. It may run for 300 seconds.
  - **Look at the runs:** Vercel project > **Schedules** > **hourly**, or `vercel schedules executions list hourly`. Start one by hand: `vercel schedules invoke hourly`.
  - **Backup:** GitHub's **Jobs** workflow also starts it, but it only does something when no run started for 80 minutes.
  - **3 hours without a finished run:** the next start, by Vercel or GitHub, sends one Telegram message, and no other until the runs are hourly again.
  - Previews have the schedule too, switched off.
- **Other scheduled jobs:** GitHub's **Jobs** workflow (`.github/workflows/jobs.yml`) runs `daily` at 19:00 UTC (03:00 Manila) on the live database, and `hourly` as a backup, with the same secrets as the app (`DATABASE_URL_PRODUCTION`, `YOUTUBE_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`; optional: secret `GROQ_API_KEY`, variables `QUOTA_WARN_UNITS` and `GROQ_MODEL_SMALL`). To run one by hand: GitHub > **Actions** > **Jobs** > **Run workflow**, pick the job. A job that starts failing sends one Telegram message; the daily job warns in the job log (`/api/jobs`) when the database passes 400 MB of Supabase's free 500 MB.
  - GitHub may start a scheduled run hours late when it is busy; the next run catches up.
  - **60-day rule:** in a public repository, GitHub turns scheduled workflows off after 60 days without any change to the repository, and emails you first. To turn it back on: **Actions** > **Jobs** > **Enable workflow**. A private repository has no such rule.
  - **Free minutes:** a private repository gets 2,000 free GitHub Actions minutes a month; the hourly backup start alone uses roughly 750 (each start is rounded up to a whole minute). Public repositories have no limit.
- **Backups:** GitHub's **Backup** workflow (`.github/workflows/backup.yml`) makes an encrypted copy of the live database every night at 18:30 UTC (02:30 Manila) and keeps it 14 days (secrets `DATABASE_URL_PRODUCTION` and `BACKUP_KEY`; keep your own copy of `BACKUP_KEY` in a password manager). A failure sends a Telegram message. Restoring one: `docs/restore.md`.
- **More ways to sign in (optional, DECISIONS #30):** Vercel > **Settings** > **Environment Variables**, Production only; a way shows on the sign-in page once both its settings are there, after the next deploy.
  - **Email + password:** `RESEND_API_KEY` (https://resend.com) and `EMAIL_FROM`, for example `youtubeIQ <signin@your-domain>`. Resend must have that domain verified, or it only emails the Resend account's own address.
  - **Continue with Claude:** `CLAUDE_CLIENT_ID` and `CLAUDE_CLIENT_SECRET` from https://platform.claude.com/customers/oauth-apps (Create > Sign in with Claude for individuals, client with a back end, redirect URI `<PUBLIC_URL>/auth/claude/callback`). In testing, only the people under the app's **Test users** can use it.
- **Connect the channel (Channel Settings; Top Search Terms needs it) online:** it uses the same Web OAuth client as the sign-in, so Google must know its callback and scope once:
  1. Google Cloud Console > **APIs & Services** > **Credentials** > the Web client (the one in `GOOGLE_CLIENT_ID`) > **Authorized redirect URIs** > **Add URI**: `https://<the live address>/api/analytics/callback` (the live address is `PUBLIC_URL`) > **Save**.
  2. **APIs & Services** > **OAuth consent screen** (Google Auth Platform) > **Data Access** > **Add or remove scopes** > tick `.../auth/yt-analytics.readonly` (YouTube Analytics API, read-only) > **Update** > **Save**. If it isn't listed: **Library** > search "YouTube Analytics API" > **Enable**, then try again.
  3. Vercel project > **Settings** > **Environment Variables** > add `TOKEN_KEY` (Production only) with a long random value: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. It encrypts the saved Google access; changing it means connecting again. Then **Deployments** > ⋮ on the latest production deployment > **Redeploy**, so the live app gets it.
  4. Open the live app > account menu (bottom of the left menu) > **Channel Settings** > **Connect your YouTube channel** (later: **Re-authenticate**). It opens Google's sign-in and comes back to youtubeIQ.
  Branch previews can't connect (Google only accepts addresses listed in advance). On the laptop it keeps using the Desktop client (`YOUTUBE_OAUTH_CLIENT_ID`, localhost).
