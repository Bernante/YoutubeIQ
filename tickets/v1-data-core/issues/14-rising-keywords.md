# 14: Rising keywords (our own measure)

**What to build:** The Rising sub-tab shows which keywords are gaining attention. vidIQ's Rising list comes from its own search estimates across all of YouTube, which we cannot get (`docs/keywords-rea.md`). Ours measures the keywords we already know: every day it records how many views the top 10 videos of each keyword gained, and Rising ranks keywords by how much that grew.

**Blocked by:** 08 (Keywords page), 12 (For you ideas).

**Status:** done (built on branch ticket-14-rising-keywords)

- [x] Tracked keywords: Saved keywords, For you ideas, and every keyword searched in the last 30 days (top 10 video IDs from ticket 08's cache).
- [x] Daily job: one `videos.list` per 50 video IDs (1 unit each) to snapshot the views of each tracked keyword's top 10 videos. No `search.list`, so Rising spends almost no quota.
- [x] Growth % = (views gained by the top 10 in the last 7 days - views gained in the 7 days before) / views gained in the 7 days before * 100. Shown as the real percent (vidIQ's page multiplies by 100 again; we do not).
- [x] Filters: source chip (All, Saved, For you topic, Searched). No language filter (English only).
- [x] Table: keyword, Demand, Competition, Volume growth %, Number of words, bookmark; sorted by growth, high to low.
- [x] A keyword needs 14 days of snapshots before it gets a growth number; until then it shows "collecting since <date>". A plain note says this is our own measure, not search volume.
- [x] Snapshots follow the 30-day cleanup (YouTube storage rule), so there is no 30-day growth view: it would need 60 days of data. vidIQ's "Monthly" period is left out on purpose.
- [x] Tests at the seam: growth math, not enough history, sorting, source filter, quota used per day.
