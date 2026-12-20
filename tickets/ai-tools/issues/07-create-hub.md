# 07: Create hub

**What to build:** Sections: Topic of the Day, Start From Your Idea, Jump on Emerging Trends, Answer Your Audience, Reinvent Viral Videos, Evergreen, Top Search Terms, Content Gaps, Videos Sending You Traffic.

**Blocked by:** 06 (Daily Ideas), your-channel 13 (Comments inbox).

**Status:** ready-for-agent

- [ ] Each section names its source and is hidden when it has none.
- [ ] Content gaps: topics at least 3 tracked channels covered in 30 days that I have not.
- [ ] Answer Your Audience: real questions from my comments, each linked to its comment.
- [ ] Preview opens a blueprint: titles, outline, description, tags, hook, thumbnail idea; saved and editable.
- [ ] "Surprise me" makes one from my topics.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/pyapi/feed/<section>?regenerate=false&submit_future=false&lastOnboarding=0&channel_id=` (`idea_of_the_day` and `content_gaps` tried; 9 sections). vidIQ's page sends `submit_future=true`, which starts new ones: not tried.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Create (daily idea hub) (web report)
- Blueprints (web report)
- Generate canvas (web report)
