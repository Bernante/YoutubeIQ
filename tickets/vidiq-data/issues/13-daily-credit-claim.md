# 13: Claim vidIQ's free daily credits

**What to build:** the daily job claims vidIQ's free daily credits with `vidiq_daily_credits_claim` (0 credits, once a UTC day), so the account gets them without anyone opening vidIQ (DECISIONS #29).

**Blocked by:** 02.

**Status:** done (2026-12-19)

- [x] Daily job step "vidIQ daily credits" before the balance read; nothing when vidIQ is not connected.
- [x] vidIQ's "already added today" reply (real reply in `test/fixtures/vidiq/vidiq_daily_credits_claim.json`) is not a failure.
- [x] Costs nothing against the daily limit.

## Notes

- The daily job runs at 19:00 UTC online, so the claim lands in the same UTC day vidIQ counts.
- The reply for a claim that does add credits is not seen yet (today's was already made); any non-error reply counts as done.
