# 10: Search-based extras: outlier phrase search + add channel by name

**What to build:** On the Outliers page I can search a phrase across YouTube and see the results scored against their own channels' medians, not only my tracked channels. On the Competitors page I can find a channel by name and add it from the results. Both show their 100-unit cost and use the search cache and cap.

**Blocked by:** 05 (Outliers page), 08 (Keywords page).

**Status:** ready-for-agent

- [ ] Phrase search: one `search.list`, then each result scored against the median of its channel's last 30 videos of the same kind (extra 1-unit calls, shown in the cost note).
- [ ] Results that can't be scored (fewer than 5 videos) are shown without a score.
- [ ] Channel name search: one `search.list` with type channel; picking a result adds it like ticket 02.
- [ ] Both reuse the 24 h cache and the 50-searches cap; cost note shown before searching.
- [ ] Tests at the seam cover: phrase search scoring, unscorable result, channel search + add, cache hit, cap reached.
