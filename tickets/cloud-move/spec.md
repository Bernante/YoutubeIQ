# Spec: move youtubeIQ to a cloud server

Status: ready-for-agent

Sources: `docs/DECISIONS.md` #3, #8, #9, #10, #12, #14, #16-#19 (settled in a grilling session on 2026-12-07; wins on any conflict), `tickets/v1-data-core/spec.md`.

## Problem Statement

youtubeIQ runs on my laptop. When the laptop is off or asleep, the hourly view checks stop, so outliers and trend alerts arrive late or never. I can only open the dashboard on that laptop, and nobody on my team can use it at all. I want it running all the time on a server, reachable from my phone or any computer, used by a few people I choose, without paying for hosting, and without losing the data and work done so far.

## Solution

youtubeIQ moves to a free Google Cloud e2-micro server in Iowa (`us-central1`), in the same Google Cloud project as the YouTube API. The app stays as it is: the same Node server, the same pages, the same SQLite file, now on the server's disk.

- A free DuckDNS address with HTTPS (Caddy in front of the Node server) makes it reachable from anywhere.
- Visitors sign in with Google. Only people on two lists get in: the test users on the Google Cloud sign-in page, and the app's own `ALLOWED_EMAILS`.
- Everyone sees the same data. Only the owner (`OWNER_EMAIL`) can add or remove competitors and change settings; members view everything and run keyword searches. This mirrors vidIQ's team model, where an admin invites and removes members.
- The hourly and daily jobs run on the server's own scheduler, on Manila time.
- Every night a copy of the database goes to a Cloud Storage bucket; 14 days of copies are kept.
- Every push to `main` on GitHub updates the server.
- At switch-over, the laptop's database is copied to the server and the laptop's jobs are removed.

## User Stories

### Reaching the app

1. As the owner, I want youtubeIQ at one `https://` address, so that I can open it from my phone or any computer.
2. As the owner, I want the address to be free (a DuckDNS name), so that hosting costs nothing.
3. As the owner, I want the connection encrypted with a certificate that renews itself, so that sign-ins and data are safe without my upkeep.
4. As the owner, I want the laptop copy to keep answering only on the laptop by default, so that running it locally for testing stays safe.

### Signing in

5. As a visitor who is not signed in, I want to see a sign-in page instead of the dashboard, so that no data shows to strangers.
6. As a team member, I want to sign in with my Gmail account, so that I need no new password.
7. As the owner, I want only emails in `ALLOWED_EMAILS` to get in, even if Google lets them sign in, so that the app stays closed if the Google sign-in app is ever published.
8. As someone not on the list, I want a clear "this account has no access" page, so that I know to ask the owner.
9. As a team member, I want to stay signed in across visits for a while, so that I don't sign in every time.
10. As a team member, I want to sign out, so that I can leave a shared computer safely.
11. As the owner, I want removing someone from `ALLOWED_EMAILS` to end their access at their next request, so that access can be taken away quickly.
12. As the owner, I want every data request from someone not signed in to be refused, so that the data can't be read around the page.
13. As the owner, I want the page to show who is signed in, so that a shared screen is not confusing.

### Owner and member rights

14. As the owner, I want to be the only one who can add competitors, so that the tracked list stays deliberate.
15. As the owner, I want to be the only one who can remove competitors, so that a member can't delete tracked history by accident.
16. As the owner, I want to be the only one who changes settings, so that quota and alert levels stay under my control.
17. As a member, I want to see every page and every number the owner sees, so that we work from the same data.
18. As a member, I want to run keyword searches, so that I can do research too.
19. As a member, I want the add and remove buttons hidden from me, so that I don't click things I can't use.
20. As a member, I want a clear "only the owner can do this" answer if I try anyway, so that I know why it failed.
21. As a team, we want the 50 keyword searches a day to be one shared limit, shown on the page, so that nobody uses up the YouTube quota unknowingly.

### Jobs and alerts

22. As the owner, I want the hourly job to run every hour on the server, so that no hour is missed when my laptop is off.
23. As the owner, I want the daily job at 03:00 Manila time, so that night work happens while we sleep.
24. As the owner, I want the YouTube quota day to keep resetting at midnight Pacific, so that the quota count matches YouTube's.
25. As the owner, I want a job that is still running not to be started a second time, so that two runs never fight over the database.
26. As the owner, I want jobs to start again by themselves after the server restarts, so that a reboot needs no action from me.
27. As the team, we want Telegram alerts in one team group, so that everyone sees breakouts at once.

### Backups

28. As the owner, I want a full copy of the database saved off the server every night, so that a broken server doesn't lose our history.
29. As the owner, I want 14 days of copies kept and older ones deleted automatically, so that storage stays inside the free allowance.
30. As the owner, I want the copy taken safely while the app is running, so that a backup is never half-written.
31. As the owner, I want written restore steps, so that I can bring a backup back without guessing.
32. As the owner, I want a Telegram message if a backup fails, so that I find out before I need it.

### Updating the app

33. As the owner, I want every push to `main` to update the server, so that new tickets go live without manual steps.
34. As the owner, I want a failed update to leave the running version alone, so that a bad build doesn't take the app down.
35. As the owner, I want to see in GitHub whether the last update worked, so that I know what is live.

### Setting up and switching over

36. As the owner, I want a step-by-step setup wizard for the parts only I can do (Google Cloud server, DuckDNS, Google sign-in client, Telegram group, `.env`, GitHub secrets), so that I can do it without knowing Linux.
37. As the owner, I want the wizard to check that Google sign-in accepts the DuckDNS address before going further, so that I don't build on an address that can't work.
38. As the owner, I want my laptop's existing database copied to the server once, so that no tracked history is lost.
39. As the owner, I want the laptop's scheduled jobs removed after switch-over, so that two machines don't spend the same YouTube quota.
40. As the owner, I want to confirm the first hourly run and first Telegram message on the server, so that I know the move worked.
41. As the owner, I want the server to stay inside Google's free allowance (one e2-micro, 30 GB disk, 1 GB outgoing data a month), so that hosting stays free.

## Implementation Decisions

- **Hosting:** one Google Cloud e2-micro VM in `us-central1`, Ubuntu LTS, Node 24. Caddy terminates HTTPS for the DuckDNS name and forwards to the Node server on the VM's own loopback address. Only ports 80 and 443 are open to the internet, plus SSH.
- **Server address settings:** the listen address, port and public URL come from `.env` (defaults: loopback address, 4545, `http://localhost:4545`). The browser is opened only on Windows, as today.
- **Request guard:** the API keeps its two protections from v1. The host check accepts the public URL's host as well as `localhost`. The JSON-only rule for POSTs stays. Behind Caddy, requests reach Node from loopback only.
- **Sign-in module:** Google OAuth "web application" client, scopes `openid email profile` only. Routes for starting sign-in, the Google callback and signing out. The callback checks `state`, exchanges the code, reads the verified email, and checks it against `ALLOWED_EMAILS` (comma-separated, case-insensitive; `OWNER_EMAIL` is always allowed).
- **Sessions:** a random session ID in an HttpOnly, Secure, SameSite=Lax cookie. Sessions are stored in SQLite with the email and an expiry, 30 days, extended on use. The allowlist is re-checked on every request, so removing an email ends access at once.
- **Rights:** a single check before each API route: signed in for every `/api/*` route; owner for adding, bulk-adding and removing competitors and for future settings routes. A new `/api/me` route returns the email and role, and the page uses it to hide owner-only controls.
- **New `.env` values:** `PUBLIC_URL`, `HOST`, `PORT`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ALLOWED_EMAILS`, `OWNER_EMAIL`. Required only when `PUBLIC_URL` is not localhost, so local development keeps working without Google.
- **Schema:** a new `sessions` table (id, email, created, expires). It is added at startup the same way the v1 store adds missing columns.
- **Scheduler:** systemd service for the Node server (restarts on failure), systemd timers for the hourly job, the daily job (03:00), and the nightly backup. Timers are persistent, so a missed run starts after a reboot. The server time zone is Asia/Manila; quota days stay on Pacific time in code (#7).
- **Backup:** SQLite's own online backup (or `VACUUM INTO`) to a temporary file, then upload to a Cloud Storage bucket in `us-central1` using the VM's service account. A bucket lifecycle rule deletes objects older than 14 days. A failure sends one Telegram message.
- **Deploy:** a GitHub Actions workflow on push to `main`. It runs tests, then connects to the VM over SSH with a deploy key, checks out the commit, runs `npm ci` and the build, and restarts the service. It does not restart if any step fails.
- **Setup files in the repo:** a `deploy/` folder with the Caddy config, systemd units, the one-time server setup script and restore steps. The wizard runs them; nothing in them holds a secret.
- **vidIQ parity:** owner plus members mirrors vidIQ's Enterprise "Members" (admin invites and removes). Finer roles wait for the REA follow-up (#16).

## Testing Decisions

- A good test drives the app from the outside, through its HTTP interface, and checks what a user would see: status codes, JSON, cookies, Telegram messages. It never reaches into private functions.
- Seam: the existing `createApp(deps)` harness with fake fetch and fake clock. Google's token and user-info answers are faked through the same fake fetch that already fakes YouTube and Telegram.
- Tested at the seam: sign-in success, refusal for unlisted emails, `state` mismatch, session expiry and extension, access ending when an email is removed from the list, sign-out, `/api/*` refused without a session, owner-only routes refused for members, `/api/me`, and the host check with a public URL.
- Backup: one test that the backup function produces a complete, readable copy of a database that is being written to.
- Not unit-tested: Caddy, systemd units, the Actions workflow and the setup script. These are checked by the wizard on the real server (ticket 08) and the switch-over checks (ticket 09).
- Prior art: `test/skeleton.test.ts`, `test/channels.test.ts`, `test/jobs.test.ts`, with `test/harness.ts`.

## Out of Scope

- AI features and the Groq client. #9 records the decision; the first AI feature ticket builds it.
- Own-channel Analytics and its weekly reconnect reminder (#16): built with the Analytics feature.
- Studio live views (#12): parked until week 3.
- Roles beyond owner and member, and inviting users from inside the app: `ALLOWED_EMAILS` is edited in `.env` for now.
- REA on vidIQ's team features: a follow-up run from the laptop.
- A custom domain: only if DuckDNS fails the Google sign-in check.
- Multiple separate workspaces or per-user data.

## Further Notes

- Ticket 04 of `v1-data-core` (daily job, 30-day cleanup) sits on the `ticket-04-daily-job` branch and must reach `main` before switch-over, because the 30-day rule is YouTube's storage requirement.
- Facts still to check, by the wizard or once the network allows: whether Google sign-in accepts a DuckDNS redirect address, and Groq's current model list and free limits.
- The e2-micro has 1 GB of memory; if the Vite build runs out of memory on the server, the deploy builds in GitHub Actions and copies the built page instead.
