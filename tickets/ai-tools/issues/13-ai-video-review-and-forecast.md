# 13: AI video review and forecast

**What to build:** Score, hook, pacing, editing, value and retention with findings on a timeline, and a forecast for a video before it is published.

**Blocked by:** 02 (AI titles), your-channel 04 (Drafts).

**Status:** ready-for-agent

- [ ] Published videos: uses my retention curve, captions and frames; each finding has a time and a fix.
- [ ] Before publishing: hook, sound, title and look compared with similar outliers; a 14-day range of views, labelled rough.
- [ ] After 14 days the page compares forecast and result.
- [ ] The video file stays on my computer; only frames and sound text are sent.
- [ ] First step: test on 10 old videos. If forecasts are no better than my usual views, ship the review without the forecast.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- AI Video Review (web report)
- Shorts pre-publish forecast (web report)
- Background AI audit trigger (web report)
- Video file analysis helper (frames + Groq transcription) (web report)
