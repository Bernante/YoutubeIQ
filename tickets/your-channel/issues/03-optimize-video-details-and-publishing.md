# 03: Optimize: video details and publishing

**What to build:** Clicking a video opens the details drawer with tabs Title, Description, Tags, Chapters, History and Overview, with Undo, Reset and "Publish changes".

**Blocked by:** 02 (Optimize: list of my videos).

**Status:** done (2026-12-23)

- [x] Character counters: title 100 (warning over 70), description 5,000, tags 500 (counted as YouTube does).
- [x] Checklist per tab from the REA report (title 20-60 characters, description over 300, keywords in the first 200 characters, 10+ tags, chapters).
- [x] Publish shows old and new text next to each other and asks to confirm; the units are shown before (51: 50 for the change, and 1 to read the video first, which the clash check needs).
- [x] The old version is kept in History with date and time, and can be restored.
- [x] If the video changed on YouTube since it was opened, publishing stops and shows both versions.
- [x] Void, not built: publishing through vidIQ. youtubeIQ is independent of vidIQ (DECISIONS #31), and Google's own API does the same without credits: `videos.update` and `thumbnails.set`, 50 units each, with the owner's own permission from ticket 01. The old text: Publishing through vidIQ (`vidiq_update_video`, `vidiq_update_video_thumbnail`, 5 credits each) only after the owner's click; `verification_required` opens vidIQ's YouTube check (`vidiq_authorize_with_youtube`). Moved here from vidiq-data 08.
- [x] Owner only; members see the drawer read-only.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Video detail drawer (web report)
- Description, tags, chapters, ad-risk note (SEO) (web report)
- Video metadata snapshots (web report)

## Built

2026-12-23, branch `your-channel-03-video-details`, live with merge `2bd0de0`. Database migration 016 (`video_versions`).

- **Opening:** a card's title or picture on Optimize opens the drawer, `#/optimize?video=<id>` (`videoLink` in `web/src/route.ts`), `web/src/VideoDrawer.tsx`. The video is read fresh from YouTube for 1 unit. Tabs: Title, Thumbnail, Description, Tags, Chapters, History, Overview. Chapters shows the ones in the description; they are edited there.
- **Editing:** Undo and Reset (`web/src/video-edit.ts`), limits, checklists and the chapter reader (`server/video-text.ts`, used by page and server). Closing, Back or another page asks first when something isn't published; while a change is on its way the drawer can't be closed.
- **Publishing:** "Publish changes" shows old and new next to each other and the units; only "Publish to YouTube" sends anything. Text costs 51 units, a thumbnail 51. The category and languages of the video go along unchanged, because YouTube clears what an update leaves out.
- **Clashes:** the server reads the video again first. When title, description, tags or thumbnail are not what the page had opened, nothing is published and both versions show. "Keep my changes" keeps only the fields I changed, takes YouTube's for the rest, and asks to confirm again.
- **History:** what the video had before each change made here, with date and time. "Put back" fills in the old version, which then goes the same way through Publish. Versions are kept (DECISIONS #36); those of private videos go when the connection is removed. Changes made in Studio are not in it.
- **Without the wider permission** the drawer opens for public videos, says what is missing with a link to Channel Settings, and Publish is off; the server refuses too.
- **Routes:** `GET /api/optimize/videos/:id`, `GET .../history`, `GET .../history/:version/picture`, `POST .../publish` with `{ opened, wanted }`, `POST .../thumbnail` with `{ type, base64, opened }`. The two POST routes are owner only. After publishing the kept Optimize list has the new title.
- **For other pages:** `myYoutube.updateVideo` and `setThumbnail` in `server/youtube.ts`; an AI suggestion only has to call `change(...)` in the drawer's `Editor`, the confirm step follows by itself.
- **Limits:** a thumbnail may be 3 MB (Vercel takes requests of 4.5 MB). YouTube gives back at most 1280 x 720 of the old thumbnail, and only a small copy when it was uploaded small; the confirm step says so. For 10 minutes after a new thumbnail the next one is refused if YouTube still shows the one before it, because History would keep the wrong picture. A video without a spoken language is set to English by YouTube at any text update (Google's documentation); the confirm step says that too.
- **Tests:** `test/video-details.test.ts`, `test/video-text.test.ts`, `test/video-edit.test.ts`. Every write went to a stand-in Google; no real video was changed.

**Not checked:** publishing with the real Google (needs the owner's consent, then the owner's own first click), and the page on the live site itself, because it needs a sign-in. The same build was used from start to end locally at 1440 px and phone width, and the Vercel preview opened a real video, reading only.
