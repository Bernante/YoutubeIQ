# 01: Research and Competitors on own numbers

**What to build:** Keywords, Outliers, Thumbnails, Channels, Trending and Competitors always answer from our own data, with every row open. After this ticket no page's numbers come from vidIQ, even while the old connection still exists.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Keyword search returns our score. Related, Matching terms and Questions are filled from YouTube's autocomplete (free): the phrase, the phrase with a-z after it, and question words before it. No duplicates, no "Don't miss out" line. An idea shows a score only once it is searched.
- [ ] The monthly searches column is gone or renamed so nobody reads our view-based demand as search volume.
- [ ] Outliers (Videos, Shorts, Thumbnails) use `server/outlier-search.ts`; every filter the page shows works on our data, and filters we can't fill are removed.
- [ ] "Similar" on a video searches its title words and tags (1 search, cached) and leaves the video itself out.
- [ ] Most Viewed > Trending comes from YouTube's charts, scored with our outlier score.
- [ ] Channels tab: search by name or topic, with subscribers, views and average views from YouTube; growth only for channels we have daily counts for. Without a phrase it searches the owner's own topics.
- [ ] Suggested competitors: channels that come up most in the cached search results of the owner's niche keywords and are not tracked yet.
- [ ] Competitors shows our own daily totals, 30 days at most. The 60 days and 12 months pickers go.
- [ ] `search.list` is charged 1 unit, the daily limit is 100 searches, and "searches left today" shows on every page that spends one. Other endpoints keep their unit costs.
- [ ] Saved keywords, For you and tags no longer hide our scores because vidIQ is connected; stored vidIQ scores are not shown.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.
