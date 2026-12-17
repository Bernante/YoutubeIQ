# 14: YouTube's AI answers: who gets cited

**What to build:** When YouTube shows an AI answer in search, a panel lists the cited videos and whether mine is there.

**Blocked by:** 05 (Search Companion).

**Status:** ready-for-agent

- [ ] Reads only the answer on the page; where YouTube does not show AI answers, nothing appears.
- [ ] Shortcut button and prompts for YouTube's own Ask box.
- [ ] What cited videos share: length, age, captions, term in title.
- [ ] First step: check on the owner's account that the feature is available; if not, set this ticket to needs-info.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-36 Ask YouTube integration (button, placeholder, chip, Ask Companion)
- YT-37 Ask YouTube citation analysis
