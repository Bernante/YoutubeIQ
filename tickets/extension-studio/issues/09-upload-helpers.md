# 09: Upload helpers

**What to build:** In the upload window: forecast card, a first comment prepared for later, a frame as thumbnail, and cards to link.

**Blocked by:** 03 (Titles, descriptions and chapters in Studio), ai-tools 13 (AI video review and forecast).

**Status:** ready-for-agent

- [ ] Not tested live in the REA (it needs a real upload): first step is a private test upload to see the window.
- [ ] Frames and sound are read on my computer.
- [ ] Forecast card and report as in ai-tools 13; check-in after publishing compares forecast and result.
  - **Changed by DECISIONS #60 (2026-12-27):** there is no forecast, because its test failed. Show the check "Before it goes out" of ai-tools 13 here instead.
- [ ] First comment: saved draft, posted only after I confirm once the video is live.
- [ ] Videos to gain views from, and moments for YouTube cards: suggestions that fill the card window.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- ST-33 Pre-publish forecast card (Shorts / long-form readiness)
- ST-34 Pre-publish forecast report modal
- ST-35 Forecast check-in (published video)
- ST-44 Videos To Gain Views From
- ST-45 Card Generator (card suggestions)
- ST-50 Comment draft for upload (post after live)
