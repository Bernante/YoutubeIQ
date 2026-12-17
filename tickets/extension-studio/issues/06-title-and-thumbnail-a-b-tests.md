# 06: Title and thumbnail A/B tests

**What to build:** Fills YouTube's Test & Compare window with title ideas, scores each variant, and lists all my tests.

**Blocked by:** 03 (Titles, descriptions and chapters in Studio).

**Status:** ready-for-agent

- [ ] "Magic Fill": 3 title variants (and thumbnails once thumbnails-video 03 exists); I choose which to replace and press YouTube's own button to start.
- [ ] Channel not eligible: explains where to check it in Studio.
- [ ] Tests page: status, winner, average lift, hours per variant, views during the test, from what Studio shows.
- [ ] Nothing starts, stops or applies a test by itself.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- OS-51 YouTube Test & Compare control from web app
- ST-03 Magic Fill (one-click A/B variants) + video package generator
- ST-04 A/B variants button + 'A/B testing isn't enabled' modal
- ST-05 'Your A/B Testing variants are ready!' prompt
- ST-06 A/B dialog: variant count + generate selector
- ST-07 A/B dialog: title suggestions list
- ST-08 A/B dialog: per-slot Regenerate Title / Generate new thumbnail
- ST-09 A/B dialog: title score badges
- ST-10 'View all A/B Tests' button in experiment dialog
- ST-11 A/B test views-during-test badge
- ST-12 A/B Tests summary tab (all tests)
- ST-14 'Applying variants to your A/B test' header progress
