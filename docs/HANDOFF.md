# Handoff

Read first: `CLAUDE.md`, `docs/DECISIONS.md` (#31 and #32 are the direction and the way of working), `tickets/ORDER.md`. Older notes: `docs/HANDOFF-history.md`.

## Now

- 2026-12-25: your-channel 12 is live (merge `22993c8`): **Year in Review** under More tools, with the year as slides that can be saved as pictures and the channel's journey (first video, first 100, 1,000 and 10,000 views, best days). Details: "Built" in `tickets/your-channel/issues/12-year-in-review-and-channel-journey.md`; rules: DECISIONS #46. Not checked: the page on the live site itself, because it needs a sign-in, and the year's numbers from the real Google (stand-in only).
- **No channel is connected to Google on the live site** (looked up read-only on 2026-12-25). Until the owner connects it ("Waiting for the owner"), Year in Review shows only the uploads slide and the firsts without their days, and says why.
- **The first live daily job with the Feed's cards ran and was ok:** 2026-12-25, 07:24 to 07:32 Manila time, 34 units, 3 new cards (weekly recap, missing details, suggested competitors), no card failed. No trending keyword card yet, which is right: it needs more nightly counts. All hourly runs since the Feed went live were ok too. The cards that need the Google connection were not made, because there is none.
- **Next: row 22 of `tickets/ORDER.md`, your-channel 13** (Comments inbox): `tickets/your-channel/issues/13-comments-inbox.md`.
- **your-channel 15 is being built in a session of its own** (asked by the owner on 2026-12-25): the channel and all its features follow the signed-in account. It changes `server/channels.ts`, `analytics.ts`, `app.ts`, the jobs and most lists, and takes the next free migration and decision numbers after your-channel 13's. The owner confirmed that ticket 14 works live: Deks Clips shows.
- 2026-12-25: your-channel 14 is live (merge `17fbec4`): the channel picked at Google in Channel Settings is my channel from then on, and switching back brings its drafts, topics and Feed cards back. Until one is connected it stays Agent Desk. For code about my channel use `channels.own()` / `channels.mine()`, and `unlessSwitched` around anything read for a private cache. Details: "Built" in `tickets/your-channel/issues/14-my-channel-is-the-one-i-connect.md`; rules: DECISIONS #45. The owner made the switch to Deks Clips with the real Google on the same day.
- GitHub's check runs one at a time for all branches that are not `main`, so a push to another branch can drop a waiting check: "cancelled" after a few seconds is not a failure, `gh run rerun <id>` starts it again.
- For any page that looks back over my channel: `createLife` in `server/life.ts` (every day since the channel was made, my public videos, `asMe` for reports with the reason when there are none). For another picture to save: `blank` and `saveCanvas` in `web/src/win.ts`.
- 2026-12-25: your-channel 10 is live (merge `98e62e1`): the Feed is the home page, with subscribers and views, the latest video against my usual, and cards made by the jobs. Details: "Built" in `tickets/your-channel/issues/10-feed-as-the-home-page.md`; rules: DECISIONS #44. The first live hourly run was ok (21.8 seconds, 1.2 seconds of CPU) and made 7 cards. Not checked: the page on the live site itself, because it needs a sign-in, so nobody has read those cards yet.
- The suggested competitors, details, keyword and recap cards come with the nightly job (19:00 UTC, GitHub often starts it hours late). "Too little data" on Latest Video stays until 5 earlier videos of the same kind have a count from the same age.
- If a card is missing, read the job's detail first: a card that failed is a line "Feed, <card>: <reason>" there (`vercel logs` for the hourly job, the Jobs log on GitHub for the daily one). To add a card: a new kind in `server/feed.ts`, its words in `web/src/feed-text.ts`, its look in `web/src/Feed.tsx`. Cards that need the Google connection belong in the hourly part, because GitHub has no key for it.
- 2026-12-25: your-channel 11 is live (merge `24cbd47`): suggested competitors with the reason and a dismiss button, a link that asks before it tracks a channel, "First steps" on the home page, and "You against one competitor" on Competitors. Details: "Built" in `tickets/your-channel/issues/11-suggested-competitors-and-quick-track.md`; rules: DECISIONS #43. Not checked: the pages on the live site itself, because they need a sign-in, and the comparison with real counts (made-up channels only).
- For the extension's Track button: open `competitorsLink({ add })` of `web/src/route.ts` (`#/competitors?add=<channel>`). Opened while signed out, the link is lost at the sign-in.
- 2026-12-25: your-channel 09 is live (merge `58d101e`): the page **Milestones** (it replaces "Race to 4K") shows how far the channel is from both steps of YouTube's Partner Program, dates at the pace of the last 28 days, and milestones with their day and a picture to download. Details: "Built" in `tickets/your-channel/issues/09-milestones-and-partner-program-progress.md`; rules: DECISIONS #42. Not checked: the page on the live site itself, because it needs a sign-in, and watch hours, Shorts views and milestone days from the real Google (stand-in only).
- If Milestones says "No numbers just now: YouTube Analytics answered 400", Google refuses the report in `counting` of `server/milestones.ts` (by traffic source, kind of content and day, for a list of videos): look there first. It follows Google's documentation but was never asked from the real Google.
- YouTube raises the limits for new channels on 2027-02-01 (8,000 hours or 20 million Shorts views). The page switches by itself. If YouTube changes them again: `TIERS` and `CHECKED` at the top of `server/milestones.ts`.
- No dates on Milestones yet is right: hours and Shorts views can have one from about Jan 3, 2027 (28 days after the first video), subscribers 28 days after our first daily count (about 4 weeks after Dec 18 to 24, 2026).
- For the Feed (your-channel 10) and the extension: `GET /api/milestones`, normally free; `savePicture` in `web/src/win.ts` makes the picture.
- 2026-12-25: your-channel 08 is live (merge `7c8be77`): Best Time to Post, a map of days and 3-hour blocks with the number of videos behind each, a score for a time, and peak marks on the Calendar. Details: "Built" in `tickets/your-channel/issues/08-best-time-to-post.md`; rules: DECISIONS #41, numbers: `docs/calibration.md`. Not checked: the page on the live site itself, because it needs a sign-in, and views by day of the week from the real Google (stand-in only).
- "No time stands out" and "Too little data" are right answers there, not faults: on 819 real videos the time of posting had no effect beyond luck. The page goes by the channels I follow until 10 videos of mine have a view count at 48 hours within the last 30 days.
- One box of that ticket stays open on purpose: YouTube Studio's own chart needs the extension. What to plug in where: `tickets/extension-studio/issues/05-schedule-helper-and-best-time.md`.
- For any page that needs a good time to post (Feed, Coach, extension): `GET /api/best-time`, free; `judgeTime` in `server/best-time.ts` and the words in `web/src/best-time-text.ts`.
- 2026-12-25: your-channel 07 is live (merge `683705d`): views of the last 60 minutes, 48 hours and 7 days, watch time and subscribers in one line under the top bar of every page. Vercel starts a check of my videos' public view counts every 15 minutes (`live` in `vercel.json`); the steps were exactly 15 minutes apart live. Details: "Built" in `tickets/your-channel/issues/07-real-time-stats.md`; rules: DECISIONS #40. Not checked: the line on the live site itself, because it needs a sign-in, and watch time from the real Google.
- The live numbers begin with the first check: 60 minutes from Dec 25, 2:12 AM Manila time, 48 hours from Dec 27, 1:12 AM, 7 days from Jan 1, 1:12 AM. A dash before that is right. To look at the checks: table `live_checks`, or `vercel logs --environment production --since 20m --query "live:"`.
- Vercel's free plan now takes schedules down to every 15 minutes, 5,000 runs a month for the whole team; the two schedules use about 3,700. CPU: about 0.8 of 4 hours a month for both.
- For any page that needs the live numbers (Feed, Milestones, extension): `GET /api/live-stats`, free; words for each state in `web/src/live-text.ts`.
- 2026-12-24: your-channel 06 is live (merge `98526bb`): Channel Audit with a score, quick wins, videos to improve and the last 28 days against the 28 before; any public channel can be checked. Details: "Built" in `tickets/your-channel/issues/06-channel-audit.md`; rules: DECISIONS #39, scales: `docs/calibration.md`. The public part was checked with the real YouTube on the preview. Not checked: the 28-day part with the real Google (stand-in only), nor the page on the live site itself, because it needs a sign-in.
- If a table on Channel Audit says "No ... just now", its text is Google's own answer. Card numbers (`cardImpressions`, `cardClicks`, asked without a dimension) were never asked from the real Google before: look there first.
- For Best time to post and Milestones: `audit.read('')` on the server or `GET /api/audit` gives my channel's subscribers, views, newest public videos and 28-day numbers, normally free. `compare` in `server/channel-audit.ts` says when a change may be shown as a percentage.
- 2026-12-24: your-channel 05 is live (merge `98014b3`): Calendar with month, week, day and board. Ideas and drafts are planned by dragging; a scheduled video moves on YouTube only after the owner's confirm. Details: "Built" in `tickets/your-channel/issues/05-calendar.md`; rules: DECISIONS #38. No real video was moved: not checked with the real YouTube (needs the owner's consent and own click), nor the page on the live site itself, because it needs a sign-in.
- Times on every page about my videos are Manila's: `whenText`, `dayOf`, `timeOf` and `at` in `web/src/calendar.ts`, `when` in `web/src/VideoDrawer.tsx`.
- 2026-12-24: your-channel 04 is live (merge `5c56063`): Optimize > Drafts plans a video before it exists on YouTube, and uploads its file from the browser as private or for a chosen time. Details, routes, prices and limits: "Built" in `tickets/your-channel/issues/04-drafts-and-scheduling.md`; why every upload starts private: DECISIONS #37. No real video was ever uploaded: not checked with the real YouTube (needs the owner's consent and first upload, see "Waiting for the owner"), nor the page on the live site itself, because it needs a sign-in.
- If the first real upload stops at 0% with "The connection to YouTube broke off", YouTube refuses the file from our page: look at the browser's console, and at `startUpload` in `server/youtube.ts` (the `origin` header) first.
- 2026-12-23: your-channel 03 is live (merge `2bd0de0`): a video on Optimize opens a drawer to change its title, description, tags and thumbnail, publish after a look at old and new, and put an old version back. Details: "Built" in `tickets/your-channel/issues/03-optimize-video-details-and-publishing.md`; rule for every feature that changes a video: DECISIONS #36. Not checked with the real Google.
- For anything that changes a video: `server/video-text.ts` (limits, checklists), the exported tabs of `web/src/VideoDrawer.tsx`. A `videos.update` clears what it leaves out: read first, send everything back. Publishing routes go in `OWNER_ONLY` in `server/app.ts`. Test writes only with the stand-in Google (`test/fake-youtube.ts`, `test/fake-uploads.ts`).
- `leaving.allowed` in `web/src/route.ts` lets a page ask before another address opens; use it for anything unsaved.
- 2026-12-23: your-channel 02 is live (merge `9d59f39`): Optimize lists all my videos with title scores, filters, sort and search, and a video can be moved between Videos and Shorts. Details: "Built" in `tickets/your-channel/issues/02-optimize-list-of-my-videos.md`. Not looked at: the page on the live site itself, because it needs a sign-in, and private, unlisted and scheduled videos with the real Google (stand-in only; needs the owner's new consent).
- For pages that need all my videos (Calendar, Channel audit, Feed): `optimize.list()` on the server or `GET /api/optimize/videos`; it is normally free, with `missing` to show while private videos aren't allowed.
- 2026-12-23: your-channel 01 is live (merge `dc2b890`): connecting the channel also asks Google for private videos, captions and changing videos; Channel Settings shows what is allowed and when the connection runs out. Details, and what the publishing pages should use: "Built" in `tickets/your-channel/issues/01-connect-my-channel-for-reading-and-publishing.md`. The connection that was there keeps working as Analytics only until the owner re-authenticates ("Waiting for the owner"). Not looked at: the page on the live site itself, because it needs a sign-in, and anything that needs the owner's new consent (tested with a stand-in Google only).
- 2026-12-23: keyword-extras 04 is live (merge `9f287da`): Research > Channels has All / Breakout and filters (Subscribers, Views, Avg. views, Country, Channel age), and For You has a "Breakout channels for you" row. Breakout reads the outlier searches of the last 24 hours and costs nothing. Details: "Built" in `tickets/keyword-extras/issues/04-breakout-channels-and-channel-filters.md`. Not looked at: the page on the live site itself, because it needs a sign-in (checked locally with a fake YouTube, and the route with one real search on the Vercel preview).
- For any list of channels: `ChannelCard`, `ChannelResults` and `useChannels` in `web/src/ChannelCards.tsx` (cards, Track, filters with `filterable`); `withGrowth` in `server/channels.ts` turns YouTube's numbers into what those cards need, without a YouTube call. `GET /api/channels/breakout` can feed the Feed and the breakout report (ai-tools 11).
- 2026-12-23: keyword-extras 03 is live (merge `a90d360`): a searched keyword's page shows Views per hour, its change against 7 days ago and a line of up to 30 days, or "collecting since <date>". It reads the nightly counts, so it costs no search. Details: "Built" in `tickets/keyword-extras/issues/03-keyword-trend-views-per-hour-over-time.md`. Not looked at: the page on the live site itself, because it needs a sign-in (checked locally with a fake YouTube, and its routes on the Vercel preview).
- For the Feed (your-channel 10): `GET /api/keywords/trending` gives the Trending Keyword card's data; `trending: null` means no card. It needs 9 nightly counts (counting began around 2026-12-18), so it can be null for some more days on the live site.
- Views per hour (`hourly` in `server/rising.ts`) uses the real time between two counts at least 12 hours apart (`taken_at`, migrations 012 and 013), and only videos both counts saw. Rising's VPH is the same number.
- 2026-12-23: keyword-extras 02 is live (merge `501a350`): the keyword box takes up to 10 keywords as chips, the page shows what they cost before anything is searched, then results and Compare side by side, with Copy and Export. How it works and what was checked: "Built" in `tickets/keyword-extras/issues/02-bulk-keyword-search-and-compare.md`. Not looked at: the page on the live site itself, because it needs a sign-in (the same build was checked locally, and its routes on the Vercel preview).
- A typed keyword now takes two Enters: the first makes a chip (free), the second searches it. `#/research/keywords?terms=a&terms=b` is free to open; `?q=a` searches when it opens, so a link to it must say "1 search". `keywordLink` and `keywordsLink` in `web/src/route.ts` make them.
- 2026-12-23: keyword-extras 01 is live (merge `d033992`): Related, Matching terms and Questions under a searched keyword. Details: "Built" in its ticket.
- For any keyword table: `KeywordFilterRow` (filters, Copy, Export) and `CopyExport` (only the last two) in `web/src/ForYouKeywords.tsx`; `ScoreCells` and `ScoreNote` in `web/src/Keywords.tsx`. `GET /api/keywords` gives only the score, ideas come from `GET /api/keywords/list`.
- 2026-12-23: own-data 05 is live (merge `f516e92`): title score, thumbnail score, title ideas, chapters and comment replies as `POST /api/ai/<tool>`. What to send, what comes back and the real results: "Built" in `tickets/own-data/issues/05-titles-scores-chapters-and-replies.md`. No page uses them yet: those are ai-tools 02, 03, 04, 12 and thumbnails-video 01.
- For the pages that will use them: show the answer's `label` and `notice`; a title's score is there at once (`scoreTitle` in `server/title-score.ts` needs no AI job); `chapters` reads the captions of the owner's own video when only `video` is sent (your-channel 01).
- 2026-12-23: own-data 06 is live: Vercel starts the hourly job every hour, GitHub is only the backup (DECISIONS #34). Confirmed: scheduled runs at 23:13 and 00:13 UTC, both ok. The best hour to post needs some days of hourly checks before it can say anything.
- An hourly run may take 300 seconds (32 now). A ticket that adds slow work to the hourly job must keep it well under that; the free plan has 4 CPU hours a month for the whole project.
- The laptop's old Windows tasks (`\youtubeIQ\hourly` and `daily`) still run on the laptop's own old database, with the same YouTube key and Telegram chat. DECISIONS #8 wanted them removed at the switch to online; `npm run tasks:remove` does it. Not done here: outside this ticket.
- 2026-12-23: own-data 04 is live: AI jobs in the database, answered by Claude on the laptop; For you topics are the first tool. Details and how to add a tool: "Built" in `tickets/own-data/issues/04-ai-on-the-laptop-queue-and-worker.md`.
- The worker is not installed on the laptop (see "Waiting for the owner"), so on the live site AI jobs wait. For a test, run it by hand against the preview database: `node -e "process.loadEnvFile('server.env'); process.env.DATABASE_URL = process.env.DATABASE_URL_PREVIEW; import('./server/ai-worker.ts')"`.
- Not checked yet: a job on the live database (own-data 05 was tried through a Vercel preview, with `ai-worker` on the laptop). Look at one once the worker is installed.
- For the channel pages (your-channel): answers carry `connected: false` (and `reconnect: true` when Google ended the connection), `missing` (needs the wider permission) or `notice` (why there is nothing). Show that text, never empty numbers.
- The answers of the Research routes still carry `searchesLeft`; no page reads it (the top bar asks `/api/keywords/limit`). It can go, with the test lines that check it.
- On a branch preview, or without `TOKEN_KEY`, the "Connect your YouTube channel" link shows its error as plain text instead of a page (as before own-data 02).
- Unfinished "Rising from vidIQ" work is kept on branch `vidiq-data-17-rising` (local only). Don't merge it.

## Facts the next session needs

- Live site: https://youtube-iq-azure.vercel.app (Vercel project `youtube-iq`). A push to `main` goes live after the GitHub check `check`. Every pushed branch gets a preview.
- `gh` is at `C:\Program Files\GitHub CLI`. Settings are in the gitignored `server.env`; never print them. The live database is `DATABASE_URL_PRODUCTION` there, the preview one `DATABASE_URL_PREVIEW`; `npm run migrate` reads `DATABASE_URL`. In Git Bash put `MSYS_NO_PATHCONV=1` before `vercel curl "/api/..."`, or the path gets rewritten.
- Next database migration number: 022. Run it on the preview database first, then on the live one before merging. Migrations only add.
- Tests: 4 shards with `--test-concurrency=1`. More at once runs the laptop out of memory and gives false failures.
- YouTube searches: 100 a day, counted apart from the 10,000 units (1 each). The live site and a local app with the same key share Google's real limit but not our counter.
- The databases are reached through Supabase's pooler, which shares connections: a plain `SET` stays on for the next program. For a read-only look use `BEGIN READ ONLY` ... `COMMIT`, never `SET default_transaction_read_only`: on 2026-12-23 that made the live daily job fail once (run again the same hour, see the Jobs log on GitHub).
- `server.env` has values in quotes: load it with `process.loadEnvFile('server.env')`, not with `grep` or `cut`, or an error message can print them.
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
- **Uploading and changing videos from youtubeIQ, private, unlisted and scheduled videos, and own captions** need a wider Google permission. The app is ready for it since 2026-12-23. Step 1 only tells Google about the permission; without it, step 2 works too but Google may show an extra warning.
  1. Open https://console.cloud.google.com/auth/scopes and pick the youtubeIQ project at the top. Click **Add or remove scopes**. In the box **Manually add scopes** paste `https://www.googleapis.com/auth/youtube.force-ssl`, click **Add to table**, then **Update**, then **Save**.
  2. Open the live site > account menu (bottom left) > **Channel Settings** > **Re-authenticate**. Pick the Google account, then the channel you want to see in youtubeIQ.
  3. If Google says it hasn't verified this app, click **Continue** (it is your own app, in testing).
  4. **Tick every box** (or **Select all**): one for YouTube Analytics, one for your videos, ratings, comments and captions. Google's words include "permanently delete"; youtubeIQ never deletes anything on YouTube. Click **Continue**.
  5. You are back on **Channel Settings**, and all four lines say **Allowed**. If one says **Not allowed yet**, a box was not ticked: do step 2 again.
  6. Then try publishing once yourself: Optimize > click a video > make a small change > **Publish changes** > look at old and new > **Publish to YouTube**. **History** > **Put back** undoes it. No session ever does this on a real video.
  7. Try one upload yourself, with a short test clip: Optimize > **Upload** > type a title > **Time and file** > **Choose the video file** > **Upload…** > leave **Private** on > **Upload as private**. It should end with "Uploaded". You can delete the test video in YouTube Studio. No session ever uploads a real video.
  8. Once a video is scheduled on YouTube, try moving it yourself: More tools > **Calendar** > drag it to another day > look at both times > **Move it on YouTube**. No session ever moves a real video.
  - Google ends the connection after 7 days, so steps 2 to 4 come back every week (Telegram reminds you the day before).
- **Topics** (For you, Channels tab): Claude finds them once a week when the laptop's AI is on. Pick your own on Keywords > For you > **Manage** if the ones shown are wrong.

Not built, and why (DECISIONS #32, 2026-12-23):

- **AI video, voice and music** (thumbnails-video 09): every good source is paid per second.
- **Instagram windows and watermark** (other-sites 06): vidIQ's own log-in, Boost and billing windows.

## For the coordinator chat

One chat starts a new session for every row of `tickets/ORDER.md`, checks it, then starts the next one. It never builds a ticket itself, and hands over to a new chat after 8 tickets.

- 2026-12-25: the second coordinator chat checked rows 5b and 5 to 20: git, the GitHub check, the live site's answer, the row and this handoff. Row 21 is done too (2026-12-25), with the look at the first live daily job under "Now". Next: row 22.
- For each row: git clean on `main`, the last GitHub check passed, no other session building in this folder; start the first "to do" row in this folder, not a worktree; say "Waiting for ticket N" and end the turn; when the app's note comes, check with short commands (git, GitHub check, live site, the row, this file), tell the owner in one or two plain sentences what is live and what was not checked, and start the next one in the same turn.
- The app starts a session only on the owner's own words in that chat, or on its own note that a session of that chat finished. After a message from another session it refuses. So never ask a ticket session to message you, and ask for no idle notices.
- A ticket session that waits for a check in the background ends its turn too early, and its real end may bring no note. Say in every brief: wait in the foreground (`gh run watch <run id> --exit-status`) and end the turn only when everything is done. If it still happens, send that session one message to finish in one turn.
- Every brief also says: only this ticket, `docs/agents/build-one-ticket.md`, this file, never `/compact`, no other sessions, no questions, the preview database for tests, no change to a real video, nothing from `server.env`.
- Read the ticket before writing its brief. Name what DECISIONS #31 makes void in it ("vidIQ's own data", credits, upgrade windows), and what could touch the owner's real channel.
- A ticket that fails in two sessions, or can't go on without the owner, gets "blocked" with the reason; take the next row. If the live site breaks, the merge is reverted before the next ticket.

## How to end a session

1. Tests pass, review findings fixed, branch pushed, preview Ready, merged to `main`, live site checked.
2. Ticket's state in `tickets/ORDER.md`, a "Built" section in the ticket, and "Now" above updated, committed and pushed.
3. If the ticket can't be finished in one session: commit to its branch, write under "Now" exactly what is left, and stop. Never `/compact`.
