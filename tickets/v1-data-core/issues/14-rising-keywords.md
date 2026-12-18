# 14: Rising keywords (our own measure)

**What to build:** The Rising sub-tab shows which keywords are gaining attention. vidIQ's Rising list comes from its own search estimates across all of YouTube, which we cannot get (`docs/keywords-rea.md`). Ours measures the keywords we already know: every day it records how many views the top 10 videos of each keyword gained, and Rising ranks keywords by how much that grew.

**Blocked by:** 08 (Keywords page), 12 (For you ideas).

**Status:** done (built on branch ticket-14-rising-keywords; vidIQ layout per DECISIONS #25)

- [x] Tracked keywords: Saved keywords, For you ideas, and every keyword searched in the last 30 days (top 10 video IDs from ticket 08's cache).
- [x] Daily job: one `videos.list` per 50 video IDs (1 unit each) to snapshot the views of each tracked keyword's top 10 videos. No `search.list`, so Rising spends almost no quota.
- [x] Growth % = (views gained by the top 10 in the last 7 days - views gained in the 7 days before) / views gained in the 7 days before * 100. ~~Shown as the real percent~~ Shown x 100 like vidIQ (DECISIONS #25).
- [x] ~~Filters: source chip (All, Saved, For you topic, Searched). No language filter (English only).~~ Replaced by vidIQ's pickers (below).
- [x] Table: keyword, Demand, Competition, Volume growth %, Number of words, bookmark; sorted by growth, high to low.
- [x] A keyword needs 14 days of snapshots before it gets a growth number; until then it shows "collecting since <date>". A plain note says this is our own measure, not search volume.
- [x] Snapshots follow the 30-day cleanup (YouTube storage rule), so there is no 30-day growth view: it would need 60 days of data. vidIQ's "Monthly" period is left out on purpose.
- [x] Tests at the seam: growth math, not enough history, sorting, source filter, quota used per day.

## Same as vidIQ (DECISIONS #25, 2026-12-18)

From `VIDIQ_FEATURES_FULL.md` "Rising keywords" and vidIQ's code (chunk q4J2DFr1: `Mv`, `Nv`, `Gv`, `qv`, `ld`, `zv`).

- [x] Pickers in vidIQ's order: "All keywords" / "Niche keywords", "Volume" / "VPH", "Daily" / "Weekly" / "Monthly" (Monthly shown, not pickable: needs 60 days), Gems, Language, Topic, Search volume, Competition, More filters (number of words, growth 25/50/100 %), Export. Language and Topic only on All keywords, period only on Volume, as on vidIQ.
- [x] All keywords: tags shared by 2+ videos on YouTube's US trending charts (Most Viewed data), up to 300; each keyword's chart videos (up to 10) are counted daily with the others. Search volume and Competition from ticket 08's formulas run on those videos (no search). Dropped 30 days after last seen on a chart.
- [x] Niche keywords: the followed keywords above (Saved, For you, Searched); the source chips go.
- [x] Volume columns: Keyword, Search volume, Competition, Volume growth, Number of words. Shown growth = real percent x 100, rounded like vidIQ (exact under 500; to 10 under 1k; 100 under 10k; 1,000 under 100k; 10,000 under 1M; else 100,000). Default sort: growth, high to low; headers sort.
- [x] VPH columns: Keyword, VPH (views per hour of its videos over the last day), VPH growth (real percent: today against 7 days before), VPH history (small line of daily VPH).
- [x] Row select boxes; "N selected" with Save.
- [x] Tests at the seam: chart keywords and their quota, daily period, VPH and its history, language and topic filters; the display rounding as a unit.
