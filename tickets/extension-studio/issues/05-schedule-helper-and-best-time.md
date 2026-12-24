# 05: Schedule helper and best time

**What to build:** Heat map and score beside Studio's schedule field, and help when something blocks scheduling.

**Blocked by:** 01 (Score bar), your-channel 08 (Best time to post).

**Status:** ready-for-agent

- [ ] On the Studio audience page, with my click, reads the "When your viewers are on YouTube" chart and gives it to Best time to post.
- [ ] Schedule score, "Post at <time>" fills the field.
- [ ] Says what blocks scheduling (for example Made for Kids not chosen) and jumps there.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## What is there already (your-channel 08, 2026-12-25)

- `GET /api/best-time` gives the two maps (`mine`, `tracked`) and which one is used; `judgeTime` in `server/best-time.ts` gives the score (50 is usual, 100 twice as much) and says whether a time is a peak. Use the same for the schedule score.
- Studio's chart is not used anywhere yet. It belongs in front of both maps: a third value of `used` in `server/posting-times.ts`, a first step in `judged` in `server/best-time.ts`, a third button in `TimeMap` in `web/src/BestTime.tsx`, and the last sentence of that page changes.
- Unticked in your-channel 08 and to tick there with this ticket: "Once the extension has read that Studio chart, the page uses it and says so."
- Peaks are rare on purpose (`docs/calibration.md`), so "Post at <time>" must cope with no peak.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Channel insights via the extension (YouTube Studio data) (web report)
- ST-30 Best time to post heatmap
- ST-31 Schedule time score
- ST-32 Upload schedule helper ('Proceed to schedule')
