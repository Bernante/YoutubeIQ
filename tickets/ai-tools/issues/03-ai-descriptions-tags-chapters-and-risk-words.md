# 03: AI descriptions, tags, chapters and risk words

**What to build:** Description suggestion in my format, recommended tags with scores, chapters from captions, and a note on words that can limit ads.

**Blocked by:** 02 (AI titles).

**Status:** done (2026-12-26)

- [x] Description follows the owner's format and ends with exactly 3 lowercase hashtags.
- [x] Tags ranked by our keyword score when known; total under 500 characters.
- [x] Chapters from my own captions: at least 3, first at 0:00, at least 10 seconds each; editable; export as text.
- [x] Risk words: our own list by category (profanity, sexual, violence, tragedy, hate, shocking) with the reason.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Transcript pipeline for chapters (web report)

## Built (2026-12-26, merge `3d398d5`)

- **Page:** the Description, Tags and Chapters tabs of a video on Optimize (`web/src/VideoHelp.tsx`), only for the owner. A click only fills the draft; publishing stays the drawer's confirm step. Questions and answers are found again when the video is opened later (`web/src/use-video-ai.ts`, now used by Title ideas too).
- **Description** (`POST /api/ai/description`): hook with search words, short paragraph, "In this video" with real moments, my chapters, closing line, one call to action, my own lines with a link or an email address, exactly 3 lowercase hashtags. The AI writes the parts; our code puts them together (`writeDescription` in `server/video-text.ts`), takes out links, hashtags and times the AI made up, and keeps the chapters and links the draft has at the moment of the click.
- **Tags** (`POST /api/ai/tags`): 15 to 25 tags from the video and from what people type (YouTube's autocomplete, free). `POST /api/tags/ranked` puts those with a known keyword score first (saved, or searched in the last 24 hours) and keeps as many as fit in 500 characters. One click adds one tag or all that fit. A link opens 10 unscored ones on Research, which shows the searches they cost first.
- **Chapters** (`POST /api/ai/chapters`, own-data 05): one a line, to edit, with the checklist beside them; copy, save as a text file, or put in the description in place of the old chapters. A pasted transcript works too.
- **Risk words** (`server/risk-words.ts`): at once, without AI, on title, description and tags of videos and drafts. Our own list in six categories with the reason. "Hell" and "damn" are not in it, because YouTube calls them fine. Slurs are not in it either; the note under Hate says so.
- **Cost:** the first time about 255 units (captions 251), within 24 hours about 2. No search. One AI answer for each click.
- **Rules:** DECISIONS #50. No migration.
- **Checked:** 674 tests; the pages at 1440 px and phone width with a local app; the routes on the Vercel preview. The questions exactly as the app sends them were answered once by a Claude Sonnet helper for a made-up history video with captions: description, tags and chapters were all true to what is said.
- **Not checked:** answers through `claude` on the laptop, because its plan was refused that day ("Waiting for the owner" in the handoff); a real video's own captions; the page on the live site itself, because it needs a sign-in. The risk list doesn't look at what is said in the video.
