# 04: Breakout channels and channel filters

**What to build:** The Channels tab gets the Breakout switch and the filters YouTube has data for.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Breakout = a channel under 100,000 subscribers with at least one video at 5x or more among the last 24 hours' outlier searches; the rule is written on the page.
- [ ] Breakout uses cached searches only and spends nothing; an empty state says to search a phrase first.
- [ ] Filters: Subscribers, Views, Avg. views, Country, channel age; they work on loaded results without a new search.
- [ ] Filters we have no data for (faceless, growth of untracked channels, type) are removed, not shown as "coming soon".
- [ ] For You shows a "Breakout channels for you" row with Track buttons.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Breakout channels (Channels tab) (web report)
