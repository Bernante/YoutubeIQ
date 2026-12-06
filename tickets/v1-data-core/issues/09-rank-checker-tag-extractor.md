# 09: Rank checker + tag extractor

**What to build:** Two tools on the Keywords page. Rank checker: give a video (URL or ID) and a keyword, get its position in YouTube search results (top 50) or "not in top 50". Tag extractor: give any video URL or ID, get its tags, title and description, with a copy-all button.

**Blocked by:** 08 (Keywords page).

**Status:** ready-for-agent

- [ ] Rank check uses one `search.list` (top 50), reuses the 24 h cache and counts against the 50-searches cap.
- [ ] Result: position number, or "not in top 50".
- [ ] Tag extractor uses `videos.list` (1 unit) and shows tags, title and description.
- [ ] Copy-all puts every tag on the clipboard, comma-separated.
- [ ] Clear messages for: video has no tags, video private or deleted, bad URL.
- [ ] Tests at the seam cover: rank found, not in top 50, cache hit, cap reached, tags found, no tags, missing video, bad URL.
