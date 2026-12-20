# vidIQ parity checklist

Goal (user, 2026-12-17): every vidIQ feature in youtubeIQ, as close to 100% the same as possible. Source: the REA reports of 2026-12-14/15 (`VIDIQ_FEATURES_FULL.md`, `VIDIQ_EXTENSION_FULL.md`). Every feature in both reports is listed once. The ratings are a planning estimate; each ticket confirms its own against the report before building.

| Rating | Meaning | Web app | Extension |
|---|---|---|---|
| **Same** | Same job, same layout, same result | 43 | 176 |
| **Own data** | Same job and layout, but the numbers or AI text come from our sources, so they differ from vidIQ's | 56 | 86 |
| **Copied via vidIQ** | Was "Can't" (needs people, courses or data only vidIQ has); same layout, content read from vidIQ (vidiq-data 11, user 2026-12-19) | 14 | 1 |
| **Can't** | | 0 | 0 |
| **Not copied** | Nothing a user sees (trackers that report to vidIQ, inner steps), Firefox only, or no longer shown; the reason is in the row (was part of "Skip", vidiq-data 12) | 0 | 34 |
| **Total** | | 113 | 297 |

**2026-12-19 (DECISIONS #27, #28):** "Own data" rows move to vidIQ's own numbers through `tickets/vidiq-data/`; each of those tickets updates its rows here. The reasons below hold only while vidIQ is not connected.

## Why some numbers can never match

- **Search volume:** vidIQ's own estimate. YouTube gives it to nobody; ours is demand from views (`docs/keywords-rea.md`).
- **Outlier scores are vidIQ's own** on the Videos, Shorts and Thumbnails tabs (vidiq-data 04). Tracked channels, the For You rows and Telegram alerts use our copy of its rule (`docs/calibration.md`, typically within a few percent); the lists show vidIQ's score while a vidIQ reply from the last 24 hours holds the video.
- **Outliers and Most Viewed across all of YouTube:** vidIQ has collected millions of videos for years. We see our tracked channels, YouTube's charts and what a search returns.
- **History from before we started, and over 30 days:** from vidIQ for channels (vidiq-data 05) and videos (vidiq-data 06); without vidIQ, not available or against YouTube's storage rule (DECISIONS #7).
- **AI scores and texts:** vidIQ's prompts and models run on its servers. Ours does the same job with its own wording and scores.
- **Looks:** layout is copied; vidIQ's name, logo, graphics and code are not (DECISIONS #13).

## Web app (113)

| Feature | Rating | Status |
|---|---|---|
| Home Feed (inbox of cards) | Own data | your-channel 10 |
| Channel stats header with milestone progress | Same | your-channel 09 |
| Milestones / achievements cards | Same | your-channel 09 |
| Latest Video (launch window) card | Same | your-channel 10 |
| Suggested Competitors card | Same (vidIQ data) | data: vidiq-data 05 (`/api/channels/suggested`); card: your-channel 10 |
| Trending Keyword card | Own data | keyword-extras 03 |
| Other feed card types | Own data | your-channel 10 |
| Race to 4K | Own data (progress bar yes; the contest is theirs) | your-channel 09 |
| 2026 Wrapped | Own data (from your own Analytics) | your-channel 12 |
| YouTube Journey | Same | your-channel 12 |
| Daily Video Ideas | Own data | ai-tools 06 |
| Scheduled | Own data | ai-tools 11 |
| Content Calendar | Same | your-channel 05 |
| My Assets | Same | thumbnails-video 03 |
| Research hub: routes, tabs and redirects | Same | built |
| For You dashboard | Own data | keywords, outliers and top search terms built (ticket 12); Rising card (data from ticket 14) and Breakout channels left |
| Keywords tab: For you list, topics, Gems, filters | Own data (no search-growth filter: that number is vidIQ's own) | built (ticket 12); topics are vidIQ's own since vidiq-data 09; the keyword list is ours (vidIQ's address is blocked for servers) |
| Top Search Terms (my channel) | Same (vidIQ data) | vidiq-data 09: vidIQ's own list, all 25 rows in its order, 0 credits (checked against vidIQ's page 2026-12-20); Google's list when vidIQ is not connected or fails. The 28 and 90 day buttons are ours |
| Rising keywords (volume and VPH) | Own data | built (ticket 14): vidIQ's layout, pickers, filters, columns and x100 display; keywords from trending-chart tags (All) or the ones we follow (Niche), growth from daily view counts, not search volume; Monthly can't be picked (30-day rule); vidIQ's numbers: vidiq-data 17 |
| Saved keywords | Same (vidIQ data) | built; with vidIQ connected, shows vidIQ's numbers of keywords searched (cached, never a paid call) (vidiq-data 03) |
| Keyword search overview | Same (vidIQ data) | vidiq-data 03: overall, monthly searches ("<750" below vidIQ's threshold), competition from `vidiq_keyword_research`; top markets and views per hour not shown yet (keyword-extras 03) |
| Related keywords, Matching terms, Questions | Matching, Questions: Same (vidIQ data); Related: Close | vidiq-data 03 (`/api/keywords/list`, Free: 3 rows + vidIQ's upsell line); buttons: keyword-extras 01. Related: vidIQ's page uses `xwords/hottersearch`, which Cloudflare blocks for servers, so the rows come from the MCP research reply (other keywords, no related score). The "N more" count is exact up to 100 rows; a full list shows 297 as vidIQ's 300-row list does |
| Bulk keyword search | Own data | keyword-extras 02 |
| Outlier videos (Videos tab) | Same (vidIQ data) | vidiq-data 04: same videos, order and scores as vidIQ's page for "claude code" (12 of 12, 2026-12-19). Without a phrase: vidIQ's own topic text (vidiq-data 09). Paid plans: no Gems, AI label and Country chips yet |
| Outlier Shorts (Shorts tab) | Same (vidIQ data) | vidiq-data 04: the same 15 Shorts as vidIQ's page, 4 of them in swapped places |
| Thumbnail search and similar thumbnails | Close (vidIQ data) | vidiq-data 04: vidIQ's `vidiq_similar_thumbnails`; its web page uses another search (4 of 50 the same for one video). No picture upload (the tool takes none) |
| Breakout channels (Channels tab) | Same (vidIQ data) | vidiq-data 05: `vidiq_channel_search`, vidIQ's order, locks and blurred cards. Without a phrase: vidIQ's own topic text (vidiq-data 09). For You row: keyword-extras 04 |
| Trending outlier mode (hidden) | Same (vidIQ data) | vidiq-data 04: hidden on vidIQ too, so it has no button on Outliers; its data is Most Viewed > Trending |
| Competitors page | Same (vidIQ data) | vidiq-data 05: vidIQ's 2026-12 layout; 30 days, 60 days and 12 months from `vidiq_channel_stats`. Gains can differ in the last digit (daily totals). No "video idea" button on the cards yet (ai-tools 08) |
| Add competitor deep link | Same | your-channel 11 |
| Setup keywords / setup competitors | Same | your-channel 11 |
| Subscribers page | Copied via vidIQ (was Can't: who else your viewers watch is not in any public API); built (Free version) | vidiq-data 11 |
| Compare views | Same | your-channel 11 |
| Optimize video list | Same (vidIQ data) | data: vidiq-data 07 (`/api/my-channel/videos`, private and scheduled too); page: your-channel 02 |
| Unlock video (credits) | Same | your-channel 02: "Unlock video" with its credit price on a locked card |
| Video detail drawer | Same | your-channel 03 |
| Title score and title suggestions | Own data | vidIQ's scores and titles: vidiq-data 08 (`/api/ai/title-score`, `/api/ai/titles`); page: ai-tools 02 |
| Thumbnail score, feedback and AI thumbnails | Own data | vidIQ's score, feedback (Free: one fix) and pictures: vidiq-data 08; page: thumbnails-video 01 |
| Description, tags, chapters, ad-risk note (SEO) | Own data | your-channel 03 |
| AI Video Review | Own data | ai-tools 13 |
| Drafts and upload | Same | your-channel 04 |
| Video audit | Own data | your-channel 06 |
| Reviews | Same | ai-tools 14 |
| Thumbnails page | Own data | vidIQ's pictures: vidiq-data 08 (`/api/ai/thumbnails`, `/api/ai/thumbnail-edit`); page: thumbnails-video 03 |
| YT preview | Same | thumbnails-video 02 |
| Channel settings (and Connect channel, once, like vidIQ) | Same | vidiq-data 10 (built: Channel Settings page, Add Channel dialog, current channel in the account menu, vidIQ's gate on Top Search Terms; Instagram block shown, connect in other-sites) |
| Shared sidebar (every page in this section) | Same | built |
| AI Coach chat | Own data | ai-tools 08 |
| AI Coach modes (Regular, Deep thinking, MAX) | Own data | ai-tools 08 |
| AI Coach starter prompts and tool chips | Same | ai-tools 08 |
| AI Coach skills toggles and agent tools | Own data | ai-tools 08 |
| Conversations, folders (Projects), search, share | Same | ai-tools 09 |
| Attachments and image edits | Own data | ai-tools 09 |
| Custom skills | Same | ai-tools 09 |
| Proactive / scheduled jobs | Own data | ai-tools 11 |
| Connectors | Own data | ai-tools 09 |
| Proposals, coach handoff, script document | Own data | ai-tools 10 |
| IQ assistant thread (updates, tasks, deliverables) | Own data | ai-tools 10 |
| Floating tool panels | Same | thumbnails-video 03 |
| Generate canvas | Own data | ai-tools 07 |
| Create (daily idea hub) | Own data | ai-tools 07 |
| Blueprints | Own data | ai-tools 07 |
| AI Title Generator | Own data | vidIQ's titles: vidiq-data 08; page: ai-tools 04 |
| Script Writer | Own data | vidIQ's web API answers our server (vidiq-data 09); page: ai-tools 05 |
| Clips | Own data | thumbnails-video 06 |
| Custom captions | Same | thumbnails-video 07 |
| Clips editor | Own data | thumbnails-video 08 |
| AI video generator | Own data | thumbnails-video 09 |
| Voiceover, voice clone, music, compose video, B-roll | Own data | thumbnails-video 09 |
| Credit meter (shared by all tools) | Same | built (vidiq-data 02): credit ring and popover; checked live 2026-12-20 |
| Credits system (global balance, meter, costs) | Same | built (vidiq-data 02): balance, monthly reset, cost per tool |
| AI apps (MCP) usage summary | Same | built (vidiq-data 12): Account Settings > MCP, Usage and Recent Activity; checked live 2026-12-20 |
| Plans page | Copied via vidIQ | built (vidiq-data 11) |
| Credit top-ups | Copied via vidIQ | vidIQ sends Free accounts to Plans (live 2026-12-20), as ours does; the paid version was never seen |
| Checkout and subscription management | Copied via vidIQ | built (vidiq-data 12): Manage Plan tab (Free version, live 2026-12-20); paying, invoices and cancelling open vidIQ's own page |
| Auto upsells and upgrade routing | Same | locked parts lead to Plans (built); the upgrade window that opens by itself on the Feed: your-channel 10 (no such window came up live 2026-12-20) |
| My Account | Copied via vidIQ | built (vidiq-data 12): live 2026-12-20; owner only; changes open vidIQ's page |
| Apps & Extras | Copied via vidIQ | built (vidiq-data 12): live 2026-12-20; links instead of "Already installed", which only vidIQ's page can know |
| Email Preferences | Copied via vidIQ | built (vidiq-data 12): live 2026-12-20; owner only; saved at vidIQ |
| MCP settings | Same | ai-tools 15 |
| Slack integration | Own data | built (Telegram), rest ai-tools 15 |
| Team settings and Teams setup | Same | built (owner + members) |
| Admin settings and MCN dashboard | Same | built: leads to My Account and Feed, as on vidIQ (live 2026-12-20); the pages themselves are for team admins only |
| Coaching plans and checkout | Copied via vidIQ (was Can't: real people); built (leads to Plans, as on Free) | vidiq-data 11 |
| 1-on-1 human coaching | Copied via vidIQ (was Can't: real people); built (leads to Plans, as on Free) | vidiq-data 11 |
| Coach matching quiz and directory | Copied via vidIQ (was Can't: real people); built | vidiq-data 11 |
| Affiliate program | Copied via vidIQ | built (vidiq-data 12): live 2026-12-20; joining opens vidIQ's page |
| Refer a friend | Same | built: leads to Feed, as on vidIQ (live 2026-12-20) |
| Learn (Masterclasses) | Copied via vidIQ (was Can't: their own course videos); built | vidiq-data 11 |
| MCP welcome / Claude or ChatGPT sign-in | Same | ai-tools 15 |
| Sign-in page: Google, email + password, forgot password, Claude | Same | vidiq-data 16 (ChatGPT button: partners only at OpenAI) |
| Boost page | Same | built: leads to Feed, as on vidIQ (live 2026-12-20) |
| Dashboard (legacy) | Same | built: leads to Feed, as on vidIQ (live 2026-12-20) |
| Onboarding flow (legacy) | Same | built: `/onboarding` and `/welcome` lead to Feed, as on vidIQ (live 2026-12-20); the "How did you discover vidIQ?" question: ai-tools 16 |
| Onboarding v2 AI channel analysis | Own data | ai-tools 16 |
| Instagram onboarding and insights | Copied via vidIQ (was Can't: needs Instagram data); onboarding built (leads to Feed); insights wait for Instagram | vidiq-data 11 |
| Instagram Daily Reels (AI Coach) | Copied via vidIQ (was Can't: needs Instagram data); waits for Instagram | vidiq-data 11 |
| Idea validation | Own data | ai-tools 06 |
| AI comment replies (comment responder) | Own data | vidIQ's drafts: vidiq-data 08 (`/api/ai/comment-replies`); page: ai-tools 12 |
| Shorts pre-publish forecast | Own data | ai-tools 13 |
| Video packages (title + thumbnail sets) | Own data | thumbnails-video 05 |
| Channel insights via the extension (YouTube Studio data) | Own data | extension-studio 05 |
| Transcript pipeline for chapters | Own data | transcript: vidiq-data 07 (`/api/videos/:id/transcript`); chapters: vidiq-data 08 (`/api/ai/chapters`); page: ai-tools 03 |
| Likeness photo, subject images, face enhancer | Own data | thumbnails-video 04 |
| Background AI audit trigger | Own data | ai-tools 13 |
| Video metadata snapshots | Same | your-channel 03 |
| Video file analysis helper (frames + Groq transcription) | Own data | ai-tools 13 |
| Feed auto-thumbnails setting and telemetry | Same | the switch: your-channel 10; its tracking is not copied |
| Audience activity histogram (best time to post) | Same (vidIQ data) | data: vidiq-data 07 (`/api/my-channel/audience`); page: your-channel 08 |
| YouTube Data API proxy and trending videos per keyword | Same | built (quota-counted YouTube client, ticket 01) |
| Video type reclassification and direct thumbnail upload | Own data | your-channel 02 |
| Daily ideas language and custom ideas config | Own data | ai-tools 06 |
| Remix quota modal | Same | extension-youtube 12 (not shown to this account; 2026-12-14 report only) |
| Plumbing | Same | sign-in, password reset: built (vidiq-data 16); two-step codes, team invites and the support chat run only on vidIQ's side |

## Browser extension (297)

Our extension is not started. Each row names the ticket that builds it (`tickets/<feature>/issues/<number>`).

| Feature | Rating | Status |
|---|---|---|
| PO-01 Toolbar popup shell | Same | extension-youtube 01 |
| PO-02 Popup plan badge (upsell click) | Same | extension-youtube 17; live 2026-12-20 |
| PO-03 Popup language switcher | Same | extension-youtube 16; live 2026-12-20 (26 languages) |
| PO-04 Auto-switched language coachmark | Same | extension-youtube 16 (not shown to this account; 2026-12-14 report only) |
| PO-05 Translation feedback dialog (popup + options) | Same | extension-youtube 16 (not shown to this account; 2026-12-14 report only) |
| PO-06 Popup toast notifications | Same | extension-youtube 01 |
| PO-07 Popup YouTube Shortcuts group | Same | extension-youtube 01 |
| PO-08 Popup vidIQ Shortcuts + channel selector | Same | extension-youtube 01 |
| PO-09 Popup link click behaviour + tracking | Same | extension-youtube 01 |
| PO-10 Popup login / sign up (logged out) | Same | extension-youtube 17 (needs a signed-out browser) |
| PO-11 Popup user block + Log Out | Same | extension-youtube 01 |
| PO-12 Popup footer links | Same | extension-youtube 01 |
| PO-38 In-extension billing checkout popup (billing-popup.html) | Not copied | an invisible helper page for vidIQ's checkout; paying happens on vidIQ's site |
| PO-39 Upsell routing (billing modal vs /plans tab) | Same | extension-youtube 17: upgrade buttons open our Plans page |
| PO-13 Options page: legacy vs redesign | Same | extension-youtube 01; live 2026-12-20 |
| PO-14 Settings storage model (vidiq_options) | Same | extension-youtube 01 |
| PO-15 Options redesign: category sidebar | Same | extension-youtube 01 |
| PO-16 Options redesign: settings search | Same | extension-youtube 01 |
| PO-17 Options header language picker + 'Personalize your experience' intro | Same | extension-youtube 16; live 2026-12-20 |
| PO-18 Options language toast | Same | extension-youtube 16 |
| PO-19 Options: Toolbar group (Toolbar Stats Dropdown, Filters Button) | Same | extension-youtube 01 |
| PO-20 Options: Inline Filters per page | Same | extension-youtube 01 |
| PO-21 Options: Video Settings (Thumbnail Collections, Subscriber Count, Channel Info on Hover, VPH, Outlier score, Remix Button, Shorts Creation Date) | Same | extension-youtube 01 |
| PO-22 Options: Watch Page Settings (Remix Button, Video Actions) | Same | extension-youtube 01 |
| PO-23 Options: Channel Page Settings (Quick channel stats, Header buttons, Analyze button) | Same | extension-youtube 01 |
| PO-24 Options: Studio Video Upload & Edit (affiliate section, title/thumbnail health, Shorts/Video pre-publish forecast) | Same | extension-studio 01 |
| PO-25 Options: Studio AI button hidden - 'Show again' | Same | extension-studio 07 |
| PO-26 Options: Engaged Views settings | Same | extension-youtube 15 |
| PO-27 Options: Comment Tools (Comment Actions, Reply Actions) | Same | extension-youtube 01 |
| PO-28 Options: Comment Insights (video / community) | Same | extension-youtube 01 |
| PO-29 Options: Sidebar shortcuts (YouTube home + Studio) | Same | extension-youtube 08 |
| PO-30 Options: Instagram settings (Speed, Outlier/VPH badges, Download) | Same | other-sites 02 |
| PO-31 Options: AI toolkits (Claude / ChatGPT toolkit toggles) | Same | other-sites 05 |
| PO-32 Options: toolkit snooze reset ('Hidden for one week?' - Show again) | Same | other-sites 05 |
| PO-33 Options: Privacy (Firefox) data-collection toggles | Not copied | Firefox only; youtubeIQ's extension is for Chrome |
| PO-34 Firefox consent page | Not copied | Firefox only; youtubeIQ's extension is for Chrome |
| PO-35 Hidden settings with no options UI | Not copied | no setting is shown anywhere |
| PO-36 Settings change tracking + live sync | Not copied | tracking part: reports to vidIQ, nothing a user sees; live settings: extension-youtube 01 |
| PO-37 Options-redesign bundle (styling only) | Not copied | a style file, not a feature |
| YT-01 Toolbar real-time channel stats bar | Own data | your-channel 07 |
| YT-02 Toolbar stats settings modal | Same | your-channel 07 |
| YT-03 Monetization progress card | Own data | your-channel 09 |
| YT-04 vidIQ toolbar menu (logo button) | Same | extension-youtube 08 |
| YT-05 Credits balance in toolbar menu | Same | extension-youtube 17 |
| YT-06 UI language switcher + translation issue report (YouTube menu) | Same | extension-youtube 16 |
| YT-07 Channel switcher / connect-channel gate | Same | extension-youtube 17 |
| YT-08 Notifications feed (Your feed / For You) | Own data | your-channel 10 |
| YT-09 Google Search profile promo card (YouTube feed) | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only; Google's program for larger channels) |
| YT-10 Connect-channel prompt (YouTube) | Same | extension-youtube 17 (not shown to this account; 2026-12-14 report only) |
| YT-11 Achievements | Same | your-channel 09 |
| YT-12 Tools modal (full-screen vidIQ tools) | Same | extension-youtube 08 |
| YT-13 Keyword Inspector | Own data | page built, rest keyword-extras 01 |
| YT-14 Competitors tool | Same | page built, rest your-channel 11 |
| YT-15 Most Viewed (trending videos) tool | Same (vidIQ data) | vidiq-data 04: Trending videos / Trending Shorts from vidIQ (50 rows per call; search and filters locked on Free, as on vidIQ), next to YouTube's US charts |
| YT-16 Channel Audit | Own data | numbers: vidiq-data 07 (`/api/my-channel/analytics`, `/traffic`, `/curve`); score and page: your-channel 06 |
| YT-17 AI Coach chat panel | Own data | ai-tools 08 |
| YT-18 AI Coach limit / upgrade / connect-channel banners | Same | extension-youtube 17 (not shown to this account; 2026-12-14 report only) |
| YT-19 AI Coach agent actions and artifacts (thumbnail, clip, script, composed video) | Own data | ai-tools 08 |
| YT-20 AI Chat widget settings and hotkey | Same | ai-tools 09 |
| YT-21 AI Chat voice input | Same | ai-tools 09 |
| YT-22 AI Chat file attachments | Own data | ai-tools 09 |
| YT-23 Thumbnail Preview tool | Same | extension-youtube 10 |
| YT-24 Thumbnail Collections | Same | extension-youtube 10 |
| YT-27 Thumbnail Builder / AI thumbnail remix | Own data | thumbnails-video 03 |
| YT-29 In-page Hide badges (turns off VPH + Outlier) | Same | extension-youtube 02 |
| YT-38 Video filters button + modal | Same | extension-youtube 06 |
| YT-39 AI content filter (Show / Blur / Hide Made with AI) | Own data | extension-youtube 06 |
| YT-42 Channel hover card | Same | extension-youtube 07 |
| YT-51 Account switcher badge | Same | extension-youtube 17 (not seen) |
| YT-52 vidIQ items in YouTube Create menu | Same | extension-youtube 08 |
| YT-53 'Generate video' in YouTube Create menu | Own data | thumbnails-video 06 |
| YT-55 Daily Ideas | Own data | ai-tools 06 |
| YT-65 Remix Video modal (title ideas) + card Remix button | Own data | ai-tools 04 |
| YT-80 Onboarding tour / checklist (YouTube) | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-81 Logged-out teasers | Same | extension-youtube 18 (needs a signed-out browser) |
| YT-82 Experience feedback / store rating prompt | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-83 Sale promo popup (YouTube + Studio) | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-84 In-page Boost checkout iframe (YouTube) | Same | extension-youtube 17: opens our Plans page; paying stays at vidIQ |
| YT-85 Upgrade / Max upsell modal | Same | extension-youtube 17 |
| YT-86 Pin-extension popup | Same | extension-youtube 18 (not shown to this account; 2026-12-14 report only) |
| YT-87 Firefox storage-blocked notice | Not copied | Firefox only; youtubeIQ's extension is for Chrome |
| YT-26 Thumbnail Gallery (thumbnail history) | Same (vidIQ data) | data: vidiq-data 06 (`/api/videos/:id/changes`); window: extension-youtube 04 |
| YT-48 Title & thumbnail change history | Same (vidIQ data) | data: vidiq-data 06 (`/api/videos/:id/changes`), VPH effect by the extension's own rule (up 44% on the checked video, as vidIQ's panel); list: extension-youtube 04 |
| YT-57 Video insights panel (new watch-page scorecard) | Own data | extension-youtube 03 |
| YT-58 Legacy watch-page scorecard (Views / Overview / AI Coach) with SEO checklist | Own data | extension-youtube 03 |
| YT-59 Video tags viewer + copy/export | Same | page built (ticket 09), rest extension-youtube 03 |
| YT-60 Controversial / demonetization keywords (watch) | Own data | extension-youtube 03 |
| YT-61 Ask vidIQ quick box + open in ChatGPT/Claude (watch page) | Same | extension-youtube 12 |
| YT-62 Transcript panel: Copy Transcript + Ask AI menu | Same | extension-youtube 09 |
| YT-63 Video Actions button in player (Gallery, Screenshot, Transcript, Summarize, Download thumbnail) | Same | extension-youtube 09 |
| YT-64 Remix button + watch dropdown | Own data | extension-youtube 12 |
| YT-66 Advanced Embed generator | Same | extension-youtube 09 |
| YT-67 Analyze dropdown (watch owner row) | Same | extension-youtube 12 |
| YT-68 Comment insights (watch page) | Own data | niche-wide insights: vidiq-data 07 (`/api/comment-insights`); one video's: ai-tools 12 |
| YT-69 Comments filter tool (watch page) | Same (vidIQ data) | data: vidiq-data 07 (`/api/my-channel/comments`); page: your-channel 13 |
| YT-70 Commenter subscriber count badge (watch) | Same | your-channel 13 |
| YT-71 Comment reply tools (templates + AI Generate Reply) | Own data | extension-youtube 11 |
| YT-72 Comment action toolbar (save comment) | Same | extension-youtube 11 |
| YT-73 Saved comments & templates panel (watch) | Same | your-channel 13 |
| YT-74 GIF comments (Tenor) | Same | extension-youtube 11 |
| YT-76 Watch-page connect-channel banner (after web login) | Same | extension-youtube 17 (not shown to this account; 2026-12-14 report only) |
| YT-25 Thumbnail hover More Tools menu | Same | extension-youtube 09 |
| YT-28 Inline video badges (VPH, outlier score, subscriber count) | Same (vidIQ data) | data: vidiq-data 06 (`/api/videos/details`, VPH and outlier score; subscriber count comes with the badges); badges: extension-youtube 02 |
| YT-30 Outlier score onboarding tooltip | Same | extension-youtube 18 |
| YT-32 Shorts creation date chip | Same | extension-youtube 02 |
| YT-33 Per-result 'Keywords' chip on search results | Own data | extension-youtube 05 |
| YT-34 Search Companion sidebar | Own data | extension-youtube 05 |
| YT-35 Search page settings (gear) + inline keywords | Same | extension-youtube 05 |
| YT-36 Ask YouTube integration (button, placeholder, chip, Ask Companion) | Own data | extension-youtube 14 |
| YT-37 Ask YouTube citation analysis | Own data | extension-youtube 14 |
| YT-40 Feed inline filters (incl. Hide Shorts) | Same | extension-youtube 06 |
| YT-54 Left guide (sidebar) shortcuts | Same | extension-youtube 08 |
| YT-56 vidIQ section in YouTube three-dot menu | Same | extension-youtube 09 |
| YT-79 Hover-preview player tools | Same | extension-youtube 09 |
| YT-31 Engaged views badges on channel pages | Own data | extension-youtube 15 |
| YT-41 Channel inline filters + outlier sort | Same | extension-youtube 06 |
| YT-43 Channel stats modal | Own data | extension-youtube 07 |
| YT-44 Channel header buttons (View channel stats, Analyze, trending, CSV) | Same | extension-youtube 07 |
| YT-45 Channel trending / popular videos | Own data | extension-youtube 07 |
| YT-46 Quick channel stats strip | Own data | extension-youtube 07 |
| YT-47 Channel workspace ('vidIQ channel tools') | Own data | extension-youtube 07 |
| YT-49 Top Keywords button (channel & playlist) | Own data | extension-youtube 07 |
| YT-50 Channel video CSV export | Same | tags CSV built, rest extension-youtube 07 |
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
| ST-18 Affiliate link section in description + affiliate program | Same | extension-studio 10 (not shown to this account; 2026-12-14 report only) |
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
| ST-30 Best time to post heatmap | Same (vidIQ data) | data: vidiq-data 07 (`/api/my-channel/audience`); heat map: extension-studio 05 |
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
| ST-49 Credits exhausted / upsell modal (Studio) | Same | extension-studio 10 (not shown to this account; 2026-12-14 report only) |
| ST-14 'Applying variants to your A/B test' header progress | Same | extension-studio 06 |
| ST-31 Schedule time score | Own data | extension-studio 05 |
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
| ST-58 vidIQ YouTube Education video (dashboard) | Copied via vidIQ (was Can't) | extension-studio 07 |
| ST-59 Channel Audit button on dashboard | Same | your-channel 06 |
| ST-60 Studio left-nav vidIQ shortcuts | Same | extension-studio 07 |
| ST-61 Injected vidIQ tabs (Content / Analytics / Community) | Same | extension-studio 07 |
| ST-62 Mass CSV export of all own videos | Same | extension-studio 07 |
| ST-63 Analytics hub vidIQ buttons | Same | extension-studio 07 |
| ST-64 Research tab tracked-competitor filter | Same | extension-studio 07 |
| ST-65 Title and thumbnail health | Own data | extension-studio 07 |
| ST-66 Engaged views in Studio (columns, metrics, realtime toggle) | Own data | extension-studio 07 |
| ST-67 Video actions menu in Content list (Advanced Embed) | Same | extension-youtube 12 |
| ST-68 Saved comments/drafts counters | Same | your-channel 13 |
| ST-69 Comment insights panel (Studio) | Own data | ai-tools 12 |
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
| OS-20 Instagram filters upsell / login modals | Same | other-sites 06 (needs Instagram) |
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
| OS-45 Web app JWT session-sharing login | Same | extension-youtube 01: youtubeIQ's own sign-in does this job |
| OS-46 Extension login indicator for web app | Same | extension-youtube 01: youtubeIQ's own sign-in does this job |
| OS-47 Logout sync between web app and extension | Same | extension-youtube 01: youtubeIQ's own sign-in does this job |
| OS-48 Checkout JWT handoff (in-extension billing) | Not copied | sign-in for vidIQ's checkout; paying happens on vidIQ's site |
| OS-49 Web app event relay to all tabs | Not copied | messages between vidIQ's own tabs, nothing a user sees |
| OS-50 Web app data bridge (hidden bridge.html iframe) | Same | extension-youtube 01 |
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
| BG-22 JWT access/refresh token handling | Same | extension-youtube 01: youtubeIQ's own sign-in does this job |
| BG-23 Session validation and forced logout | Same | extension-youtube 01: youtubeIQ's own sign-in does this job |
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
| BG-40 Startup cleanup and keepalive | Same | extension-youtube 01 |
| BG-41 Image size / fetch-as-blob helper | Same | extension-youtube 01 |
| BG-42 HTML-to-image capture chunk (html2canvas) | Same | extension-youtube 09 |
