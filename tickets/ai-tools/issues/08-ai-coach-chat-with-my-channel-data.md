# 08: AI Coach: chat with my channel data

**What to build:** New Chat page: streaming answers, starter rows (Get more views, Channel audit, New title), Regular and Deep thinking modes, history.

**Blocked by:** 01 (AI foundation), your-channel 06 (Channel audit).

**Status:** ready-for-agent

- [ ] The coach can look up my videos and analytics, outliers, keywords, competitors, calendar and comments, and shows which it used.
- [ ] Every number in an answer comes from a lookup; without data it says "I don't have that".
- [ ] Regular = small model, Deep thinking = large model with more lookups.
- [ ] Lookups that cost a YouTube search ask first.
- [ ] @ picks a video, channel or competitor; stop and regenerate buttons; works on a phone.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- AI Coach chat (web report)
- AI Coach modes (Regular, Deep thinking, MAX) (web report)
- AI Coach starter prompts and tool chips (web report)
- AI Coach skills toggles and agent tools (web report)
- YT-17 AI Coach chat panel
- YT-19 AI Coach agent actions and artifacts (thumbnail, clip, script, composed video)
