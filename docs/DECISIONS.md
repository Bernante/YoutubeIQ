# youtubeIQ: decisions

Settled in a grilling session on 2026-12-07. These override PLAN.md where they differ. Feature list: FEATURES.md.

1. **Name:** youtubeIQ (personal use only; if ever published, "YouTube" can't be in a product name).
2. **Start:** Friday 2026-12-18.
3. **Folder (changed 2026-12-07):** tickets as markdown in `tickets/`. Code lives on GitHub (`Bernante/YoutubeIQ`); every push to `main` goes live on Vercel after a GitHub Actions check (#21; was the cloud server, #17).
4. **Version 1 scope:** A1 Competitors, A2 Outliers + A15 Trend Alerts, A3 Most Viewed, A4 Keywords + rank checker + tag extractor. Week 2 decided after using v1.
5. **Own channel:** Agent Desk only.
6. **Competitors:** Claude finds 10 niche channels (AI agents / Claude tools for non-coders) + Kevin Stratvert + Dan Martell; user approves the list before tracking. Approved 2026-12-07: `docs/competitors.md`.
7. **YouTube data:** Data API v3 + Analytics API (free, 10,000 units/day, resets midnight Pacific).
   - Keyword searches capped at 50/day (100 units each), each cached 24 h.
   - View checks: videos under 7 days hourly, 7-30 days every 6 h, older daily.
   - Rolling 30 days of stored stats (YouTube storage rule).
8. **Runs on (changed 2026-12-07):** a cloud server, not the laptop, so jobs never miss an hour and the dashboard opens from anywhere. Now Vercel + Supabase (#21; the cloud server plan in #17-#19 is replaced). The laptop's Task Scheduler jobs are removed at switch-over.
9. **AI (changed 2026-12-07):** Groq API key (`GROQ_API_KEY`), free tier first; paid tier with a spend cap only if the free limits get in the way. `claude -p` and the Codex fallback are dropped (several users now; the Claude plan is personal).
   - Two model sizes, set in `.env`: `GROQ_MODEL_SMALL` (scores, tags, daily ideas) and `GROQ_MODEL_LARGE` (coach, scripts, reports). Checked 2026-12-17: small = `openai/gpt-oss-20b` (the built-in default, `GROQ_MODEL_SMALL` replaces it). Large is picked by the first feature that needs it; `openai/gpt-oss-120b` is Groq's larger production model.
   - Scheduled AI jobs run at night.
   - Groq limit hit: job waits, retries hourly, one Telegram message.
10. **Alerts:** direct Telegram bot (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` in `.env`). Since 2026-12-07 the chat is one Telegram group with the whole team. Outlier alert at 3x+ channel median views and 1,000+ views, max 5 per day, strongest first. Also daily report links and quota warnings.
11. **Most Viewed:** US only; all categories + quick filters Science & Technology (28) and Entertainment (24). If YouTube has no chart for a category: fall back to all categories filtered by niche keywords, and say so on the page.
12. **Studio live views (Week 3):** option 1, read only what is shown on the user's own Studio page. No hidden Studio requests. Parked 2026-12-07: it needs the user's browser, so it can't run on the server; decide in week 3.
13. **Look:** same layout, page structure, tabs, filters, table columns, card types and dark theme as vidIQ, measured side by side at the same window size. Own name, Lucide icons, Agent Desk mint/amber on navy, Space Grotesk + Inter. No vidIQ logo, icons, graphics or code.
14. **Build:** React + Vite, plain CSS, Node 24 + `node:sqlite` server. Kept on the cloud server (2026-12-07): the SQLite file sits on the server's own disk.
15. **Reverse engineering (changed 2026-12-07):** REA, decompiling and network capture on vidIQ are allowed. Known risk: vidIQ terms, Section 5 (u)(v)(y), forbid it (account ban, legal risk).

16. **Users and sign-in (2026-12-07):** several users, one shared team space (same Agent Desk channel, competitors, outliers, alerts).
   - Sign in with Google. Two gates: the test users on the Google Cloud sign-in page (Audience, app in Testing) and the app's own `ALLOWED_EMAILS`, checked on every sign-in.
   - `OWNER_EMAIL` (a comma list since 2026-12-18: the user signs in with several of their own Gmail accounts, all owners) adds or removes competitors and changes settings; members view everything and run keyword searches. More roles later if REA on vidIQ's Enterprise team roles shows something worth copying (follow-up, run from the laptop).
   - The 50 keyword searches a day (#7) are one team-wide limit; the page shows how many are left today.
   - Own-channel Analytics (later): the owner connects Agent Desk once; while the sign-in app is in Testing, Google expires that connection after 7 days, so the app sends a Telegram reminder before it runs out. Google's app review revisited later.
17. **Hosting (2026-12-07), replaced by #21:** Google Cloud free e2-micro VM in `us-central1` (Iowa), same Google Cloud project as the YouTube API.
   - Web address: a free DuckDNS name with HTTPS from Caddy in front of the Node server. Check first that Google sign-in accepts the DuckDNS address; fallback: buy a domain (about $10/year).
   - Hourly and daily jobs run from the server's own scheduler (systemd timers), not Windows Task Scheduler.
   - Deploy: GitHub Actions on every push to `main`.
   - Free-tier limits to respect: 30 GB disk, 1 GB outgoing data a month.
18. **Backups (2026-12-07), replaced by #21:** every night the SQLite file is copied to a Cloud Storage bucket in the same US region; 14 days of copies kept.
19. **Switch-over (2026-12-07), replaced by #21:** the laptop's SQLite file is copied to the server once, then the laptop jobs are removed (`npm run tasks:remove`). The server clock runs on the user's time zone (Asia/Manila); the daily job stays at 03:00 local, the quota reset stays at midnight Pacific (#7). Ticket 04 (daily job) is merged to `main` before switch-over.
20. **Cloud move on hold (2026-12-07), replaced by #21:** Google Cloud asks for a one-time $30 prepayment before billing can be turned on with the user's card (refundable when the billing account is closed; it becomes account credit). The user has no money for it now, so youtubeIQ stays on the laptop: the laptop's scheduled jobs keep running and `tasks:remove` is not run. #17–#19 stand for when the $30 is available: rerun `scripts/cloud-setup-wizard.sh`, which keeps the answers already given in the gitignored `server.env` and resumes at stage 5. The DuckDNS name `youtubeiq.duckdns.org` and the "youtubeIQ server" sign-in client are already made and kept.
21. **Hosting moves to Vercel + Supabase (2026-12-09):** so youtubeIQ opens on the phone and runs while the laptop is off, at no cost. Replaces the Google Cloud VM plan (#17-#20). The user picked Supabase (Postgres) over Turso (SQLite-compatible, less rewrite), after being told the difference. Known work: SQLite SQL to Postgres, every database call becomes async, the server runs as Vercel Functions, the hourly/daily jobs run on a GitHub Actions schedule (Vercel's free cron is daily only), and "Connect my channel" uses a Web OAuth client. Next: `/mattpocock-skills:to-spec`, then `/mattpocock-skills:to-tickets`.
22. **Previews use Vercel login (2026-12-14):** a branch preview has the app's Google sign-in off and is guarded by Vercel's Deployment Protection (only the owner's Vercel team can open it), because Google only accepts sign-in addresses listed in advance and preview addresses change with every branch. The live app keeps Google sign-in (#16) and refuses to start without it. User OK in ticket 07's review.

23. **Goal: full vidIQ parity (2026-12-17):** the user wants every vidIQ feature, as close to 100% the same as possible. `docs/PARITY.md` lists all of them with what can match and what can't. Every ticket starts from its feature's entry in the REA reports, and updates its row in PARITY.md when done. This widens #4 (v1 scope); #13 (own name, logo, graphics and code) still holds.
24. **Scores follow vidIQ's measured rules (2026-12-17):** the outlier score uses the latest 10 videos of the same kind including the video itself (was: the last 30), and competition and rarely searched keywords follow the fit in `docs/calibration.md`. Replaces the outlier and competition formulas in `tickets/v1-data-core/spec.md`.
25. **Rising copies vidIQ's page (2026-12-18):** the user wants Keywords > Rising 100% like vidIQ, including the shown Volume growth = the real percent x 100 (vidIQ's own display), rounded in vidIQ's steps. "All keywords" (the default) are tags shared by videos on YouTube's US trending charts, followed daily; "Niche keywords" are Saved, For you ideas and keywords searched in the last 30 days. Metric Volume or VPH, period Daily or Weekly (Monthly needs 60 days of counts, so it is shown but can't be picked: 30-day rule, #7), Language and Topic (YouTube category) on All keywords only, as on vidIQ. Replaces ticket 14's source chips and "real percent" line.
26. **Backups (2026-12-18, vercel-supabase ticket 10):** a GitHub Actions workflow dumps the live database's `public` schema nightly (pg_dump 17 over Supabase's session pooler), encrypts it with AES-256-GCM using `BACKUP_KEY` (GitHub secret; the owner keeps a copy in a password manager), checks the file can't be read without the key, and keeps it as a 14-day artifact. Any failure, timeout, or a missing key once the database secret is set sends one Telegram message. Restoring: `docs/restore.md`. Replaces the Cloud Storage backup of the VM plan (#18).

27. **vidIQ's own data, from the owner's vidIQ account (2026-12-18):** the user wants every feature 100% the same as vidIQ, results and numbers included ("no matter what"); "own data" approximations are not accepted. So youtubeIQ takes its data from vidIQ's servers (`api.vidiq.com`, or vidIQ's MCP server `mcp.vidiq.com`) signed in with the owner's vidIQ account. Told once and accepted: full lists need a paid vidIQ plan (Free returns 3 rows), vidIQ's terms forbid automated use and can block the account, and a change on vidIQ's side breaks youtubeIQ until fixed. Groq is no longer needed for topics. Widens #15 (REA) and replaces "Own data" ratings in `docs/PARITY.md`. Next: research how the login token is kept and refreshed (web token vs MCP OAuth), then tickets.

28. **How youtubeIQ reaches vidIQ's data (2026-12-19):** through vidIQ's MCP server `https://mcp.vidiq.com/mcp`, signed in once by an owner with OAuth (dynamic client registration, PKCE, refresh tokens; vidIQ made it for outside apps), token encrypted with `TOKEN_KEY` and refreshed by the server. vidIQ's web API (`api.vidiq.com`, the web app's own login token) only for pages with no MCP tool, after vidiq-data ticket 01 checks whether the MCP token works there. Each research call costs 5 vidIQ credits (Free plan: 150 a month), so replies are cached (24 h research, 1 h live stats) with a team-wide daily credit limit. youtubeIQ shows only what vidIQ shows for the account's plan. The YouTube channel is connected once in Channel Settings with a channel switcher, like vidIQ. Research: `docs/vidiq-access.md`; tickets: `tickets/vidiq-data/`.

29. **vidIQ numbers with credits, daily claim on (2026-12-19):** asked after the user wanted vidIQ's paid data free. youtubeIQ never gets around vidIQ's credit meter. The user chose vidIQ's own numbers paid with credits (not youtubeIQ's free formulas, not a mix); the 24 h cache and the daily limit (#28) protect the credits. youtubeIQ also claims vidIQ's free daily credits once a UTC day with `vidiq_daily_credits_claim` (free, adds credits only): vidiq-data ticket 13. The sidebar copy (account row, credit ring, popover) was merged and put live the same day.

## Order of work from 2026-12-18

1. Create `C:\Users\HUAWEI\Downloads\youtubeiq` + `git init`, copy PLAN.md, FEATURES.md, DECISIONS.md into `docs/`.
2. User types `/setup-matt-pocock-skills` (tracker = local markdown in `tickets/`).
3. User types `/to-spec`, then `/to-tickets`.
4. `wizard` skill: Phase 0 setup (Google Cloud project, API key, OAuth Desktop client, Telegram bot, `.env`).
5. Claude finds the competitor list; user approves.
6. `prototype` skill: hourly view polling + quota counter.
7. User types `/implement` per ticket (test-first + code review).
