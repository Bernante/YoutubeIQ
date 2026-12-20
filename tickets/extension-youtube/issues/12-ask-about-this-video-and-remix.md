# 12: Ask about this video, and Remix

**What to build:** Ask box with presets on the video page, an Analyze menu, and a Remix button on cards and the video page.

**Blocked by:** 09 (Transcript, screenshots and downloads), ai-tools 04 (Title Generator), ai-tools 08 (AI Coach).

**Status:** ready-for-agent

- [ ] Ask in our Coach, or open ChatGPT or Claude with the question and transcript copied; nothing is sent for me.
- [ ] Presets: summary with times, steps, explain this part, quiz me, why does it work.
- [ ] Analyze: video, channel, comments, ideas from comments.
- [ ] Remix opens the Title Generator with this video; own topic and preferences.
- [ ] Nothing runs by itself: each click says what it does.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-61 Ask vidIQ quick box + open in ChatGPT/Claude (watch page)
- YT-64 Remix button + watch dropdown
- YT-67 Analyze dropdown (watch owner row)
- ST-67 Video actions menu in Content list (Advanced Embed)

Added by vidiq-data 12 (was "Skip"):

- [ ] Remix quota modal: the window shown when the Remix credits are used up.
