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
| **Vercel project** | **NEXT:** user was told to import YoutubeIQ at vercel.com/new (name `youtubeiq`, Deploy, then paste the `*.vercel.app` address). Then `vercel link --yes --project youtubeiq` and Deployment Protection (Standard) on. |
| Google Web client | to do: add `<live>/auth/callback` and `<live>/api/analytics/callback`, scope `yt-analytics.readonly`, test users; client id/secret, OWNER_EMAIL, ALLOWED_EMAILS are in `server.env` from the old cloud plan (check they are right) |
| Vercel settings | to do: `printf '%s' "$v" \| vercel env add NAME --environment production --force --yes --sensitive` (and `preview`); list in `scripts/online-setup-wizard.sh` stage 9 |
| GitHub secrets | to do: `gh secret set` for the list in wizard stage 10 (no GROQ_API_KEY) |
| Copy laptop data | to do: close the laptop app, `DATABASE_URL=<live> npm run copy-to-supabase` |
| Go live | to do: Vercel Redeploy, sign in, Connect my channel, `gh workflow run jobs.yml -f job=hourly`, `gh workflow run backup.yml`, Deployment Checks on |

Part 2 (a day later): job log clean, backup artifact exists, copy again, `npm run tasks:remove`, phone checklist, then the `check.yml` shortcut, `production` environment, DECISIONS + memory (see the ticket).

## After going online

Research for DECISIONS #27 (vidIQ's data): how the vidIQ login token is kept and refreshed (web `Authorization: Bearer`, or vidIQ's MCP server `mcp.vidiq.com` with OAuth), using the REA reports in `Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14`. Then new tickets that swap every "Own data" feature in `docs/PARITY.md` to vidIQ's own numbers. The remaining build order is `tickets/ORDER.md` (next feature ticket: keyword-extras 01).

## First message for the new chat

> Continue youtubeIQ from docs/HANDOFF.md (Downloads\youtubeiq). We are at the Vercel project step of ticket 12. Here is the live address: <paste it>
