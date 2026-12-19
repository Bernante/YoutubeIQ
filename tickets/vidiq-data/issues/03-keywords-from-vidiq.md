# 03: Keywords from vidIQ

**What to build:** keyword search overview (volume, competition, overall score, estimated monthly searches), Related keywords, Matching terms and Questions show vidIQ's numbers from `vidiq_keyword_research`. Replaces the data part of keyword-extras 01 and our volume/competition formulas (`docs/calibration.md`).

**Blocked by:** 02.

**Status:** ready-for-human (review on branch `vidiq-data-03-keywords`)

- [x] Map each mode of `vidiq_keyword_research` (per `docs/vidiq-mcp-tools.md`) to the page tabs; one real reply per mode saved to fixtures.
- [x] Keyword search page: every number from vidIQ; columns, order and labels unchanged (vidIQ layout already built).
- [x] Related / Matching terms / Questions tabs filled from vidIQ (keyword-extras 01 builds only the layout on top of this).
- [x] Saved keywords and the hourly job read cached vidIQ numbers; no automatic paid calls for keywords nobody opened.
- [x] "estimatedMonthlySearch 0" shows vidIQ's "below threshold" wording, never "0".
- [x] Without a vidIQ connection: today's own numbers with the line "vidIQ not connected: numbers are youtubeIQ's own".
- [x] PARITY.md rows for keywords: Own data -> Same (vidIQ data).

## Notes (2026-12-19)

- Real replies per mode in `test/fixtures/vidiq/`: `vidiq_keyword_research.json` (research), `..._matching_terms.json`, `..._questions.json` ("claude code").
- Checked live on app.vidiq.com (debug Chrome, no credits spent; Free plan): overview 71 High / 38,763,400 / 73 High; Matching and Questions first 3 rows equal the MCP rows; Related rows come from `xwords/hottersearch?min_related_score=0&group=v5` (claude code video 4.9, no code 2.4, ollama tutorial 1.2) and differ from MCP research. Upsell lines: "Don't miss out on 226 more related keywords" / "297 more matching terms" / "297 more questions", button "Unlock With Boost". "<750" for low search volume.
- Gap told to the user: Related can't be vidIQ's list (Cloudflare blocks the server; youtubeIQ doesn't disguise itself as a browser). The "N more" count is exact only below 100 rows.
- Search = 1 research call (5 credits, 24 h cache); Related reuses it; Matching and Questions are 5 credits each when opened after a search (opened cold, the searched keyword's research call adds 5) (`/api/keywords/list?q=&tab=related|matching|questions`).
- With vidIQ connected, `keywords.cached()` reads only vidIQ's cache, so Saved, For you and the Tag extractor show vidIQ numbers where a reply is cached and none of them call vidIQ; a stored own score is not shown while connected (no mixing in one list). For you's daily run still scores with YouTube searches; those own scores stay hidden while vidIQ is connected. Moving For you to vidIQ is For you's own vidIQ ticket.
