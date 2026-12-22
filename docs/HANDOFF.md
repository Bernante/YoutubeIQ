# Handoff

Read first: `CLAUDE.md`, `docs/DECISIONS.md` (#31 and #32 are the direction and the way of working), `tickets/ORDER.md`. Older notes: `docs/HANDOFF-history.md`.

## Now

- 2026-12-23: own-data 06 is live: Vercel starts the hourly job every hour, GitHub is only the backup (DECISIONS #34). Views are checked hourly from now on; the best hour to post needs some days of that before it can say anything. **To confirm by the own-data 05 session:** only one scheduled run was seen (2026-12-22 23:13 UTC). Run `vercel schedules executions list hourly`: there must be a `scheduled` run for every hour after it. If so, tick the open box in `tickets/own-data/issues/06-hourly-job-every-hour.md`; if not, look at the Vercel log first.
- An hourly run may take 300 seconds (32 now). A ticket that adds slow work to the hourly job must keep it well under that; the free plan has 4 CPU hours a month for the whole project.
- The laptop's old Windows tasks (`\youtubeIQ\hourly` and `daily`) still run on the laptop's own old database, with the same YouTube key and Telegram chat. DECISIONS #8 wanted them removed at the switch to online; `npm run tasks:remove` does it. Not done here: outside this ticket.
- 2026-12-23: own-data 04 is live: AI jobs in the database, answered by Claude on the laptop; For you topics are the first tool. Details and how to add a tool: "Built" in `tickets/own-data/issues/04-ai-on-the-laptop-queue-and-worker.md`.
- The worker is not installed on the laptop (see "Waiting for the owner"), so on the live site AI jobs wait. For a test, run it by hand against the preview database: `DATABASE_URL=<preview address> npm run ai-worker`.
- Not checked yet: a job on the live database. Look at one once the worker is installed.
- Next: the first "to do" row in `tickets/ORDER.md` (own-data 05, titles, scores, chapters and replies).
- For own-data 05: the thumbnail score needs pictures in the question; `server/claude.ts` sends text only. The AI routes still answer 501 from the `NOT_YET` list in `server/app.ts`. Chapters can't use the video's captions until your-channel 01.
- For the channel pages (your-channel): answers carry `connected: false` (and `reconnect: true` when Google ended the connection), `missing` (needs the wider permission) or `notice` (why there is nothing). Show that text, never empty numbers.
- The answers of the Research routes still carry `searchesLeft`; no page reads it (the top bar asks `/api/keywords/limit`). It can go, with the test lines that check it.
- On a branch preview, or without `TOKEN_KEY`, the "Connect your YouTube channel" link shows its error as plain text instead of a page (as before own-data 02).
- For keyword-extras 01: the Related, Matching terms and Questions buttons are already on the page.
- Unfinished "Rising from vidIQ" work is kept on branch `vidiq-data-17-rising` (local only). Don't merge it.

## Facts the next session needs

- Live site: https://youtube-iq-azure.vercel.app (Vercel project `youtube-iq`). A push to `main` goes live after the GitHub check `check`. Every pushed branch gets a preview.
- `gh` is at `C:\Program Files\GitHub CLI`. Settings are in the gitignored `server.env`; never print them.
- Next database migration number: 011. Run it on the preview database first, then on the live one before merging. Migrations only add.
- Tests: 4 shards with `--test-concurrency=1`. More at once runs the laptop out of memory and gives false failures.
- YouTube searches: 100 a day, counted apart from the 10,000 units (1 each). The live site and a local app with the same key share Google's real limit but not our counter.
- `server/store.ts` sends database queries one by one on purpose (Supabase's pooler stalls otherwise).

## Waiting for the owner

Nothing blocks the next ticket.

- **Turn on the AI on your laptop** (once; it uses your own Claude plan). Until then AI jobs on the live site wait.
  1. Open PowerShell and run these two lines, one after the other:

     ```powershell
     cd C:\Users\HUAWEI\Downloads\youtubeiq
     ```

     ```powershell
     npm run ai-worker:install
     ```

  2. It says "Done. The AI worker runs now and starts at every Windows sign-in."
  3. On the live site open the account menu (bottom left) > **Account Settings**. **AI on your laptop** says **On** within a minute.
  - To turn it off again: `npm run ai-worker:remove` in the same folder.

- **Top Search Terms** needs the channel connected to Google. If the page asks for it, click **Connect your YouTube channel** and sign in. While the Google app is in "Testing", Google ends this connection after 7 days.
- **Private, unlisted and scheduled videos, and own captions** need a wider Google permission. Step 1 can be done now; step 2 only after your-channel 01 is live (the app doesn't ask for the permission before that):
  1. Open https://console.cloud.google.com/auth/scopes and pick the youtubeIQ project at the top. Click **Add or remove scopes**. In the box **Manually add scopes** paste `https://www.googleapis.com/auth/youtube.force-ssl`, click **Add to table**, then **Update**, then **Save**.
  2. Open the live site > account menu (bottom left) > **Channel Settings** > **Re-authenticate**. Sign in with the account that owns Agent Desk, leave every box ticked, click **Continue**.
- **Topics** (For you, Channels tab): Claude finds them once a week when the laptop's AI is on. Pick your own on Keywords > For you > **Manage** if the ones shown are wrong.

Not built, and why (DECISIONS #32, 2026-12-23):

- **AI video, voice and music** (thumbnails-video 09): every good source is paid per second.
- **Instagram windows and watermark** (other-sites 06): vidIQ's own log-in, Boost and billing windows.

## How to end a session

1. Tests pass, review findings fixed, branch pushed, preview Ready, merged to `main`, live site checked.
2. Ticket's state in `tickets/ORDER.md`, a "Built" section in the ticket, and "Now" above updated, committed and pushed.
3. If the ticket can't be finished in one session: commit to its branch, write under "Now" exactly what is left, and stop. Never `/compact`.
