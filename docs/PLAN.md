# Our own vidIQ: plan for next week

Written 2026-12-07. Goal: a personal YouTube research tool for the Agent Desk channel that does the vidIQ jobs we actually use, built on official data only.

## The big picture (plain words)

vidIQ is two things:
1. **Screens**: competitor lists, video scores, keyword ideas, title helper.
2. **Data behind the screens**: years of view tracking and search-volume estimates on vidIQ's own servers.

We can rebuild the screens and most of the jobs ourselves. We cannot get their data. Our tool pulls the same kind of public facts straight from YouTube's free official API and stores them on this PC.

Worked example of what we end up with:
- You add the channel of a competitor (for example an AI-tools channel).
- Every hour the tool saves each new video's views.
- Next morning it shows: "This video got 41,000 views in 18 hours = 2,277 views per hour, 6.2x that channel's normal video" (an **outlier**).
- You click "Ideas" and Claude writes 10 title ideas for an Agent Desk video on the same topic, using that video's title, tags and transcript.

## Why we do NOT run REA on app.vidiq.com

vidIQ's Terms of Service (vidiq.com/terms, effective 2026-10-19) forbid exactly this, in Section 5 "Prohibited Uses":
- (u) no "decipher, decompile, disassemble, or reverse engineer" their software
- (v) no copying or adapting their code, "including ... HTML, JavaScript"
- (t) no using the Services "as part of any effort to compete with us"
- (y) no scraper, robot or automated system that accesses the Services
- Section 4: no systematic extraction of data from their Services
- Penalty: they can close the account "without notice" plus "any and all other legal remedies".

REA's web tools (bundle analysis, network capture, browser scenarios) would break (u), (v) and (y) on the first run. So the plan is **clean-room**: we describe *what* each feature does from normal use and their public help pages, then build it from scratch on YouTube's API. No vidIQ code, design, icons or data gets copied.

Allowed vidIQ use (their own carve-out): the **vidIQ MCP server**, "when used as documented". We can use it inside Claude for quick checks.

## Phase 0: setup (Monday, about 1 hour, YOU do the account steps)

1. **Google Cloud project** (free, no card):
   - Go to console.cloud.google.com, create project `agent-desk-research`.
   - Enable **YouTube Data API v3** and **YouTube Analytics API**.
   - Create an **API key** (for public data). Restrict it to YouTube Data API v3.
   - Create an **OAuth client ID**, type "Desktop app" (for your own channel's analytics).
   - Put the key in a file `.env` in the project folder as `YOUTUBE_API_KEY=YOUR_KEY`. Never paste it in chat.
2. **vidIQ free account** (if you don't have one): only for normal use and the MCP server.
3. **Claude API key** for the AI features (paid, per use) in the same `.env` as `ANTHROPIC_API_KEY=YOUR_KEY`.

Checkpoint: I run one test call that lists your channel's last 5 videos. If that works, setup is done.

## Phase 1: feature map (DONE 2026-12-07)

The full list of every vidIQ feature (web app, extension, 35+ free tools, MCP) with our rebuild route is in `FEATURES.md`. It replaces the short table below and the build order in Phase 3. Your step: tick the features you want.

Short version (first draft):

| vidIQ feature | What it tells you | Our data source | Can we match it? |
|---|---|---|---|
| Competitors tab | New videos + views of tracked channels | Data API `playlistItems.list` + `videos.list` | Yes |
| Views per hour (VPH) | How fast a video is growing | Our hourly snapshots | Yes, from the day we start tracking |
| Outliers | Videos far above a channel's normal | Views vs channel median | Yes |
| Tags / SEO score | Tags and title/description of any video | `videos.list` (tags are public in the API) | Tags yes, "score" = our own formula |
| Keyword research | Search volume + competition | YouTube search suggestions + `search.list` | Partly: no real search volume (nobody gets that) |
| Trend alerts | Topics heating up | Our outlier list across tracked channels | Partly |
| Channel audit / best time to post | Your own retention, CTR, active hours | YouTube Analytics API (OAuth) | Yes, your channel only |
| AI coach, titles, descriptions | Ideas from your data | Claude API | Yes |

How we fill it: you use vidIQ normally and tell me (or screenshot) what each screen shows; I read vidIQ's public help pages. No tools run against app.vidiq.com.

Checkpoint: you tick which features you actually want. Anything unticked is skipped.

## Phase 2: data and quota math (Tuesday morning)

Free quota = 10,000 units/day.

| Job | Cost | Per day |
|---|---|---|
| Check 20 competitor channels hourly (last 50 videos each) | ~2 units per channel per check | ~960 units |
| Video details for new videos | 1 unit per 50 videos | ~50 units |
| Keyword searches (`search.list`) | 1 each, counted apart from the units (100 a day, 2026-12) | 0 units |
| Your channel analytics | separate Analytics API quota | free |

Room to spare. Searches are the expensive part, so the tool caches every search for 24 hours.

YouTube rule to respect: stored API data must be refreshed or deleted within 30 days. So VPH history is a **rolling 30 days**; older snapshots get deleted automatically.

## Phase 3: build (full 3-week order is in FEATURES.md; first draft below)

Stack (decided: smallest thing that works on this PC):
- **Node 24** (already installed) with its built-in SQLite (`node:sqlite`), no database server.
- **One local web page** at `http://localhost:4545`, plain HTML, in Agent Desk colors (mint/amber on navy).
- **Windows Task Scheduler** runs the hourly view check, even with the page closed.

Build order, one feature per step, each one tested before the next:
1. **Competitor tracker**: add a channel by URL, list its videos with views, likes, tags, publish date.
2. **VPH + outliers**: hourly snapshots, VPH column, "outlier" badge at 3x channel median or more.
3. **Keyword ideas**: type a topic, get search suggestions, number of results, views of the top 10 videos (= competition).
4. **My channel**: retention, CTR, watch time, best hour to post (OAuth sign-in once).
5. **AI ideas**: titles, description and tags for a new Agent Desk video, from the outliers + keyword results, in our channel's formats (3 hashtags, description order, etc.).

Checkpoint after each step: you open the page, try it, say OK or what to change.

## Phase 4: check against vidIQ (Friday)

- Pick 5 videos. Compare our VPH and tags with what vidIQ shows you in normal use.
- Note differences in `CHECK.md` (expected: our VPH is real measurements, theirs may be estimates).
- Fix anything clearly wrong.

## What we will NOT have

- Real search volume numbers (YouTube gives them to nobody; vidIQ's are estimates).
- History from before the day we start tracking.
- Analytics (retention, CTR) for other people's channels.

## Decisions I need from you before Monday

1. Which competitor channels to track (up to 20 to start)?
2. OK with the clean-room route (no REA on vidIQ)?
3. OK to pay for Claude API calls for the AI ideas step (cheap, but not free)?
