# youtubeIQ: decisions

Settled in a grilling session on 2026-12-07. These override PLAN.md where they differ. Feature list: FEATURES.md.

1. **Name:** youtubeIQ (personal use only; if ever published, "YouTube" can't be in a product name).
2. **Start:** Friday 2026-12-18.
3. **Folder:** `C:\Users\HUAWEI\Downloads\youtubeiq`, local git repo, tickets as markdown in `tickets/`, no GitHub.
4. **Version 1 scope:** A1 Competitors, A2 Outliers + A15 Trend Alerts, A3 Most Viewed, A4 Keywords + rank checker + tag extractor. Week 2 decided after using v1.
5. **Own channel:** Agent Desk only.
6. **Competitors:** Claude finds 10 niche channels (AI agents / Claude tools for non-coders) + Kevin Stratvert + Dan Martell; user approves the list before tracking. Approved 2026-12-07: `docs/competitors.md`.
7. **YouTube data:** Data API v3 + Analytics API (free, 10,000 units/day, resets midnight Pacific).
   - Keyword searches capped at 50/day (100 units each), each cached 24 h.
   - View checks: videos under 7 days hourly, 7-30 days every 6 h, older daily.
   - Rolling 30 days of stored stats (YouTube storage rule).
8. **Runs on:** the laptop, Windows Task Scheduler. Gaps while the laptop is off are accepted.
9. **AI:** `claude -p` on the user's Claude plan, no API key.
   - Haiku 5.5: scores, tags, daily ideas. Sonnet 5.5: coach, scripts, reports. Opus 5.5: deep coach mode.
   - Fallback: `codex exec` on the ChatGPT plan when Claude is at its limit.
   - Scheduled AI jobs run at night.
   - Both limits hit: job waits, retries hourly, one Telegram message.
   - TypeSafe for scoring/classifying steps only if it works without a paid key (Claude checks); else plain `claude -p`.
10. **Alerts:** direct Telegram bot (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` in `.env`). Outlier alert at 3x+ channel median views and 1,000+ views, max 5 per day, strongest first. Also daily report links and quota warnings.
11. **Most Viewed:** US only; all categories + quick filters Science & Technology (28) and Entertainment (24). If YouTube has no chart for a category: fall back to all categories filtered by niche keywords, and say so on the page.
12. **Studio live views (Week 3):** option 1, read only what is shown on the user's own Studio page. No hidden Studio requests.
13. **Look:** same layout, page structure, tabs, filters, table columns, card types and dark theme as vidIQ, measured side by side at the same window size. Own name, Lucide icons, Agent Desk mint/amber on navy, Space Grotesk + Inter. No vidIQ logo, icons, graphics or code.
14. **Build:** React + Vite, plain CSS, Node 24 + `node:sqlite` server.
15. **Reverse engineering (changed 2026-12-07):** REA, decompiling and network capture on vidIQ are allowed. Known risk: vidIQ terms, Section 5 (u)(v)(y), forbid it (account ban, legal risk).

## Order of work from 2026-12-18

1. Create `C:\Users\HUAWEI\Downloads\youtubeiq` + `git init`, copy PLAN.md, FEATURES.md, DECISIONS.md into `docs/`.
2. User types `/setup-matt-pocock-skills` (tracker = local markdown in `tickets/`).
3. User types `/to-spec`, then `/to-tickets`.
4. `wizard` skill: Phase 0 setup (Google Cloud project, API key, OAuth Desktop client, Telegram bot, `.env`).
5. Claude finds the competitor list; user approves.
6. `prototype` skill: hourly view polling + quota counter.
7. User types `/implement` per ticket (test-first + code review).
