# 04: Title and thumbnail history

**What to build:** The hourly job records title and thumbnail changes of tracked videos. The panel shows them with views per hour before and after.

**Blocked by:** 03 (Video panel).

**Status:** ready-for-agent

- [ ] A change is found at the next view check; stored with date, old and new title or picture.
- [ ] "Views per hour up N% after this change", only with enough checks on both sides.
- [ ] Thumbnail gallery with arrows and download.
- [ ] Follows the 30-day rule; the same list shows in our video window.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-26 Thumbnail Gallery (thumbnail history)
- YT-48 Title & thumbnail change history
