# 02: Optimize: list of my videos

**What to build:** The Optimize page: Videos / Shorts tabs, All / Public / Drafts filters, cards with Title and Thumbnail score chips, views and age.

**Blocked by:** 01 (Connect my channel).

**Status:** ready-for-agent

- [ ] Lists every video of my channel, including private, unlisted and scheduled ones, newest first.
- [ ] Title score 0-100 from fixed rules (length, number, keyword early, emotion word, capitals); the rules are listed on the page. The thumbnail chip says "-" until thumbnails-video 01.
- [ ] Sort by date, views, title score; search by title.
- [ ] A video can be moved between Videos and Shorts when the 3-minute guess is wrong.
- [ ] Refreshed by the daily job and a Refresh button; the cost (1 unit per 50 videos) is shown.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Optimize video list (web report)
- Video type reclassification and direct thumbnail upload (web report)

Added by vidiq-data 12 (was "Skip"):

- [ ] Unlock video (credits): a locked card shows "Unlock video" with its credit price; a click spends vidIQ credits, so it obeys the daily limit.
