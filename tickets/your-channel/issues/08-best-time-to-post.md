# 08: Best time to post

**What to build:** Heat map of day and hour with the best times marked, and a score for a planned time.

**Blocked by:** 05 (Calendar), 06 (Channel audit).

**Status:** ready-for-agent

- [ ] Our own measure: first-48-hour views of my videos by publishing day and hour, plus Analytics views by day of week. The page says it is not YouTube's "When your viewers are on YouTube" chart.
- [ ] Once the extension has read that Studio chart (extension-studio 05), the page uses it and says so.
- [ ] With under 10 videos it shows the pattern of tracked channels, labelled as such.
- [ ] The Calendar marks planned times as peak or not.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Audience activity histogram (best time to post) (web report)
