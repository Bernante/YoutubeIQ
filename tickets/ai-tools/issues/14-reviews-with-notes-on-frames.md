# 14: Reviews with notes on frames

**What to build:** Pick or upload a video, leave notes and drawings at a time, versions, share link.

**Blocked by:** 09 (AI Coach: projects, files).

**Status:** done

- [x] Notes are pinned to a time; click jumps there; mark as done.
- [x] Versions side by side.
- [x] Share link: view and comment without an account; off by default; can expire.
- [x] If the free storage is too small for video files, use an unlisted YouTube link instead and say so.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Reviews (web report)

## Built (2026-12-28, merge `a555f49`)

- **Page:** More tools > **Reviews** (`#/reviews`, `web/src/FrameNotes.tsx`), for everybody with a channel, because no AI is asked. A review starts from one of my videos or from a YouTube link.
- **No video files here.** The database is free and has 500 MB, so the video plays from YouTube, and the page says so. A video that is not out yet goes up in Drafts and must be set to **Unlisted** in YouTube Studio: YouTube's player shows a private one to nobody. Each new review or version costs 1 unit, to check that the video can be seen.
- **Notes:** each has a time. A click jumps there and stops, a tick marks it as done, and mine can be changed. Writing pauses the video, so the time stays.
- **Drawings:** YouTube gives out no picture of its player, and nothing may be drawn over it. So the picture comes from the video file on my computer, or from a screenshot (`frameAt` in `web/src/video-file.ts`). The file stays there; only the finished picture is kept, at most 960 pixels long.
- **Versions:** up to 10, each with its own notes, one at a time or side by side with Play both, Pause both and the same time.
- **Share link:** `/shared/review/<secret>` (`sendSharedReview` in `server/shared-page.ts`), off until I make it, for 7 days, 30 days or until I switch it off. Visitors watch all versions, read all notes and drawings, and write notes with their name. A link that was switched off or is over never comes back.
- **Against floods:** visitors can write 20 notes in 10 minutes at a review and 400 in all, of the 500 it holds.
- **Routes:** `GET|POST /api/reviews`, `GET|POST|DELETE /api/reviews/<id>`, `POST …/versions`, `DELETE …/versions/<v>`, `POST …/notes`, `POST|DELETE …/notes/<n>`, `GET …/notes/<n>/picture`, `POST|DELETE …/share`. Tables: migration 034. Rules: DECISIONS #61.

## Known limits

- Visitors can't draw, answer a note, or change what they wrote.
- No message comes when a visitor writes. The list of reviews shows how many notes are open.
- Videos whose owner switched off "Allow embedding" don't play here; the page says so and links to YouTube.
- A drawing can't be changed after it is saved: delete the note and make a new one.

## Checked

- 837 tests, 8 of them new (`test/frame-notes.test.ts`).
- In a browser with a local app and two public videos on the real YouTube player: jumping to a note, a drawing on the frame of a test file, side by side, and the visitor's page with a note. Wide and at phone width, without errors.
- On the preview with its real database: a review made, shared, commented on through the link, switched off and deleted.
- A review of the code; its findings are fixed.
- **Not checked:** the page on the live site itself, because it needs a sign-in, and an unlisted video of the owner.
