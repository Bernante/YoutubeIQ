# 15: Calibrate our scores to vidIQ's

**What to build:** Outlier, competition and overall scores that land as close as possible to the ones vidIQ shows, tested against the real numbers captured from vidIQ.

**Blocked by:** 10 (Search-based extras).

**Status:** implemented on branch `ticket-15-vidiq-calibration` (on top of ticket 10)

- [x] Outlier rule found by testing window sizes and statistics against captured scores, checked on two separate halves.
- [x] YouTube search reads far enough back to compare a result with the videos just before it.
- [x] Keyword formulas changed only where keywords not used for fitting confirm it.
- [x] Before and after numbers in `docs/calibration.md`.
- [x] Tests at the seam: the 10-video window, an older result, competition, rarely searched keywords.
