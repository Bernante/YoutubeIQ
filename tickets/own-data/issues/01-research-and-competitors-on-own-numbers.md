# 01: Research and Competitors on own numbers

**What to build:** Keywords, Outliers, Thumbnails, Channels, Trending and Competitors always answer from our own data, with every row open. After this ticket no page's numbers come from vidIQ, even while the old connection still exists.

**Blocked by:** None (can start immediately).

**Status:** done (2026-12-22)

- [x] Keyword search returns our score. Related, Matching terms and Questions are filled from YouTube's autocomplete (free): the phrase, the phrase with a-z after it, and question words before it. No duplicates, no "Don't miss out" line. An idea shows a score only once it is searched.
- [x] The monthly searches column is gone or renamed so nobody reads our view-based demand as search volume.
- [x] Outliers (Videos, Shorts, Thumbnails) use `server/outlier-search.ts`; every filter the page shows works on our data, and filters we can't fill are removed.
- [x] "Similar" on a video searches its title words and tags (1 search, cached) and leaves the video itself out.
- [x] Most Viewed > Trending comes from YouTube's charts, scored with our outlier score.
- [x] Channels tab: search by name or topic, with subscribers, views and average views from YouTube; growth only for channels we have daily counts for. Without a phrase it searches the owner's own topics.
- [x] Suggested competitors: channels that come up most in the cached search results of the owner's niche keywords and are not tracked yet.
- [x] Competitors shows our own daily totals, 30 days at most. The 60 days and 12 months pickers go.
- [x] `search.list` is charged 1 unit, the daily limit is 100 searches, and "searches left today" shows on every page that spends one. Other endpoints keep their unit costs.
- [x] Saved keywords, For you and tags no longer hide our scores because vidIQ is connected; stored vidIQ scores are not shown.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built

2026-12-22, branch `own-data-01-own-numbers`. No database migration.

- **Keywords:** `server/keywords.ts` answers with our score only. Related = autocomplete for the phrase, Matching terms = the phrase + a-z, Questions = question words before it. The page has a button for each list. "Monthly searches" is now "Views per month". Scores stored from vidIQ are skipped, not deleted.
- **Outliers:** `server/outlier-search.ts` for Videos, Shorts and Thumbnails. Filters left: views, outlier, views per hour, subscribers, published, video length, exact match. "Similar" is on every card and in the video window.
- **Trending:** YouTube's US charts. Nearly every charted video is from another channel (594 videos, 592 channels), so scoring all of them would cost about 1,200 units; the 60 fastest are scored, and each channel's usual views are kept 24 hours. The first load of the day takes about 10 seconds.
- **Channels tab:** `server/channels.ts`, 1 search. Without a phrase it searches the topics from For you.
- **Suggested competitors:** `server/competitors.ts`, reads the keyword searches kept from the last 30 days (niche keywords, DECISIONS #25; 0 searches). Button in the channel picker on Competitors.
- **Competitors:** 7 and 30 days from our daily counts. Growth against the previous period needs twice the days, so only 7 days has it. The daily pull of competitors from vidIQ and the copying of tracked channels to vidIQ are gone together: one without the other would bring untracked channels back.
- **Limits:** 1 unit per search, 100 searches a day (Google's quota page, checked 2026-12-22). "N searches left today" is in the top bar of every page.
- **Top Search Terms** come from YouTube Analytics, so the channel must be connected to Google.

Different from older decisions: Rising shows real percent, not vidIQ's x100 (#31 over #25). Topics are detected only when a Groq key is set, and there is none in `server.env`; until own-data 04 the last detected ones stay, or the owner picks them with Manage.

The three list buttons of `keyword-extras/issues/01` are already on the page; its Related score, Copy and the rest are still to do.
