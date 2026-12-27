# 13: AI video review and forecast

**What to build:** Score, hook, pacing, editing, value and retention with findings on a timeline, and a forecast for a video before it is published.

**Blocked by:** 02 (AI titles), your-channel 04 (Drafts).

**Status:** done (the review; no forecast, because its test failed)

- [x] Published videos: uses my retention curve, captions and frames; each finding has a time and a fix.
- [ ] Before publishing: hook, sound, title and look compared with similar outliers; a 14-day range of views, labelled rough.
  - **Partly.** Title and look are compared with similar outliers. Hook and sound are judged by the own file only: YouTube gives nobody the captions or the sound of other people's videos. The 14-day range is not built, because the test below failed.
- [ ] After 14 days the page compares forecast and result.
  - **Not built:** without a forecast there is nothing to compare.
- [x] The video file stays on my computer; only frames and sound text are sent.
- [x] First step: test on 10 old videos. If forecasts are no better than my usual views, ship the review without the forecast.
  - **Done, with other videos than planned:** none of my own can be tested yet. The numbers are below.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- AI Video Review (web report)
- Shorts pre-publish forecast (web report)
- Background AI audit trigger (web report)
- Video file analysis helper (frames + Groq transcription) (web report)

## The forecast test (2026-12-27)

The rule was fixed before any result was seen: my usual views times the middle outlier score of similar videos, using only what was known before each video came out.

- **My own videos: 0 of the 10 can be tested.** 31 videos on both channels, 9 have a count at day 14, and none of those had 5 older videos that were counted at 14 days when it came out. YouTube Analytics would add 2 at most.
- **The same test on 64 videos of 12 channels we follow** (public counts): my usual views were typically off by 1.74 times, the forecast by 2.03 times. Within half to double: 56% against 50%. The forecast was closer 24 times and further off 30 times.
- **So there is no forecast.** Table and details: `docs/calibration.md`. Worth another look when 10 of my own videos have everything known before they came out.

## Built (2026-12-27, merge `93f3f0d`)

- **Where:** Optimize, tab **Review** in the drawer of a video, and of a draft that is saved (`web/src/VideoReview.tsx`). Only for the owner, whose Claude plan answers.
- **What it shows:** a score, points for hook, pacing, editing, value and retention with a reason, and a timeline with a number for each finding. Each finding has its time, what is wrong and a fix, and one is marked "Fix this first". Then what to keep, and other first sentences.
- **A published video** goes by its captions and its retention curve, which stands on the timeline. Choose its file too and the pictures are looked at. Retention points are counted by our own rule from YouTube's curve, not by the AI.
- **A planned video** needs its file. What is said can be pasted or taken from an .srt, .vtt or .txt. "Before it goes out" checks hook, sound, title and look next to up to 6 similar videos that did well, from a search phrase (1 search) or from the channels I follow (free).
- **The file stays on the computer** (`web/src/video-file.ts`): the browser takes 36 frames as 3 small pictures, notes when the picture changes, and measures how loud the sound is. Only that and the text are sent.
- **Our code checks the AI:** places outside the video and sentences with a number nobody gave are left out. Numbers of the curve count only next to a time they belong to.
- **Routes:** `GET|POST /api/ai/video-review` (`video` or `draft`). No migration: reviews are AI jobs, frames are chat files. Code: `server/review-rules.ts`, `videoReview` in `server/ai-tools.ts`. Rules: DECISIONS #60.

## Known limits

- With the laptop off a review waits. The worker that runs now has the old code and fails a review that has pictures: restart it (`npm run ai-worker:install`).
- Without its file a published video gets no points for editing.
- The AI sees 36 single moments, not the movement between them, and only measured loudness, not music or voice.
- The sound of a file over 500 MB is not read. The page says so.
- Reviews are kept for 30 days.
- Not built: a review that starts by itself (DECISIONS #49: only on a click), and turning a draft's speech into text.

## Checked

- 824 tests, the new ones in `test/video-review.test.ts` and `test/video-file.test.ts`.
- The page at 1440 px and phone width, for a published video and a draft, with a made-up video whose cuts and quiet part were known: the browser measured them right.
- A draft, a picture and a review question on the preview with its real database, deleted again.
- The wording, with two made-up videos answered by a Sonnet helper, because the laptop's `claude` is refused: specific findings, nothing made up.
- **Not checked:** an answer through `claude` on the laptop, a real video's own curve and captions, and the page on the live site itself (it needs a sign-in).
