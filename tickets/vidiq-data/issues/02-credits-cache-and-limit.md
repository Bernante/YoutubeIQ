# 02: Credits, reply cache and daily limit

**What to build:** every vidIQ call goes through one cache and one team-wide daily credit limit, and the credit balance shows in the sidebar like vidIQ.

**Blocked by:** 01.

**Status:** ready-for-agent

- [ ] Migration: `vidiq_cache` (tool, args hash, reply, fetched_at, credits) and a daily spend counter (reset at midnight Pacific, like the YouTube quota, #7).
- [ ] `callTool` reads the cache first: research tools 24 h, live stats (`vidiq_video_stats` hourly, `vidiq_channel_analytics` realtime) 1 h. A cached reply costs 0.
- [ ] Credits per tool come from `docs/vidiq-mcp-tools.md`; a call that would pass the owner's daily limit (Settings, default 20) is refused with "Daily vidIQ credit limit reached" and the page keeps the last cached reply if any.
- [ ] Sidebar under the account, vidIQ wording: "Credit balance: X of Y credits remaining" (from `vidiq_balance`, 0 credits, refreshed every 30 s while a page is open, like vidIQ, but at most once a minute per server).
- [ ] Plan gate: when a reply or `vidiq_balance` shows the Free plan, pages cut lists to vidIQ's Free counts (documented per page in its ticket) with vidIQ's upsell line, never more.
- [ ] Telegram warning once a day at 80% of the monthly credits.
- [ ] Tests: cache hit costs 0, limit refusal, reset at midnight Pacific, Free cut.
