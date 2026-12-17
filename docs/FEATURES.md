# vidIQ: every feature, and how we rebuild each one

Read 2026-12-07 from vidiq.com's public pages: /features/ (12 feature pages), /plans/, /extension/, /mcp/, /free-youtube-tools/ (35+ tools), /generate/, /youtube-thumbnail-maker/, /instagram/, /mobile-app/.
app.vidiq.com was not opened (sign-in wall). No vidIQ code was read or copied: every rebuild below is our own code on YouTube's official API + Claude.

Legend for "Match":
- **Full**: we can do the same job.
- **Part**: we can do most of it; the note says what is missing.
- **Skip**: not possible or not worth it.

## A. Main web app

| # | vidIQ feature | What it does (from their page) | How we build it | Match |
|---|---|---|---|---|
| A1 | Competitors | Add channels by search, ID or in bulk. Compare views, subs, video count over 30 d / 60 d / 12 mo. 7/14/28-day stats, growth rate, average daily views. Top videos sorted by views or VPH. One-click keyword export. | `channels.list` + `playlistItems.list` + `videos.list`, hourly snapshots in SQLite, charts on our page, CSV export of competitor tags. | Full (growth graphs start the day we add a channel) |
| A2 | Outliers | Videos far above their channel's usual views. Outlier score = views / channel's typical views (5x = five times). Filters: VPH, subs/channel size, publish date, length, video/Shorts. Search by phrase or by thumbnail image. | Score = views / median views of that channel's 10 videos of the same kind up to it (docs/calibration.md). Keyword search via `search.list`, then score each result. Filters on our page. | Part: thumbnail image search later (needs image embeddings) |
| A3 | Most Viewed | Videos with the highest views per hour right now. Filter by category, country, channel size, period (48 h, 7 d, 30 d, 6 mo). | `videos.list chart=mostPopular` per country and category (1 unit per 50 videos), polled hourly, VPH from our snapshots. | Part: only YouTube's popular charts + our tracked channels, not all of YouTube |
| A4 | Keyword research | Search volume, competition, overall score, related keywords, rising keywords (refreshed every 6 h). | Related keywords from YouTube search suggestions. Competition from the views of results that name the keyword (docs/calibration.md). Our own 0-100 score. | Part: no real search volume (YouTube gives it to nobody) |
| A5 | Daily Ideas | 50 AI video ideas a day for your niche, each analyzed: audience match, topic demand, title ideas, predicted views. | Daily job: Claude reads our outliers + keyword data + your channel history, writes ideas with a reason for each. Predicted views = median of similar outliers. | Full (prediction is rough) |
| A6 | AI Coach | Chat that knows your channel and analytics. Fast mode and deep mode. Diagnose stalled videos, audits, title feedback, content plans. | Chat box on our page: Claude with read access to our database (own analytics + competitors). Two modes = Haiku/Sonnet for fast, Opus for deep. | Full |
| A7 | Channel Audit | Last 30 days: VPH, engagement, subs gained/lost, watch time, retention, playlists, traffic sources, search terms, end screen and card clicks, underperforming videos. | YouTube Analytics API (OAuth, your channel): all of these metrics exist there. | Full (your own channel; other channels only public stats) |
| A8 | Scorecard | Per video: SEO score, tags, subs, watch time, VPH, engagement, history from upload, title/thumbnail change history, 15-point checklist, controversial-keyword alert. | Our own SEO score formula + checklist. History and title/thumbnail changes from our snapshots. Controversial words = our word list + Claude check. | Full (history only from tracking start) |
| A9 | Real-time stats | Views in the last 60 min, 48 h, 7 d, watch time 7 d, subscribers. | Analytics API is about 2 days behind, so: poll your own videos' public view counts every 15 min with `videos.list` and draw the curve. | Part: minute-by-minute is not available, 15-min steps are |
| A10 | Script Writer | Scripts with hooks, pacing, keywords; one-click tone/length changes. | Claude, with our SCRIPT_GUIDE.md and the Ben Kimball study as the style rules. | Full |
| A11 | Title / description / tag generators, Generate brief | Topic in, title + description + keywords + script out. | Claude, using our YouTube description format and 3-hashtag rule. | Full |
| A12 | Thumbnail Maker | AI thumbnail from text, a YouTube link or an uploaded video; add your face; templates. | Image model API (for example Nano Banana Pro, which you already use) + our templates. | Part: paid per image; later phase |
| A13 | AI Shorts Clipping | Finds best moments in a long video, cuts, crops 9:16, styled captions. | ffmpeg + Whisper timestamps + Claude picks moments. Your own videos only. | Part: later phase |
| A14 | Best Time to Post | Personal posting-time advice from viewer behavior. | Analytics API by day of week + your videos' first-48-hour views by upload hour. | Part: YouTube's "when your viewers are online" chart is not in the API |
| A15 | Trend Alerts | Alerts when topics take off. | Notification (Windows toast or email to you) when a tracked video passes an outlier score. | Full |
| A16 | Optimize | Automatic review and suggestions for every video on your channel. | Weekly job: Claude reviews each of your videos with its Scorecard data. | Full |
| A17 | Achievements | Badges and milestones. | Not needed. | Skip |

## B. Browser extension (YouTube part)

| # | vidIQ feature | How we build it | Match |
|---|---|---|---|
| B1 | SEO score + tags on every video page | Our own Chrome extension (Manifest V3): reads the video ID from the page address, asks our local server, shows a side panel. | Full |
| B2 | Competitor + keyword overlays | Same extension: "track this channel" button, outlier score, keyword score for the search box text. | Full |
| B3 | AI title/description/tag suggestions in the upload flow (YouTube Studio) | Extension panel in studio.youtube.com that calls our Claude endpoint; you copy the text in. | Part: no auto-fill (YouTube Studio's page changes often) |
| B4 | Real-time stats bar | Same as A9 inside the extension. | Part |
| B5 | Instagram part of the extension | Not possible with official data for other people's Reels. | Skip |

## C. Free tools page (35+ tools)

| Group | vidIQ tools | Our build | Match |
|---|---|---|---|
| Write | Title, description, script, hook, video ideas, channel description, comment, podcast name, content pack | One "AI write" page with presets, Claude | Full |
| Research | Keyword generator, tags generator, hashtag generator, tag extractor, title analyzer, channel audit (any channel), rank checker, trending, trends by country (VPH, 50+ countries), trending keywords, SEO tool | Data API (`videos.list`, `search.list`, `mostPopular` charts) + Claude | Full except trending keywords (needs search volume) = Part |
| Money | Money calculator, channel worth, watch time calculator, monetization checker, engagement rate | Plain formulas on public stats (RPM range you set) + YouTube Partner Program rules | Full (all are estimates, like theirs) |
| Thumbnails | Maker, preview (desktop, mobile, TV), templates, downloader, resizer | Downloader = public thumbnail address; resizer = local image resize; preview = our mock-up page; maker = A12 | Full except maker = Part |
| Video | Transcript, summarizer, chapter generator, frame-by-frame viewer | Your own videos: Data API captions. Chapters + summary: Claude. Frame viewer: YouTube embed player. | Part: transcripts of other people's videos have no official API |
| Grow | Channel name generator, niche finder | Claude + our keyword/outlier data | Full |
| Other | AI video creator | Not needed (we have our own video skills) | Skip |

## D. Other vidIQ products

| Product | Our version | Match |
|---|---|---|
| vidIQ MCP server (keyword volume, outlier scores, competitor stats inside Claude) | Our own small MCP server so Claude Code can ask our database ("what are this week's outliers in AI tools?"). | Full for our data |
| Mobile app | Our page works on your phone over home Wi-Fi. | Part |
| Instagram tools | No official data for other accounts' Reels. | Skip |
| 1:1 human coaching, Enterprise teams, AI credits system | Not needed for one channel. | Skip |

## E. Logged-in app, page by page (walked 2026-12-07, Free plan, Agent Desk channel)

Seen by normal use in the browser: sidebar = New Chat, Feed, Optimize, Research, Race to 4K, Upgrade, "Use vidIQ in AI apps", More tools (Thumbnails, Clipping, Competitors, Create, Daily Ideas, Calendar, Scheduled, Generate, Learn, Script Writer, Subscribers, Title Generator, Video Generator). Every page has an "Agent Desk / Instagram" switch at the top.

| Page | What is on it | New vs A-D? | How we build it | Match |
|---|---|---|---|---|
| Feed (home) | Subs + views cards; latest video "Underperforming / Average / Overperforming" meter; cards: Trending Keyword (score, searches, % growth, VPH, date range), Add Missing Tags (tag + score list, "Publish tags"), Suggested Competitors ("Track"), Clipping Opportunity, milestones ("100 Views!"); AI chat box at the bottom | New: the card feed | Our home page: same card types from our own data; "publish tags" = `videos.update` on your channel (OAuth, you confirm first) | Full |
| Optimize | Your Videos / Shorts, All / Public / Drafts; per video a Title score and a Thumbnail score (0-100) | = A16 + A8 | A16 + our title/thumbnail score | Full |
| Research | Search box + tabs For You, Keywords, Videos, Shorts, Channels, Thumbnails. "For You": keywords for you, outlier videos and Shorts for you, rising keywords (volume, % change), your top search terms (views, watch time), breakout channels. Keywords: For you / Top Search Terms / Rising / Saved with Search volume, Competition, Overall, Number of words. Channels: All / Breakout + filters + "Track". Thumbnails: filters | Mostly A2-A4; new: "For You" page, Saved keywords, Breakout channels | Same data as A2-A4 on one page; breakout channel = small channel with an outlier video; "your top search terms" = Analytics API `insightTrafficSourceDetail` for YT_SEARCH | Full (volume = Part, see A4) |
| Competitors | Top videos from competitors (views, this month); Compare Performance 30 d / 60 d / 12 mo, Views, Daily / Cumulative / Total, "Normalize Data"; Channel Stats table this week vs previous week; Add Competitor | = A1, plus "normalize" | A1 + normalize = divide by each channel's average | Full |
| Daily Ideas | New today / Saved / Dismissed; "Customized Ideas" (you set niche + language, uses credits) and "Personalized Ideas" (from your channel); "Start From Your Ideas" | = A5 | A5 + save/dismiss buttons | Full |
| Create | Idea sources: Topic of the Day, Start From Your Idea (title + thumbnail ideas), Jump on Emerging Trends, Answer Your Audience (ideas from your comments), Reinvent Viral Videos, More Topics for You, Create Evergreen Content, Top Search Terms, Fill Content Gaps, Videos Sending You Traffic | New: comment ideas, evergreen, traffic videos | Comments: `commentThreads.list` (1 unit) + Claude. Evergreen: your/competitor videos still gaining views after 90 days. Traffic videos: Analytics API `insightTrafficSourceDetail` for RELATED_VIDEO | Full |
| Calendar | Day view by hour: Posted and Scheduled videos (shows your 3 upcoming uploads) | New | Data API `videos.list` on your uploads with `status.publishAt` (OAuth) | Full |
| Scheduled | Recurring AI reports: Weekly channel pulse, Breakout creator radar, Competitor upload watch, Breakout video alerts, Content gap briefing, Hook and format trends, Audience question digest, YouTube change digest; "Create a schedule" | New | Windows Task Scheduler + Claude writes the report from our database, saved as a file or sent to you | Full (YouTube change digest needs web search = Part inside it) |
| Subscribers | Videos your audience watches, channels your audience subscribes to, Best Times to Post heat map (day x hour) | New: audience overlap | Audience-watched videos/channels: no public API for this. Best times: A14 | Skip (overlap); Part (best times) |
| Race to 4K | vidIQ contest: race to 1,000 subs + 4,000 watch hours before the 2027-02-01 YouTube Partner Program change, leaderboard, prizes | New | Our own progress bar: your subs + 12-month watch hours from Analytics API. No leaderboard | Full (progress), Skip (contest) |
| AI Coach (New Chat) | Starter buttons: Create clips, Get more views, Channel audit; modes "Regular" (and deeper modes on paid plans); attach files | = A6 | A6 | Full |
| Title Generator | Idea, topic or script in; Long-form / Shorts switch; "Reference channels for style" (paid); pick favorites to generate more like them | = A11, plus "more like this" | A11 + "more like these" button + style from channels you pick | Full |
| Generate | "Start your next video": titles, thumbnails, descriptions, outlines from one idea; "surprise me" | = A11 / /generate | A11 | Full |
| Thumbnails | 7 style presets: Face and headline, Big reaction, How-to, Tier list, Versus, Hot take, Before and after; text prompt; 22 credits each | = A12 | A12 with the same 7 layout ideas as our own templates | Part (paid image model) |
| Clipping | Auto-cut your uploads into clips for YouTube, TikTok, Instagram; works best with faces + speech | = A13 | A13 | Part |
| Script Writer | "What's your video about?" box, 10 credits | = A10 | A10 | Full |
| Video Generator | AI video from text, 8 s clips, 120 credits | = C "AI video creator" | Not needed | Skip |
| Learn | Video courses (Growth & Strategy, Creator Inspiration, Editing, Storytelling, Short-Form) | New | Not needed | Skip |
| AI credits | Every AI action costs credits (coach 10, script 10, title 10, thumbnail 22, video 120); Free = 150/month | Pricing system | Not needed: we pay Claude per use directly | Skip |

## F. Browser extension, screen by screen (used 2026-12-07 in Chrome, Free plan)

Seen by normal use on youtube.com and studio.youtube.com. Extension: "vidIQ Vision for YouTube", Chrome Web Store ID `pachckjkecffpdphbpmfolblodfkgbhl`. Nothing was saved or changed in Studio.

| Where | What the extension adds | How we build it (our own extension + local server) | Match |
|---|---|---|---|
| YouTube top bar | Mini stats bar (3 numbers: clock, eye, eye icons = your recent views), vidIQ menu button, "Filters" button next to the search box | Our extension adds the same bar from A9 data; filter = our outlier/VPH filters on the results page | Part (A9 limits) |
| vidIQ menu | Account + credits left (136), Upgrade, Research: Competitors, Most Viewed, Channel Audit, Keyword Inspector; Create: Daily Ideas, AI Chat, Thumbnail Preview; Achievements; Extension Settings | Menu with links to our own pages | Full |
| Search results: "Search Companion" side panel | Keyword Score (overall 0-100, volume, competition); VPH over time of all videos for the term (1 month); Search Term Statistics: highest views, average views, average subscribers, average age, term in title x/18, in description x/18, uploaded last 7 days x/18, with captions x/18; top channels for the term; related keywords with scores; "Analyze Search Results" | `search.list` (100 units, cached 24 h) + `videos.list` + `channels.list` for the 18 results; captions from `contentDetails.caption`; counts are simple checks on title/description; VPH curve from our snapshots of that search | Full (volume = Part, VPH curve starts when we start saving the term) |
| Video page panel, tab "Views" | Engagement %, Outlier score (2.2x), VPH; views over time (24 h / first 7 d / first 28 d / all) vs the channel's "typical" curve; "See similar thumbnails"; "Changes" timeline (title changes with date and time, full timeline) | A2 + A8: our snapshots give views over time and title/thumbnail changes; "typical" = median curve of that channel's videos we track | Full for tracked channels (history from tracking start) |
| Video page panel, tab "Overview" | Channel card (handle, video count, age, subs, total views, growth chart); Controversial Keywords (paid); vidIQ SEO score (85.2/100); Channel Tags; Video Tags with their search rank (#1, ...) | A8 SEO score; channel tags = `brandingSettings.channel.keywords`; tag rank = `search.list` per tag | Full, except tag rank = Part (100 units per tag: top 5 tags only, cached) |
| Video page panel, tab "AI Coach" + "Ask vidIQ", "Summarize" | Chat about this video; one-click summary | A6 chat with this video's data. Summary needs the transcript: your own videos yes, others no official API | Part |
| Studio dashboard | "Channel Audit" button; vidIQ mark on Engaged views; sidebar links Daily Ideas, Thumbnail Preview, More Tools | Our extension adds links to our pages | Full |
| Studio video edit page | Live Title score (87) and Description score (67); "Suggestions" panel; "View all A/B Tests"; "Promote on Instagram Story"; "Forecast check-in" (checks the published video against its forecast); thumbnail preview; thumbnail AI tools (Quick Improve, Edit, Get suggestions, Quick Generate, New Concept, Start from Frame, 22 credits each) | Content script reads the title/description boxes and shows our scores + Claude suggestions; forecast = predicted views from channel median vs real views; thumbnail tools = A12 | Full, except thumbnail AI = Part, Instagram = Skip |
| Studio "Preferences" toggles | Recommended Tags, Videos To Gain Views From, SEO Score & Checklist, Tag Templates, Translate, Keyword Inspector, Copy Tags, Character Counters | Same switches in our extension: saved tag lists, copy-all-tags button, title/description/tag character counters, Claude translation, related-video ideas from A2 | Full |

New items found only in the extension: Search Companion statistics, tag rank, Forecast check-in, Studio helpers (tag templates, copy tags, character counters, translate), live title/description scores, video summary, Instagram Story promotion.

## Final lists (recounted 2026-12-07, one line per feature; duplicates between sections merged)

Earlier counts (35 / 14 / 10) were rough tallies that counted some features twice. This is the exact list: **29 full, 12 partial, 11 skipped = 52**.

### Full: 29 (we can do the same job)

1. Competitors: add by search/ID/bulk, compare 30 d / 60 d / 12 mo, normalize, weekly stats table, top competitor videos, keyword export (A1, E)
2. Daily Ideas: new / saved / dismissed, customized + personalized ideas (A5, E)
3. AI Coach chat with channel data, fast and deep modes, starter buttons (A6, E)
4. Channel Audit: 30-day performance, retention, traffic sources, search terms, end screens, cards, underperformers (A7)
5. Scorecard: SEO score, tags, history, 15-point checklist, controversial keywords (A8)
6. Script Writer (A10)
7. Title / description / tag generators, "more like these", style from reference channels, Generate brief (A11, E)
8. Trend Alerts (A15)
9. Optimize: title + thumbnail score per video, videos / Shorts, public / drafts (A16, E)
10. Home feed cards: subs/views, latest-video meter, trending keyword, add missing tags, suggested competitors, clipping chance, milestones (E)
11. Research "For You" page: keywords, outliers, rising keywords, your top search terms, breakout channels, saved keywords (E)
12. Create idea sources: topic of the day, from your idea, emerging trends, from your comments, reinvent viral videos, evergreen, top search terms, content gaps, videos sending you traffic (E)
13. Calendar of posted and scheduled uploads (E)
14. Scheduled AI reports: weekly pulse, breakout creators, competitor uploads, breakout videos, content gaps, hook/format trends, audience questions, YouTube change digest (E)
15. YouTube Partner Program progress bar (1,000 subs + 4,000 watch hours) (E)
16. AI write tools: title, description, script, hook, video ideas, channel description, comment, podcast name, content pack (C)
17. Research tools: tags generator, hashtag generator, tag extractor, title analyzer, any-channel audit, rank checker, trending, trends by country, SEO tool (C)
18. Money tools: money calculator, channel worth, watch time calculator, monetization checker, engagement rate (C)
19. Thumbnail utilities: preview (desktop/mobile/TV), templates, downloader, resizer (C)
20. Grow tools: channel name generator, niche finder (C)
21. Our own MCP server for Claude Code (D)
22. Extension menu: links to Competitors, Most Viewed, Channel Audit, Keyword Inspector, Daily Ideas, AI Chat, Thumbnail Preview, settings (F)
23. Extension: Search Companion statistics: highest/average views, average subs, average age, in title, in description, last 7 days, captions, top channels, related keywords, analyze results (F)
24. Extension video panel "Views": engagement, outlier score, VPH, views over time vs typical, title/thumbnail change timeline, similar thumbnails (B1, F)
25. Extension video panel "Overview": channel card, growth chart, SEO score, channel tags, video tags (B1, F)
26. Extension competitor + keyword overlays, "track this channel" (B2)
27. Studio dashboard links: Channel Audit, Daily Ideas, Thumbnail Preview (F)
28. Studio edit page: live title and description scores, suggestions panel, Forecast check-in (F)
29. Studio Preferences helpers: recommended tags, videos to gain views from, SEO checklist, tag templates, translate, keyword inspector, copy tags, character counters (F)

### Partial: 12 (most of it; what is missing in brackets)

1. Outliers (thumbnail image search comes later) (A2)
2. Most Viewed (only YouTube's popular charts + our tracked channels, not all of YouTube) (A3)
3. Keyword research + Search Companion keyword score (no real search volume; VPH curve starts when we start saving a term) (A4, F)
4. Trending keywords (needs search volume) (C)
5. Real-time stats + extension top stats bar + Studio "60 minute views" card with vidIQ's "Engaged views" toggle (15-minute steps of total views, not minute by minute; no live engaged-views split, engaged views only as a daily figure from the Analytics API, about 2 days late) (A9, B4, F)
6. Best Time to Post + subscriber heat map (YouTube's "when viewers are online" chart is not in the API) (A14, E)
7. Tag rank in search (100 quota units per tag: top 5 tags only, cached) (F)
8. Thumbnail Maker + Studio thumbnail AI tools (needs a paid image model) (A12, E, F)
9. Clipping (later phase; your own videos only) (A13, E)
10. Studio AI suggestions in the upload flow (no auto-fill; you copy the text in) (B3)
11. Video tools: transcript, summarizer, chapters, frame viewer, "Summarize" on video pages (transcripts of other people's videos have no official API) (C, F)
12. Mobile use (our page on your phone over home Wi-Fi, no app) (D)

### Skipped: 11

1. Achievements / badges (A17)
2. Instagram part of the extension (B5)
3. Instagram tools page (D)
4. "Promote on Instagram Story" in Studio (F)
5. AI video creator / Video Generator (C, E)
6. 1:1 human coaching (D)
7. Enterprise team plans (D)
8. Audience overlap: videos and channels your audience watches (no public API) (E)
9. Race to 4K contest and leaderboard (E)
10. Learn video courses (E)
11. AI credits system (E)

## Build order (replaces Phase 3 in PLAN.md)

Each step is tested by you on the page before the next one starts.

**Week 1: data core**
1. Setup + database + hourly job (PLAN.md Phase 0, 2)
2. A1 Competitors
3. A2 Outliers + A15 Trend Alerts
4. A3 Most Viewed + trends by country
5. A4 Keyword research + rank checker + tag extractor

**Week 2: your channel + AI**
6. A7 Channel Audit + A14 Best Time to Post + A9 Real-time stats + E Calendar + E YPP progress bar
7. A8 Scorecard + A16 Optimize + E Feed (home cards)
8. A6 AI Coach + A5 Daily Ideas + E Create idea sources + E Scheduled reports
9. A10/A11 + C "Write" tools (one AI write page)

**Week 3: extension + extras**
10. B1-B4 Chrome extension, using section F as the checklist (Search Companion, video panel tabs, Studio scores + Preferences helpers, Forecast check-in)
11. D our MCP server for Claude Code
12. C money + thumbnail + video tools
13. A12 Thumbnail Maker, A13 Clipping (only if you still want them)

## Costs

- YouTube APIs: free (10,000 units/day; budget in PLAN.md Phase 2).
- Claude API: paid per use (A5, A6, A10, A11, A16, write tools).
- Image model: paid per image (A12 only).
