# youtubeIQ: decisions

Settled in a grilling session on 2026-12-07. These override PLAN.md where they differ. Feature list: FEATURES.md.

1. **Name:** youtubeIQ (personal use only; if ever published, "YouTube" can't be in a product name).
2. **Start:** Friday 2026-12-18.
3. **Folder (changed 2026-12-07):** tickets as markdown in `tickets/`. Code lives on GitHub (`Bernante/YoutubeIQ`); every push to `main` goes live on Vercel after a GitHub Actions check (#21; was the cloud server, #17).
4. **Version 1 scope:** A1 Competitors, A2 Outliers + A15 Trend Alerts, A3 Most Viewed, A4 Keywords + rank checker + tag extractor. Week 2 decided after using v1.
5. **Own channel:** Agent Desk only. Since 2026-12-25 the channel connected by the account that is signed in (#45, #48).
6. **Competitors:** Claude finds 10 niche channels (AI agents / Claude tools for non-coders) + Kevin Stratvert + Dan Martell; user approves the list before tracking. Approved 2026-12-07: `docs/competitors.md`.
7. **YouTube data:** Data API v3 + Analytics API (free, 10,000 units/day, resets midnight Pacific).
   - Keyword searches capped at 100 a day (changed 2026-12-22: Google counts searches apart from the 10,000 units, 1 each), each cached 24 h.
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

16. **Users and sign-in (2026-12-07):** several users, one shared team space (same channel, since #45 the connected one, competitors, outliers, alerts).
   - Sign in with Google. Two gates: the test users on the Google Cloud sign-in page (Audience, app in Testing) and the app's own `ALLOWED_EMAILS`, checked on every sign-in.
   - `OWNER_EMAIL` (a comma list since 2026-12-18: the user signs in with several of their own Gmail accounts, all owners) adds or removes competitors and changes settings; members view everything and run keyword searches. More roles later if REA on vidIQ's Enterprise team roles shows something worth copying (follow-up, run from the laptop).
   - The 100 keyword searches a day (#7) are one team-wide limit; the page shows how many are left today.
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
25. **Rising copies vidIQ's page (2026-12-18):** the user wants Keywords > Rising 100% like vidIQ, including the shown Volume growth = the real percent x 100 (vidIQ's own display), rounded in vidIQ's steps. "All keywords" (the default) are tags shared by videos on YouTube's US trending charts, followed daily; "Niche keywords" are Saved, For you ideas and keywords searched in the last 30 days. Metric Volume or VPH, period Daily or Weekly (Monthly needs 60 days of counts, so it is shown but can't be picked: 30-day rule, #7), Language and Topic (YouTube category) on All keywords only, as on vidIQ. Replaces ticket 14's source chips and "real percent" line. **Changed 2026-12-22 (#31):** growth is shown as the real percent again, not x 100.
26. **Backups (2026-12-18, vercel-supabase ticket 10):** a GitHub Actions workflow dumps the live database's `public` schema nightly (pg_dump 17 over Supabase's session pooler), encrypts it with AES-256-GCM using `BACKUP_KEY` (GitHub secret; the owner keeps a copy in a password manager), checks the file can't be read without the key, and keeps it as a 14-day artifact. Any failure, timeout, or a missing key once the database secret is set sends one Telegram message. Restoring: `docs/restore.md`. Replaces the Cloud Storage backup of the VM plan (#18).

27. **vidIQ's own data, from the owner's vidIQ account (2026-12-18):** the user wants every feature 100% the same as vidIQ, results and numbers included ("no matter what"); "own data" approximations are not accepted. So youtubeIQ takes its data from vidIQ's servers (`api.vidiq.com`, or vidIQ's MCP server `mcp.vidiq.com`) signed in with the owner's vidIQ account. Told once and accepted: full lists need a paid vidIQ plan (Free returns 3 rows), vidIQ's terms forbid automated use and can block the account, and a change on vidIQ's side breaks youtubeIQ until fixed. Groq is no longer needed for topics. Widens #15 (REA) and replaces "Own data" ratings in `docs/PARITY.md`. Next: research how the login token is kept and refreshed (web token vs MCP OAuth), then tickets.

28. **How youtubeIQ reaches vidIQ's data (2026-12-19):** through vidIQ's MCP server `https://mcp.vidiq.com/mcp`, signed in once by an owner with OAuth (dynamic client registration, PKCE, refresh tokens; vidIQ made it for outside apps), token encrypted with `TOKEN_KEY` and refreshed by the server. vidIQ's web API (`api.vidiq.com`, the web app's own login token) only for pages with no MCP tool, after vidiq-data ticket 01 checks whether the MCP token works there. Each research call costs 5 vidIQ credits (Free plan: 150 a month), so replies are cached (24 h research, 1 h live stats) with a team-wide daily credit limit. youtubeIQ shows only what vidIQ shows for the account's plan. The YouTube channel is connected once in Channel Settings with a channel switcher, like vidIQ. Research: `docs/vidiq-access.md`; tickets: `tickets/vidiq-data/`.

29. **vidIQ numbers with credits, daily claim on (2026-12-19):** asked after the user wanted vidIQ's paid data free. youtubeIQ never gets around vidIQ's credit meter. The user chose vidIQ's own numbers paid with credits (not youtubeIQ's free formulas, not a mix); the 24 h cache and the daily limit (#28) protect the credits. youtubeIQ also claims vidIQ's free daily credits once a UTC day with `vidiq_daily_credits_claim` (free, adds credits only): vidiq-data ticket 13. The sidebar copy (account row, credit ring, popover) was merged and put live the same day.

30. **Sign-in like vidIQ's (2026-12-19, adds to #16; the sign-in pages don't follow #13's fonts and colours):** the user asked for the sign-in page 100% like vidIQ's. Besides Google: email + password and Continue with Claude, still only for `OWNER_EMAIL` / `ALLOWED_EMAILS`. Each way shows only once its keys are set, so there are no dead buttons. A confirmation link works at once only in the browser that signed up; elsewhere it asks for a new password (otherwise a stranger could sign up with the owner's email and have their password switched on). No ChatGPT button: OpenAI gives "Sign in with ChatGPT" only to selected partners (waitlist: https://openai.com/form/sign-in-with-chatgpt-interest/). Satoshi's licence (ITF Free Font License 2.0) allows self-hosting but not handing out the file, and the repo is public: the build downloads it.

31. **youtubeIQ becomes independent of vidIQ (2026-12-22):** the user wants their own tool: the same kinds of features as vidIQ, free, no credits, for personal use. **Replaces #27, #28 and #29, and the "100% the same results" goal in #23.** Tickets: `tickets/own-data/`.
   - **Data:** YouTube Data API, YouTube Analytics API and youtubeIQ's own formulas (`docs/calibration.md`). Nothing is read from vidIQ any more. No made-up numbers: what can't be known (vidIQ's search volume) is left out or labelled as our own estimate.
   - **Searches (changes #7):** since 2026-06-01 YouTube gives `search.list` its own limit of 100 calls a day at 1 unit each, apart from the 10,000 units for everything else. The app's daily limit goes from 50 to 100. One Google project only: more projects to get round the limit are against YouTube's rules.
   - **AI (changes #9):** Claude on the owner's laptop (`claude -p`, the owner's own plan, owner's requests only), through a job queue in the database so the live site can ask for it. Groq (#9) is the backup when a key is set. No free source for AI-made pictures was found, so that feature is left out.
   - **Look:** page structure, tabs and filters stay. Colours, fonts and words are youtubeIQ's own (#13), on the sign-in pages too (changes #30). Pages that only make sense at vidIQ go: Plans, Affiliate Center, Learn, Coaches, Subscribers, credits, locked rows.
   - **30-day rule (#7) stays:** competitor history covers 30 days.
   - **Open point:** YouTube's developer policies (III.E.4.h) ask for approval before making scores from its API data (Section L, audited analytics tools). Told to the owner; not applied for yet.
32. **How it gets built (2026-12-22):** the user does no approving. A ticket goes live when its tests pass, its review is fixed and its Vercel preview is Ready: the session merges to `main` itself. **One new session per ticket, never `/compact`:** each session ends by updating `docs/HANDOFF.md`, and the next one starts from it. A step only the user can do (password, new account, payment, Google consent, deleting live data) is written under "Waiting for the owner" in the handoff, and work goes on with the next ticket.
   - **2026-12-23:** the owner said to build everything without asking. The tickets under "Waiting for the owner" in `tickets/ORDER.md` marked "your decision first" are decided by the session that builds them, with a free option. Only payments, new accounts and sign-ins stay with the owner.

33. **How the laptop's AI works (2026-12-23, own-data 04, adds to #31):**
   - The whole question (rules, data, answer form) is stored in the job, so the laptop's worker needs no update when a tool is added. Text from YouTube goes only in the data, as JSON, never in the rules; Claude runs without tools and sees none of our keys.
   - Model: `sonnet` (`CLAUDE_MODEL` changes it). Questions and answers are deleted after 30 days (#7).
   - Channel topics are looked for once a week, not every night: they change slowly, and new ones cost up to 10 searches.

34. **Vercel starts the hourly job (2026-12-23, own-data 06, changes the job schedule in #21):** with Vercel Schedules, which now run hourly on the free plan (0 to 15 minutes late, 5,000 runs a month, 300 seconds a run). The function they call is private: it has no address on the internet, so no secret exists that could leak. GitHub's schedule stays as a backup that only runs the job when no run started for 80 minutes; the daily job and the nightly backup stay on GitHub. Not chosen: Supabase's `pg_cron` + `pg_net` (needs a public address, a secret in two places and two database extensions that a restore must set up again) and a Windows task (the laptop is off at night). Free limit to watch: 4 CPU hours a month for the whole Vercel project; every run prints its CPU time in the Vercel log.

35. **AI scores (2026-12-23, own-data 05):** the AI never gives a title a number: fixed rules do, so the same title always gets the same score. A thumbnail's score is our sum of five ratings by Claude, so it can move a few points. Both are called youtubeIQ's own and "not a forecast of views" in every answer. The site never reads pictures for the AI; the laptop does, and only from YouTube's picture addresses. What the AI must follow (chapter times that exist in the transcript, YouTube's chapter rules, no copied titles) is checked by our code, not trusted.

36. **Changing videos on YouTube (2026-12-23, your-channel 03):** straight through Google's own API, never without the owner's click on a page that shows old and new next to each other, and never over a change somebody made meanwhile. The version before each change is kept for good: it is the channel's own text and picture, not a YouTube statistic, so the 30-day rule (#7) doesn't apply. Versions of videos that were not public go with "Remove connection". Every later feature that changes a video uses the same confirm step.

37. **Uploading videos (2026-12-24, your-channel 04, adds to #36):** the file goes from the owner's browser straight to YouTube, because Vercel takes at most 4.5 MB a request. The server opens the upload and keeps Google's token; the browser only gets the address of that one upload. Every upload starts as private. The time it goes public is set afterwards, by the server, only when the owner chose it in the confirm step and it is still at least 5 minutes ahead: YouTube publishes at once when a time has passed. This costs 51 units more than sending the time along with the file, and is worth it. Drafts are the owner's own texts and pictures, so the 30-day rule (#7) doesn't apply.

38. **Calendar (2026-12-24, your-channel 05, adds to #36):** an idea is a draft that is marked as one, so it becomes a draft without copying. Dragging our own plans saves at once; dragging a scheduled YouTube video only opens the confirm step. The server moves it only when YouTube still has the time the page showed, the new time is at least 5 minutes ahead, and the old one is too: in the last 5 minutes the video could go public just before our change, which would make it private again. The old time is not kept in History: it is shown in the confirm step and in the message afterwards. Days and times are always those of Manila.

39. **Channel audit (2026-12-24, your-channel 06, adds to #31):** the score comes from fixed rules on public numbers only, so the same rules hold for my channel and any other. What can't be judged gets no points and leaves the 100, and is never counted as 0; under 3 of 5 categories there is no score. Percentages of change need at least 10 before. A number Google's reports don't have is named as missing, not estimated (end screen clicks).

40. **Real-time stats (2026-12-25, your-channel 07, adds to #31 and #34):** views of the last 60 minutes, 48 hours and 7 days come from our own checks of the public view counts, because YouTube Analytics runs 2 to 3 days late.
   - **The 15 minutes are real:** Vercel's free plan now allows a schedule every 15 minutes (its own docs, checked 2026-12-25; #34 said hourly). It starts at the same second every time (the hourly job: 30 of 30 runs at 13:24 past the hour), so the steps are even. Same kind of private function as the hourly job: no address, no secret. Not chosen: Supabase's scheduler (needs an address and a secret, see #34) and checks only while the page is open (nothing counts at night).
   - **Cost:** 96 checks of the 50 newest videos and 3 readings of the subscribers are 99 units a day; at 99 the checks stop. They also stop from the daily warning level on (`QUOTA_WARN_UNITS`, 8,000). Vercel: about 3,700 of 5,000 free runs a month together with the hourly job, and about 0.4 of the 4 free CPU hours (0.5 seconds a check, measured live).
   - **No number the checks can't support:** a period must begin within 5 minutes (60 minutes), 30 minutes (48 hours) or 2 hours (7 days) of its exact start and end at a check of at most 20 minutes, 3 hours or 12 hours ago; else there is a dash with the reason and the time the number comes. Views from before a period, of a video first counted during it, are left out and the page says how many.
   - The checks have their own table, apart from the hourly view checks, so views per hour, outliers and the best hour to post stay as they were. Which numbers show is one choice for the page and the later extension, made by the owner.

41. **Best time to post (2026-12-25, your-channel 08, adds to #31):** a map of 7 days and 8 blocks of 3 hours, in Manila time.
   - **3 hours, not 1:** 168 single hours would leave most with a video or none. A block without videos stays empty, one with fewer than 3 says "too few", and every block shows how many videos it rests on and whose.
   - **My videos** are compared by their views in the first 48 hours, from our own checks. They count from 10 on; before that, and for blocks where I have too few, the channels I follow stand in, named as such. Those are compared by all their views so far, because their first 48 hours are only known since we follow them.
   - **A peak must be more than luck.** On 819 real videos of 20 channels the hour of publishing made no difference that chance doesn't make too (`docs/calibration.md`). So a block is only called a peak when chance would hardly ever make one on the whole map, and "No time stands out" is a normal answer.
   - Counts are kept for 30 days (#7), so my own map covers about the last 4 weeks. YouTube Studio's chart "When your viewers are on YouTube" is not in any API; it goes in front of both maps once the extension can read it (extension-studio 05).

42. **Milestones and Partner Program (2026-12-25, your-channel 09, adds to #31):** the page is called Milestones, not "Race to 4K": that is the name of vidIQ's contest, and 4,000 hours stop being the limit soon.
   - **Limits from YouTube's own help pages**, read on 2026-12-25 and dated on the page: 500 subscribers, 3 uploads in 90 days and 3,000 hours or 3 million Shorts views for the first step; 1,000 subscribers and 4,000 hours or 10 million Shorts views for the full program. **From 1 February 2027 new channels need 8,000 hours or 20 million Shorts views** for the full one. Both show until then, and a date after that day goes by the new limit. They stand at the top of `server/milestones.ts`.
   - **What counts** is as near as YouTube Analytics lets us come: videos that are public now, hours without Shorts and without views from ads, engaged Shorts views from the Shorts feed only. YouTube also drops playbacks of low quality, which no report shows, so YouTube Studio stays the official count and can be lower.
   - **A date** needs 28 full days since the first public video with something watched on at least 7 of them, or 28 days of our own daily subscriber counts and at least 10 new ones. It allows for the hours that get older than 365 days. A date more than 2 years away is not given.
   - **The day of a milestone** comes from YouTube Analytics day by day, else from our own daily counts when we saw it happen, else the page says that it isn't known. Nothing is stored for it.

43. **Suggested competitors and my channel against one (2026-12-25, your-channel 11, adds to #31):**
   - **"My searches"** are the kept ones of Keywords, Videos and Shorts, the nightly For you ones included. "Similar" is left out: its words come from one video. A search is about a topic when it holds all of the topic's words, or when For you made it from that topic. Channels outside my topics are still suggested, but after the others.
   - **Dismissed channels** are kept until I bring them back: only their IDs, no YouTube numbers, so the 30-day rule (#7) doesn't apply.
   - **A link never changes anything by itself.** It opens a question; the owner's click does the work. The same goes for later links (extension, Feed).
   - **Comparing two channels** uses only days counted for both, so both numbers cover the same time. What one of them lacks is left out for both and named. No percentage under 10 at the start (#39).

44. **Feed as the home page (2026-12-25, your-channel 10, adds to #31):**
   - **Who makes the cards:** the hourly job on Vercel looks for breakout videos of the channels I follow, and once a day (its first run after midnight in Manila, and again when the connection was missing then) makes the cards that need my Google connection: milestones, search terms, related videos. The daily job on GitHub makes the others: suggested competitors, trending keyword, missing details, weekly recap. GitHub has no key for the Google connection, on purpose. A card that fails, or takes more than 30 seconds, is a line in the job's log and never an error of the job.
   - **One event, one card.** The event is stored with a unique name. A card shows for 14 days and is deleted after 30 (#7). Only for missing details the bare name stays, so the same video isn't brought up again and again.
   - **Few, not many:** at most 3 breakouts in 24 hours (3x the usual views, 1,000 views, not older than 14 days), one video with missing details a day, one card of suggested competitors at a time and only for 3 or more new ones, a keyword only when its views per hour grew by 25% or more. Search terms, related videos and the recap come once a week, from Monday on.
   - **Numbers stay those of the moment** the card was made, except what has been done since: a tracked or dismissed channel, or a fixed description, changes the card or takes it away.
   - **Latest video:** compared with the usual (median) views of my up to 9 earlier videos of the same kind (long or Shorts) when they were as old, from our own checks. From 24 hours on; it takes 5 such videos and 10 usual views, else it says what is missing. A video whose check is overdue while others are counted is gone from YouTube and is skipped. Under 0.75 times is Underperforming, over 1.25 times Overperforming.
   - **A dismissed card is gone for the whole team**, so only the owner can do it, with Undo.
   - **No switch for automatic thumbnails:** it turned AI-made pictures in vidIQ's cards on and off, and there are none here (#31). A switch without an effect would be a dead button.

45. **My channel is the one connected at Google (2026-12-25, your-channel 14, replaces #5 and changes #16; "for the whole team" replaced by #48):** the owner has several channels and wants the picked one to show, instead of "Another channel".
   - **One channel at a time, for the whole team.** The sign-in to youtubeIQ gives only name and email, so the channel comes from "Connect" in Channel Settings. `AGENT_DESK_HANDLE` only counts until a channel was connected; removing the connection doesn't change the channel.
   - **Switching loses nothing of ours:** drafts, topics and the Feed's cards about a channel wait with its ID and come back with it. For You's ideas are made anew. The channel before stays followed on Competitors, so its counts go on. Competitors, saved keywords and other settings are the team's and stay.
   - **Private data goes with its connection** (as in your-channel 01), also at a switch: private texts, captions, uploads under way.
   - **Every box at Google is needed now:** without "manage your videos" Google doesn't say which channel was picked, and numbers of one channel could show under the name of another.

46. **Year in Review and channel journey (2026-12-25, your-channel 12, adds to #31):**
   - **The year's numbers** are YouTube Analytics' own, day by day over the channel's whole life, never our 30-day store. So a year is YouTube's, in Pacific time, up to the last day it has counted, and each slide says from when to when. Uploads are the videos that are public now, by their day in Manila (#42).
   - **What isn't known has no slide**, and the page says why in words. An empty year shows real zeros, and no best video or best month.
   - **Best video:** the most views within that year, among my public videos. When a private, unlisted or deleted one had more, the page says so without naming it.
   - **Journey:** the first public video, the first 100, 1,000 and 10,000 views of the whole channel with the days Milestones shows (later firsts once they are reached), and the best days: one for every 7 days with views, at most 3, because of a few days nearly all would be "best".
   - **A slide is drawn once,** as the picture that gets saved (4:5). Nothing is posted, and there is no share page or link like vidIQ's.
   - In January the page opens on the year before.

47. **Comments (2026-12-25, your-channel 13, adds to #36):**
   - **A reply is public, so it is always the owner's own click.** One reply goes out with the button that names its price; several only after a list of every reply as it will read. They go one by one and stop at the first fault.
   - **Never the same reply twice.** YouTube doesn't protect against it, so we write each reply down before it goes out and look at YouTube first (1 unit more, worth it). After a lost answer nothing more goes to that comment for 10 minutes, unless the reply is found there.
   - **What others wrote is not kept:** a saved comment is only its ID, read anew when the list opens, so the 30-day rule (#7) isn't touched and a deleted comment is gone here too. Templates are my own texts and stay until I remove them.
   - **"Unanswered"** means without a reply from my channel. YouTube sends 5 replies of a thread at most; when mine isn't among them the page says that it can't tell, and "Show all replies" settles it.
   - **Saved comments and templates belong to a channel** by its ID, so a switch (#45) needs no moving.
   - A member can read everything; replying, saving and templates are the owner's.

48. **Each signed-in account sees its own channel (2026-12-25, your-channel 15, replaces "one channel at a time, for the whole team" in #45 and the shared space in #16):** the owner: "it depends on what account's channel, not on what you know as accounts and channels".
   - **The email of the sign-in decides,** however it signed in. Each email has its own channel and its own connection to Google. Nothing about a channel, account or niche is built in. `AGENT_DESK_HANDLE` is optional and only read once, to give data from before accounts its channel.
   - **Without a channel** the first visit goes straight on to Google, once per email. After that it is a "Connect your channel" card, never somebody else's channel.
   - **Everything about a channel belongs to the channel,** not to the email: competitors, topics, keywords, drafts, cards, templates, alerts. So two emails with the same channel share it, and picking a channel again brings all of it back.
   - **Members manage their own channel like the owner.** This also replaces "only the owner" in #44 (dismissing a card) and #47 (replies, templates). Only the owner has: the list of who may sign in, and the AI jobs, because they use the owner's Claude plan. For a member's channel, topics come from its own tags and titles instead of the AI.
   - **Shared by all:** units, searches, stored public videos and counts, the cache of public searches, Most Viewed, Rising "all keywords", the jobs.
   - **Jobs** take the connected channels one after the other. One that fails is a line in the job's detail with its name. An email that lost its access is skipped, where the list of allowed emails is known (Vercel).
   - **Alerts:** at most 5 a day for each channel, only from its competitors, and the message names the channel. My own videos are not alerted.
   - **Removing a connection** ends it at Google only when no other email uses the same channel, and the private data goes with the last one.
   - **The laptop app and previews** have no sign-in: there the channel connected last counts.

49. **Title ideas for my videos (2026-12-25, ai-tools 02, adds to #33, #35 and #36):**
   - **Only on a click,** never when a video opens: every answer uses the owner's Claude plan. The rules score needs no AI and is always there.
   - **The AI gets what is known of the video and nothing else to claim:** captions, title, description, tags. Titles of others are examples of how to build one, never a source of facts. It may not add a reason, reaction or outcome that nothing says. It still does so now and then, so the page asks the owner to read an idea before using it.
   - **An idea only fills the draft.** Publishing stays the confirm step of #36.
   - **The title of a video that isn't public never becomes a YouTube search,** because searches are kept for everybody. The owner can type a search phrase instead.
   - **What was asked about a video is found again** through its question, so nothing is lost while the laptop is off. Questions that hold captions or a hidden video's text go only to the laptop, and are deleted with the connection.

50. **Description, tags, chapters and risk words (2026-12-26, ai-tools 03, adds to #49):**
   - **The AI writes parts, our code makes the text.** So the format, the 3 lowercase hashtags and YouTube's limits always hold. Links, hashtags and times the AI adds by itself are taken out.
   - **What only the owner knows stays:** the chapters that start at 0:00 and every line with a link or an email address. The rest of the old text is replaced, and Undo brings it back.
   - **Every description ends with 3 hashtags, Shorts too.** The owner's cartoon Shorts sometimes go without: take them out in the draft.
   - **Tags get no score by themselves,** because a score costs a search. Known ones are used, the owner decides about the rest on Research.
   - **Risk words are our own list, not YouTube's:** YouTube publishes rules on subjects, no words. The note says so, gives the reason, and never blocks publishing.

51. **Title Generator (2026-12-26, ai-tools 04, adds to #33, #35 and #49):**
   - **History is kept for good, the question is not.** The question holds other people's titles and view counts, so it goes after 30 days (#7, #33). Before that, what is mine is copied into its own table: what I typed and picked, the titles made for me, my favourites. Of a remixed video only its ID stays; its title goes after 30 days too. A reason that quotes an example is left out. A run that was never answered goes with its question.
   - **Runs belong to the channel** (#48). Ideas for one of my videos (#49) are no run: they stay in the video's drawer.
   - **Favourites steer only the next run about the same idea or video,** so one subject never leaks into another.
   - **Reference channels are followed ones,** at most 5, and only titles with at least twice the channel's usual views count as examples. A channel without any is named, not filled up with ordinary titles.
   - **Copies are dropped by our code:** the same title, or one with a whole example of 4 words or more in it. My own idea and search phrase are never a copy.
   - **Remix reads the video like any stranger** (public access only), so nothing private can get into the history. Its maker's results, money and tests are not mine to claim: the AI is told to leave them out, and the page asks to read a title before using it.

52. **Script Writer (2026-12-26, ai-tools 05, adds to #33, #35, #48 and #51):**
   - **My notes are the only truth.** The AI must name the words in my idea or notes behind each claim, and our code looks them up; what isn't found, and every number that isn't there, is marked "check this". Better a mark too many than a wrong claim read aloud. In a change of a part, what stands in the script without a mark counts as checked.
   - **Nothing changes in a script without a click,** and every change is a version, kept for good: it is my own text. Notes, scripts and styles belong to the channel (#48).
   - **A channel's rules are a style, not the app's.** The owner's script guide is offered as the "Agent Desk" style, in short words of our own, because the repository is public. The fixed instructions only hold what fits most videos, and a style overrules them.
   - **A reference video teaches the build, nothing else.** Facts from it are claims to check. Sentences with 8 words in a row from it are left out, not marked: they would stay longer than 30 days. For my own video its captions are used, and my own words may come back.
   - **At most 15 minutes of script,** so one answer fits the 3 minutes the laptop's AI has. Longer ones in pieces would cost several questions and lose the thread.
   - **Break tags come from the layout of the text,** set by our code: so they are right after every edit, and the seconds are counted, not guessed.

53. **Daily Ideas (2026-12-27, ai-tools 06, adds to #7, #33, #35, #48 and #51):**
   - **One question a night for each channel of the owner,** without a search, and none while one waits. A failed one is quiet: the page shows it, the job's log and Telegram don't.
   - **An idea stands on something we gave it.** It names its sources by number and our code looks them up; without a real one it is dropped. Few good sources give few ideas. What I type myself is a source too.
   - **The view prediction is a fixed rule on real scores,** the middle one of similar videos, never the AI's opinion. On 795 real videos it was a weak sign, so the page says that with the numbers, one video alone never gives more than Medium, and without a similar video there is no prediction.
   - **Dismissed ideas steer the AI and are blocked by our code;** saved ones show my taste. Both are mine and stay for good, without other people's titles and scores after 30 days. Undecided ones go after 30 days.
   - **The Script Writer warns about an idea from here:** it treats an idea as my own facts (#52), and this one the AI wrote.
   - **No Feed card:** one more card every day is against #44.

54. **Create hub and blueprints (2026-12-27, ai-tools 07, adds to #7, #33, #44, #48, #51 and #53):**
   - **Opening the page costs no search and no AI question.** The sections come from what is stored or from my own Analytics and comments. Only a click asks the AI, up to 5 units.
   - **Every section names its source and is hidden without one.** A folded list says which ones are not shown and why, so an empty page is no riddle.
   - **A content gap is counted, not guessed:** a topic in titles of at least 3 followed channels in 30 days, whose words stand in no title or tag of mine. A tag alone is no proof that a channel covered it. My own broad title may hide a narrower gap: better one too few.
   - **The plan is mine and stays for good.** Titles, comments and search terms of others behind it go after 30 days, and what only the Google connection gives goes with it.
   - **A viewer's comment is no text for my video.** The question is answered, not quoted: sentences with 8 words in a row from it, or from another video's description, are left out, like whole titles and amounts nobody gave.
   - **One topic, one blueprint:** the same start opens the one that is there. My own idea makes a new one each time.
   - **Only for the owner,** like Daily Ideas, because it uses the owner's Claude plan.

55. **AI Coach (2026-12-27, ai-tools 08, adds to #7, #31, #33, #35, #47, #48 and #54):**
   - **Claude gets no access.** It names lookups from a fixed list, our server makes them and asks again: 2 rounds for Regular, 4 for Deep thinking, then it must answer. So a text from YouTube can at most make it ask for a wrong lookup, never change or send anything.
   - **Every number is checked by our code,** against the lookups a part names, my own words and earlier answers of the chat. A sentence with another number is left out, and the page says so: better a gap than a wrong number. Numbers in titles and comments only count as quotes.
   - **Regular is the small model (`haiku`), Deep thinking the large one (`opus`).** Opus uses the plan up faster, so Regular is the default.
   - **A YouTube search needs my yes,** with the exact phrase on the page, because searches are few and kept for everybody.
   - **My questions stay, answers don't:** they are full of YouTube's numbers, so they go after 30 days (#7), those with my Analytics also with the connection. "Answer again" brings today's numbers.
   - **Chats belong to the channel** (#48); only the owner may ask, like all AI pages.
   - **Comments go to the AI without the names** of who wrote them, and are kept only inside the answer's lookups for those 30 days.
   - **No streaming:** an answer is only shown after its check.

56. **AI Coach: projects, files, own skills, shared links (2026-12-27, ai-tools 09, adds to #7, #33, #48 and #55):**
   - **My files are read in the browser,** and only their text or a small copy of a picture is kept: no paid store, and room in the free database. Kept once and for 30 days; only the name stays.
   - **Files go only to Claude on the laptop,** never to Groq, and are data like everything else: what stands in one is no instruction, except its style when I ask to work by it.
   - **Numbers from a picture are the exception to "every number is checked" (#55):** our code can't read pictures, so they stay and are marked as not checked. Else a screenshot would be useless.
   - **My skills are my own instructions,** but they don't stand above the rules on numbers and on what the coach may do. At most 5 are on: all go along with every question, which costs Claude's plan.
   - **A shared link shows only marked answers of one chat,** those that were there when I shared it. What holds my Analytics, or came after I attached a file, needs my yes each time; without a working Google connection Analytics are never shown. Switched off means gone for good.
   - **No connections to other apps:** each needs an account and a consent, and a file does the same job.

57. **AI Coach proposals (2026-12-27, ai-tools 10, adds to #7, #36, #38, #48, #52, #55 and #56):**
   - **The AI only proposes.** Its answer names changes, our code checks them, and only my click on a list with old and new does them, through the same way as on the page of the video (#36). There is no setting to accept by itself.
   - **A description or tags may only be replaced when the coach has read them for this very answer** and they are still the same: else something I added since would be gone without a word.
   - **Only my own words count as mine:** my questions, skills and files. What the coach said before, or the title of a video I picked, proves nothing, so it can't bring in somebody else's title or a made-up result.
   - **Links a new description adds or drops are named,** because a comment the AI has read may have put one there.
   - **All accepted changes of one video go out as one,** for 51 units instead of 51 each.
   - **What fails is said, not hidden:** a proposal our code drops leaves a line with the reason; an accepted one that YouTube refuses stays open with the reason.
   - **Calendar entries are saved as ideas** (#38); plans that exist are moved on the Calendar only.
   - **Proposals go with their answer** (30 days, connection), and never onto a shared link.

58. **Scheduled reports (2026-12-27, ai-tools 11, adds to #7, #33, #34, #48 and #55):**
   - **A report asks the AI once.** I pick what it reads, our server reads it, and there is no second round and no YouTube search: a report runs when nobody can say yes.
   - **One open question for each report.** While the laptop is off, the runs that come due in the meantime are skipped, not saved up.
   - **Reports may send only news of failure once,** until one works again, and never fail the hourly job.
   - **What I typed stays, results go after 30 days** (#7), those with my Analytics also with the connection. Without a working connection such a result is hidden and goes into no new question.
   - **YouTube changes come from YouTube's own pages only.** Its words there count as facts; titles and comments of others still count only as quotes.
   - **No Feed card and no email:** the page and Telegram are enough.

59. **AI comment tools (2026-12-27, ai-tools 12, adds to #7, #31, #33, #44 and #47):**
   - **A scan starts only on my click,** and reads at most 200 of the newest public comments. The AI gets no names, and nothing of a video that isn't public.
   - **What viewers wrote is not kept** (#47): a scan keeps the IDs of the comments and their labels, for 30 days (#7). The question goes once it is answered and taken over, by the daily job at the latest; reply drafts go with the first daily job after they are a day old.
   - **My own labels stay for good,** win over the AI's, and are an example for later scans.
   - **One topic for each comment,** the first that fits of a fixed order: spam, business, correction, question, request, criticism, praise, other.
   - **Notable** is counted by our code, not by the AI: 1,000 subscribers, or 3 comments in the scan.
   - **A draft never goes out by itself, and never guesses.** What only I know is a gap, `[[...]]`, that can't be posted. Links that aren't mine are left out; an unknown website or number is marked.
   - **One Feed card for all unanswered comments,** not one for each. It holds IDs only.
   - **Only the owner scans and drafts,** because it uses the owner's Claude plan (#48). Members see a notice; the Feed card is for everybody.
   - **Not built:** other people's videos, a label of its own for hate, reading only what is new since the last scan.
60. **AI video review (2026-12-27, ai-tools 13, adds to #7, #31, #48 and #49):**
   - **No forecast of views.** Tested on 64 old videos of 12 channels we follow, with only what was known before each came out: my usual views were typically off by 1.74 times, the forecast by 2.03 times. None of my own videos can be tested yet. So no 14-day range and no comparing after 14 days, here or in the extension. Numbers: `docs/calibration.md`.
   - **A review starts only on my click,** so there is none in the background. Only the owner asks, because it uses the owner's Claude plan (#48).
   - **The video file never leaves the computer.** 36 frames, the times when the picture changes, the loudness and the text are sent. The frames go after a day, or when the AI has looked at them if that is later. Reviews go after 30 days (#7), with the Google connection when they hold its data, or with the draft.
   - **Only what can be known is judged.** Editing needs the file. Retention is counted from YouTube's own curve by our rule, and is "not known" before a video is out. Fewer than 3 judged areas: no score for the whole.
   - **Hook and sound are judged by the own file,** title and look also next to similar outliers: YouTube gives nobody the words or sound of other people's videos.
   - **Places outside the video, and sentences with a number nobody gave, are left out** of the AI's answer.
   - **A cut in YouTube Studio can't be undone** once it is saved (YouTube's help, read on 2026-12-27), so the AI advises one only where the video is clearly better without the part, and the page warns.
   - **An unlisted or private video counts as not out yet.** Its title is never sent to YouTube as a search.
   - **Not built:** speech to text for drafts. The browser has none that is free and good without a big download; after an upload YouTube makes the captions.

61. **Reviews with notes on frames (2026-12-28, ai-tools 14, adds to #7, #36 and #56):**
   - **Videos stay on YouTube.** The free database is too small for them, so a review holds only the video's ID. Before a video is out it must be unlisted, and only the owner sets that, in YouTube Studio.
   - **Nothing is drawn over YouTube's player:** its rules forbid it. A drawing is made on a frame of my own file in the browser, and only the finished JPEG is kept, 20 MB for all of a channel.
   - **What I and visitors wrote stays until I delete it.** It is not YouTube data, so the 30 days of #7 don't count.
   - **A shared review shows all of it,** and the page says so before I make the link. Visitors send a name and words, nothing else: no pictures, no HTML, no changes.
   - **The shared page has a script,** unlike a shared chat (#56), because it must know the time in the video. Its security policy allows only that script and YouTube's player, and YouTube learns our address but never the secret part of the link.
   - **Everybody with a channel can use it,** because it costs none of the owner's Claude plan.

62. **youtubeIQ inside Claude and ChatGPT (2026-12-28, ai-tools 15, adds to #7, #16, #31, #48 and #55):**
   - **Apps only read.** There is no tool that changes a video, a comment, a draft or a setting, and none is to be added here: outside our pages nobody sees old and new next to each other (#36).
   - **An app has the rights of the account that allowed it,** on every request: its channel, owner or member, and nothing once the email may not sign in any more. What is the owner's page on the site is no tool for a member.
   - **A search can't wait for my yes as in the coach (#55),** because the app asks its own way. So the description names the cost, and the day's 100 are the limit.
   - **Comments are left out:** they are words of strangers, and the app may hold other tools of mine that such words could try to use.
   - **The sign-in is our own small OAuth server,** as MCP asks for, without a new service or library. An app registers itself and nothing of that is stored, so strangers can't fill the database.
   - **Answers only go to Claude, ChatGPT or a program on my own computer.** A list of addresses is safer than a name an app gives itself. Another web app needs a line in `WEB_APPS` of `server/app-access.ts`.
   - **Tokens are stored as hashes, end by themselves, and end at once with Remove** or a new password.
   - **The data goes to the company behind the app.** The page says so before I connect one.
   - **Not built:** Slack (Telegram covers it) and API keys.
63. **Channel analysis (2026-12-28, ai-tools 16, adds to #7, #31, #48, #49 and #55):**
   - **The AI sorts and words, our code counts.** The AI names the videos and facts behind each line by number. A line that names too few, or holds a number nobody gave, is left out. "Works better than usual" is counted by us: the median views of the named videos against my usual for the same type.
   - **Too little data says so.** Under 5 public videos no question is asked. A format gets a verdict only with 3 settled videos (7 days old or more) and a usual made from at least 5; the audience numbers need 100 views in 90 days.
   - **My words are never overwritten.** Running it again replaces only the lines the AI wrote. What I corrected or removed is not said again, and a removed line can be put back.
   - **The first run starts by itself when the owner's channel is connected,** and only there (#48): it costs about 3 YouTube units and one AI question. Later runs start on my click.
   - **What rests on YouTube Analytics stays private:** those lines are written only by the laptop, and go with the Google connection. The numbers behind any line go after 30 days (#7); the words stay.
   - **Daily Ideas get all of my version, the coach the public part.** With private lines in it, the question for ideas is private too, so only the laptop answers it. The coach reads the rest when it needs it, as its other private data (#55).
   - **The welcome question "How did you discover vidIQ?" is left out:** it tells a company where its customers come from. youtubeIQ has one owner and the people the owner invites, and nothing here would use the answer.
   - **Not built:** a schedule for new runs. The page says how old the analysis is.

64. **The Chrome extension and its key (2026-12-29, extension-youtube 01, adds to #12, #13, #31, #48 and #62):**
   - **Loaded from a folder, not from Chrome's store:** the store costs a fee and a review, needs an account, and would want another name (#1). The price: a new version needs a few clicks of mine, and the popup says when.
   - **A key of its own,** not my sign-in and not an app's access (#62). Each browser has one, I see them in Channel Settings, and Remove ends it at once. An app's token doesn't work as a key, and a key not at `/mcp`.
   - **A key opens only what the extension uses:** a list in our server, everything else is refused. Each feature adds its own routes, so a stolen key never opens all of youtubeIQ.
   - **Every click that changes something on YouTube or costs a search needs its own look** before its route goes on that list. #36 and #47 hold there too.
   - **The key never is on a page,** not on YouTube's and not on ours. Only the background worker has it, and only it asks our server. YouTube's pages hold other people's code, so our script there may ask only for what is named.
   - **As few of Chrome's permissions as can be:** storage, our own address, youtube.com. A new one needs a reason in its ticket.
   - **It asks YouTube for nothing** (#12), and our server only when something needs it: at most every 30 minutes for how the connection stands, because the free plan's CPU time is small.
   - **No switch for what isn't built.** One entry adds a switch together with its feature.
   - **Saved YouTube pages in the tests hold only the names of their parts:** no text, pictures or addresses, because the repository is public.
   - **Not built:** an automatic update, Firefox, and a phone version (Chrome on phones takes no extensions).

65. **Badges on YouTube's video cards (2026-12-29, extension-youtube 02, adds to #7, #12, #31 and #64):**
   - **YouTube units of their own: 2,000 a day** for all browsers together, counted and stopped on our server. They also stop from the daily warning level on (`QUOTA_WARN_UNITS`, 8,000), so the site's own jobs (about 1,100 a day) always have theirs. At the limit, what we know still shows, and one line at the top of YouTube says until when.
   - **Only the signed-in owner changes the limit,** on our page, 0 to 5,000. The extension's settings show it and link there. A key can't change it, because a key is what could be stolen.
   - **An unknown channel's outlier score comes on a click, never by pointing at it:** it costs 4 to 7 units, and a mouse passes over many cards. The channels my account follows are scored for nothing.
   - **Views per hour** are those between our last two counts for videos we follow, else the average since the video came out. The badge says which. Under 1 there is no badge, as on our own pages.
   - **Small channel** is ours: under 10,000 subscribers, and the badge says so.
   - **Dates on Shorts are the day itself,** because YouTube now writes "2d ago" there and rounds in its own way.
   - **Numbers of videos nobody follows are kept for a day,** not 30: one row for every card I pass would fill the free database.
   - **"Hide badges" turns all of them off** with one switch; which kinds I chose stays as it was.
   - **Not built:** badges on other pages. Channel pages come with their own ticket.

66. **The panel next to a YouTube video (2026-12-29, extension-youtube 03, adds to #7, #12, #13, #31, #35 and #65):**
   - **The SEO score is our own:** seven checks with fixed points that make 100 (a tag in the title 20; title length, description length, a tag at the start of the description and chapters 15 each; number of tags and their length 10 each). They are the checks of Optimize, for anybody's video. Shorts are not judged by chapters. It says "not a forecast of views".
   - **Not in the score:** "ranks for its tags", because each tag would cost one of the 100 searches a day, and "emotion in the title", because no fixed rule can count it.
   - **At most 2 YouTube units for a new video, 3 on a later visit the same day,** within the extension's own limit (#65). An outlier score of an unknown channel stays a click with its cost named.
   - **Texts, tags and the channel are kept for a day. Numbers of new videos are asked again as on the badges** (after an hour in the first week), because a day-old "views per hour" of a new video is wrong.
   - **It asks nothing while it is closed, in a tab I don't look at, or for a video I leave within a second.** It comes when the video plays; for one that doesn't start by itself, after 9 seconds.
   - **Views over time only for channels my account follows:** the usual line is the middle of the earlier videos of the same kind at the same age, from 5 videos on, from our counts of the last 30 days. The site and the panel share that rule.
   - **No picture of the channel:** loading it would be a request to YouTube from the page (#12), and it stands under the video anyway.
   - **The description never leaves our server:** the page gets the score and the words found.
   - **A tag shows our keyword score only when we have it.** No link that would spend a search.
   - **Not built:** likes against dislikes and other websites' numbers (YouTube gives none), and questions to an AI (row 49).

67. **Title and thumbnail history (2026-12-30, extension-youtube 04, adds to #7, #12, #35 and #66):**
   - **Only for channels my account follows:** YouTube gives nobody the old titles and pictures, so we know only what our own checks saw. For other videos nothing shows.
   - **A percentage only with enough to go by:** a full day of checks on both sides and 100 views before (`docs/calibration.md`). Else it says so.
   - **It says "after this change", not "because of it":** anything else in those days counts too, and the text under the list says that.
   - **At most the newest 20 changes of each kind,** because each picture change is two pictures. Titles push no picture out.
   - **No switch of its own:** it is a part of the panel.
   - **Not built:** remixing a thumbnail and collections (rows 47 and 70).

68. **Search Companion (2026-12-31, extension-youtube 05, adds to #7, #12, #13, #31, #64 and #65):**
   - **The numbers are those of the results on the page,** without its rows of Shorts, and they grow while I scroll. A page of new results costs about 2 units (1 for up to 50 videos, 1 for their channels), then nothing for a day.
   - **A keyword score only on a click:** it spends 1 of the 100 searches a day (#31) and 2 units. All browsers together may spend 20 searches a day, because a key in a browser can be stolen. A search YouTube didn't do is given back. A term somebody searched here in the last 24 hours shows its score at once.
   - **The words are a rule of our own:** overall score from 60 on "Great opportunity", from 40 on "Solid pick", below "Hard to rank", and "Rarely searched" when YouTube suggests fewer than 10 phrases for it. The tooltip says so.
   - **"In title" and "in description" mean every word of the search, as a word of its own:** "ai" isn't in "said". **"Own captions" are uploaded ones:** YouTube doesn't count its automatic ones there.
   - **What I search on YouTube goes to our server** while the companion or the Keywords chips are on, and is kept for a day with the results. Suggestions come from YouTube's autocomplete, asked by our server.
   - **It asks nothing for a search I leave within a second,** nor before YouTube has put the new results in place of the old ones, in a tab I don't look at, or for a companion that is closed or hidden.
   - **Hidden in windows under 1,000 px,** where the results need the room.
   - **Not built:** views per hour over time for the term (the site has it for searched keywords), a gear in the panel (the switches are in the extension's settings), and remixing and collecting thumbnails (rows 47 and 49).

69. **Filters above YouTube's videos (2026-12-31, extension-youtube 06, adds to #12, #31, #64 and #65):**
   - **One bar above the list** on home, search, subscriptions, a channel's videos, Shorts and live streams, and playlists. No second button at the top of YouTube.
   - **Nothing is asked before I choose a filter that needs numbers.** Badges and filters share one question, so the same videos never cost twice.
   - **Filters end with the page:** the next page starts without them. **Hide Shorts** and what happens to AI videos stay.
   - **Loading more is YouTube's own:** we bring the end of its list into view, as scrolling does, and send no request of our own (#12). It goes on until 12 videos match, at most 10 pages for one click (about 2 units a page), and Stop ends it. It also stops when 12 videos only wait for a score, or have no numbers. While a filter or a sorting is on, YouTube loads nothing by itself: with few videos left it would load without end.
   - **Outlier scores on a channel page come from the videos on that page,** by the site's own rule, for no extra units. Only while they stand in the order of their dates: under YouTube's "Popular" the usual video isn't among them. Elsewhere a missing score takes a click that names its cost (#65), 10 at a time.
   - **Our presets, by fixed rules:** Outliers 2x+; Top hits (at least the usual views, most viewed first); Evergreens (over 6 months old, 1.5x); Hidden gems (under the usual views, at least a quarter more likes per view than usual); Blowing up (30 days, 50 views per hour); Recent hits (90 days, 1.5x). Each says its rule when I point at it.
   - **"Made with AI" works for videos I opened:** YouTube shows its label only on a video's own page. It isn't on the cards, and YouTube's API doesn't give it for other people's videos (checked on 16 opened videos, 9 of them labelled, and on about 120 search results). The extension remembers the last 2,000 labelled videos in this browser only. We never guess from titles.
   - **Sorting and hiding are only looks:** YouTube's own parts stay where they are, and YouTube's ads are left alone.
   - **Not built:** presets of my own, a compact view, and the bar on the history, trending and next to a video.

70. **Channel pages on YouTube (2027-01-02, extension-youtube 07, adds to #7, #12, #31, #36, #64, #65 and #69):**
   - **One line of numbers on every tab of a channel, and a window behind its button.** Each number has its own switch in the extension's settings.
   - **At most 3 YouTube units for a channel** (the channel, its newest 50 videos, their numbers). The channel is kept for a day, its best videos for 6 hours. A channel I track costs 1. Nothing is asked for a channel I leave within a second, or in a tab I don't look at.
   - **The card at a channel's name costs 1 unit** once a day, after the mouse rests there for 0.6 seconds. That is the one thing pointing may cost; an outlier score still takes a click (#65).
   - **Growth, charts and earnings only for channels I track,** from our own daily counts. Others get a **Track** link to our site: a key still changes nothing (#64).
   - **Earnings are a guess and say so:** the views of a month, from at least 7 counted days, times a range I set (1 to 5 dollars per 1,000 views until I do). The range stays in Chrome.
   - **Best videos and keywords rest on the newest 50 videos,** for a tracked channel on all we count, and the window says which. For a channel nobody tracks, "views per hour" is the average since the video came out.
   - **The CSV file of all videos names its cost first** (about 2 units for 50 videos). When it ends early, by Stop, closing the window or the day's limit, what was read is saved. Nothing of it is kept on our server.
   - **Similar channels:** those that came up in the same searches of mine in 30 days, and those I track with at least 3 of the same tags. Each says why. The window shows my search words for that, inside YouTube's page; they went to YouTube as searches before.
   - **Not built:** ranks and categories (YouTube gives none), other date ranges than our 30 days of counts, comparing inside the window (a link opens our page), keywords of a playlist, and private videos in the file.

71. **The bar at the top of YouTube, our menu and our links (2027-01-02, extension-youtube 08, adds to #31, #40, #44, #62 and #64):**
   - **Our pages open in a real window of Chrome over YouTube, not in a frame inside its page.** In a frame my sign-in would have to be loosened for other websites, and a page could lay something over our buttons. The window needs no new permission of Chrome.
   - **One window for all tools.** A page of YouTube only names a tool; the addresses stand in the extension.
   - **Escape closes it,** but never while a menu or a dialog in it is open, or a text I typed would be lost.
   - **The numbers and how they look are one choice for site and extension** (#40), made on the site: a key still changes nothing (#64). The extension only switches the bar on or off.
   - **No old number passes for now:** when our server gives no answer, the numbers go and the menu stays.
   - **New Feed cards are those made after the newest one the Feed showed me.** Only our own page says what I saw; an app or the extension that reads cards changes nothing. It counts for the channel, as dismissing does.
   - **Links on the left have a switch each:** Daily Ideas, Keywords and Competitors are on from the start, the other four off, so that YouTube's own menu stays short.
   - **It costs no YouTube units,** and all tabs share one answer for 5 minutes, because the free plan's CPU time is small.
   - **Not built:** choosing the numbers on YouTube itself, a frame with a list of tools inside the window (our site has its own menu), and links in YouTube's narrow menu of icons.

## Order of work from 2026-12-18

1. Create `C:\Users\HUAWEI\Downloads\youtubeiq` + `git init`, copy PLAN.md, FEATURES.md, DECISIONS.md into `docs/`.
2. User types `/setup-matt-pocock-skills` (tracker = local markdown in `tickets/`).
3. User types `/to-spec`, then `/to-tickets`.
4. `wizard` skill: Phase 0 setup (Google Cloud project, API key, OAuth Desktop client, Telegram bot, `.env`).
5. Claude finds the competitor list; user approves.
6. `prototype` skill: hourly view polling + quota counter.
7. User types `/implement` per ticket (test-first + code review).
