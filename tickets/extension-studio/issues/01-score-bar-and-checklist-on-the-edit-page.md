# 01: Score bar and checklist on the edit page

**What to build:** Floating bar with 0-100 scores for title, description, tags, thumbnail and schedule, and a checklist window.

**Blocked by:** extension-youtube 01 (Extension foundation), your-channel 03 (Video details).

**Status:** ready-for-agent

- [ ] The same rules and scores as the Optimize drawer; updates while typing.
- [ ] A click jumps to the field; the checklist says what is missing.
- [ ] Opens "Show more" so tags are visible (can be switched off).
- [ ] Works on the edit page and in the upload window.
- [ ] Studio tools can be switched one by one.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- PO-24 Options: Studio Video Upload & Edit (affiliate section, title/thumbnail health, Shorts/Video pre-publish forecast)
- ST-01 vidIQ control bar (floating score pill)
- ST-02 Optimize Score modal (checklist)
- ST-28 Studio preferences menu (left nav)
- ST-29 Auto-expand 'Show more' on edit page
