# 06: Daily Ideas

**What to build:** Daily Ideas page: New today / Saved / Dismissed, ideas with a view prediction, and customised ideas for a niche I type.

**Blocked by:** 01 (AI foundation).

**Status:** ready-for-agent

- [ ] The nightly job writes 10 ideas from my topics, outliers, keywords and past videos; each shows why and its sources.
- [ ] View prediction Very high / High / Medium / Low from similar outliers' scores; the rule is explained.
- [ ] Save, dismiss, "more like this"; dismissed ideas steer later ones.
- [ ] I can type my own idea and get title directions for it.
- [ ] An idea goes to the Title Generator or Script Writer with one click.
- [ ] Too few good sources: fewer ideas, not made-up ones.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20)

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/creators/ideas/<channel>/recommended_v2` (Free: 3 ideas, `hidden_count` 47, `new_ideas_at`), `/favourites?from=0&to=51&order_by=created_at&order=desc`, `/dismissed?from=0&to=51`, `/pyapi/daily_ideas/?channel_id=`, `/features/custom-ideas-configuration/quota`. Save and dismiss are POST / DELETE on the same addresses plus the idea's id: not tried.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Daily Video Ideas (web report)
- Idea validation (web report)
- Daily ideas language and custom ideas config (web report)
- YT-55 Daily Ideas
