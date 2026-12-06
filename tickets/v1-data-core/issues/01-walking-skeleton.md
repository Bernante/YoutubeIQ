# 01: Walking skeleton

**What to build:** The app starts with one command, opens the page at `http://localhost:4545`, and shows a navigation shell for the four v1 pages (Competitors, Outliers, Most Viewed, Keywords) in the Agent Desk dark theme, with a quota counter in the header reading "0 / 10,000 units today". Behind it: config loading that fails fast on a missing `.env` value, the SQLite store in the `data/` folder, the quota ledger (units per Pacific-time day, refuses paid calls at 10,000), and the test harness every later ticket uses.

**Blocked by:** None (can start immediately).

**Status:** ready-for-agent

- [ ] Starting without `YOUTUBE_API_KEY`, `TELEGRAM_BOT_TOKEN` or `TELEGRAM_CHAT_ID` in `.env` stops with a message naming the missing value.
- [ ] One command starts the server on port 4545 and serves the built React page and a JSON API.
- [ ] The page has nav for the four pages (empty states for now), Lucide icons, mint/amber on navy, Space Grotesk + Inter; layout of the shell matches vidIQ's app shell measured side by side at the same window size (manual check).
- [ ] The SQLite file is created in `data/` on first start (already git-ignored).
- [ ] A quota status route returns units used today, the limit and the reset time; the header shows it.
- [ ] The quota ledger counts a call's unit cost before the call is sent, resets at midnight Pacific time, and refuses paid calls at 10,000 with a "quota used up" error.
- [ ] Test harness: tests start the app with an in-memory `node:sqlite` database, a fake clock and a fake fetch (saved JSON for YouTube, records Telegram messages), using `node:test`; no new test dependency.
- [ ] Tests at the seam cover: missing `.env` value, quota counting, Pacific-midnight reset, refusal at 10,000.
