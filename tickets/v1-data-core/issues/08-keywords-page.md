# 08: Keywords page

**What to build:** A Keywords page where I type a topic and get keyword ideas from YouTube's autocomplete, each with a competition number (search result count + views of the top 10 results) and a 0-100 overall score built on vidIQ's own formula, plus word count, a Saved tab and "searches left today (out of 50)". This ticket adds the search cache (24 h, a cache hit costs nothing) and the 50-searches-per-day cap that tickets 09 and 10 reuse.

**Blocked by:** 02 (Add and track competitor channels).

**Status:** ready-for-agent

- [ ] Ideas come from YouTube's public autocomplete endpoint (no quota cost); if it fails, the typed phrase alone still works.
- [ ] Competition per keyword = one `search.list` (100 units) + one `videos.list` for the top 10's views.
- [ ] Scores copy vidIQ's formulas (`docs/keywords-rea.md`), each explained on the page:
  - Overall = `0.6 * volume + 0.4 * (100 - competition)`, the exact vidIQ formula.
  - Volume (0-100) = `min(100, 100 * ln(demand) / ln(5,000,000))`, 0 when demand is 0. vidIQ feeds in its own monthly search estimate, which we cannot get. Our demand = views per month of the top 10 results (each video's views / its age in months, summed). Label it "Demand (from views)", not "searches".
  - Competition (0-100) from the top 10 results: younger results, higher views per hour, and more uploads under 7 days old all raise it. Their total views do not. These are the signals that track vidIQ's competition (`docs/keywords-rea.md`). Pick the weights so "claude code", "minecraft" and "fortnite" land above 60 and "python tutorial" and "obsidian notes" land below 50.
- [ ] Every `search.list` result cached 24 h; a repeat search within 24 h costs 0 units.
- [ ] Max 50 searches per Pacific-time day; the 51st is refused with a clear message; "searches left" shown.
- [ ] The 50 is one count for the whole team (owner and members together), not 50 per person (`docs/DECISIONS.md` #16, cloud-move ticket 04). Members may search: do not add the search routes to `OWNER_ONLY` in `server/app.ts`.
- [ ] A "costs 100 units" note next to buttons that spend search quota.
- [ ] Saved tab: save and unsave keywords; saved keywords survive restarts and the 30-day cleanup.
- [ ] Word count per keyword; a plain note that there is no real search volume.
- [ ] Loading, empty and "last updated" states; layout matches vidIQ's Keywords tab side by side (manual check).
- [ ] Tests at the seam cover: suggestions, autocomplete failure, competition, score, cache hit costs nothing, 50-search cap, save/unsave.
