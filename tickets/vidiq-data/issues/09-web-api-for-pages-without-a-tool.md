# 09: vidIQ web API for pages with no MCP tool

**What to build:** for the vidIQ pages that `docs/vidiq-mcp-tools.md` shows no tool for (expected: Keywords For you, Rising, Top search terms, Daily ideas, Home feed cards, Race to 4K, Wrapped, and the Script Writer: ticket 08 found no script tool), youtubeIQ calls the same `api.vidiq.com` endpoints the vidIQ web app calls (endpoints per page in the REA report and `docs/keywords-rea.md`).

**Blocked by:** 01 (its probe decides the token).

**Status:** done on branch `vidiq-data-09-web-api` (waits for the user's OK to merge)

- [x] `webRead(path, body?)` in `server/vidiq.ts` sends the MCP token as `x-vidiq-auth` (01's probe: it works on `api.vidiq.com`). `X-Vidiq-Client` is left out: it would say youtubeIQ is vidIQ's own web app, and vidIQ answers without it. `X-TimeZone` is left out too: the answers carry no times that depend on it.
- [x] No web session or separate browser profile is needed.
- [x] Rows shown = what vidIQ shows for the account's plan.
- [x] One ticket per page after triage (table below); they already stood in `tickets/ORDER.md`.

## Built (2026-12-20)

- `webRead`: free reads only, kept 1 hour; a 401 gets one fresh token and one retry. Code: `server/vidiq.ts`, `server/vidiq-topics.ts`. Tests: `test/my-channel-vidiq.test.ts`, `test/for-you.test.ts`, `test/outliers-vidiq.test.ts`.
- **Top Search Terms:** vidIQ's own list, all 25 rows on Free, in vidIQ's order (most watch time first), 0 credits. Before: 3 rows for 5 credits, or Google's list by views. Google is now the fallback. Checked with the real account: the same rows, order and numbers as vidIQ's page.
- **Outliers and Channels without a phrase:** search for vidIQ's own words for the channel (`sub_niche` of `POST /pyapi/auto_competitors`), not for topics youtubeIQ detects. My own picks (Manage) still come first.
- **Keywords > For you:** the topics are the ones vidIQ detected (`GET /pyapi/onboarding/topics`); Groq only without vidIQ.

## Which addresses answer a server (probe 2026-12-20, 0 credits, balance 48 before and after)

| Page | Address on `api.vidiq.com` | Answer | Ticket |
|---|---|---|---|
| Keywords lists, Rising, keyword trend | every `/xwords/*` address tried (6) | **Blocked by Cloudflare (403)** | stay as they are; `vidiq_keyword_research` mode `rising` (5 credits) has Rising's numbers: ticket 17 |
| Top Search Terms | `/youtube/channels/top-search-terms` | 200 | built here |
| Topics | `/pyapi/onboarding/topics`, `/creators/channel/<id>/topics-prefs`, `POST /pyapi/auto_competitors` | 200 | built here |
| Daily Video Ideas | `/creators/ideas/<id>/recommended_v2`, `/favourites`, `/dismissed`, `/pyapi/daily_ideas/`, `/features/custom-ideas-configuration/quota` | 200 (Free: 3 ideas, `hidden_count` 47) | ai-tools 06 |
| Home feed | `/creators/feed/inbox`, `/channel-stats`, `/launch-window` | 200 | your-channel 10 |
| Milestones | `/v2/achievements/milestones` | 200 | your-channel 09 |
| Race to 4K | `/creators/race-to-4k/leaderboard` (also `filter=movers`), `/finishers` | 200 | your-channel 09 |
| Race to 4K, my own place | `/creators/race-to-4k/me` | 401 "No access" | your-channel 09 |
| Wrapped | `/youtube/analytics` (months) | 200 | your-channel 12 |
| Wrapped, sharing | `/creators/wrapped/eligibility` | 401 "No access" | your-channel 12 |
| Script Writer | `/pyapi/script_generator/scripts`, `/pyapi/script_writer/models` | 200 | ai-tools 05 |
| Create | `/pyapi/feed/<section>` (2 of 9 tried) | 200 | ai-tools 07 |
| Learn, coach directory, Plans | `/learn/masterclasses`, `/coach-approach/coaches`, `/subscriptions/plans/available/authed-smart` | 200 | vidiq-data 11 |

Race leaderboards and coaches hold real people's names: read them live, never save them in the repo (it is public).

Open:

- Topics saved with vidIQ's own "Manage" (`topics-prefs`) are not read: the account has none, so the shape of a filled reply is unseen.
- Only reads were tried. Making a script costs credits and is a POST: ai-tools 05 checks it live with the user's OK.
- The 28 and 90 day buttons are youtubeIQ's own; vidIQ's page shows the last 7 days only.
