# 12: Keywords "For you" ideas

**What to build:** The Keywords tab's For you sub-tab shows keyword ideas for my channel before I type anything, like vidIQ (`docs/keywords-rea.md`, "Keywords sub-tabs"). vidIQ detects 5 topics from my channel, lets me replace them ("Manage"), gets related keywords for all topics in one call and sorts them by search volume. Ours: Groq (DECISIONS #9) picks 5 topics from my channel's video titles, I can edit them, autocomplete gives ideas per topic, and ticket 08's scoring rates them. Typing a topic still shows search results as today.

**Blocked by:** 08 (Keywords page).

**Status:** done (2026-12-17), except the first run with a real Groq key

- [x] Topics: the daily job asks Groq (small model, DECISIONS #9) for 5 short topics from the titles of my last 30 videos. Stored, kept across restarts and the 30-day cleanup.
- [x] "Manage" button: I can edit, add or remove topics (max 5). My own topics replace the detected ones until I reset them.
- [x] Ideas: autocomplete (free) for each topic; the top 2 suggestions per topic (10 keywords) get ticket 08's competition, demand and overall scores.
- [x] Cost: the daily job scores the 10 keywords with ticket 08's cache and cap, so it uses up to 10 of the day's 50 searches (1,000 units). Cached keywords cost nothing. The page says how many searches For you used today.
- [x] Table: keyword, the topic it came from, Demand, Competition, Overall, Number of words, bookmark (ticket 08's Saved), sorted by Demand, high to low.
- [x] Empty state before the first daily run: "Ideas appear after tonight's run" plus a "Run now" button that shows its cost.
- [x] Tests at the seam: topics from Groq stored, my own topics override, 10 ideas scored and sorted, cache hit costs nothing, cap respected, Groq failure keeps yesterday's topics.

## Built

- Also built to match vidIQ's tab: Gems, Demand, Competition and word-count filters and Export (also on Saved), and the For You dashboard's "Keywords for you" and "Top search terms" tables.
- An empty Manage list means the detected topics, as on vidIQ. Only the owner can change topics or press "Run now"; members see the list.
- Groq's limit reached: the run waits, with one Telegram message and a quiet try every hour. Any other Groq failure: the last topics stay and their ideas are still scored.
