# 04: Drafts and scheduling

**What to build:** Drafts: plan a video before it exists on YouTube, and upload a file as private or scheduled.

**Blocked by:** 03 (Optimize: video details and publishing).

**Status:** done (2026-12-24)

- [x] A draft holds title, description, tags, thumbnail and planned time.
- [x] Upload sends the file straight from the browser to YouTube, resumable, as private unless I pick a time.
- [x] The upload cost in units is checked against YouTube's current price list and shown before it starts.
- [x] A failed upload can continue; nothing becomes public without a confirm.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Drafts and upload (web report)

## Built

2026-12-24, branch `your-channel-04-drafts-and-scheduling`, live with merge `5c56063`. Database migration 017 (`drafts`).

- **Opening:** Optimize has a third tab, Drafts (`#/optimize?view=drafts`), and an Upload button. `#/optimize?draft=<id>` opens one draft, `?draft=new` a new one (`draftLink` in `web/src/route.ts`, `web/src/Drafts.tsx`). The old filter "Drafts" (private, unlisted, scheduled) is now called "Not public".
- **A draft** has title, description, tags, thumbnail and planned time, with the same limits, checklists and title score as a video. It costs nothing and works without a connection to Google. Two windows can't overwrite each other.
- **Uploading:** choose the file, look at everything once more, choose Private or Public at the planned time, and click. The file goes straight from the browser to YouTube and can be continued after a break, also after the page was closed, by choosing the same file.
- **Always private first.** YouTube publishes a video at once when its planned time has passed. So the server tells YouTube the time only after the whole file has arrived, and only when it is at least 5 minutes ahead. When the time passed during the upload, the video stays private and the page says so.
- **Price** (YouTube's quota page, read 2026-12-24): an upload takes 1 of its own 100 a day, not the 1,600 units of before December 2025 nor the 100 of after it. Besides that 1 unit to check that Google is connected to the right channel, 1 to look at the video, 50 to schedule it and 50 for the thumbnail. The page shows the sum before the click.
- **Google's limit for apps that aren't verified** is gone: since 2 November 2026 YouTube no longer keeps their uploads private (YouTube's revision history). The confirm step says so.
- **Thumbnail:** YouTube may drop the thumbnail of a Short it hasn't processed yet, so that one waits; the page looks every 30 seconds (1 unit each), or press Finish later. A thumbnail set in Studio meanwhile is kept.
- **Google's token never leaves the server.** The server opens the upload and gives the owner's browser only the address of that one upload, which is kept encrypted. Google's own sample for browsers sends the file without a token too.
- **Routes:** `GET /api/drafts`, `GET /api/drafts/:id/picture`; owner only: `POST /api/drafts`, `POST` and `DELETE /api/drafts/:id`, `POST .../picture`, `.../upload` (the confirm click), `.../upload/check` (free, changes nothing), `.../upload/finish` (time and thumbnail), `.../upload/stop`.
- **For other pages:** `drafts.list()` in `server/drafts.ts` has `plannedAt` for the Calendar; `draftLink` opens a draft. A finished draft leaves the list; its video is in Optimize.
- **Not set here:** made for kids, language, category and the label for altered or AI-made content. The confirm step says to check them in YouTube Studio.
- **Tests:** `test/drafts.test.ts` (23), `test/upload.test.ts` (7), one more in `test/route.test.ts`; `test/fake-uploads.ts` is a stand-in for YouTube's uploads. No real video was uploaded or changed.

**Not checked:** an upload to the real YouTube. That includes whether YouTube really takes the file from our page without a token (Google's sample does it, but its guide shows one), and how long it keeps an unfinished upload (Google gives no number). Nor the page on the live site itself, because it needs a sign-in. The same build was used from start to end locally at desktop and phone width with a stand-in Google, and its routes on the Vercel preview.
