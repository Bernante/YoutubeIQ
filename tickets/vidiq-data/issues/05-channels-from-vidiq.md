# 05: Channels from vidIQ

**What to build:** channel search and breakout channels (`vidiq_channel_search`), similar channels (`vidiq_similar_channels`), channel stats with history (`vidiq_channel_stats`, `vidiq_channel_videos`, `vidiq_get_channels_by_ids`), and the competitor list kept in step with vidIQ's (`vidiq_list_competitors`, `vidiq_update_competitors`, 0 credits).

**Blocked by:** 02.

**Status:** ready-for-human (review on branch `vidiq-data-05-channels`)

- [x] Breakout channels tab and channel filters (size, growth, format, country, language) from vidIQ; replaces the data part of keyword-extras 04.
- [x] Competitors page: 60-day and 12-month history from vidIQ's `vidiq_channel_stats` (removes "blocked by the 30-day rule" from PARITY.md for this page).
- [x] Adding or removing a competitor in youtubeIQ also follows/unfollows it on vidIQ for the Agent Desk channel (plan caps: show vidIQ's refusal text).
- [x] Suggested competitors (your-channel 11) from `vidiq_similar_channels`.
- [x] Fixtures + tests; PARITY.md rows updated.

## Built (2026-12-20)

Seen live on app.vidiq.com (debug Chrome, Free plan, no credits spent, nothing written to the account: the filled Competitors page was shown by answering its competitor-list call inside the browser):

- **vidIQ redesigned the Competitors page.** The chart, "Normalize" and the weekly table are gone. Now: "You're #4 of 4 for views.", Views / Subscribers / Videos / Averages, 30 days / 60 days / 12 months, two ranked lists (what each channel gained; growth against the period before, with a line), video cards, and a "Compare channels" picker in the top bar. youtubeIQ's page is rebuilt to that; the old chart code and `/api/channels/growth` are removed.
- The numbers follow the page's own rules, read from its code (`server/compare.ts`): growth 124%, 10%, 57% and gains 4M, 366K match. vidIQ's daily totals end a few hours later than the moment the page uses, so small gains can differ in the last digit (39K for 38K, 9.3K for 9K).
- **Channels tab:** name matches first (up to 6), then topic matches; 6 cards open and the rest blurred on Free; filters and sorts locked; Breakout is open. On Free, 6 name matches fill the open cards, so the second search (5 credits, blurred cards only) is skipped.

Choices:

- **Credits:** history costs 5 credits per channel once a calendar month (two years in one call, continued by our own daily counts), so the first visit in a month costs 20 for my channel and the first 3 competitors. Others cost 5 when ticked. Top videos use our tracked videos (0 credits).
- **Plan limit:** vidIQ's Free plan follows 3 competitors. A channel it refuses is still tracked in youtubeIQ, with vidIQ's words shown. The channels tracked before this ticket are not sent to vidIQ. The daily job adds competitors followed on vidIQ's own site.
- **Suggested competitors:** data only (`/api/channels/suggested`, 5 credits). On this account vidIQ shows them on the Feed (your-channel 10, 11), not on the Competitors page.

Open:

- **No real reply of the three paid tools was saved:** youtubeIQ's own daily limit (20 credits) was used up. The fixtures are vidIQ's web API replies of the same day in the shape the tools publish (`tools_list.json`). First live use must be checked; `vidiq_update_competitors`' real refusal text is also unseen.
