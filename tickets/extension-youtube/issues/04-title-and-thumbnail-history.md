# 04: Title and thumbnail history

**What to build:** The hourly job records title and thumbnail changes of tracked videos. The panel shows them with views per hour before and after.

**Blocked by:** 03 (Video panel).

**Status:** done

- [x] A change is found at the next view check; stored with date, old and new title or picture.
- [x] "Views per hour up N% after this change", only with enough checks on both sides.
- [x] Thumbnail gallery with arrows and download.
- [x] Follows the 30-day rule; the same list shows in our video window.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2026-12-30, merge `26c9660`)

- **Recording was there already** (own-data 03): the hourly check stores each new title and small thumbnail of a followed video, with the time of the check, and works out what a change did to views per hour.
- **On YouTube** (version 1.3): **Title and thumbnail history** on the Performance tab of the panel, for videos of channels I track: the newest 3 changes with old and new, a button for all of them, and the effect in words.
- **Thumbnail gallery:** every stored thumbnail with arrows, until when it was used, and Download.
- **On the site:** the same list and gallery in the video window (Research, Most Viewed, Feed).
- **Server:** `looks` in the answer of `POST /api/extension/video`; `/api/videos/:id/changes` now also gives the thumbnail of now. At most the newest 20 changes of each kind. No new table, no YouTube units.
- **Also fixed:** the video window was wider than a phone; one test of the panel had a date in it that had passed.

### Known limits

- Pictures are 320 x 180, the size our checks store.
- A change between two checks that was taken back is never seen. Old videos are checked once a day.
- Switching the tab or closing the panel puts the gallery back to the newest picture.
- When several changes come within 3 days, each percentage holds the effect of the others too. The text says so.

### Checked

- 995 tests, 8 of them new (`test/looks-text.test.ts`, `test/video-history.test.ts`, `test/extension-panel.test.ts`, `extension/test/panel.test.ts`), types of both parts, and the build.
- In Chromium on the laptop, signed out, on the real YouTube with made-up changes: list, arrows, download, closed and opened again. The video window at 1440 and 390 px.
- With real changes of the live database, only reading: 3 thumbnail changes of one video make an answer of about 100 KB.
- On the preview with its real database: both routes. On the live site: 200, the new build, and version 1.3 to download.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** YouTube while signed in, the owner's own Chrome, and both views on the live site itself, because they need a sign-in. No test draws the video window; it was looked at by hand.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-26 Thumbnail Gallery (thumbnail history)
- YT-48 Title & thumbnail change history
