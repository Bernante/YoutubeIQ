# 12: Keywords "For you" ideas

**What to build:** The Keywords tab's For you sub-tab shows keyword ideas for my channel before I type anything, like vidIQ (`docs/keywords-rea.md`, "Keywords sub-tabs"). vidIQ detects 5 topics from my channel, lets me replace them ("Manage"), gets related keywords for all topics in one call and sorts them by search volume. Ours: Claude picks 5 topics from my channel's video titles, I can edit them, autocomplete gives ideas per topic, and ticket 08's scoring rates them. Typing a topic still shows search results as today.

**Blocked by:** 08 (Keywords page).

**Status:** ready-for-agent

- [ ] Topics: the daily job asks Claude (`claude -p`, codex fallback, DECISIONS.md) for 5 short topics from the titles of my last 30 videos. Stored, kept across restarts and the 30-day cleanup.
- [ ] "Manage" button: I can edit, add or remove topics (max 5). My own topics replace the detected ones until I reset them.
- [ ] Ideas: autocomplete (free) for each topic; the top 2 suggestions per topic (10 keywords) get ticket 08's competition, demand and overall scores.
- [ ] Cost: the daily job scores the 10 keywords with ticket 08's cache and cap, so it uses up to 10 of the day's 50 searches (1,000 units). Cached keywords cost nothing. The page says how many searches For you used today.
- [ ] Table: keyword, the topic it came from, Demand, Competition, Overall, Number of words, bookmark (ticket 08's Saved), sorted by Demand, high to low.
- [ ] Empty state before the first daily run: "Ideas appear after tonight's run" plus a "Run now" button that shows its cost.
- [ ] Tests at the seam: topics from Claude stored, my own topics override, 10 ideas scored and sorted, cache hit costs nothing, cap respected, Claude failure keeps yesterday's topics.
