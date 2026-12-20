# 08: AI scores and texts from vidIQ

**What to build:** title score (`vidiq_score_title`), thumbnail score (`vidiq_score_thumbnail`), title ideas (`vidiq_generate_titles`), chapters (`vidiq_generate_video_chapters`), comment replies (`vidiq_generate_comment_replies`), scripts (`vidiq_generate_script`), thumbnails (`vidiq_generate_thumbnail`, `vidiq_refine_thumbnail`). Replaces Claude/Codex text in ai-tools 02, 03, 04, 05, 12 and thumbnails-video 01, 03.

**Blocked by:** 02.

**Status:** built on branch `vidiq-data-08-ai-texts`, waits for the owner's OK

- [x] Async tools: submit, then `vidiq_job_poll` (0 credits) until done, with vidIQ's progress wording.
- [x] Every paid AI button shows its credit cost before the click, like vidIQ: `GET /api/ai/costs` gives the number; the buttons come with each page's ticket (vidIQ shows only the number, "22").
- [ ] Moved to your-channel 03 (no route here writes to YouTube): Writes to YouTube (`vidiq_update_video`, `vidiq_update_video_thumbnail`) only from your-channel 03 after the user's click; `verification_required` opens vidIQ's YouTube check (`vidiq_authorize_with_youtube`).
- [x] Fixtures + tests; PARITY.md rows updated.

## Built (2026-12-20)

Server routes for the pages of ai-tools 02, 03, 04, 12 and thumbnails-video 01, 03; no page changed. Code: `server/vidiq-ai.ts`, `startJob` / `pollJob` in `server/vidiq.ts`. Tests: `test/ai-vidiq.test.ts`.

| Route (POST, JSON body) | Tool | Credits |
|---|---|---|
| `/api/ai/title-score` `{title, type?, video?, channel?}` | `vidiq_score_title` | 5, kept 24 h |
| `/api/ai/thumbnail-score` `{video, title?, image?}` | `vidiq_score_thumbnail` | 5, kept 1 h (the video's picture can be replaced) |
| `/api/ai/titles` `{title?, description?, video?, type?, count?, language?, previousTitles?}` | `vidiq_generate_titles` | 5 per click |
| `/api/ai/comment-replies` `{title, comment, tones?}` | `vidiq_generate_comment_replies` | 1 per click |
| `/api/ai/chapters` `{video, count?, language?}` | `vidiq_generate_video_chapters`, a job | 5 per click |
| `/api/ai/thumbnails` `{prompt?, title?, description?, video?, orientation?, subject?, references?}` | `vidiq_generate_thumbnail`, a job | 22 per click |
| `/api/ai/thumbnail-edit` `{image, instructions, title?, video?, orientation?}` | `vidiq_refine_thumbnail`, a job | 22 per click |

- A job answers `{job}`; `GET /api/ai/jobs/<job>` (free) gives `pending`, `ready` or `failed` with vidIQ's own message. Only jobs youtubeIQ started can be asked for. vidIQ's refund of a failed job is taken off the day's count once.
- `GET /api/ai/costs`: each button's price.
- A thumbnail costs more than the default daily limit (20): the reply says to raise the limit in Settings.

Seen live on vidIQ, 2026-12-20 (Free plan):

- Optimize > video > Thumbnail: score, one fix with its tip blurred, then "1 more fix for this thumbnail" and "Unlock With Boost". The thumbnail score route gives the same on Free.
- Buttons show only the number: Create 22, Improve 22, New thumbnail 22, New package 25; Title Generator 10. The MCP title tool costs 5 for one set; vidIQ's page runs two sets.
- **Opening `/optimize?video_id=...&tab=chapters` makes vidIQ write a description by itself: 1 credit, no click.** Don't open that drawer for checks.

Open:

- **No script tool:** vidIQ's MCP server has no `vidiq_generate_script` (137 tools, checked in `tools_list.json`). The Script Writer needs vidIQ's web API: ticket 09.
- **No real reply saved** (no tool credits spent): the fixtures follow the published shapes. The shape of a finished chapters or thumbnail job is not published, so `result` is passed on as it is. Check each once live (5 + 5 + 5 + 1 + 5 + 22 + 22 = 65 credits).
- vidIQ's progress wording on its own pages could not be read without paying for a run; youtubeIQ shows the message vidIQ's job sends.
- Pictures are given by https address; uploading a file from the computer is part of thumbnails-video 01 and 03.
