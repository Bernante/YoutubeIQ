# 05: Schedule helper and best time

**What to build:** Heat map and score beside Studio's schedule field, and help when something blocks scheduling.

**Blocked by:** 01 (Score bar), your-channel 08 (Best time to post).

**Status:** ready-for-agent

- [ ] On the Studio audience page, with my click, reads the "When your viewers are on YouTube" chart and gives it to Best time to post.
- [ ] Schedule score, "Post at <time>" fills the field.
- [ ] Says what blocks scheduling (for example Made for Kids not chosen) and jumps there.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Channel insights via the extension (YouTube Studio data) (web report)
- ST-30 Best time to post heatmap
- ST-31 Schedule time score
- ST-32 Upload schedule helper ('Proceed to schedule')
