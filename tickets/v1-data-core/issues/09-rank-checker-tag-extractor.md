# 09: Rank checker + tag extractor

**What to build:** Two tools on the Keywords page. Rank checker: give a video (URL or ID) and a keyword, get its position in YouTube search results (top 50) or "not in top 50". Tag extractor: give any video URL or ID, get its tags, title and description, with a copy-all button.

**Blocked by:** 08 (Keywords page).

**Status:** implemented on branch `ticket-09-rank-tags` (on top of ticket 07)

- [x] Rank check uses one `search.list` (top 50), reuses the 24 h cache and counts against the 50-searches cap.
- [x] Result: position number, or "not in top 50".
- [x] Tag extractor uses `videos.list` (1 unit, plus 1 for the channel's tags) and shows tags, title and description.
- [x] Copy-all puts every tag on the clipboard, comma-separated.
- [x] Clear messages for: video has no tags, video private or deleted, bad URL.
- [x] Tests at the seam cover: rank found, not in top 50, cache hit, cap reached, tags found, no tags, missing video, bad URL.

## Comments

**2026-12-17.** Built as two sub-tabs of the Keywords tab.

- Tags follow vidIQ's video panel (REA report YT-59): Video Tags and Channel Tags with keyword scores, Copy all tags, Download CSV. vidIQ scores every tag from its own database; we show a score only for keywords searched in the last 24 hours, and "–" otherwise, because each score costs a search. Clicking a tag scores it.
- So an extraction costs 2 units, not 1: the video, then its channel's tags.
- YouTube charges the same for 10 results as for 50, so every search now keeps the top 50. A keyword score and a rank check on the same keyword share one search for 24 hours.
- The app's pages now also fit a phone (before, only Competitors and Most Viewed did).
