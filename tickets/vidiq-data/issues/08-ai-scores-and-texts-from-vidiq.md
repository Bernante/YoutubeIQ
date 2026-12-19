# 08: AI scores and texts from vidIQ

**What to build:** title score (`vidiq_score_title`), thumbnail score (`vidiq_score_thumbnail`), title ideas (`vidiq_generate_titles`), chapters (`vidiq_generate_video_chapters`), comment replies (`vidiq_generate_comment_replies`), scripts (`vidiq_generate_script`), thumbnails (`vidiq_generate_thumbnail`, `vidiq_refine_thumbnail`). Replaces Claude/Codex text in ai-tools 02, 03, 04, 05, 12 and thumbnails-video 01, 03.

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Async tools: submit, then `vidiq_job_poll` (0 credits) until done, with vidIQ's progress wording.
- [ ] Every paid AI button shows its credit cost before the click, like vidIQ ("5 credits").
- [ ] Writes to YouTube (`vidiq_update_video`, `vidiq_update_video_thumbnail`) only from your-channel 03 after the user's click; `verification_required` opens vidIQ's YouTube check (`vidiq_authorize_with_youtube`).
- [ ] Fixtures + tests; PARITY.md rows updated.
