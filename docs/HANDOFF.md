# Handoff

Read first: `CLAUDE.md`, `docs/DECISIONS.md` (#31 and #32 are the direction and the way of working), `tickets/ORDER.md`. Older notes: `docs/HANDOFF-history.md`.

## Now

- 2026-12-22: the owner decided youtubeIQ becomes independent of vidIQ. Tickets: `tickets/own-data/`. No code changed yet.
- Next: the first "to do" row in `tickets/ORDER.md`.
- Unfinished "Rising from vidIQ" work is kept on branch `vidiq-data-17-rising` (local only). Don't merge it.

## Facts the next session needs

- Live site: https://youtube-iq-azure.vercel.app (Vercel project `youtube-iq`). A push to `main` goes live after the GitHub check `check`. Every pushed branch gets a preview.
- `gh` is at `C:\Program Files\GitHub CLI`. Settings are in the gitignored `server.env`; never print them.
- Next database migration number: 009. Run it on the preview database first, then on the live one before merging. Migrations only add.
- Tests: 4 shards with `--test-concurrency=1`. More at once runs the laptop out of memory and gives false failures.
- `server/store.ts` sends database queries one by one on purpose (Supabase's pooler stalls otherwise).

## Waiting for the owner

Nothing yet.

## How to end a session

1. Tests pass, review findings fixed, branch pushed, preview Ready, merged to `main`, live site checked.
2. Ticket's state in `tickets/ORDER.md`, a "Built" section in the ticket, and "Now" above updated, committed and pushed.
3. If the ticket can't be finished in one session: commit to its branch, write under "Now" exactly what is left, and stop. Never `/compact`.
