# 01: Thumbnail score and feedback

**What to build:** Thumbnail tab in the Optimize drawer: score 0-100, what works, what to improve.

**Blocked by:** ai-tools 01 (AI foundation), your-channel 03 (Video details).

**Status:** ready-for-agent

- [ ] Rules first: text size at phone scale, contrast, crowding, length badge corner free; then a picture-reading model if Groq offers one.
- [ ] Uploading a new thumbnail goes through the publish confirm (50 units).
- [ ] Tested on 30 outlier and 30 ordinary thumbnails: the page shows how often the score picked the better one.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Thumbnail score, feedback and AI thumbnails (web report)
