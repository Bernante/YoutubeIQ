# 02: Credits, reply cache and daily limit

**What to build:** every vidIQ call goes through one cache and one team-wide daily credit limit, and the credit balance shows in the sidebar like vidIQ.

**Blocked by:** 01.

**Status:** ready-for-human (review on branch `vidiq-data-02-credits`; before merging, run `npm run migrate` on the live database for 007)

- [x] Migration: `vidiq_cache` (tool, args hash, reply, fetched_at, credits) and a daily spend counter (reset at midnight Pacific, like the YouTube quota, #7).
- [x] `callTool` reads the cache first: research tools 24 h, live stats (`vidiq_video_stats` hourly, `vidiq_channel_analytics` realtime) 1 h. A cached reply costs 0.
- [x] Credits per tool come from `docs/vidiq-mcp-tools.md`; a call that would pass the owner's daily limit (Settings, default 20) is refused with "Daily vidIQ credit limit reached" and the page keeps the last cached reply if any.
- [x] Sidebar under the account, vidIQ wording: "Credit balance: X of Y credits remaining" (from `vidiq_balance`, 0 credits, refreshed every 30 s while a page is open, like vidIQ, but at most once a minute per server).
- [x] Plan gate: when a reply or `vidiq_balance` shows the Free plan, pages cut lists to vidIQ's Free counts (documented per page in its ticket) with vidIQ's upsell line, never more.
- [x] Telegram warning once a day at 80% of the monthly credits.
- [x] Tests: cache hit costs 0, limit refusal, reset at midnight Pacific, Free cut.

## Notes (2026-12-19)

- Cache: only tools vidIQ marks read-only (`server/vidiq-credits.json` `readOnly`); balance and account tools 1 minute, `vidiq_video_stats` / `vidiq_channel_analytics` 1 hour, the rest 24 hours. Connecting or disconnecting vidIQ empties the cache.
- Costs: `server/vidiq-credits.json`, made with `docs/vidiq-mcp-tools.md` by `scripts/vidiq-tools-doc.mjs`. A size-priced tool books the highest number its Cost line names; a Cost line without a number is refused.
- A failed call gives its credits back to the day (vidIQ refunds failed calls).
- Sidebar wording and numbers checked against vidIQ's own sidebar (live capture 2026-12-19): "Credit balance: 64 of 270 credits remaining" = totalCredits of (maxRenewableCredits + maxAddOnCredits), under the email and plan name.
- 80% warning: renewable (monthly) credits used, checked on every balance read and in the daily job, once per Pacific day; a failed Telegram send is tried again.
- Free cut: `vidiq.cutForPlan(rows, freeCount)` returns `{ rows, locked }`; each page ticket supplies vidIQ's Free count and upsell line.
- Live check not done: the preview Supabase database was cancelling statements (statement timeout on the first query of each connection) during the session.
