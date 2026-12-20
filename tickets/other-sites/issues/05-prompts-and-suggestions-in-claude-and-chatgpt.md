# 05: Prompts and suggestions in Claude and ChatGPT

**What to build:** A toolkit of prompts and daily suggestions beside the message box, using our MCP server.

**Blocked by:** extension-youtube 01 (Extension foundation), ai-tools 15 (youtubeIQ inside Claude and ChatGPT).

**Status:** ready-for-agent

- [ ] Toolkit: audit my channel, analyse my latest video, 3 video ideas, script, 10 titles.
- [ ] Suggestions from the Feed (doing well, comment buzz, chapters missing, cut a Short).
- [ ] A click fills the message box; I press Send.
- [ ] Not connected: a card with the setup steps; hide for a week or for good.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- PO-31 Options: AI toolkits (Claude / ChatGPT toolkit toggles)
- PO-32 Options: toolkit snooze reset ('Hidden for one week?' - Show again)
- OS-36 Claude vidIQ Toolkit (+ menu) + tour + snooze
- OS-37 Claude connector connect card + automated setup
- OS-38 Claude personalized suggestions
- OS-39 Claude welcome dialog + chat handoff
- OS-40 ChatGPT vidIQ toolkit + auto-connect
- OS-41 ChatGPT personalized home suggestions
- OS-43 ChatGPT / Claude AI-assistant setup window + welcome + handoff

Added by vidiq-data 12: OS-42 ChatGPT app connection check is an inner step of the prompts; build it only if they need it.
