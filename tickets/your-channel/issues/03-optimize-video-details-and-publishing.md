# 03: Optimize: video details and publishing

**What to build:** Clicking a video opens the details drawer with tabs Title, Description, Tags, Chapters, History and Overview, with Undo, Reset and "Publish changes".

**Blocked by:** 02 (Optimize: list of my videos).

**Status:** ready-for-agent

- [ ] Character counters: title 100 (warning over 70), description 5,000, tags 500.
- [ ] Checklist per tab from the REA report (title 20-60 characters, description over 300, keywords in the first 200 characters, 10+ tags, chapters).
- [ ] Publish shows old and new text next to each other and asks to confirm; the 50 units are shown before.
- [ ] The old version is kept in History with date and time, and can be restored.
- [ ] If the video changed on YouTube since it was opened, publishing stops and shows both versions.
- [ ] Publishing through vidIQ (`vidiq_update_video`, `vidiq_update_video_thumbnail`, 5 credits each) only after the owner's click; `verification_required` opens vidIQ's YouTube check (`vidiq_authorize_with_youtube`). Moved here from vidiq-data 08.
- [ ] Owner only; members see the drawer read-only.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Video detail drawer (web report)
- Description, tags, chapters, ad-risk note (SEO) (web report)
- Video metadata snapshots (web report)
