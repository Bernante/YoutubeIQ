# 02: Tag tools

**What to build:** Recommended tags, score on each tag, autocomplete with scores, templates, copy, CSV, translate and character counter.

**Blocked by:** 01 (Score bar).

**Status:** ready-for-agent

- [ ] Recommended tags from ai-tools 03 and tags of similar outliers; click adds one, "Insert tags" adds the chosen ones.
- [ ] Scores only from the cache; scoring a tag is a click with its cost.
- [ ] Templates with a default that is offered, not filled in by itself; shared with the web app.
- [ ] Copy all, clear all, CSV, counter to 500.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- ST-22 Recommended tags panel + tag toolbar
- ST-23 Tag templates
- ST-24 Tag autocomplete with scores
- ST-25 Inline tag score on each tag chip
- ST-26 Copy tags / tag CSV export (Studio)
