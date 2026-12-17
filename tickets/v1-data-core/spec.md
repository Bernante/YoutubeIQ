# Spec: youtubeIQ v1, data core

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #24 replaces the outlier and competition formulas below), `docs/FEATURES.md` (rows A1, A2, A3, A4, A15, C "Research", E "Competitors" / "Research"), `docs/PLAN.md`.

## Problem Statement

I run the Agent Desk YouTube channel (AI agents and Claude tools for non-coders). To pick topics and titles I need to know what is working right now in my niche: which competitor videos are taking off, how fast they grow, which videos are most viewed in the US today, and which keywords and tags those videos use. vidIQ shows this, but its useful parts sit behind paid plans and credits, and its data lives on its servers. I want my own personal tool on my laptop that does these research jobs from YouTube's official free data, looks and works like the vidIQ pages I already know, and tells me on Telegram when a competitor video breaks out.

## Solution

youtubeIQ v1: a local web app (React page served by a small Node server at `http://localhost:4545`) plus scheduled jobs run by Windows Task Scheduler. It stores everything in one SQLite file on the laptop.

v1 has four pages, laid out like the matching vidIQ pages (same structure, tabs, filters, table columns, card types and dark theme) but with our own name, Lucide icons, Agent Desk mint/amber on navy, Space Grotesk + Inter:

1. **Competitors**: the channels I track, their stats and growth, their top videos by views or views per hour (VPH).
2. **Outliers**: videos that do far better than their channel's normal, with filters, plus Telegram trend alerts.
3. **Most Viewed**: US popular-chart videos ranked by VPH, all categories plus quick filters for Science & Technology and Entertainment.
4. **Keywords**: keyword ideas with our own competition and overall scores, a rank checker and a tag extractor.

Every number comes from the YouTube Data API v3 and our own stored snapshots. The tool keeps within the free daily quota of 10,000 units, keeps stored stats for a rolling 30 days, and shows how much quota is used today.

## User Stories

### Setup and running

1. As the channel owner, I want to put my YouTube API key and Telegram bot details in a `.env` file, so that no secret is ever typed into the page or chat.
2. As the channel owner, I want the app to refuse to start with a clear message when a required `.env` value is missing, so that I know exactly what to fix.
3. As the channel owner, I want one command to start the local server and open the page, so that daily use is quick.
4. As the channel owner, I want the hourly and daily jobs to run from Windows Task Scheduler even when the page is closed, so that tracking continues in the background.
5. As the channel owner, I want a job that missed runs while the laptop was off to simply run normally next time, so that gaps are accepted without errors or duplicate data.
6. As the channel owner, I want two copies of the same job never to run at once, so that a slow run can't double-count quota or snapshots.
7. As the channel owner, I want each job run logged (start, end, units used, errors), so that I can see what happened overnight.
8. As the channel owner, I want all data in one SQLite file in the project's `data/` folder, so that it is easy to back up and is never committed to git.

### Quota

9. As the channel owner, I want a quota counter on every page showing units used today out of 10,000, so that I know how much room is left.
10. As the channel owner, I want the quota day to reset at midnight Pacific time, so that the counter matches YouTube's own reset.
11. As the channel owner, I want every API call to add its real unit cost to the counter before it is sent, so that the count never runs behind.
12. As the channel owner, I want keyword searches capped at 50 per day, so that searches (100 units each) can't eat the whole quota.
13. As the channel owner, I want every keyword search result cached for 24 hours, so that repeating a search costs nothing.
14. As the channel owner, I want a Telegram warning once per day when quota use passes a warning level, so that I can slow down before the limit.
15. As the channel owner, I want the app to stop making paid calls and show a clear notice when the daily quota is used up, so that I don't get errors from YouTube.
16. As the channel owner, I want a "this will cost N units" note next to any button that spends search quota, so that I choose knowingly.

### Competitors (A1)

17. As the channel owner, I want to add a competitor channel by URL, @handle or channel ID, so that I can track it in one step.
18. As the channel owner, I want to paste a list of channels to add them in bulk, so that I can load the approved list of 12 at once.
19. As the channel owner, I want to search for a channel by name and pick it from the results, so that I can add one when I don't know its handle (with the 100-unit cost shown).
20. As the channel owner, I want a clear error when a channel can't be found, so that I can fix the typo.
21. As the channel owner, I want adding a channel twice to do nothing, so that I don't get duplicates.
22. As the channel owner, I want to remove a channel from tracking, so that its data stops being collected and is deleted.
23. As the channel owner, I want each tracked channel's subscribers, total views and video count, so that I can compare channel sizes.
24. As the channel owner, I want 7-, 14- and 28-day views gained, growth rate and average daily views per channel, so that I see who is growing fastest.
25. As the channel owner, I want a growth chart per channel starting the day I added it, so that I see the trend.
26. As the channel owner, I want a "Normalize" switch that divides each channel's numbers by its own average, so that small and big channels compare fairly.
27. As the channel owner, I want a Channel Stats table of this week vs the previous week, so that I spot changes quickly.
28. As the channel owner, I want each competitor's new uploads picked up within about an hour, so that I see new videos early.
29. As the channel owner, I want a list of competitors' top videos sortable by views or by VPH, so that I see what works now.
30. As the channel owner, I want each video row to show title, thumbnail, channel, publish date, length, views, likes, comments, VPH and outlier score, so that I judge a video at a glance.
31. As the channel owner, I want each video row to say whether it is a Short or a normal video, so that I don't mix the two.
32. As the channel owner, I want to open any video on YouTube from its row, so that I can watch it.
33. As the channel owner, I want a one-click CSV export of the tags of a competitor's videos, so that I can reuse keyword ideas.
34. As the channel owner, I want my own Agent Desk channel shown alongside competitors and marked as mine, so that I compare myself to them.

### Views per hour and snapshots

35. As the channel owner, I want videos under 7 days old checked every hour, so that early growth is measured closely.
36. As the channel owner, I want videos 7 to 30 days old checked every 6 hours, so that quota isn't wasted on slower videos.
37. As the channel owner, I want older videos checked once a day, so that their totals stay current.
38. As the channel owner, I want VPH computed from two real snapshots (views gained divided by hours between them), so that it is a measurement, not a guess.
39. As the channel owner, I want a new video's first VPH computed from its publish time when there is only one snapshot, so that brand-new videos still get a number.
40. As the channel owner, I want snapshots and stats older than 30 days deleted automatically, so that the tool follows YouTube's storage rule.
41. As the channel owner, I want a video's views-over-time chart from our snapshots, so that I see how it took off.

### Outliers and Trend Alerts (A2, A15)

42. As the channel owner, I want an outlier score per video = its views divided by the median views of that channel's last 30 videos, so that I see how unusual it is ("5.0x").
43. As the channel owner, I want the median to use only videos of the same kind (Shorts vs normal videos), so that Shorts don't distort the score.
44. As the channel owner, I want the Outliers page to list videos from tracked channels sorted by outlier score, so that the biggest breakouts come first.
45. As the channel owner, I want filters for minimum VPH, channel subscriber size, publish date range, video length and Shorts vs videos, so that I narrow to what I can copy.
46. As the channel owner, I want to search outliers by phrase across YouTube (via search, cost shown), scoring each result against its own channel, so that I find breakouts outside my tracked list.
47. As the channel owner, I want an outlier badge on any video at 3x or more, so that breakouts stand out everywhere.
48. As the channel owner, I want a Telegram alert when a tracked video reaches 3x its channel median and at least 1,000 views, so that I hear about breakouts fast.
49. As the channel owner, I want at most 5 outlier alerts per day, strongest first, so that Telegram doesn't spam me.
50. As the channel owner, I want each video alerted only once, so that I don't get repeats.
51. As the channel owner, I want each alert to include the title, channel, views, VPH, score and a link, so that I can act from my phone.
52. As the channel owner, I want alerts that didn't fit in today's 5 to be dropped, not sent late, so that tomorrow's alerts stay fresh.

### Most Viewed (A3)

53. As the channel owner, I want the US most-popular chart pulled every hour, so that I see what is big right now.
54. As the channel owner, I want the list ranked by VPH from our snapshots, so that fastest-growing videos come first.
55. As the channel owner, I want quick filters for all categories, Science & Technology (28) and Entertainment (24), so that I jump to my niche.
56. As the channel owner, I want filters for channel size and period (48 h, 7 d, 30 d), so that I match vidIQ's Most Viewed view.
57. As the channel owner, I want our tracked channels' videos mixed into Most Viewed when they qualify, so that I see my niche next to the general chart.
58. As the channel owner, I want the page to say clearly when YouTube has no chart for a category and it is showing all categories filtered by niche keywords instead, so that I know where the list came from.
59. As the channel owner, I want the niche keywords used for that fallback to be editable in settings, so that it fits my topics.

### Keywords, rank checker, tag extractor (A4, C Research)

60. As the channel owner, I want to type a topic and get related keyword ideas from YouTube's search suggestions, so that I find what people type.
61. As the channel owner, I want a competition number per keyword from the search result count and the views of the top 10 videos, so that I know how hard it is to rank.
62. As the channel owner, I want a 0-100 overall score per keyword, built on vidIQ's formula, so that I can sort ideas.
63. As the channel owner, I want the page to say plainly that there is no real search volume, so that I don't mistake our score for vidIQ's volume number.
64. As the channel owner, I want to save keywords to a Saved tab, so that I keep ideas for later.
65. As the channel owner, I want the word count shown per keyword, so that I can spot long-tail phrases.
66. As the channel owner, I want the searches left today shown (out of 50), so that I plan my research.
67. As the channel owner, I want a rank checker: give a video (URL or ID) and a keyword, get its position in YouTube search results (top 50) or "not in top 50", so that I see if my video ranks.
68. As the channel owner, I want rank checks cached 24 hours and counted as searches, so that they follow the same quota rules.
69. As the channel owner, I want a tag extractor: give any video URL or ID, get its tags, title and description, so that I can learn from competitors.
70. As the channel owner, I want a copy-all button for extracted tags, so that I can paste them quickly.
71. As the channel owner, I want a clear message when a video has no tags or is private or deleted, so that I am not left with an empty box.

### Look and use

72. As the channel owner, I want the pages laid out like vidIQ's matching pages at the same window size, so that I don't relearn anything.
73. As the channel owner, I want our own name, Lucide icons and Agent Desk colors and fonts, so that no vidIQ logo, icon or graphic is used.
74. As the channel owner, I want loading and empty states on every table, so that I know whether data is coming or missing.
75. As the channel owner, I want each page to show when its data was last updated, so that I trust the numbers.
76. As the channel owner, I want the app to work fully offline from stored data when YouTube can't be reached, with a notice, so that I can still browse.

## Implementation Decisions

- **Stack:** React + Vite page with plain CSS; Node 24 server with built-in `node:sqlite`; no other database. Server listens on port 4545 and serves the built page plus a JSON HTTP API.
- **Modules:**
  - **Config**: reads `.env` (`YOUTUBE_API_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`), fails fast on missing values.
  - **Store**: owns the SQLite schema and all reads/writes; runs the 30-day cleanup.
  - **YouTube client**: the only code that calls the Data API v3 and the search-suggestions endpoint. Every call goes through the **Quota ledger** first. All network I/O goes through one injectable fetch.
  - **Quota ledger**: records units per Pacific-time day; enforces the 10,000/day limit and the 50 searches/day cap; returns cache hits for searches younger than 24 h.
  - **Tracker**: resolves and adds channels, polls uploads, takes view snapshots on the age-based schedule, computes VPH.
  - **Outliers**: median of a channel's last 30 videos of the same kind, outlier score, filters.
  - **Alerts**: picks today's alert candidates (score >= 3, views >= 1,000, not alerted before), sends the top ones up to 5 per day, sends the daily quota warning; talks to Telegram's Bot API through the same injectable fetch.
  - **Most Viewed**: pulls `chart=mostPopular` for regionCode US (all, 28, 24), falls back to all-categories filtered by niche keywords when a category chart errors, ranks by VPH.
  - **Keywords**: suggestions, competition, overall score, saved keywords, rank checker, tag extractor.
  - **Jobs**: entry points `hourly` and `daily`, run by Windows Task Scheduler through a CLI command; a lock prevents overlapping runs; each run is logged.
  - **HTTP API**: thin routes over the modules above. Routes cover: channels (add one, add bulk, search, remove, list with stats and growth), videos (list with filters and sort, one video with snapshot history), outliers (list with filters, phrase search), most viewed (by category, filters), keywords (ideas, saved, save/unsave), rank check, tag extract, tags CSV export per channel, quota status, job log.
- **Quota costs used for the ledger:** `channels.list`, `playlistItems.list`, `videos.list` and `videoCategories.list` = 1 unit per call (up to 50 IDs per `videos.list` call); `search.list` = 100 units. Channel add by URL/handle/ID uses `channels.list` (`forHandle` or `id`), never search. Uploads are read from each channel's uploads playlist.
- **Data kept** (rolling 30 days for every YouTube-sourced value): channels (ID, title, handle, thumbnail, uploads playlist, is-mine flag, added date), daily channel stat snapshots, videos (ID, channel, title, publish time, duration, Short flag, tags, thumbnail), video view/like/comment snapshots with time, alerts sent (video ID, date), keyword search cache (query, results, fetched time), saved keywords, quota ledger per day, job runs.
- **Short detection:** duration of 3 minutes or less counts as a Short. (Shortcut: the Data API has no Short flag; revisit if wrong too often.)
- **VPH:** views gained between the two latest snapshots divided by hours between them; with one snapshot, views divided by hours since publish.
- **Outlier score:** video views / median views of the same channel's last 30 videos of the same kind; needs at least 5 such videos, else no score is shown.
- **Alert rule:** score >= 3.0 and views >= 1,000; max 5 per Pacific-time day, highest score first; one alert per video ever; leftovers are dropped.
- **Quota warning:** one Telegram message per day when today's units pass 8,000 (default, set in config). At 10,000 the YouTube client refuses paid calls and the API reports "quota used up".
- **Keyword competition:** from one `search.list` call per keyword (total result count + views of the top 10 results via one `videos.list`). The overall 0-100 score uses vidIQ's formula, 0.6 * volume + 0.4 * (100 - competition), see `docs/keywords-rea.md`. Volume comes from the top 10 results' monthly views, because there is no real search volume. The formula is documented on the Keywords page.
- **Search suggestions** come from YouTube's public autocomplete endpoint (not part of the Data API, no quota cost). If it fails, the Keywords page still works with the typed phrase alone.
- **Most Viewed fallback:** if a category chart call returns an error or no items, use the all-categories chart filtered by the niche keyword list in settings, and mark the result as fallback.
- **Snapshot schedule:** videos under 7 days hourly; 7-30 days every 6 hours; older once a day. The hourly job decides what is due from each video's last snapshot time, so missed runs catch up on the next run without duplicates.
- **Daily job:** channel stat snapshots, 30-day cleanup, quota-day rollover.
- **Look:** page structure, tabs, filters, columns and card types follow the matching vidIQ pages measured side by side at the same window size; own name, Lucide icons, mint/amber on navy, Space Grotesk + Inter; no vidIQ logo, icons, graphics or code copied into the app.
- **No AI in v1.** No `claude -p` calls are needed for these four features.

## Testing Decisions

- **One seam: the server's outside edge.** Tests start the app with an in-memory `node:sqlite` database, a fake clock, and a fake fetch that serves saved JSON for YouTube (Data API + suggestions) and records Telegram messages. Tests then call the JSON HTTP routes and the `hourly` / `daily` job entry points, and check responses, stored results visible through the API, the quota counter and Telegram messages sent.
- **A good test** checks only what a user of that edge can see: a route's response, the quota number, an alert message. It never calls internal functions or inspects table layouts directly, so modules can be reshaped freely.
- **Key behaviours to cover:** add channel by URL / handle / ID / bulk, duplicate add, unknown channel; uploads picked up by the hourly job; snapshot schedule by video age, including catch-up after a gap; VPH from two snapshots and from publish time; outlier score incl. Shorts split and the 5-video minimum; alert rule (3x, 1,000 views, max 5, strongest first, never twice, leftovers dropped); quota counting per call, Pacific-midnight reset, 50-search cap, 24 h cache hit costs nothing, refusal at 10,000, warning at 8,000 once per day; Most Viewed ranking and category fallback with its notice; keyword competition and score; rank checker found / not in top 50; tag extractor with tags / no tags / missing video; 30-day cleanup; missing `.env` value fails fast.
- **Not tested:** the React page (checked by hand against vidIQ side by side), Windows Task Scheduler setup, real YouTube and Telegram calls (one manual smoke check during setup lists the last 5 Agent Desk videos).
- **Prior art:** none yet; the repo has no code. Use Node's built-in test runner (`node:test`) to avoid adding a test dependency.

## Out of Scope

- Everything in Week 2 and Week 3 of `docs/FEATURES.md`: Channel Audit, Best Time to Post, real-time stats, Scorecard, Optimize, Feed, AI Coach, Daily Ideas, Create, Scheduled reports, write tools, Chrome extension, our MCP server, thumbnail and video tools.
- Any AI call (`claude -p`, `codex exec`, TypeSafe).
- YouTube Analytics API and OAuth sign-in (own-channel analytics). v1 treats Agent Desk as a public channel.
- Real search volume, rising keywords, trending keywords (need volume data nobody gets).
- Thumbnail image search on Outliers.
- Trends by country beyond the US (FEATURES lists it with A3; DECISIONS #11 says US only).
- 60-day and 12-month channel comparisons: the 30-day storage rule makes them impossible; only 7 / 14 / 28 / 30-day views are offered.
- History from before a channel was added.
- Choosing the competitor list (done outside the app: Claude proposes 10 niche channels + Kevin Stratvert + Dan Martell, user approves, then bulk-adds them).
- Windows toast or email alerts (Telegram only).

## Further Notes

- `docs/DECISIONS.md` overrides `docs/PLAN.md` and `docs/FEATURES.md`: alerts go to Telegram (not toast/email), AI runs on `claude -p` (no API key), Most Viewed is US only.
- Quota budget for 12 channels: uploads polling about 12 units/hour, snapshots about 1 unit per 50 videos per run, Most Viewed 3 units/hour; well under 1,000 units/day before searches. Searches (max 50 x 100 = 5,000) are the big cost.
- Growth charts and VPH exist only from the day tracking starts.
- The 30-day cleanup also applies to the keyword cache, alerts log and channel snapshots; saved keyword strings and settings are user data and are kept.
- Next steps per `docs/DECISIONS.md`: `/to-tickets` on this spec, `wizard` for Phase 0 setup, then `prototype` for hourly view polling + quota counter before implementation tickets.
