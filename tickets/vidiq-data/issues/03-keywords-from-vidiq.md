# 03: Keywords from vidIQ

**What to build:** keyword search overview (volume, competition, overall score, estimated monthly searches), Related keywords, Matching terms and Questions show vidIQ's numbers from `vidiq_keyword_research`. Replaces the data part of keyword-extras 01 and our volume/competition formulas (`docs/calibration.md`).

**Blocked by:** 02.

**Status:** ready-for-agent

- [ ] Map each mode of `vidiq_keyword_research` (per `docs/vidiq-mcp-tools.md`) to the page tabs; one real reply per mode saved to fixtures.
- [ ] Keyword search page: every number from vidIQ; columns, order and labels unchanged (vidIQ layout already built).
- [ ] Related / Matching terms / Questions tabs filled from vidIQ (keyword-extras 01 builds only the layout on top of this).
- [ ] Saved keywords and the hourly job read cached vidIQ numbers; no automatic paid calls for keywords nobody opened.
- [ ] "estimatedMonthlySearch 0" shows vidIQ's "below threshold" wording, never "0".
- [ ] Without a vidIQ connection: today's own numbers with the line "vidIQ not connected: numbers are youtubeIQ's own".
- [ ] PARITY.md rows for keywords: Own data -> Same (vidIQ data).
