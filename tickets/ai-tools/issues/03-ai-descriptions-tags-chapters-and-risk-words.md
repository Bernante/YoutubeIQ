# 03: AI descriptions, tags, chapters and risk words

**What to build:** Description suggestion in my format, recommended tags with scores, chapters from captions, and a note on words that can limit ads.

**Blocked by:** 02 (AI titles).

**Status:** ready-for-agent

- [ ] Description follows the owner's format and ends with exactly 3 lowercase hashtags.
- [ ] Tags ranked by our keyword score when known; total under 500 characters.
- [ ] Chapters from my own captions: at least 3, first at 0:00, at least 10 seconds each; editable; export as text.
- [ ] Risk words: our own list by category (profanity, sexual, violence, tragedy, hate, shocking) with the reason.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Transcript pipeline for chapters (web report)
