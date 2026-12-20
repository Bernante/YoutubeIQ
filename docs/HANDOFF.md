# Handoff (2026-12-18, night)

Read first: `CLAUDE.md`, `docs/DECISIONS.md` (#25-#27 are new), memory note `project_own_vidiq` and the mandatory rules `feedback_youtubeiq_no_choices` (100% the same as vidIQ, no option questions) and `feedback_handoff_not_compact`.

## Done today

- v1 ticket 14 Rising (vidIQ layout, x100 growth), vercel-supabase 10 (nightly encrypted backup), 11 (Connect my channel online), all merged to `main`.
- `npm run copy-to-supabase` (`server/copy-store.ts`): copies the laptop's PGlite database into Supabase; a rerun adds only new rows.
- `main` pushed to GitHub (Bernante/YoutubeIQ). Vercel region now `icn1` (Seoul).
- **DECISIONS #27:** youtubeIQ takes its data from vidIQ's servers with the owner's vidIQ account (user said yes; risks told once). Groq no longer needed.

## Ticket 12 (going online): where the setup stands

The user is not a developer: Claude runs every command and gives one click-list at a time. Secrets never go in the chat: the user pastes them into Notepad (`data/paste-here.txt`, gitignored), Claude moves them into `server.env` (gitignored) without printing them, then deletes the paste file.

| Step | State |
|---|---|
| GitHub CLI (`C:\Program Files\GitHub CLI`, add to PATH in Git Bash) | installed, signed in as Bernante |
| Vercel CLI | signed in (patrickbernante44-4540) |
| Live database | new Supabase project `youtubeiq-production` (ref `fxwqmojrztceyfrcqnlh`, Seoul, Data API off), migrated; address in `server.env` as `DATABASE_URL_PRODUCTION` |
| Preview database | old test project `youtubeiq-preview` (ref `apatynovqbwdixoxjscb`, Seoul), migrated; `DATABASE_URL_PREVIEW` |
| `TOKEN_KEY`, `BACKUP_KEY` | made, in `server.env`; user saved BACKUP_KEY in their password manager |
| Groq key | skipped (DECISIONS #27) |
| Vercel project | done: project **`youtube-iq`** (team na-6103), live address **https://youtube-iq-azure.vercel.app** (in `server.env` as PUBLIC_URL); folder linked (`.vercel/`, `.env.local` gitignored). First deploy shows an error page until the redeploy below. Deployment Protection: check it is Standard (Settings > Deployment Protection). |
| Google Web client | done (A, B, C, 2026-12-18) (Google Cloud project `agent-desk-reseatch`, Web client `666502031510-g1rhnv9d…`). A: Credentials > that client > Authorized redirect URIs: add `https://youtube-iq-azure.vercel.app/auth/callback` and `https://youtube-iq-azure.vercel.app/api/analytics/callback` > Save. B: Google Auth Platform > Data Access > Add or remove scopes > tick `.../auth/yt-analytics.readonly` (enable YouTube Analytics API in Library if missing) > Update > Save. C: Audience > Test users: owner `patrickbernante44@gmail.com` and member `mexc1203@gmail.com`. Wait for the user's "done". |
| Vercel settings | done (scratchpad script `vercel-env.mjs`, names only printed): YOUTUBE_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, AGENT_DESK_HANDLE (production + preview); DATABASE_URL (production = live, preview = preview); TOKEN_KEY, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, OWNER_EMAIL, ALLOWED_EMAILS (production, sensitive); PUBLIC_URL (production, plain: `--sensitive` failed for it). |
| GitHub secrets | done: YOUTUBE_API_KEY, TELEGRAM_BOT_TOKEN, TELEGRAM_CHAT_ID, AGENT_DESK_HANDLE, DATABASE_URL_PRODUCTION, DATABASE_URL_PREVIEW, BACKUP_KEY (gh at `C:/Program Files/GitHub CLI/gh.exe`). |
| Copy laptop data | done 2026-12-18 (all 18 tables match). Database addresses now have the password `@` written as `%40` (pg_dump misread it): changed in `server.env` and both GitHub secrets; Vercel keeps the old form (Node reads it fine). |
| Go live | done: live site answers (latest production deploy already had the settings, no redeploy needed); hourly job run passed; backup run passed (artifact 660 KB). Owner signed in and Connect my channel done (analytics_connection ok, 2026-12-18 15:43 UTC, Google account mexc1203 = Agent Desk). Deployment Protection already Standard (checked by API). OWNER_EMAIL is now a list (commit c9a165c): patrickbernante44, mexc1203, wups07124 are all owners; each new Gmail must also be a Google test user. Deployment Checks on (2026-12-19, GitHub check `check` imported via commit SHA + Show All Checks). |

Part 2 (a day later): job log clean, backup artifact exists, copy again, `npm run tasks:remove`, phone checklist, then the `check.yml` shortcut, `production` environment, DECISIONS + memory (see the ticket).

## After going online (done 2026-12-19)

- Research written: `docs/vidiq-access.md` (vidIQ MCP OAuth metadata read live, web-app token keep/refresh from the bundle, MCP tools + credit costs, where vidIQ connects the channel). DECISIONS #28.
- Tickets: `tickets/vidiq-data/` (spec + 10), placed first in `tickets/ORDER.md` as V1-V10. V1 = Connect vidIQ (needs the user to sign in at vidIQ once, as mexc1203). V3 = channel connect like vidIQ (the parity gap).
- Still open from ticket 12: part 2 a day after going online.

## V1 Connect vidIQ (done 2026-12-19, live)

- Merged to `main`, live deploy Ready, migration 006 applied to the live database. Settings page: click "Agent Desk" at the bottom of the left menu.
- Laptop test connection lives in the preview database (laptop app run with `DATABASE_URL` = preview, `TOKEN_KEY` from `server.env`; the laptop's own PGlite database is stale, missing tables). Live connection made 2026-12-19 04:43 UTC **from the laptop into the live database** (vidIQ registers only `localhost` return addresses: README > Connect vidIQ). Branch `vidiq-data-01-laptop-connect`: live Connect button shows a "connect from the laptop" page.
- Findings in `docs/vidiq-access.md` (results section): 137 tools (`docs/vidiq-mcp-tools.md`), MCP token works on `api.vidiq.com/auth/user` but Cloudflare blocks server calls to `/xwords/hottersearch`, keyword `claude code` numbers match the vidIQ page (71, 38,763,400, High) but related rows differ (ticket 03 must find the right mode). Credits now 59.

## V2 Credits, cache and daily limit (merged + live 2026-12-19)

- Merged to `main` (7b1715a); migration 007 applied to the live and preview databases.
- Sidebar parity on branch `vidiq-data-02-sidebar-parity` (b4d6b02, pushed, preview): account row (settings icon + email + plan, opens account menu), 30 px credit ring, credit popover (remaining, monthly reset, 0..total bar, Upgrade to app.vidiq.com/plans). Measured live against vidIQ at 1426x788: popover 240x198 both, every block within 1 px. **Not merged: waits for the user's OK.** The account menu has only the items youtubeIQ has pages for (Account Settings, Logout, Accounts > Agent Desk); vidIQ's other items (Plans, Channel Settings, MCP, Affiliate Center, Help, English, Dark Mode, Expand sidebar on hover, Accounts > Add) are not copied yet.
- User asked twice to get vidIQ's paid data free. Told: vidIQ meters credits on its own server; youtubeIQ won't bypass it. Free levers only: the 150 monthly credits, the free daily claim (`vidiq_daily_credits_claim`, not built yet, user asked to decide), and the reply cache. Open product question to the user: free own calculations vs vidIQ's numbers with credits vs mixed.
- Preview Supabase was unhealthy (first statement on a new connection cancelled by "statement timeout"; the laptop app then stalls). For look-only checks, the scratchpad server served `dist/` with real numbers.
- Debug Chrome: `chrome.exe --remote-debugging-port=9333 --user-data-dir=%USERPROFILE%\.rea-vidiq-profile`, signed in to vidIQ.

## 2026-12-19 (afternoon)

- User OK'd: sidebar parity merged to `main` and live (2bf6af9). DECISIONS #29: vidIQ numbers paid with credits (not own, not mixed); daily free-credit claim on.
- Ticket 13 (daily claim) built: daily job step "vidIQ daily credits" (skips a broken connection).
- V3 keywords (ticket 03) on branch `vidiq-data-03-keywords` (pushed, preview), code-reviewed and fixed; **waits for the user's OK to merge**. `/api/keywords` returns vidIQ's numbers when connected; `/api/keywords/list?q=&tab=related|matching|questions` (Free: 3 rows + "Don't miss out on N more ..."); the page shows the vidIQ tiles, "<750", the upsell line and the "vidIQ not connected" line. The Related/Matching/Questions buttons are keyword-extras 01.
- Gap: vidIQ's Related list comes from `xwords/hottersearch` (Cloudflare blocks servers), so Related shows the MCP research reply's related rows (PARITY: Close).
- **Live database has NO vidIQ connection** (checked 2026-12-19; only the preview database has one). The live app falls back to own numbers until an owner reconnects from the laptop (README > Connect vidIQ). Capture script used: scratchpad `vq.ts` (preview database).
- vidIQ credits now 49 (15 spent on fixtures).

## 2026-12-19 (evening)

- V3 merged to `main` and live (cd168a2). Live vidIQ connection restored (06:49 UTC, mexc1203@gmail.com, channel Agent Desk).
- Branch `vidiq-data-sidebar-account` merged + live 2026-12-19 (638cc1a): sidebar email = the connected vidIQ account, Accounts = that account's real channels (was fixed text "Agent Desk"); sign-in page copied from vidIQ's `/auth/login` (card, title, subtitle, Google button measured within 1 px). Left out: ChatGPT / Claude / email sign-in (youtubeIQ has only Google), the creator quote (real people endorsing vidIQ), the terms line.
- Still not like vidIQ: one shared vidIQ account for the whole team (vidIQ's sign-in returns only to `localhost`, so each person can't sign in with their own vidIQ on the live site).
- Same branch, later: account menu copied from vidIQ (Plans, Account Settings, Channel Settings, MCP, Affiliate Center, Help, English, Dark Mode, Expand sidebar on hover, Logout, ACCOUNTS + Add, channel rows with pictures from the `channels` table); sizes measured live (items 36 px, icons +9, text +32, switches 26x16). Plans / MCP / Affiliate / Help open vidIQ's own pages. Dark Mode and Expand-on-hover switches show vidIQ's states but don't work yet: tickets vidiq-data 14 and 15.
- The laptop app on the live database failed to start once with "canceling statement due to statement timeout" (Supabase); a direct query a minute later worked.

## 2026-12-19 (night): ticket 10, channel connected once

- Numbering: "V3" in `tickets/ORDER.md` is ticket 10; the "V3 keywords" above is ticket 03 = V4 there, already merged. V1-V4 are merged.
- Built + reviewed on branch `vidiq-data-10-channel-connect` (no migration). **Merged to `main` (305bc6f), pushed.** Details and gaps: the ticket's "Built" section.
- Ticket 16 (sign-in page) was built by another chat: see below.
- Laptop app on the preview database: `/api/vidiq` got no answer (over 100 s), cause not found. The layout was checked with the built pages and fixed replies.

## 2026-12-19 (night): ticket 16, the rest of the sign-in page

- User OK'd; merged to `main`. Migration 008 (`password_accounts`, `email_links`); the next one is 009.
- The live page shows only Google until the keys are set in Vercel (Production), then redeploy. User-only steps, one at a time (README "More ways to sign in"): Resend + a verified domain (`RESEND_API_KEY`, `EMAIL_FROM`); a Claude Console OAuth app, redirect `https://youtube-iq-azure.vercel.app/auth/claude/callback` (`CLAUDE_CLIENT_ID`, `CLAUDE_CLIENT_SECRET`). Neither is tested with real keys.
- Left out: the ChatGPT button (OpenAI gives it to selected partners only) and the terms line (youtubeIQ has no terms pages yet).

## 2026-12-19 (late): ticket 04 = V5, outliers and trending from vidIQ

- Built + reviewed on branch `vidiq-data-04-outliers` (no migration), pushed. **User OK'd; merged to `main` 2026-12-20.** Details, live findings and gaps: the ticket's "Built" section and PARITY.
- Server: `server/vidiq-videos.ts`. `/api/outliers/search` (Videos, Shorts, Thumbnails), `/api/outliers/similar`, `/api/trending` (Most Viewed > Trending). `/api/outliers` (tracked) stays free.
- vidIQ credits 29 left (20 spent on fixtures). On the live app a new phrase or tab costs 5; the youtubeIQ daily limit is 20.

## 2026-12-20: ticket 05 = V6, channels and competitors from vidIQ

- Built + reviewed on branch `vidiq-data-05-channels` (no migration), pushed. **User OK'd; merged to `main` 2026-12-20.** Details, live findings and gaps: the ticket's "Built" section and PARITY.
- Server: `server/vidiq-channels.ts` (`/api/channels/discover`, `/api/channels/suggested`, `/api/competitors`, follow/unfollow, daily pull), `server/compare.ts` (the page's math).
- **To do after merging:** open Competitors and Research > Channels on the live app and compare with vidIQ: no real reply of these paid tools has been seen yet (daily limit reached while building). First visit to Competitors costs 20 credits, the whole youtubeIQ daily limit.
- vidIQ credits: 49.

## 2026-12-20 (afternoon): ticket 06 = V7, video history from vidIQ

- Built + reviewed on branch `vidiq-data-06-video-history` (no migration, server routes only, nothing new to see on the pages). **User OK'd; merged to `main` 2026-12-20.** Details, live findings and gaps: the ticket's "Built" section and PARITY.
- Server: `server/vidiq-history.ts` (`/api/videos/:id/history`, `/changes`, `/earnings`, `/api/videos/details?ids=`).
- **To do:** one real reply of each of the 4 tools (20 credits, a whole day's youtubeIQ limit; the Pacific day starts 16:00 Philippine time). Best together with the ticket 05 check, on two different days. The daily limit was used up while building, so no credits were spent.
- vidIQ credits: 49.

## 2026-12-20 (evening): ticket 07 = V8, my channel from vidIQ

- Built + reviewed on branch `vidiq-data-07-my-channel` (no migration), pushed. **User OK'd; merged to `main` 2026-12-20.** Server routes; the only page changed is Top Search Terms (vidIQ's numbers when our Google connection is missing, ended or failing). Details and gaps: the ticket's "Built" section and PARITY.
- Server: `server/vidiq-my-channel.ts`; `callJob` in `server/vidiq.ts` runs vidIQ's job tools (V9 can use it).
- **To do:** one real reply of each route (8 calls, 40 credits = two days of youtubeIQ's limit), after the ticket 05 and 06 checks. No credits were spent.
- `NODE_COMPILE_CACHE` set to a temp folder speeds tests up (full suite 191 s to 142 s, in two `--test-shard` halves).

## 2026-12-20 (night): ticket 08 = V9, AI scores and texts from vidIQ

- Built + reviewed on branch `vidiq-data-08-ai-texts` (no migration, server routes only, no page changed), pushed. **User OK'd; merged to `main` 2026-12-20.** Details, live findings and gaps: the ticket's "Built" section and PARITY.
- Server: `server/vidiq-ai.ts` (`/api/ai/...`), `startJob` / `pollJob` in `server/vidiq.ts` for jobs that make something new on every click.
- vidIQ has no script tool: the Script Writer moved to V10 (ticket 09). Writing to YouTube moved to your-channel 03.
- **To do:** one real reply of each route (65 credits in all; thumbnails need the daily limit raised above 22), after the ticket 05-07 checks.
- vidIQ credits: 48. One was spent by mistake: opening vidIQ's `/optimize?video_id=...&tab=chapters` writes a description by itself. Don't open that drawer for checks.
- The rising-keywords test "snapshots and top 10s follow the 30-day cleanup" failed once in a full run and passed in every run after; its error was not caught.

## 2026-12-20 (late night): ticket 09 = V10, vidIQ's web API

- Built + reviewed on branch `vidiq-data-09-web-api` (no migration), pushed. **User OK'd; merged to `main` 2026-12-20.** Details, the table of which addresses answer a server, and gaps: the ticket.
- `webRead` in `server/vidiq.ts` reads `api.vidiq.com` with the MCP token (0 credits, kept 1 hour). Everything tried answers except `/xwords/*` (Cloudflare) and two "No access" addresses.
- Moved to vidIQ's own data: Top Search Terms (25 rows, vidIQ's order, free), the topics behind For you, and the words the Outliers and Channels tabs search for without a phrase (`server/vidiq-topics.ts`).
- The feature tickets for Script Writer, Daily Ideas, Create, Feed, Race to 4K and Wrapped now list their working addresses. New ticket 17 = V13, Rising from vidIQ.
- Tests: more than 4 test processes at once (or `tsc` next to them) runs this laptop out of memory and gives false failures. Use 4 shards with `--test-concurrency=1` (about 2.5 minutes).
- vidIQ credits: 48, none spent.

## 2026-12-20 (last): ticket 11 = V11, the last vidIQ pages

- Built + reviewed on branch `vidiq-data-11-last-eight` (no migration), pushed. **User OK'd; merged to `main` 2026-12-20.** New pages: Learn (with lesson player), Subscribers, Upgrade (Plans), coach directory. Details, live findings and gaps: the ticket.
- Server: `server/vidiq-pages.ts`; `webLive` / `webCall` in `server/vidiq.ts` read vidIQ's web API without storing the reply.
- **Database stall found and fixed:** queries sent back to back over Supabase's pooler never got an answer. `server/store.ts` now sends them one by one. Don't use the library's `max_pipeline: 0` for this: it crashes every transaction.
- The rising-keywords test that sometimes fails ("30-day cleanup"): the error is `fetch failed ... ECONNRESET` in the test's own web request on a busy laptop, not a wrong result.
- Waiting: paid versions of the pages (needs a paid vidIQ plan), Instagram Daily Reels (needs Instagram connected at vidIQ), YouTube Education card (moved to extension-studio 07).
- vidIQ credits: 48, none spent.

## 2026-12-20 (after V11): ticket 12 = V12, the "Skip" rows

- Built + reviewed on branch `vidiq-data-12-skip-rows` (no migration), pushed. **User OK'd; merged to `main` 2026-12-20.** Details, differences and gaps: the ticket.
- New: Account Settings with vidIQ's five tabs (`#/settings/...`), Affiliate Center (`#/affiliates`). Server: `server/vidiq-account.ts`. Our vidIQ connection card and daily limit are now under My Account.
- PARITY.md has no "Skip" rows left: 34 extension rows are "Not copied" (reason in the row), the rest are built or have a ticket. New tickets: vidiq-data 18 (languages), extension-youtube 16-18, extension-studio 10, other-sites 06.
- Not tried for real: saving Email Preferences (it changes the owner's vidIQ account).
- vidIQ credits: 48, none spent.

## First message for the new chat

> Continue youtubeIQ from docs/HANDOFF.md (Downloads\youtubeiq). Next: V13 in tickets/ORDER.md, TDD + code-review skills.
