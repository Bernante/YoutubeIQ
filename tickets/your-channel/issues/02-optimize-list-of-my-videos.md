# 02: Optimize: list of my videos

**What to build:** The Optimize page: Videos / Shorts tabs, All / Public / Drafts filters, cards with Title and Thumbnail score chips, views and age.

**Blocked by:** 01 (Connect my channel).

**Status:** done

- [x] Lists every video of my channel, including private, unlisted and scheduled ones, newest first.
- [x] Title score 0-100 from fixed rules (changed: length, number and clarity, which includes capitals; why: "Built"); the rules are listed on the page. The thumbnail chip says "-" until thumbnails-video 01.
- [x] Sort by date, views, title score; search by title.
- [x] A video can be moved between Videos and Shorts when the 3-minute guess is wrong.
- [x] Refreshed by the daily job and a Refresh button; the cost is shown (it is 2 units per 50 videos, not 1: the uploads page and the videos).
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Optimize video list (web report)
- Video type reclassification and direct thumbnail upload (web report)

Added by vidiq-data 12 (was "Skip"):

- Not built: Unlock video (credits). A locked card with a price in vidIQ credits only makes sense at vidIQ; youtubeIQ has no credits and no locked videos (DECISIONS #31).

## Built

2026-12-23, branch `your-channel-02-optimize-list`, live with merge `9d59f39`. No database migration.

- **Page (`#/optimize`, `web/src/Optimize.tsx`):** Videos / Shorts with their counts, All / Public / Drafts, search in titles, sort by newest, most views or lowest title score, Refresh. YouTube doesn't mark Studio's drafts, so Drafts means everything that isn't public: private, unlisted and scheduled. A channel with only Shorts opens on Shorts. The title opens the video on YouTube until ticket 03 has the details.
- **Data (`server/optimize.ts`):** `GET /api/optimize/videos` gives every video, newest first (`videos`, `missing`, `units`, `updatedAt`). The list is kept, so opening the page is free, except the first time, after connecting or removing the connection, once when Google ended the connection, and once when a scheduled video's day has come: then it is read again. `POST /api/optimize/videos/refresh` reads it now; the daily job does it once a day while my channel is followed on Competitors.
- **Private videos** are in the list only while the Google connection works, and are deleted with it. Without it the page shows the public ones and says what is missing.
- **Title score:** `scoreTitle` of own-data 05 without a search phrase, and `TITLE_RULES` next to it in words for any page. A click on a card's score shows its points. "Keyword early" is left out because the list doesn't know which phrase a title aims for, "emotion word" because nothing we measured says it helps (`docs/calibration.md`).
- **Thumbnail score** is `thumbnailScore: null` in the answer and "-" on the card; thumbnails-video 01 fills it.
- **Moving a video** to the other tab: `POST /api/optimize/videos/:id/type` with `long` or `short`, owner only. The choice is one line per video in `settings` (`video_type:<id>`) and stays after a refresh and after removing the connection. It changes only this list, not outlier scores.
- **The job log's units** now also count what the owner's sign-in asked.
- **Left for ticket 03:** the direct thumbnail upload of the vidIQ entry, because it publishes to YouTube.
- **Tests:** `test/optimize.test.ts` and `test/my-videos.test.ts`. Checked with real YouTube on the Vercel preview: 8 public videos, Refresh, and moving a video there and back.

**Not checked:** private, unlisted and scheduled videos with the real Google (needs the owner's consent; tested with a stand-in), and the page on the live site itself, because it needs a sign-in (the same build was looked at locally at 1440 px and phone width).
