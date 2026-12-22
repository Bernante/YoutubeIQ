# Build one ticket, from start to live

For a session that was given one ticket of `tickets/ORDER.md`. The owner said on 2026-12-23: build all of it, don't ask permission, don't hand them tasks.

## Steps

1. Read `CLAUDE.md`, `docs/DECISIONS.md` (#31 and #32 win on conflicts), `docs/HANDOFF.md`, the ticket's row in `tickets/ORDER.md` (a decision there wins over the ticket text), then the ticket and its group's `spec.md`.
2. Check that the folder is clean and on `main`, pull, and make a branch named after the group and ticket number.
3. Build test-first (mattpocock `tdd`), every checkbox. If one is impossible or no longer makes sense, say so in the ticket with the reason instead of ticking it. If nothing is left to build, mark the ticket done and say why.
4. Run the full suite in 4 shards with `--test-concurrency=1`, `npx tsc --noEmit` and `npm run build`. Look at changed pages in a browser with a local app, at desktop and phone width.
5. Review the diff with the mattpocock `code-review` skill and fix the real findings.
6. Push the branch, wait until its Vercel preview is Ready, merge to `main`, push, wait for the GitHub check `check` and the live deploy, then check that https://youtube-iq-azure.vercel.app answers and serves the new build. If the live site breaks, revert the merge and report it.
7. Finish as `docs/HANDOFF.md` says: ticks and a "Built" section in the ticket, the state in `tickets/ORDER.md`, "Now" in `docs/HANDOFF.md`, rows in `docs/PARITY.md`. Commit and push these after the live check, as the very last thing: the next session starts in this folder as soon as you finish.

Build only that ticket and start no other sessions. Your last message says, in plain English: live or not, the commit, test numbers, anything not verified, anything only the owner can do.

## Way of working

- No approval questions. Make product and engineering decisions yourself and pick free options. The owner is not a developer.
- Never use `/compact`. If the session gets long before the ticket is finished, commit to the branch, write exactly what is left in `docs/HANDOFF.md` under "Now", and stop.

## Limits

- Never print or commit anything from the gitignored `server.env`: the GitHub repository is public.
- Never type passwords or keys into a site, create accounts, accept terms, grant Google consent or pay. Write such a step under "Waiting for the owner" in the handoff, with exact clicks, and go on.
- Never delete live data. Migrations only add; run them on the preview database first, then on the live one before merging.
- Contact no vidIQ address. Never merge the branch `vidiq-data-17-rising`.
- Real YouTube searches are limited to 100 a day: use fakes in tests and only a few real ones.
- Commit only your own files. Never stash, reset or switch another session's work. Stop only processes you started.
- Never put the owner's name or email in outside requests.
- At most 4 test processes at once: more runs the laptop out of memory.
