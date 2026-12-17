# 11: Comment tools on YouTube

**What to build:** Comment filter, subscriber counts, templates, saved comments and a save button on video and community pages.

**Blocked by:** 01 (Extension foundation), your-channel 13 (Comments inbox).

**Status:** ready-for-agent

- [ ] Filters like the Comments inbox, on the comments loaded on the page; loads more on request.
- [ ] Templates and saved comments are the same ones as in the web app.
- [ ] A template fills the reply box; I press Reply myself.
- [ ] Generate Reply appears once ai-tools 12 is built.
- [ ] GIF comments: first check that YouTube still accepts them without changing its requests; if not, leave it out and note it in PARITY.md.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-71 Comment reply tools (templates + AI Generate Reply)
- YT-72 Comment action toolbar (save comment)
- YT-74 GIF comments (Tenor)
- YT-75 Community tab comment templates
