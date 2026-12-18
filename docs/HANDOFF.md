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
| Go live | done: live site answers (latest production deploy already had the settings, no redeploy needed); hourly job run passed; backup run passed (artifact 660 KB). Owner signed in and Connect my channel done (analytics_connection ok, 2026-12-18 15:43 UTC, Google account mexc1203 = Agent Desk). Deployment Protection already Standard (checked by API). OWNER_EMAIL is now a list (commit c9a165c): patrickbernante44, mexc1203, wups07124 are all owners; each new Gmail must also be a Google test user. **Left:** turn Deployment Checks on (user could not find the page yet). |

Part 2 (a day later): job log clean, backup artifact exists, copy again, `npm run tasks:remove`, phone checklist, then the `check.yml` shortcut, `production` environment, DECISIONS + memory (see the ticket).

## After going online

- Parity gap found 2026-12-18: vidIQ connects the YouTube channel once to the account (channel switcher, "This channel isn't connected to vidIQ" gate); youtubeIQ has the Connect button on Top Search Terms. Check vidIQ's web connect flow and write a ticket to match it.


Research for DECISIONS #27 (vidIQ's data): how the vidIQ login token is kept and refreshed (web `Authorization: Bearer`, or vidIQ's MCP server `mcp.vidiq.com` with OAuth), using the REA reports in `Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14`. Then new tickets that swap every "Own data" feature in `docs/PARITY.md` to vidIQ's own numbers. The remaining build order is `tickets/ORDER.md` (next feature ticket: keyword-extras 01).

## First message for the new chat

> Continue youtubeIQ from docs/HANDOFF.md (Downloads\youtubeiq). We are at the Google step (A, B, C) of ticket 12. I finished it: done
