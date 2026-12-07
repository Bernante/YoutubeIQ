# 08: Keywords page

**What to build:** A Keywords page where I type a topic and get keyword ideas from YouTube's autocomplete, each with a competition number (search result count + views of the top 10 results) and our own 0-100 overall score, plus word count, a Saved tab and "searches left today (out of 50)". This ticket adds the search cache (24 h, a cache hit costs nothing) and the 50-searches-per-day cap that tickets 09 and 10 reuse.

**Blocked by:** 02 (Add and track competitor channels).

**Status:** ready-for-agent

- [ ] Ideas come from YouTube's public autocomplete endpoint (no quota cost); if it fails, the typed phrase alone still works.
- [ ] Competition per keyword = one `search.list` (100 units) + one `videos.list` for the top 10's views.
- [ ] Overall 0-100 score from our own formula (suggestion rank + competition), explained on the page.
- [ ] Every `search.list` result cached 24 h; a repeat search within 24 h costs 0 units.
- [ ] Max 50 searches per Pacific-time day; the 51st is refused with a clear message; "searches left" shown.
- [ ] The 50 is one count for the whole team (owner and members together), not 50 per person (`docs/DECISIONS.md` #16, cloud-move ticket 04). Members may search: do not add the search routes to `OWNER_ONLY` in `server/app.ts`.
- [ ] A "costs 100 units" note next to buttons that spend search quota.
- [ ] Saved tab: save and unsave keywords; saved keywords survive restarts and the 30-day cleanup.
- [ ] Word count per keyword; a plain note that there is no real search volume.
- [ ] Loading, empty and "last updated" states; layout matches vidIQ's Keywords tab side by side (manual check).
- [ ] Tests at the seam cover: suggestions, autocomplete failure, competition, score, cache hit costs nothing, 50-search cap, save/unsave.
