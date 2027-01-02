# Feature checklist

What youtubeIQ has and what comes next. youtubeIQ is our own tool: YouTube's data and our own formulas, no credits, no plans, nothing read from vidIQ (DECISIONS #31). The list itself started as the features of vidIQ, read in the reports of 2026-12-14/15 (`VIDIQ_FEATURES_FULL.md`, `VIDIQ_EXTENSION_FULL.md`), so the names of the rows are still theirs. Each ticket confirms its own rows before building.

| Rating | Meaning | Web app | Extension |
|---|---|---|---|
| **Same** | Same job, same layout | 26 | 165 |
| **Own data** | Same job, with numbers or AI text from our own sources | 65 | 87 |
| **Dropped** | Only made sense at vidIQ (plans, credits, courses, coaches), or needs data nobody else has | 23 | 9 |
| **Not copied** | Nothing a user sees (trackers, inner steps), Firefox only, or no longer shown; the reason is in the row | 0 | 36 |
| **Total** | | 114 | 297 |

## What our numbers can't be

- **Search volume:** YouTube gives it to nobody; ours is demand from views (`docs/keywords-rea.md`).
- **Outlier scores:** our copy of the rule (`docs/calibration.md`, typically within a few percent).
- **Outliers and Most Viewed across all of YouTube:** we see our tracked channels, YouTube's charts and what a search returns.
- **History from before we started, and over 30 days:** not available, or against YouTube's storage rule (DECISIONS #7).
- **AI scores and texts:** our own prompts, wording and scores.
- **Looks:** layout is copied; vidIQ's name, logo, graphics and code are not (DECISIONS #13).

## Web app (114)

| Feature | Rating | Status |
|---|---|---|
| Home Feed (inbox of cards) | Own data | built (your-channel 10, `/api/feed`): the home page; cards made by the hourly and daily jobs from our own data, once per event, with dismiss and undo. No chat box on it: the coach is New Chat (ai-tools 08) |
| Channel stats header with milestone progress | Same | built on Milestones (your-channel 09, `/api/milestones`): count and a bar from the last milestone to the next; also on top of the Feed (your-channel 10) |
| Milestones / achievements cards | Same | built (your-channel 09): subscribers, views, uploads, likes, hours watched and comments, each with its day when it is known; cards on the Feed (your-channel 10) |
| Latest Video (launch window) card | Same | built (your-channel 10): against the usual views of my earlier videos at the same age, from 24 hours on and with 5 or more to compare with |
| Suggested Competitors card | Own data | built in the channel picker on Competitors (your-channel 11, `/api/channels/suggested`): channels seen at least twice in my searches of the last 30 days, with the reason, Track and dismiss; card on the Feed (your-channel 10) |
| Trending Keyword card | Own data | data: keyword-extras 03 (`/api/keywords/trending`): the followed keyword whose views per hour grew most in 7 days, with score, growth and line; card on the Feed (your-channel 10) |
| Other feed card types | Own data | built (your-channel 10): competitor breakout, missing tags or short description, top search terms, views from related videos, weekly recap, unanswered comments (ai-tools 12) |
| Race to 4K | Own data (progress bar yes; the contest is theirs) | built as page Milestones (your-channel 09): both steps of YouTube's Partner Program with YouTube's own limits, those from 1 February 2027 too, and a date at the pace of the last 28 days; no contest, leaderboard or prizes |
| 2026 Wrapped | Own data (from your own Analytics) | built as page Year in Review (your-channel 12, `/api/year`): slides for views, watch time, subscribers, best video, best month and uploads, each to save as a picture; no share page and no "made with vidIQ" slides |
| YouTube Journey | Same | built (your-channel 12) on Year in Review: first video, first 100, 1,000 and 10,000 views, best days; vidIQ itself has only the address, no page |
| Daily Video Ideas | Own data | built (ai-tools 06): up to 10 ideas a night with why, sources and our own view prediction; New today, Saved, Dismissed, More like this; to the Title Generator or Script Writer with one click. Nothing hidden or locked |
| Scheduled | Own data | built (ai-tools 11): 8 templates and my own, every few hours to monthly, end date, Telegram or only here, run now, pause, edit, delete, results of 30 days |
| Content Calendar | Same | built (your-channel 05): month, week, day and board (Idea, Draft, Scheduled, Published), status filter, Today, month picker; drag to plan, a scheduled video moves on YouTube after a confirm; a list per day on a phone. No posting goals or AI hook |
| My Assets | Same | thumbnails-video 03 |
| Research hub: routes, tabs and redirects | Same | built |
| For You dashboard | Own data | keywords, outliers and top search terms built (ticket 12); Breakout channels row built (keyword-extras 04); Rising card (data from ticket 14) left |
| Keywords tab: For you list, topics, Gems, filters | Own data | built (ticket 12, own-data 01); topics are the ones picked with Manage, or found once a week by Claude on the laptop (own-data 04; Groq when the laptop is off and a key is set) |
| Top Search Terms (my channel) | Own data | own-data 01: YouTube Analytics, 7, 28 or 90 days; needs the channel connected to Google |
| Rising keywords (volume and VPH) | Own data | built (ticket 14, own-data 01): keywords from trending-chart tags (All) or the ones we follow (Niche); growth in real percent from daily view counts, not search volume; Monthly can't be picked (30-day rule) |
| Saved keywords | Own data | built; our own scores; ones stored from vidIQ are not shown (own-data 01) |
| Keyword search overview | Own data | own-data 01: our own score, competition and "Views per month" (views of the top 10 results, not search volume); 1 search, kept 24 hours; views per hour over time built (keyword-extras 03): from the daily counts of the top 10, up to 30 days, no search |
| Related keywords, Matching terms, Questions | Own data | own-data 01 (`/api/keywords/list`): YouTube's autocomplete for the phrase, the phrase with a-z after it, and question words before it; free. An idea shows a score only once searched. keyword-extras 01: Related score (our own), filters, Gems, bookmark, Copy and Export on each list |
| Bulk keyword search | Own data | built (keyword-extras 02): up to 10 keywords as chips, the cost in searches before the click, results, Compare side by side, Copy and Export |
| Outlier videos (Videos tab) | Own data | own-data 01: 1 YouTube search per phrase, scored with our copy of the outlier rule; without a phrase, the tracked channels. Filters: views, outlier, views per hour, subscribers, published, length, exact match. No Gems, AI label or Country filter (no data for them) |
| Outlier Shorts (Shorts tab) | Own data | own-data 01: as the Videos tab |
| Thumbnail search and similar thumbnails | Own data | own-data 01: "Similar" searches the video's title words and tags (1 search, kept 24 hours); it compares words, not pictures. No picture upload |
| Breakout channels (Channels tab) | Own data | own-data 01: YouTube channel search by name or topic, the owner's topics without a phrase; subscribers, views, average views; growth only for channels we count daily. keyword-extras 04: Breakout (under 100,000 subscribers with a video at 5x or more in the outlier searches of the last 24 hours; free) and filters for subscribers, views, average views, country and channel age. No faceless, type, language or growth filter |
| Trending outlier mode (hidden) | Own data | own-data 01: no button on Outliers; it is Most Viewed > Trending |
| Competitors page | Own data | own-data 01: our own daily counts, 7 or 30 days (30-day storage rule); growth against the previous period only for 7 days. No "video idea" button on the cards yet (ai-tools 08) |
| Add competitor deep link | Same | built (your-channel 11): `#/competitors?add=<channel>` shows the channel and tracks it only after a click |
| Setup keywords / setup competitors | Same | built (your-channel 11) as "First steps" on the Feed: topics and competitors, can be skipped (vidIQ's own addresses only lead to its Feed) |
| Subscribers page | Dropped | own-data 02: page removed. No public source says who else your viewers watch |
| Compare views | Same | built (your-channel 11) as "You against one competitor" on Competitors: growth in percent from the same day, and the numbers side by side (vidIQ's own address only leads to its Feed) |
| Optimize video list | Own data | built (your-channel 02): every video straight from YouTube, Videos / Shorts, All / Public / Not public, sort, search, title score with its points; private, unlisted and scheduled ones once the owner allows it at Google (your-channel 01); no CTR on the cards; thumbnail score: thumbnails-video 01 |
| Unlock video (credits) | Dropped | no credits (DECISIONS #31) |
| Video detail drawer | Same | built (your-channel 03): Title, Thumbnail, Description, Tags, Chapters, History, Overview, Undo, Reset, Publish changes with old and new side by side; Review (ai-tools 13), Preview: thumbnails-video 02, A/B test: extension-studio 06; Overview links to the video's comments (your-channel 13); no Redo |
| Title score and title suggestions | Own data | data: own-data 05: score from fixed rules at once, the AI's reasons after it (`/api/ai/title-score`); 5 to 10 ideas with scores from my best titles and the topic's outliers, 1 search (`/api/ai/titles`); page built (ai-tools 02): in the video's drawer, with strengths and improvements, a search phrase, "More like this" and "Avoid"; a click fills the draft; the captions are used when they can be read |
| Thumbnail score, feedback and AI thumbnails | Own data | score and feedback: own-data 05 (`/api/ai/thumbnail-score`): Claude sees the picture and rates five things; YouTube's own pictures only; page: thumbnails-video 01. No AI-made pictures (DECISIONS #31) |
| Description, tags, chapters, ad-risk note (SEO) | Own data | built (ai-tools 03) in the video's drawer: a description in my format with 3 hashtags, tags with those of a known keyword score first, chapters from my captions to edit and save, and words that can limit ads from our own list |
| AI Video Review | Own data | built (ai-tools 13, `/api/ai/video-review`): tab Review in the drawer of a video or draft: points for hook, pacing, editing, value and retention, and findings with a time and a fix on a timeline |
| Drafts and upload | Same | built (your-channel 04): drafts with thumbnail and planned time, upload straight from the browser to YouTube, private or scheduled, can be continued; YouTube only (no TikTok, Threads, Facebook, LinkedIn or Pinterest); up to 256 GB instead of 2 GB |
| Video audit | Own data | checks on each video built (your-channel 06): title, description, tags, chapters, retention; the suggested new title: "Title ideas" in the video's drawer (ai-tools 02) |
| Reviews | Same | built (ai-tools 14): notes and drawings at a time, done, versions side by side, a link to watch and comment without an account that is off by default and can end. The video plays from YouTube (unlisted before it is out) instead of a stored file; visitors write, they don't draw |
| Thumbnails page | Own data | page: thumbnails-video 03; no free source of AI-made pictures (DECISIONS #31) |
| YT preview | Same | thumbnails-video 02 |
| Channel settings (connect the channel once) | Own data | built (own-data 02): the channel and its one Google connection: connect, re-authenticate, remove; also a card in Account Settings. Each signed-in account has its own channel, the one picked at Google (your-channel 15, DECISIONS #48), so no Add Channel. your-channel 01: what the connection may do, when it runs out, and the permission for private videos, captions and publishing |
| Shared sidebar (every page in this section) | Own data | built; since own-data 02 without Upgrade, Learn and Subscribers, and the foot shows who is signed in |
| AI Coach chat | Own data | built (ai-tools 08, `/api/ai/chats`): New Chat. Claude on the laptop names lookups, our server makes them (2 or 4 rounds), and our code checks every number. Honest progress instead of streaming. No like and dislike, no sharing; projects, files, voice and search are ai-tools 09 |
| AI Coach modes (Regular, Deep thinking, MAX) | Own data | built (ai-tools 08): Regular is the small model with 2 rounds of lookups, Deep thinking the large one with 4. No MAX: it was a paid step |
| AI Coach starter prompts and tool chips | Same | built (ai-tools 08): Get more views, Channel audit, New title |
| AI Coach skills toggles and agent tools | Own data | built (ai-tools 08): 14 lookups, always on; the two that cost a search ask first. Changes to videos and the calendar are proposals I accept (ai-tools 10), own skills are built (ai-tools 09). No voice, music, stock or generated video |
| Conversations, folders (Projects), search, share | Same | built (ai-tools 09, `/api/ai/chat-projects`): projects, search in names, questions and answers, rename, delete, and a public link that shows one chat as it was, with a yes for private answers |
| Attachments and image edits | Own data | built (ai-tools 09, `/api/ai/chat-files`): text, PDF, Word, Excel and pictures up to 20 MB, read in the browser, kept 30 days. No picture edits: no free source |
| Custom skills | Same | built (ai-tools 09, `/api/ai/chat-skills`): up to 5 on at once, with previous versions |
| Proactive / scheduled jobs | Own data | built (ai-tools 11): 20 reports, at most one an hour each, Regular or Deep thinking. No "Max", no Instagram, Telegram in place of email |
| Connectors | Own data | not built (ai-tools 09): off at vidIQ too, and each needs an account key and a consent of the owner |
| Proposals, coach handoff, script document | Own data | built (ai-tools 10): titles, descriptions, tags, calendar entries and channels to track, accepted one by one or together after a list with old and new; a script opens in the Script Writer |
| IQ assistant thread (updates, tasks, deliverables) | Own data | built (ai-tools 10): proposals and scripts stand in the chat with their state. Regular updates are the Scheduled Reports (ai-tools 11) |
| Floating tool panels | Same | thumbnails-video 03 |
| Generate canvas | Own data | built (ai-tools 07): the blueprint page of More tools > Create: titles, hook, outline, description, tags and thumbnail idea on one page, editable, with Send to a draft, Write a script and Get more titles; no pictures or sound |
| Create (daily idea hub) | Own data | built (ai-tools 07): More tools > Create: my own idea, Surprise me, and 8 sections of topics that each name their source and are hidden without one |
| Blueprints | Own data | built (ai-tools 07): a plan of the whole video on a click, kept for good, edited, saved and deleted on Create |
| AI Title Generator | Own data | built (ai-tools 04): More tools > Title Generator: an idea, a script or a video to remix, Long-form or Shorts, up to 5 followed channels for style, 10 titles a run with our score, favourites that steer the next run, copy, send to a draft, and a history of every run |
| Script Writer | Own data | built (ai-tools 05): More tools > Script Writer: idea, my notes, Long-form or Shorts, length, tone, style, reference video; an editor where a selected part gets shorter, a stronger hook, another tone or a keyword; every change a version to compare and put back; saved styles; claims to check; a voice version with ElevenLabs break tags and the seconds they add |
| Clips | Own data | thumbnails-video 06 |
| Custom captions | Same | thumbnails-video 07 |
| Clips editor | Own data | thumbnails-video 08 |
| AI video generator | Own data | thumbnails-video 09 |
| Voiceover, voice clone, music, compose video, B-roll | Own data | thumbnails-video 09 |
| Credit meter (shared by all tools) | Dropped | no credits. Instead: "N searches left today" in the top bar, and Daily limits in Account Settings (own-data 02) |
| Credits system (global balance, meter, costs) | Dropped | no credits (DECISIONS #31) |
| AI apps (MCP) usage summary | Dropped | own-data 02: page removed. Our own MCP server: ai-tools 15 |
| Plans page | Dropped | own-data 02: page removed |
| Credit top-ups | Dropped | no credits |
| Checkout and subscription management | Dropped | own-data 02: nothing to pay for |
| Auto upsells and upgrade routing | Dropped | no plans, no locked rows |
| My Account | Own data | built (own-data 02): Account Settings, one page: who is signed in, the team (owner only), YouTube channel, topics, daily limits. No phone, devices or password change |
| Apps & Extras | Dropped | own-data 02: tab removed. Our extension: extension-youtube 01 |
| Email Preferences | Dropped | own-data 02: tab removed. Alerts go to Telegram |
| MCP settings | Own data | built (ai-tools 15): page Claude & ChatGPT with steps for Claude, Claude Code, ChatGPT, Codex and Gemini CLI, and the connected apps with Remove. No API keys (the sign-in does it), no usage table (no credits) |
| Slack integration | Own data | built (Telegram); Slack itself is not built (ai-tools 15) |
| Team settings and Teams setup | Own data | built (owner + members); the owner sees the list in Account Settings (own-data 02). Everybody manages their own channel (your-channel 15) |
| Admin settings and MCN dashboard | Dropped | own-data 02: old links open Account Settings |
| Coaching plans and checkout | Dropped | own-data 02: page removed |
| 1-on-1 human coaching | Dropped | own-data 02: page removed |
| Coach matching quiz and directory | Dropped | own-data 02: page removed |
| Affiliate program | Dropped | own-data 02: page removed |
| Refer a friend | Dropped | own-data 02: old links open Research > For you |
| Learn (Masterclasses) | Dropped | own-data 02: page removed |
| MCP welcome / Claude or ChatGPT sign-in | Own data | built (ai-tools 15): an app signs in through youtubeIQ, and the account allows it on our own page |
| Sign-in page: Google, email + password, forgot password, Claude | Same | built; in our own colours and fonts since own-data 02 (DECISIONS #13) |
| Boost page | Dropped | own-data 02: old links open Research > For you |
| Dashboard (legacy) | Dropped | own-data 02: old links open Research > For you |
| Onboarding flow (legacy) | Dropped | own-data 02: old links open Research > For you; our own first run: ai-tools 16 |
| Onboarding v2 AI channel analysis | Own data | ai-tools 16 (done 2026-12-28): **Channel Analysis** under More tools, from my 50 newest videos and YouTube Analytics; every line says what it rests on and can be changed. The welcome question at `/survey` is left out (DECISIONS #63) |
| Instagram onboarding and insights | Dropped | own-data 02: no Instagram connection |
| Instagram Daily Reels (AI Coach) | Own data | other-sites 04, waits for the owner |
| Idea validation | Own data | built (ai-tools 06): up to 6 directions for an idea or niche I type, on Daily Ideas |
| AI comment replies (comment responder) | Own data | built (ai-tools 12, `/api/ai/comment-replies`): 3 drafts in the way I write in the reply box on Comments, 5 tones, other drafts on a click; never posted by itself |
| Shorts pre-publish forecast | Own data | check before publishing built (ai-tools 13): hook, sound, title and look, title and look next to similar outliers; no forecast of views, because it was no better than my usual views (`docs/calibration.md`, DECISIONS #60) |
| Video packages (title + thumbnail sets) | Own data | thumbnails-video 05 |
| Channel insights via the extension (YouTube Studio data) | Own data | extension-studio 05 |
| Transcript pipeline for chapters | Own data | own captions as timed lines once the owner allows it at Google: your-channel 01 (`/api/videos/:id/transcript`); chapters from them or from a pasted transcript with times: `/api/ai/chapters` (own-data 05); page built (ai-tools 03): edit, copy, save as text, put in the description |
| Likeness photo, subject images, face enhancer | Own data | thumbnails-video 04 |
| Background AI audit trigger | Dropped | a review starts only on a click (DECISIONS #49 and #60) |
| Video metadata snapshots | Same | built (your-channel 03): History in the video drawer, with Put back |
| Video file analysis helper (frames + Groq transcription) | Own data | built (ai-tools 13): 36 frames, picture changes and loudness, read in the browser; the text is pasted, from a subtitle file, or from my own captions; no transcription |
| Feed auto-thumbnails setting and telemetry | Dropped | our cards have no AI-made pictures, so the switch would do nothing (DECISIONS #44) |
| Audience activity histogram (best time to post) | Own data | own-data 03 (`/api/my-channel/audience`): our own estimate of the best hour of the day from hourly view gains (checked every hour since own-data 06); says when there is too little data; built (your-channel 08): page Best Time to Post with a map of day and hour, a score for a time and views by day of the week (`/api/best-time`) |
| YouTube Data API proxy and trending videos per keyword | Same | built (quota-counted YouTube client, ticket 01) |
| Video type reclassification and direct thumbnail upload | Own data | reclassification built (your-channel 02, "Move to Shorts"), thumbnail upload built (your-channel 03) |
| Daily ideas language and custom ideas config | Own data | built (ai-tools 06): my own niche is typed on Daily Ideas; no language setting, ideas come in the language of my titles or of what I type |
| Remix quota modal | Same | extension-youtube 12 (not shown to this account; 2026-12-14 report only) |
| Plumbing | Same | sign-in, password reset: built; two-step codes, team invites and the support chat are not copied |

## Browser extension (297)

Our extension is not started. Each row names the ticket that builds it (`tickets/<feature>/issues/<number>`).

| Feature | Rating | Status |
|---|---|---|
| PO-01 Toolbar popup shell | Same | built (extension-youtube 01) |
| PO-02 Popup plan badge (upsell click) | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| PO-03 Popup language switcher | Same | extension-youtube 16; live 2026-12-20 (26 languages) |
| PO-04 Auto-switched language coachmark | Same | extension-youtube 16 (not shown to this account; 2026-12-14 report only) |
| PO-05 Translation feedback dialog (popup + options) | Same | extension-youtube 16 (not shown to this account; 2026-12-14 report only) |
| PO-06 Popup toast notifications | Same | built (extension-youtube 01): words in place, no floating message |
| PO-07 Popup YouTube Shortcuts group | Same | built (extension-youtube 01) |
| PO-08 Popup vidIQ Shortcuts + channel selector | Same | built (extension-youtube 01): our pages; one account has one channel, so no selector |
| PO-09 Popup link click behaviour + tracking | Same | built (extension-youtube 01): opens a new tab, no tracking |
| PO-10 Popup login / sign up (logged out) | Same | extension-youtube 17 (needs a signed-out browser) |
| PO-11 Popup user block + Log Out | Same | built (extension-youtube 01): Disconnect |
| PO-12 Popup footer links | Same | built (extension-youtube 01): Settings, Help and the two terms YouTube asks for |
| PO-38 In-extension billing checkout popup (billing-popup.html) | Not copied | an invisible helper page for vidIQ's checkout; paying happens on vidIQ's site |
| PO-39 Upsell routing (billing modal vs /plans tab) | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| PO-13 Options page: legacy vs redesign | Same | built (extension-youtube 01): one long page |
| PO-14 Settings storage model (vidiq_options) | Same | built (extension-youtube 01): each switch is its own item in Chrome's synced storage |
| PO-15 Options redesign: category sidebar | Same | built (extension-youtube 01): groups on one page, as seen live |
| PO-16 Options redesign: settings search | Same | built (extension-youtube 01) |
| PO-17 Options header language picker + 'Personalize your experience' intro | Same | extension-youtube 16; live 2026-12-20 |
| PO-18 Options language toast | Same | extension-youtube 16 |
| PO-19 Options: Toolbar group (Toolbar Stats Dropdown, Filters Button) | Same | built (extension-youtube 06 and 08): filters, live numbers and our menu have a switch each |
| PO-20 Options: Inline Filters per page | Same | built (extension-youtube 06): one switch for all, and one each for home, search, subscriptions, channels and playlists |
| PO-21 Options: Video Settings (Thumbnail Collections, Subscriber Count, Channel Info on Hover, VPH, Outlier score, Remix Button, Shorts Creation Date) | Same | built (extension-youtube 02): badges, views per hour, outlier score, subscribers, date on Shorts; the other switches come with extension-youtube 07, 10 and 12 |
| PO-22 Options: Watch Page Settings (Remix Button, Video Actions) | Same | its switches come with extension-youtube 09 and 12 |
| PO-23 Options: Channel Page Settings (Quick channel stats, Header buttons, Analyze button) | Same | its switches come with extension-youtube 07 |
| PO-24 Options: Studio Video Upload & Edit (affiliate section, title/thumbnail health, Shorts/Video pre-publish forecast) | Same | extension-studio 01 |
| PO-25 Options: Studio AI button hidden - 'Show again' | Same | extension-studio 07 |
| PO-26 Options: Engaged Views settings | Same | extension-youtube 15 |
| PO-27 Options: Comment Tools (Comment Actions, Reply Actions) | Same | its switches come with extension-youtube 11 |
| PO-28 Options: Comment Insights (video / community) | Same | its switches come with extension-youtube 11 |
| PO-29 Options: Sidebar shortcuts (YouTube home + Studio) | Same | YouTube: built (extension-youtube 08), a switch for each link; Studio: with extension-studio |
| PO-30 Options: Instagram settings (Speed, Outlier/VPH badges, Download) | Same | other-sites 02 |
| PO-31 Options: AI toolkits (Claude / ChatGPT toolkit toggles) | Same | other-sites 05 |
| PO-32 Options: toolkit snooze reset ('Hidden for one week?' - Show again) | Same | other-sites 05 |
| PO-33 Options: Privacy (Firefox) data-collection toggles | Not copied | Firefox only; youtubeIQ's extension is for Chrome |
| PO-34 Firefox consent page | Not copied | Firefox only; youtubeIQ's extension is for Chrome |
| PO-35 Hidden settings with no options UI | Not copied | no setting is shown anywhere |
| PO-36 Settings change tracking + live sync | Not copied | tracking part: reports to vidIQ, nothing a user sees; live settings: built (extension-youtube 01) |
| PO-37 Options-redesign bundle (styling only) | Not copied | a style file, not a feature |
| YT-01 Toolbar real-time channel stats bar | Own data | built in the app (your-channel 07): views 60 min, 48 h, 7 days, watch time, subscribers, from our checks every 15 minutes; on YouTube's own page: built (extension-youtube 08) |
| YT-02 Toolbar stats settings modal | Same | built in the app (your-channel 07): which numbers show (at least 3), exact or rounded; no choice of refresh times |
| YT-03 Monetization progress card | Own data | built in the app (your-channel 09, `/api/milestones`); not on YouTube's own page, a click on the menu's Feed leads there |
| YT-04 vidIQ toolbar menu (logo button) | Same | built (extension-youtube 08): Feed, Competitors, Most Viewed, Channel Audit, Keywords, Daily Ideas, AI Coach, Settings |
| YT-05 Credits balance in toolbar menu | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| YT-06 UI language switcher + translation issue report (YouTube menu) | Same | extension-youtube 16 |
| YT-07 Channel switcher / connect-channel gate | Same | extension-youtube 17 |
| YT-08 Notifications feed (Your feed / For You) | Own data | data built (your-channel 10, `/api/feed`); in the extension: how many cards are new, and the Feed in a window (extension-youtube 08) |
| YT-09 Google Search profile promo card (YouTube feed) | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only; Google's program for larger channels) |
| YT-10 Connect-channel prompt (YouTube) | Same | extension-youtube 17 (not shown to this account; 2026-12-14 report only) |
| YT-11 Achievements | Same | milestones with their days and a picture to download built in the app (your-channel 09); nothing is posted; no "top N% of creators": YouTube gives no such number; top months and videos: your-channel 12 |
| YT-12 Tools modal (full-screen vidIQ tools) | Same | built (extension-youtube 08): our pages in a window of Chrome over YouTube |
| YT-13 Keyword Inspector | Own data | page and its Related, Matching terms and Questions lists built (keyword-extras 01); Compare built (keyword-extras 02); views per hour over time built (keyword-extras 03) |
| YT-14 Competitors tool | Same | on our Competitors page: suggested competitors and indexed growth built (your-channel 11) |
| YT-15 Most Viewed (trending videos) tool | Own data | own-data 01: YouTube's US charts; Trending videos and Trending Shorts score the 60 fastest with our outlier rule |
| YT-16 Channel Audit | Own data | built (your-channel 06): score with five categories and their rules, quick wins, videos to improve, 28 days against the 28 before; any public channel. Google gives no end screen clicks, so views from end screens. No playlists, high-res thumbnail check, sharing or image |
| YT-17 AI Coach chat panel | Own data | the chat itself is built on our site (ai-tools 08); the panel on YouTube comes with the extension |
| YT-18 AI Coach limit / upgrade / connect-channel banners | Same | extension-youtube 17 (not shown to this account; 2026-12-14 report only) |
| YT-19 AI Coach agent actions and artifacts (thumbnail, clip, script, composed video) | Own data | built (ai-tools 08, 10): it reads, proposes changes I accept, and writes scripts. No free source for clips and composed videos |
| YT-20 AI Chat widget settings and hotkey | Same | comes with the panel of the extension |
| YT-21 AI Chat voice input | Same | built on our site (ai-tools 09): the browser's own speech recognition; the panel on YouTube comes with the extension |
| YT-22 AI Chat file attachments | Own data | built on our site (ai-tools 09): no PowerPoint and no video; the panel on YouTube comes with the extension |
| YT-23 Thumbnail Preview tool | Same | extension-youtube 10 |
| YT-24 Thumbnail Collections | Same | extension-youtube 10 |
| YT-27 Thumbnail Builder / AI thumbnail remix | Own data | thumbnails-video 03 |
| YT-29 In-page Hide badges (turns off VPH + Outlier) | Same | built (extension-youtube 02): in the small window of each badge; hides all badges, says where to turn them on, with "Show them again" |
| YT-38 Video filters button + modal | Same | built (extension-youtube 06): **Filters** in our bar above the videos, not at the top of YouTube: title, type, views, subscribers, views per hour, outlier score, length, date, sorting, loading more and CSV; no presets of my own and no compact view |
| YT-39 AI content filter (Show / Blur / Hide Made with AI) | Own data | built (extension-youtube 06): for videos I opened in this browser, because YouTube shows the label only on a video's own page |
| YT-42 Channel hover card | Same | built (extension-youtube 07): numbers, country, growth of tracked channels and a button for the window; next to a video, in search and in lists |
| YT-51 Account switcher badge | Same | extension-youtube 17 (not seen) |
| YT-52 vidIQ items in YouTube Create menu | Same | built (extension-youtube 08) |
| YT-53 'Generate video' in YouTube Create menu | Own data | thumbnails-video 06 |
| YT-55 Daily Ideas | Own data | built in the app (ai-tools 06), `#/ideas`; the shortcut on youtube.com comes with the extension |
| YT-65 Remix Video modal (title ideas) + card Remix button | Own data | built in the app (ai-tools 04): "Remix title" on Research's video cards and in Video Details opens the Title Generator with that video; the button on youtube.com itself: extension-youtube 12 |
| YT-80 Onboarding tour / checklist (YouTube) | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-81 Logged-out teasers | Same | extension-youtube 18 (needs a signed-out browser) |
| YT-82 Experience feedback / store rating prompt | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-83 Sale promo popup (YouTube + Studio) | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-84 In-page Boost checkout iframe (YouTube) | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| YT-85 Upgrade / Max upsell modal | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| YT-86 Pin-extension popup | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-87 Firefox storage-blocked notice | Not copied | Firefox only; youtubeIQ's extension is for Chrome |
| YT-26 Thumbnail Gallery (thumbnail history) | Own data | data: own-data 03 (`/api/videos/:id/changes`): the small pictures our view checks found on a followed video, 30 days; no A/B tests (YouTube doesn't show them); built (extension-youtube 04): gallery with arrows and Download in the panel and in our video window |
| YT-48 Title & thumbnail change history | Own data | data: own-data 03 (`/api/videos/:id/changes`): changes our view checks found on a followed video, 30 days, with the change in views per hour; built (extension-youtube 04): list in the panel and in our video window |
| YT-57 Video insights panel (new watch-page scorecard) | Own data | built (extension-youtube 03): Performance and Overview next to a video; the change history too (extension-youtube 04), questions come with 12; no Reddit numbers |
| YT-58 Legacy watch-page scorecard (Views / Overview / AI Coach) with SEO checklist | Own data | built (extension-youtube 03) as one panel with YT-57: our own SEO score with 7 checks (DECISIONS #66); no dislikes or numbers of other websites |
| YT-59 Video tags viewer + copy/export | Same | built: page (ticket 09), and in the panel next to a video with Copy and CSV (extension-youtube 03); a score only where we have one |
| YT-60 Controversial / demonetization keywords (watch) | Own data | built (extension-youtube 03): our own list of ai-tools 03, in six groups with the reason |
| YT-61 Ask vidIQ quick box + open in ChatGPT/Claude (watch page) | Same | extension-youtube 12 |
| YT-62 Transcript panel: Copy Transcript + Ask AI menu | Same | extension-youtube 09 |
| YT-63 Video Actions button in player (Gallery, Screenshot, Transcript, Summarize, Download thumbnail) | Same | extension-youtube 09 |
| YT-64 Remix button + watch dropdown | Own data | extension-youtube 12 |
| YT-66 Advanced Embed generator | Same | extension-youtube 09 |
| YT-67 Analyze dropdown (watch owner row) | Same | extension-youtube 12 |
| YT-68 Comment insights (watch page) | Own data | built (ai-tools 12, `/api/ai/comment-scans`): one of my videos', on our own page; not other people's videos, no niche-wide insights |
| YT-69 Comments filter tool (watch page) | Own data | built on the Comments page (your-channel 13): unanswered, questions, replies, words, left-out words, author, least subscribers, all together; no profanity filter; on YouTube's own page: extension-youtube 11 |
| YT-70 Commenter subscriber count badge (watch) | Same | built on the Comments page (your-channel 13), with "hidden" when YouTube hides it; on YouTube's own page: extension-youtube 11 |
| YT-71 Comment reply tools (templates + AI Generate Reply) | Own data | built on the Comments page (templates: your-channel 13, drafts: ai-tools 12); on YouTube's own page: extension-youtube 11 |
| YT-72 Comment action toolbar (save comment) | Same | extension-youtube 11 |
| YT-73 Saved comments & templates panel (watch) | Same | built on the Comments page (your-channel 13), with replying to one or several; on YouTube's own page: extension-youtube 11 |
| YT-74 GIF comments (Tenor) | Same | extension-youtube 11 |
| YT-76 Watch-page connect-channel banner (after web login) | Same | extension-youtube 17 (not shown to this account; 2026-12-14 report only) |
| YT-25 Thumbnail hover More Tools menu | Same | extension-youtube 09 |
| YT-28 Inline video badges (VPH, outlier score, subscriber count) | Own data | built (extension-youtube 02): home, search, subscriptions and next to a video, Shorts included; scores by themselves for channels we follow, on a click for others, from 2x to ">100x"; "Small channel" under 10,000 subscribers; not on Trending and playlists |
| YT-30 Outlier score onboarding tooltip | Same | extension-youtube 18 |
| YT-32 Shorts creation date chip | Same | built (extension-youtube 02): the day ("Dec 5"), on Shorts in search, home, subscriptions and next to a video |
| YT-33 Per-result 'Keywords' chip on search results | Own data | built (extension-youtube 05): the video's tags under each result, each a link to its search, with Copy all |
| YT-34 Search Companion sidebar | Own data | built (extension-youtube 05): keyword score on a click, statistics and top channels of the results on the page, related keywords; no views per hour over time and no trending videos |
| YT-35 Search page settings (gear) + inline keywords | Same | built (extension-youtube 05): a switch for each section and for the Keywords chips, in the extension's settings |
| YT-36 Ask YouTube integration (button, placeholder, chip, Ask Companion) | Own data | extension-youtube 14 |
| YT-37 Ask YouTube citation analysis | Own data | extension-youtube 14 |
| YT-40 Feed inline filters (incl. Hide Shorts) | Same | built (extension-youtube 06): on home, search, subscriptions and playlists, with four presets; not on the history, trending or next to a video |
| YT-54 Left guide (sidebar) shortcuts | Same | built (extension-youtube 08) |
| YT-56 vidIQ section in YouTube three-dot menu | Same | extension-youtube 09 |
| YT-79 Hover-preview player tools | Same | extension-youtube 09 |
| YT-31 Engaged views badges on channel pages | Own data | extension-youtube 15 |
| YT-41 Channel inline filters + outlier sort | Same | built (extension-youtube 06): six presets on a channel's videos, Shorts and live streams, scored by the videos on the page |
| YT-43 Channel stats modal | Own data | built (extension-youtube 07): window with charts of our daily counts for tracked channels, a guess of the earnings, tags; no ranks, 30 days at most |
| YT-44 Channel header buttons (View channel stats, Analyze, trending, CSV) | Same | built (extension-youtube 07): in our own line under the channel's tabs: Channel stats, Track; the rest is in the window |
| YT-45 Channel trending / popular videos | Own data | built (extension-youtube 07): trending by VPH, most viewed, strongest outliers, of the newest 50 videos or all we count |
| YT-46 Quick channel stats strip | Own data | built (extension-youtube 07): each number has a switch in the settings |
| YT-47 Channel workspace ('vidIQ channel tools') | Own data | built (extension-youtube 07): tabs Stats, Best videos, Keywords, Similar, Export; comparing opens our site |
| YT-49 Top Keywords button (channel & playlist) | Own data | built for channels (extension-youtube 07): tags with counts, Copy and CSV; not for playlists |
| YT-50 Channel video CSV export | Same | built (extension-youtube 07): all public videos, the cost shown first |
| YT-75 Community tab comment templates | Same | extension-youtube 11 |
| YT-77 Shorts scorecard overlay | Own data | extension-youtube 13 |
| YT-78 Shorts playback speed button | Same | extension-youtube 09 |
| ST-01 vidIQ control bar (floating score pill) | Own data | extension-studio 01 |
| ST-02 Optimize Score modal (checklist) | Own data | extension-studio 01 |
| ST-03 Magic Fill (one-click A/B variants) + video package generator | Own data | extension-studio 06 |
| ST-04 A/B variants button + 'A/B testing isn't enabled' modal | Same | extension-studio 06 |
| ST-05 'Your A/B Testing variants are ready!' prompt | Same | extension-studio 06 |
| ST-06 A/B dialog: variant count + generate selector | Same | extension-studio 06 |
| ST-07 A/B dialog: title suggestions list | Own data | extension-studio 06 |
| ST-08 A/B dialog: per-slot Regenerate Title / Generate new thumbnail | Own data | extension-studio 06 |
| ST-09 A/B dialog: title score badges | Own data | extension-studio 06 |
| ST-10 'View all A/B Tests' button in experiment dialog | Same | extension-studio 06 |
| ST-11 A/B test views-during-test badge | Own data | extension-studio 06 |
| ST-15 Title suggestions (Title ideas / Title Generator) | Own data | extension-studio 03 |
| ST-16 Description suggestions + preferences | Own data | extension-studio 03 |
| ST-17 Chapter Generator | Own data | extension-studio 03 |
| ST-18 Affiliate link section in description + affiliate program | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| ST-19 Keyword highlighter + controversial words (title/description) | Own data | extension-studio 03 |
| ST-20 Target keywords / recommended keywords | Own data | extension-studio 03 |
| ST-21 Metadata version history (restore) | Same | extension-studio 04 |
| ST-22 Recommended tags panel + tag toolbar | Own data | extension-studio 02 |
| ST-23 Tag templates | Same | extension-studio 02 |
| ST-24 Tag autocomplete with scores | Own data | extension-studio 02 |
| ST-25 Inline tag score on each tag chip | Own data | extension-studio 02 |
| ST-26 Copy tags / tag CSV export (Studio) | Same | extension-studio 02 |
| ST-28 Studio preferences menu (left nav) | Same | extension-studio 01 |
| ST-29 Auto-expand 'Show more' on edit page | Same | extension-studio 01 |
| ST-30 Best time to post heatmap | Own data | map, peaks and score built on our page (your-channel 08, `/api/best-time`); beside Studio's schedule field: extension-studio 05 |
| ST-35 Forecast check-in (published video) | Own data | extension-studio 09 |
| ST-37 Logged-out suggestion teasers (title/description) | Same | extension-studio 10 (needs a signed-out browser) |
| ST-38 Thumbnail studio (AI thumbnail generator) | Own data | thumbnails-video 03 |
| ST-39 Quick Improve / Edit on current thumbnail | Own data | thumbnails-video 03 |
| ST-40 Legacy thumbnail builder (control) | Not copied | an older version no account sees any more |
| ST-42 Logged-out thumbnail studio teaser | Same | extension-studio 10 (needs a signed-out browser) |
| ST-43 Live feed preview (Preview button) | Same | thumbnails-video 02 |
| ST-44 Videos To Gain Views From | Own data | extension-studio 09 |
| ST-45 Card Generator (card suggestions) | Own data | extension-studio 09 |
| ST-46 Promote on Instagram Story / X | Own data | other-sites 03 |
| ST-47 Connect channel prompt under title (Studio) | Same | extension-studio 10 (not shown to this account; 2026-12-14 report only) |
| ST-48 Studio onboarding tour | Same | extension-studio 10 |
| ST-49 Credits exhausted / upsell modal (Studio) | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| ST-14 'Applying variants to your A/B test' header progress | Same | extension-studio 06 |
| ST-31 Schedule time score | Own data | score built on our page and in the Calendar (your-channel 08); in Studio: extension-studio 05 |
| ST-32 Upload schedule helper ('Proceed to schedule') | Same | extension-studio 05 |
| ST-33 Pre-publish forecast card (Shorts / long-form readiness) | Own data | extension-studio 09 |
| ST-34 Pre-publish forecast report modal | Own data | extension-studio 09 |
| ST-36 Logged-out forecast teaser | Same | extension-studio 10 (needs a signed-out browser) |
| ST-41 Auto-generated thumbnail on upload | Own data | thumbnails-video 03 |
| ST-50 Comment draft for upload (post after live) | Same | extension-studio 09 |
| ST-51 Create Shorts from this video (clipping) | Own data | thumbnails-video 06 |
| ST-12 A/B Tests summary tab (all tests) | Same | extension-studio 06 |
| ST-13 Open A/B tests from enterprise portal link | Not copied | a link from vidIQ's enterprise portal; nothing opens for this account |
| ST-27 Translate title/description (translations page + tags) | Own data | extension-studio 04 |
| ST-52 'Generate video' in Studio Create menu | Own data | thumbnails-video 03 |
| ST-53 Create button 'New' marker (Studio) | Not copied | vidIQ no longer shows it |
| ST-54 Studio header toolbar stats | Own data | extension-studio 07 |
| ST-55 vidIQ AI header button (Today's suggestion / Toolkit) | Own data | extension-studio 07 |
| ST-56 Use vidIQ in ChatGPT and Claude (connect coachmark / MCP card) | Same | extension-studio 07 |
| ST-57 Optimize your latest video (dashboard panel) | Own data | extension-studio 07 |
| ST-58 vidIQ YouTube Education video (dashboard) | Dropped | their own video |
| ST-59 Channel Audit button on dashboard | Same | page built (your-channel 06, `#/audit`); the button in Studio: extension-studio 07 |
| ST-60 Studio left-nav vidIQ shortcuts | Same | extension-studio 07 |
| ST-61 Injected vidIQ tabs (Content / Analytics / Community) | Same | extension-studio 07 |
| ST-62 Mass CSV export of all own videos | Same | extension-studio 07 |
| ST-63 Analytics hub vidIQ buttons | Same | extension-studio 07 |
| ST-64 Research tab tracked-competitor filter | Same | extension-studio 07 |
| ST-65 Title and thumbnail health | Own data | extension-studio 07 |
| ST-66 Engaged views in Studio (columns, metrics, realtime toggle) | Own data | extension-studio 07 |
| ST-67 Video actions menu in Content list (Advanced Embed) | Same | extension-youtube 12 |
| ST-68 Saved comments/drafts counters | Same | built (your-channel 13): on the Comments page per video and in a video's Overview on Optimize; in Studio: extension-studio 08 |
| ST-69 Comment insights panel (Studio) | Own data | built (ai-tools 12) on Comments > Insights, for one video or the whole channel: mood, topics, top picks, notable commenters, unanswered questions, labels to correct |
| ST-70 Studio comment filter (studioCommentFilter page-world helper) | Same | extension-studio 08 |
| ST-71 Per-comment insight tags + Keep | Own data | extension-studio 08 |
| ST-72 Commenter subscriber count (Studio) | Same | extension-studio 08 |
| ST-73 Comment templates + Generate Reply on comment actions (Studio) | Own data | extension-studio 08 |
| ST-74 Reply box tools (Generate / Templates / Save / Copy) (Studio) | Own data | extension-studio 08 |
| ST-75 Bulk reply to selected comments | Own data | extension-studio 08 |
| OS-01 TikTok vidIQ on/off pill | Same | other-sites 01 |
| OS-02 TikTok For You / Following feed stats row | Same | other-sites 01 |
| OS-03 TikTok video page stats | Same | other-sites 01 |
| OS-04 TikTok profile grid per-video stat overlay | Same | other-sites 01 |
| OS-05 TikTok profile Avg Engagement Rate badge | Same | other-sites 01 |
| OS-06 TikTok search results stat row | Same | other-sites 01 |
| OS-07 TikTok hashtag page stats + total video count | Same | other-sites 01 |
| OS-08 TikTok music/sound page stats | Same | other-sites 01 |
| OS-09 TikTok fetch interceptor (feed API capture) | Same | other-sites 01 |
| OS-10 TikTok watch-event tracking | Not copied | reports to vidIQ, nothing a user sees |
| OS-11 TikTok remote config / selector override / spam guard | Not copied | vidIQ's remote control of its own extension, nothing a user sees |
| OS-12 Instagram Reels playback speed button | Same | other-sites 02 |
| OS-13 Instagram reel Outlier + VPH badges | Own data | other-sites 02 |
| OS-14 Instagram reel/feed video download button | Same | other-sites 02 |
| OS-15 Instagram Reels Filters entry buttons | Own data | other-sites 02 |
| OS-16 Instagram Reels Discovery grid (filters panel) | Own data | other-sites 02 |
| OS-17 Instagram filter presets (built-in + custom) | Own data | other-sites 02 |
| OS-18 Instagram reel card stat chooser | Own data | other-sites 02 |
| OS-19 Instagram reel focus player + new reels pill | Own data | other-sites 02 |
| OS-20 Instagram filters upsell / login modals | Dropped | no plans, credits or affiliate program (DECISIONS #31) |
| OS-21 Instagram AI Chat (AI Coach) widget + quick actions + profile Ask | Own data | other-sites 04 |
| OS-22 Instagram Story composer entry buttons | Same | other-sites 03 |
| OS-23 Instagram Story editor (desktop story publishing) | Own data | other-sites 03 |
| OS-24 Instagram story watermark + Boost upsell | Same | other-sites 06 (needs Instagram) |
| OS-25 Instagram story clipper (chunk-467) | Own data | thumbnails-video 06 |
| OS-26 YouTube-to-Instagram story handoff (receive) | Own data | other-sites 03 |
| OS-27 Instagram Google Search profile banner | Same | other-sites 06 (needs Instagram) |
| OS-28 Instagram billing / checkout popup | Same | other-sites 06 (needs Instagram) |
| OS-29 Instagram creator suggestions snapshot | Not copied | reports to vidIQ, nothing a user sees |
| OS-30 Instagram audio fetch | Not copied | a step inside the Reels download (other-sites 02), not seen on its own |
| OS-31 Instagram visit / share tracking | Not copied | reports to vidIQ, nothing a user sees |
| OS-32 X (Twitter) tweet scraping | Not copied | reports to vidIQ, nothing a user sees |
| OS-33 X video variant reader (MAIN world) | Not copied | a step inside sharing to X (other-sites 03), not seen on its own |
| OS-34 YouTube clip to X post handoff (receive) | Own data | other-sites 03 |
| OS-35 Reddit post scraping | Not copied | reports to vidIQ, nothing a user sees |
| OS-36 Claude vidIQ Toolkit (+ menu) + tour + snooze | Same | other-sites 05 |
| OS-37 Claude connector connect card + automated setup | Same | other-sites 05 |
| OS-38 Claude personalized suggestions | Own data | other-sites 05 |
| OS-39 Claude welcome dialog + chat handoff | Same | other-sites 05 |
| OS-40 ChatGPT vidIQ toolkit + auto-connect | Same | other-sites 05 |
| OS-41 ChatGPT personalized home suggestions | Own data | other-sites 05 |
| OS-42 ChatGPT app connection status bridge (MAIN world) | Not copied | a check inside the ChatGPT prompts (other-sites 05), not seen on its own |
| OS-43 ChatGPT / Claude AI-assistant setup window + welcome + handoff | Same | other-sites 05 |
| OS-44 Gemini visit tracking | Not copied | reports to vidIQ, nothing a user sees |
| OS-52 embedQualityPin (app embed) | Same | thumbnails-video 08 |
| OS-53 getIframeVideoStill (frame capture) | Same | thumbnails-video 03 |
| OS-54 Short player page (short-player.html) + embed Referer rule | Same | thumbnails-video 08 |
| OS-45 Web app JWT session-sharing login | Same | built (extension-youtube 01): a key of its own instead of a shared sign-in |
| OS-46 Extension login indicator for web app | Same | built (extension-youtube 01): our page says whether it is there and connected |
| OS-47 Logout sync between web app and extension | Same | built (extension-youtube 01): Remove or Disconnect signs the extension out; logging out of the site does not |
| OS-48 Checkout JWT handoff (in-extension billing) | Not copied | sign-in for vidIQ's checkout; paying happens on vidIQ's site |
| OS-49 Web app event relay to all tabs | Not copied | messages between vidIQ's own tabs, nothing a user sees |
| OS-50 Web app data bridge (hidden bridge.html iframe) | Not copied | a hidden inner step of vidIQ's web app, which also asks YouTube behind your back (DECISIONS #12, #31) |
| OS-51 YouTube Test & Compare control from web app | Same | extension-studio 06 |
| BG-01 YouTube search + autocomplete scraping | Same | extension-youtube 01 |
| BG-02 Monetization signal scraping | Not copied | reports to vidIQ, nothing a user sees |
| BG-03 Social data scraping (Reddit, X, Instagram, TikTok reports) | Not copied | reports to vidIQ, nothing a user sees |
| BG-04 Performance telemetry (freeze, samples, watch navigation, memory) | Not copied | reports to vidIQ, nothing a user sees |
| BG-05 Telemetry relay (ExtensionAnalytics: Amplitude, GA, Ads, Facebook) | Not copied | ad and analytics trackers: reports to vidIQ, nothing a user sees |
| BG-06 Sentry error reporting | Not copied | reports to vidIQ, nothing a user sees |
| BG-07 getWindowData helper (MAIN world) | Same | extension-youtube 01 |
| BG-08 pageRequest helper (MAIN world) | Same | extension-youtube 01 |
| BG-09 getPageAvatars helper (MAIN world) | Same | extension-youtube 01 |
| BG-10 getVideoLanguage helper (Studio MAIN world) | Same | extension-studio 04 |
| BG-11 Community post tracking | Not copied | reports to vidIQ, nothing a user sees |
| BG-12 vidIQ-run A/B test executor (studioTestsMain/Relay) | Same | extension-studio 06 |
| BG-13 Save/upload tracking + metadata snapshot | Same | extension-studio 04 |
| BG-14 Upload-flow video processing (transcript/frames/audio) | Same | extension-studio 09 |
| BG-15 Studio comment reply tracking | Not copied | reports to vidIQ, nothing a user sees |
| BG-16 Video type classification + throttled analytics tracking | Not copied | reports to vidIQ, nothing a user sees |
| BG-17 fetchDOMContent scrape bridge | Same | extension-youtube 01 |
| BG-18 Post-install onboarding tab | Same | extension-youtube 18 (shows on a first install only) |
| BG-19 Install conversion tracking | Not copied | reports to vidIQ, nothing a user sees |
| BG-20 Uninstall survey URL | Not copied | after uninstalling, opens an address that counts it for vidIQ; never seen live |
| BG-21 Device ID cookie and storage | Not copied | reports to vidIQ, nothing a user sees |
| BG-22 JWT access/refresh token handling | Same | built (extension-youtube 01): one key, no tokens to renew |
| BG-23 Session validation and forced logout | Same | built (extension-youtube 01): a removed key is refused at once |
| BG-24 User, channels, subscription and quota data | Same | your-channel 01 |
| BG-25 API request headers and base URLs | Same | extension-youtube 01 |
| BG-26 Feature flags / experiments | Same | extension-youtube 01 |
| BG-27 Server-driven extension jobs (Studio analytics collection) | Same | thumbnails-video 03 |
| BG-28 GCM push wake for extension jobs | Not copied | vidIQ's push messages to its own extension, nothing a user sees |
| BG-29 YouTube search-suggestion job | Same | other-sites 01 |
| BG-30 InnerTube proxy with Origin rewrite (DNR) | Same | extension-youtube 01 |
| BG-31 Video frame / grid / audio extraction pipeline + bridge.html | Same | extension-studio 09 |
| BG-32 Transcript cache | Same | extension-youtube 09 |
| BG-33 AI Coach streaming channel | Same | ai-tools 01 |
| BG-34 Language badge + auto-open popup | Same | extension-youtube 16 (not shown to this account; 2026-12-14 report only) |
| BG-35 UI language catalogs (24 locales) | Same | extension-youtube 16 |
| BG-36 YouTube Data API proxy | Same | extension-youtube 01 |
| BG-37 Misc API (translation, demonetization words, tag templates, Intercom image, uploads, legacy question) | Same | extension-youtube 01 |
| BG-38 YouTube page fetchers | Same | extension-youtube 01 |
| BG-39 Other lookups (Google, Reddit, Facebook, GeoIP) | Same | extension-youtube 01 |
| BG-40 Startup cleanup and keepalive | Not copied | an inner step; Chrome starts our worker when it is needed |
| BG-41 Image size / fetch-as-blob helper | Same | extension-youtube 01 |
| BG-42 HTML-to-image capture chunk (html2canvas) | Same | extension-youtube 09 |
