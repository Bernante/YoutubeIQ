# 10: Search-based extras: outlier phrase search + add channel by name

**What to build:** On the Outliers page I can search a phrase across YouTube and see the results scored against their own channels' medians, not only my tracked channels. On the Competitors page I can find a channel by name and add it from the results. Both show their 100-unit cost and use the search cache and cap.

**Blocked by:** 05 (Outliers page), 08 (Keywords page).

**Status:** implemented on branch `ticket-10-youtube-search` (on top of ticket 09)

- [x] Phrase search: one `search.list`, then each result scored against the median of its channel's last 30 videos of the same kind (extra 1-unit calls, shown in the cost note).
- [x] Results that can't be scored (fewer than 5 videos) are shown without a score.
- [x] Channel name search: one `search.list` with type channel; picking a result adds it like ticket 02.
- [x] Both reuse the 24 h cache and the 50-searches cap; cost note shown before searching.
- [x] Tests at the seam cover: phrase search scoring, unscorable result, channel search + add, cache hit, cap reached.

## Comments

**2026-12-17.** Follows vidIQ's search page (REA report, "Outlier videos", "Outlier Shorts", "Breakout channels").

- Copied from vidIQ: the search box searches the tab you are on; Videos look back 6 months and Shorts 3 months, US and English; "Best match" is the default sort; Exact match; Track button on channel cards.
- Outlier score is our own (views / median of the channel's last 30 of that kind). vidIQ's formula runs on its server and is unknown.
- YouTube returns at most 50 results and has no "not a Short" filter, so a Videos search shows fewer than 50 once Shorts are taken out (29 for "claude code" on 2026-12-17; 44 Shorts).
- Real cost measured: 160 units for Videos, 153 for Shorts, 101 for a channel search; about 14 seconds for an outlier search. Each takes 1 of the day's 50 searches and is free again for 24 hours, filters included.
- Switching tabs does not carry the phrase along (vidIQ's does): every tab would cost another search.
- The Thumbnails tab runs the Videos search. vidIQ's searches by what is in the picture; that needs an image model.
- Left for later: Breakout channels, and the channel filters YouTube gives no data for (faceless, 7 and 30-day growth of untracked channels).
- The 50-a-day count and the 24-hour cache moved to one module used by every search; two identical requests at the same moment now pay once (per server process).
