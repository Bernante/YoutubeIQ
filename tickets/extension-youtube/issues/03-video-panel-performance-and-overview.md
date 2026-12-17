# 03: Video panel: performance and overview

**What to build:** Panel beside the video: outlier score, VPH, engagement, views over time, SEO score with checklist, channel card, video and channel tags with scores.

**Blocked by:** 02 (Badges on video cards).

**Status:** ready-for-agent

- [ ] Performance: outlier, VPH, engagement; views over time against the channel's usual, for tracked channels, otherwise a Track button.
- [ ] Overview: channel stats, SEO score 0-100 with the checklist from the REA report, video tags and channel tags with copy and CSV.
- [ ] Risk words in title, description and tags by category (our own list).
- [ ] Collapses, remembers it, and loads after the video starts.
- [ ] Costs at most 3 units per video page; cached 24 hours.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-57 Video insights panel (new watch-page scorecard)
- YT-58 Legacy watch-page scorecard (Views / Overview / AI Coach) with SEO checklist
- YT-59 Video tags viewer + copy/export
- YT-60 Controversial / demonetization keywords (watch)
