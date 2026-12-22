# Handoff

Read first: `CLAUDE.md`, `docs/DECISIONS.md` (#31 and #32 are the direction and the way of working), `tickets/ORDER.md`. Older notes: `docs/HANDOFF-history.md`.

## Now

- 2026-12-23: own-data 02 is live. The app has no vidIQ code, pages, credits or plans any more. Details: "Built" in `tickets/own-data/issues/02-remove-vidiq.md`.
- Next: the first "to do" row in `tickets/ORDER.md` (own-data 03, My channel straight from Google).
- For own-data 03:
  - `server/my-channel.ts` and `server/video-history.ts` are the files to extend. The routes to build answer 501 "Not available yet." from the `NOT_YET` list in `server/app.ts`; take each out of the list when it works. The same list holds the AI routes of own-data 05.
  - Two old rules worth reading are in git: `git show 877be19:server/vidiq-history.ts` (`pairChanges`, `vphChange`) and `git show 877be19:server/vidiq-my-channel.ts` (`timedLines`).
- The answers of the Research routes still carry `searchesLeft`; no page reads it (the top bar asks `/api/keywords/limit`). It can go, with the test lines that check it.
- On a branch preview, or without `TOKEN_KEY`, the "Connect your YouTube channel" link shows its error as plain text instead of a page (as before own-data 02).
- For keyword-extras 01: the Related, Matching terms and Questions buttons are already on the page.
- Unfinished "Rising from vidIQ" work is kept on branch `vidiq-data-17-rising` (local only). Don't merge it.

## Facts the next session needs

- Live site: https://youtube-iq-azure.vercel.app (Vercel project `youtube-iq`). A push to `main` goes live after the GitHub check `check`. Every pushed branch gets a preview.
- `gh` is at `C:\Program Files\GitHub CLI`. Settings are in the gitignored `server.env`; never print them.
- Next database migration number: 009. Run it on the preview database first, then on the live one before merging. Migrations only add.
- Tests: 4 shards with `--test-concurrency=1`. More at once runs the laptop out of memory and gives false failures.
- YouTube searches: 100 a day, counted apart from the 10,000 units (1 each). The live site and a local app with the same key share Google's real limit but not our counter.
- `server/store.ts` sends database queries one by one on purpose (Supabase's pooler stalls otherwise).

## Waiting for the owner

Nothing blocks the next ticket.

- **Top Search Terms** needs the channel connected to Google. If the page asks for it, click **Connect your YouTube channel** and sign in. While the Google app is in "Testing", Google ends this connection after 7 days.
- **Topics** (For you, Channels tab): no Groq key is set, so new topics are not detected. Pick them on Keywords > For you > **Manage** if the ones shown are wrong. The laptop's Claude takes this over in own-data 04.

Not built, and why (DECISIONS #32, 2026-12-23):

- **AI video, voice and music** (thumbnails-video 09): every good source is paid per second.
- **Instagram windows and watermark** (other-sites 06): vidIQ's own log-in, Boost and billing windows.

## How to end a session

1. Tests pass, review findings fixed, branch pushed, preview Ready, merged to `main`, live site checked.
2. Ticket's state in `tickets/ORDER.md`, a "Built" section in the ticket, and "Now" above updated, committed and pushed.
3. If the ticket can't be finished in one session: commit to its branch, write under "Now" exactly what is left, and stop. Never `/compact`.
