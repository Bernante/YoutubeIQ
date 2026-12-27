# 08: AI Coach: chat with my channel data

**What to build:** New Chat page: streaming answers, starter rows (Get more views, Channel audit, New title), Regular and Deep thinking modes, history.

**Blocked by:** 01 (AI foundation), your-channel 06 (Channel audit).

**Status:** done

- [x] The coach can look up my videos and analytics, outliers, keywords, competitors, calendar and comments, and shows which it used.
- [x] Every number in an answer comes from a lookup; without data it says "I don't have that".
- [x] Regular = small model, Deep thinking = large model with more lookups.
- [x] Lookups that cost a YouTube search ask first.
- [x] @ picks a video, channel or competitor; stop and regenerate buttons; works on a phone.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- AI Coach chat (web report)
- AI Coach modes (Regular, Deep thinking, MAX) (web report)
- AI Coach starter prompts and tool chips (web report)
- AI Coach skills toggles and agent tools (web report)
- YT-17 AI Coach chat panel
- YT-19 AI Coach agent actions and artifacts (thumbnail, clip, script, composed video)

## Built (2026-12-27, merge `be19b29`)

- **Page:** **New Chat** in the sidebar (`#/chat`, one chat `#/chat?id=<id>`, `web/src/Coach.tsx`), only for the owner, because it uses the owner's Claude plan. Question box, Regular and Deep thinking, three starters (Get more views, Channel audit, New title), and "Your chats" with delete.
- **How an answer is made** (`server/coach.ts`): Claude on the laptop has no access to anything. Its answer either names lookups from a fixed list, or is the answer. Our server makes the lookups and asks again with their data. Regular may do this 2 times with 4 lookups, Deep thinking 4 times with 6. After that it can only answer.
- **The lookups** (`server/coach-lookups.ts`): channel audit, my videos, my analytics, one video, comments (without names), calendar, best time, milestones, competitors, videos of one channel, outliers, keywords. Two more cost a YouTube search: search videos, score a keyword.
- **A search asks first:** the page shows the exact phrase and what is left today, with Search and Go on without. What was searched in the last 24 hours is free and not asked for.
- **Which it used:** "Looked up" under every answer links to the page with the same data; small numbers in the text say which part stands on which lookup.
- **Numbers are checked by our code** (`checked` in `server/coach-rules.ts`): a sentence with a number that is in none of the lookups it names, in none of my words and in no earlier answer is left out, and the page says so. Rounding is fine (12.3K for 12,340). Limits, also said in the code: it can't tell whether a number is said of the right thing, and a number written as a word is only seen in front of words such as views, times or percent.
- **Without data** it says "I don't have that." and what is missing; our code says it when nothing is left of an answer.
- **Models:** a question can say `model: 'small' | 'large'` (`server/ai-jobs.ts`); `server/claude.ts` turns that into `haiku` and `opus`. Older questions without it get the usual model. Groq, if it ever has a key, never answers Deep thinking.
- **@** opens a list of my videos, my channel, competitors and their videos (5 at most). What I picked is looked up at once.
- **Stop** throws the answer away. **Answer again** starts the last question from nothing.
- **No streaming.** The answer comes in one piece through the job queue, and it must be checked before it is shown. The page says what happens instead: looking things up, thinking, reading, waiting for the laptop.
- **What is kept:** my questions until I delete the chat; answers and lookups 30 days, those with my Analytics also only as long as the connection (tables `chats` and `chat_turns`, migration 029). Rules: DECISIONS #55.
- **Closing the page** loses nothing, but the next step is only made when the chat is open again.

Routes: `GET` and `POST /api/ai/chats`, `GET`, `POST` and `DELETE /api/ai/chats/<id>`, `POST /api/ai/chats/<id>/stop`, `/again` and `/searches`, `GET /api/ai/chats/picks?q=`.

**Checked:** 747 tests; the page at 1440 px and 390 px with real data of Agent Desk and three real channels on the preview database. The laptop's `claude` is refused, so a Sonnet subagent got the exact questions of four chats (more views, audit, titles for a video, TV viewers against competitors): it asked for fitting lookups, said "I don't have that" about TV viewers, and with the final number check no sentence of its answers is left out wrongly.

**Not checked:** answers of `haiku` and `opus` through `claude` on the laptop, a chat on the live site (it needs a sign-in), and the Analytics lookups with the real Google (stand-in only).
