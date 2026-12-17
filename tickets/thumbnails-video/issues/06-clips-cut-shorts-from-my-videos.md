# 06: Clips: cut Shorts from my videos

**What to build:** Pick one of my videos or a file; get suggested clips with a title and score; trim and download 9:16.

**Blocked by:** ai-tools 03 (AI descriptions, tags, chapters).

**Status:** ready-for-agent

- [ ] Runs on the laptop with ffmpeg and sound-to-text; the page shows progress and can be closed meanwhile.
- [ ] Suggestions start and end on full sentences; 15 to 60 seconds; each says why it was picked.
- [ ] Crop follows the face or the screen part I choose.
- [ ] Download; upload as private through Drafts.
- [ ] First step: test on 3 of my long videos and check the picks by hand.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Clips (web report)
- YT-53 'Generate video' in YouTube Create menu
- ST-51 Create Shorts from this video (clipping)
- OS-25 Instagram story clipper (chunk-467)
