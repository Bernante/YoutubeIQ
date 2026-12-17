# vidIQ parity checklist

Goal (user, 2026-12-17): every vidIQ feature in youtubeIQ, as close to 100% the same as possible. Source: the REA reports of 2026-12-14/15 (`VIDIQ_FEATURES_FULL.md`, `VIDIQ_EXTENSION_FULL.md`). Every feature in both reports is listed once. The ratings are a planning estimate; each ticket confirms its own against the report before building.

| Rating | Meaning | Web app | Extension |
|---|---|---|---|
| **Same** | Same job, same layout, same result | 30 | 132 |
| **Own data** | Same job and layout, but the numbers or AI text come from our sources, so they differ from vidIQ's | 56 | 86 |
| **Can't** | Needs people, courses or data only vidIQ or another company has | 7 | 1 |
| **Skip** | vidIQ's own business or plumbing: billing, upgrade popups, credits, tracking, sign-up, translations, affiliate | 20 | 78 |
| **Total** | | 113 | 297 |

## Why some numbers can never match

- **Search volume:** vidIQ's own estimate. YouTube gives it to nobody; ours is demand from views (`docs/keywords-rea.md`).
- **Outlier scores now follow vidIQ's rule** (`docs/calibration.md`): typically within a few percent for the same video.
- **Outliers and Most Viewed across all of YouTube:** vidIQ has collected millions of videos for years. We see our tracked channels, YouTube's charts and what a search returns.
- **History from before we started, and over 30 days:** not available, or against YouTube's storage rule (DECISIONS #7).
- **AI scores and texts:** vidIQ's prompts and models run on its servers. Ours does the same job with its own wording and scores.
- **Looks:** layout is copied; vidIQ's name, logo, graphics and code are not (DECISIONS #13).

## Web app (113)

| Feature | Rating | Status |
|---|---|---|
| Home Feed (inbox of cards) | Own data | to do |
| Channel stats header with milestone progress | Same | to do |
| Milestones / achievements cards | Same | to do |
| Latest Video (launch window) card | Same | to do |
| Suggested Competitors card | Same | to do |
| Trending Keyword card | Own data | to do |
| Other feed card types | Own data | to do |
| Race to 4K | Own data (progress bar yes; the contest is theirs) | to do |
| 2026 Wrapped | Own data (from your own Analytics) | to do |
| YouTube Journey | Same | to do |
| Daily Video Ideas | Own data | to do |
| Scheduled | Own data | to do |
| Content Calendar | Same | to do |
| My Assets | Same | to do |
| Research hub: routes, tabs and redirects | Same | built |
| For You dashboard | Own data | keywords, outliers and top search terms built (ticket 12); Rising (ticket 14) and Breakout channels left |
| Keywords tab: For you list, topics, Gems, filters | Own data (no search-growth filter: that number is vidIQ's own) | built (ticket 12) |
| Top Search Terms (my channel) | Same | built |
| Rising keywords (volume and VPH) | Own data | ticket 14 |
| Saved keywords | Same | built |
| Keyword search overview | Own data | built |
| Related keywords, Matching terms, Questions | Own data | to do |
| Bulk keyword search | Own data | to do |
| Outlier videos (Videos tab) | Own data | built (ticket 10) |
| Outlier Shorts (Shorts tab) | Own data | built (ticket 10) |
| Thumbnail search and similar thumbnails | Own data | to do |
| Breakout channels (Channels tab) | Own data | channel search built (ticket 10), Breakout left |
| Trending outlier mode (hidden) | Own data | built (ticket 07) |
| Competitors page | Own data (60-day and 12-month history blocked by the 30-day storage rule) | built |
| Add competitor deep link | Same | to do |
| Setup keywords / setup competitors | Same | to do |
| Subscribers page | Can't (who else your viewers watch is not in any public API) |  |
| Compare views | Same | to do |
| Optimize video list | Same | to do |
| Unlock video (credits) | Skip |  |
| Video detail drawer | Same | to do |
| Title score and title suggestions | Own data | to do |
| Thumbnail score, feedback and AI thumbnails | Own data | to do |
| Description, tags, chapters, ad-risk note (SEO) | Own data | to do |
| AI Video Review | Own data | to do |
| Drafts and upload | Same | to do |
| Video audit | Own data | to do |
| Reviews | Same | to do |
| Thumbnails page | Own data | to do |
| YT preview | Same | to do |
| Channel settings | Same | to do |
| Shared sidebar (every page in this section) | Same | built |
| AI Coach chat | Own data | to do |
| AI Coach modes (Regular, Deep thinking, MAX) | Own data | to do |
| AI Coach starter prompts and tool chips | Same | to do |
| AI Coach skills toggles and agent tools | Own data | to do |
| Conversations, folders (Projects), search, share | Same | to do |
| Attachments and image edits | Own data | to do |
| Custom skills | Same | to do |
| Proactive / scheduled jobs | Own data | to do |
| Connectors | Own data | to do |
| Proposals, coach handoff, script document | Own data | to do |
| IQ assistant thread (updates, tasks, deliverables) | Own data | to do |
| Floating tool panels | Same | to do |
| Generate canvas | Own data | to do |
| Create (daily idea hub) | Own data | to do |
| Blueprints | Own data | to do |
| AI Title Generator | Own data | to do |
| Script Writer | Own data | to do |
| Clips | Own data | to do |
| Custom captions | Same | to do |
| Clips editor | Own data | to do |
| AI video generator | Own data | to do |
| Voiceover, voice clone, music, compose video, B-roll | Own data | to do |
| Credit meter (shared by all tools) | Skip |  |
| Credits system (global balance, meter, costs) | Skip |  |
| AI apps (MCP) usage summary | Skip |  |
| Plans page | Skip |  |
| Credit top-ups | Skip |  |
| Checkout and subscription management | Skip |  |
| Auto upsells and upgrade routing | Skip |  |
| My Account | Skip |  |
| Apps & Extras | Skip |  |
| Email Preferences | Skip |  |
| MCP settings | Same | to do |
| Slack integration | Own data | built (Telegram) |
| Team settings and Teams setup | Same | built (owner + members) |
| Admin settings and MCN dashboard | Skip |  |
| Coaching plans and checkout | Can't (real people) |  |
| 1-on-1 human coaching | Can't (real people) |  |
| Coach matching quiz and directory | Can't (real people) |  |
| Affiliate program | Skip |  |
| Refer a friend | Skip |  |
| Learn (Masterclasses) | Can't (their own course videos) |  |
| MCP welcome / Claude or ChatGPT sign-in | Same | to do |
| Boost page | Skip |  |
| Dashboard (legacy) | Skip |  |
| Onboarding flow (legacy) | Skip |  |
| Onboarding v2 AI channel analysis | Own data | to do |
| Instagram onboarding and insights | Can't (needs Instagram data) |  |
| Instagram Daily Reels (AI Coach) | Can't (needs Instagram data) |  |
| Idea validation | Own data | to do |
| AI comment replies (comment responder) | Own data | to do |
| Shorts pre-publish forecast | Own data | to do |
| Video packages (title + thumbnail sets) | Own data | to do |
| Channel insights via the extension (YouTube Studio data) | Own data | to do |
| Transcript pipeline for chapters | Own data | to do |
| Likeness photo, subject images, face enhancer | Own data | to do |
| Background AI audit trigger | Own data | to do |
| Video metadata snapshots | Same | to do |
| Video file analysis helper (frames + Groq transcription) | Own data | to do |
| Feed auto-thumbnails setting and telemetry | Skip |  |
| Audience activity histogram (best time to post) | Own data (YouTube shows this only inside Studio: read it with our extension) | to do |
| YouTube Data API proxy and trending videos per keyword | Same | to do |
| Video type reclassification and direct thumbnail upload | Own data | to do |
| Daily ideas language and custom ideas config | Own data | to do |
| Remix quota modal | Skip |  |
| Plumbing | Skip |  |

## Browser extension (297)

Our extension isn't started (Week 3 in FEATURES.md); statuses name the matching page we already have.

| Feature | Rating | Status |
|---|---|---|
| PO-01 Toolbar popup shell | Same | to do |
| PO-02 Popup plan badge (upsell click) | Skip |  |
| PO-03 Popup language switcher | Skip |  |
| PO-04 Auto-switched language coachmark | Skip |  |
| PO-05 Translation feedback dialog (popup + options) | Skip |  |
| PO-06 Popup toast notifications | Same | to do |
| PO-07 Popup YouTube Shortcuts group | Same | to do |
| PO-08 Popup vidIQ Shortcuts + channel selector | Same | to do |
| PO-09 Popup link click behaviour + tracking | Same | to do |
| PO-10 Popup login / sign up (logged out) | Skip |  |
| PO-11 Popup user block + Log Out | Same | to do |
| PO-12 Popup footer links | Same | to do |
| PO-38 In-extension billing checkout popup (billing-popup.html) | Skip |  |
| PO-39 Upsell routing (billing modal vs /plans tab) | Skip |  |
| PO-13 Options page: legacy vs redesign | Skip |  |
| PO-14 Settings storage model (vidiq_options) | Same | to do |
| PO-15 Options redesign: category sidebar | Same | to do |
| PO-16 Options redesign: settings search | Same | to do |
| PO-17 Options header language picker + 'Personalize your experience' intro | Skip |  |
| PO-18 Options language toast | Skip |  |
| PO-19 Options: Toolbar group (Toolbar Stats Dropdown, Filters Button) | Same | to do |
| PO-20 Options: Inline Filters per page | Same | to do |
| PO-21 Options: Video Settings (Thumbnail Collections, Subscriber Count, Channel Info on Hover, VPH, Outlier score, Remix Button, Shorts Creation Date) | Same | to do |
| PO-22 Options: Watch Page Settings (Remix Button, Video Actions) | Same | to do |
| PO-23 Options: Channel Page Settings (Quick channel stats, Header buttons, Analyze button) | Same | to do |
| PO-24 Options: Studio Video Upload & Edit (affiliate section, title/thumbnail health, Shorts/Video pre-publish forecast) | Same | to do |
| PO-25 Options: Studio AI button hidden - 'Show again' | Same | to do |
| PO-26 Options: Engaged Views settings | Same | to do |
| PO-27 Options: Comment Tools (Comment Actions, Reply Actions) | Same | to do |
| PO-28 Options: Comment Insights (video / community) | Same | to do |
| PO-29 Options: Sidebar shortcuts (YouTube home + Studio) | Same | to do |
| PO-30 Options: Instagram settings (Speed, Outlier/VPH badges, Download) | Same | to do |
| PO-31 Options: AI toolkits (Claude / ChatGPT toolkit toggles) | Same | to do |
| PO-32 Options: toolkit snooze reset ('Hidden for one week?' - Show again) | Same | to do |
| PO-33 Options: Privacy (Firefox) data-collection toggles | Skip |  |
| PO-34 Firefox consent page | Skip |  |
| PO-35 Hidden settings with no options UI | Skip |  |
| PO-36 Settings change tracking + live sync | Skip |  |
| PO-37 Options-redesign bundle (styling only) | Skip |  |
| YT-01 Toolbar real-time channel stats bar | Own data | to do |
| YT-02 Toolbar stats settings modal | Same | to do |
| YT-03 Monetization progress card | Own data | to do |
| YT-04 vidIQ toolbar menu (logo button) | Same | to do |
| YT-05 Credits balance in toolbar menu | Skip |  |
| YT-06 UI language switcher + translation issue report (YouTube menu) | Skip |  |
| YT-07 Channel switcher / connect-channel gate | Skip |  |
| YT-08 Notifications feed (Your feed / For You) | Own data | to do |
| YT-09 Google Search profile promo card (YouTube feed) | Skip |  |
| YT-10 Connect-channel prompt (YouTube) | Skip |  |
| YT-11 Achievements | Same | to do |
| YT-12 Tools modal (full-screen vidIQ tools) | Same | to do |
| YT-13 Keyword Inspector | Own data | page built |
| YT-14 Competitors tool | Same | page built |
| YT-15 Most Viewed (trending videos) tool | Own data | page built (ticket 07) |
| YT-16 Channel Audit | Own data | to do |
| YT-17 AI Coach chat panel | Own data | to do |
| YT-18 AI Coach limit / upgrade / connect-channel banners | Skip |  |
| YT-19 AI Coach agent actions and artifacts (thumbnail, clip, script, composed video) | Own data | to do |
| YT-20 AI Chat widget settings and hotkey | Same | to do |
| YT-21 AI Chat voice input | Same | to do |
| YT-22 AI Chat file attachments | Own data | to do |
| YT-23 Thumbnail Preview tool | Same | to do |
| YT-24 Thumbnail Collections | Same | to do |
| YT-27 Thumbnail Builder / AI thumbnail remix | Own data | to do |
| YT-29 In-page Hide badges (turns off VPH + Outlier) | Same | to do |
| YT-38 Video filters button + modal | Same | to do |
| YT-39 AI content filter (Show / Blur / Hide Made with AI) | Own data | to do |
| YT-42 Channel hover card | Same | to do |
| YT-51 Account switcher badge | Skip |  |
| YT-52 vidIQ items in YouTube Create menu | Same | to do |
| YT-53 'Generate video' in YouTube Create menu | Own data | to do |
| YT-55 Daily Ideas | Own data | to do |
| YT-65 Remix Video modal (title ideas) + card Remix button | Own data | to do |
| YT-80 Onboarding tour / checklist (YouTube) | Skip |  |
| YT-81 Logged-out teasers | Skip |  |
| YT-82 Experience feedback / store rating prompt | Skip |  |
| YT-83 Sale promo popup (YouTube + Studio) | Skip |  |
| YT-84 In-page Boost checkout iframe (YouTube) | Skip |  |
| YT-85 Upgrade / Max upsell modal | Skip |  |
| YT-86 Pin-extension popup | Skip |  |
| YT-87 Firefox storage-blocked notice | Skip |  |
| YT-26 Thumbnail Gallery (thumbnail history) | Own data | to do |
| YT-48 Title & thumbnail change history | Own data | to do |
| YT-57 Video insights panel (new watch-page scorecard) | Own data | to do |
| YT-58 Legacy watch-page scorecard (Views / Overview / AI Coach) with SEO checklist | Own data | to do |
| YT-59 Video tags viewer + copy/export | Same | page built (ticket 09) |
| YT-60 Controversial / demonetization keywords (watch) | Own data | to do |
| YT-61 Ask vidIQ quick box + open in ChatGPT/Claude (watch page) | Same | to do |
| YT-62 Transcript panel: Copy Transcript + Ask AI menu | Same | to do |
| YT-63 Video Actions button in player (Gallery, Screenshot, Transcript, Summarize, Download thumbnail) | Same | to do |
| YT-64 Remix button + watch dropdown | Own data | to do |
| YT-66 Advanced Embed generator | Same | to do |
| YT-67 Analyze dropdown (watch owner row) | Same | to do |
| YT-68 Comment insights (watch page) | Own data | to do |
| YT-69 Comments filter tool (watch page) | Same | to do |
| YT-70 Commenter subscriber count badge (watch) | Same | to do |
| YT-71 Comment reply tools (templates + AI Generate Reply) | Own data | to do |
| YT-72 Comment action toolbar (save comment) | Same | to do |
| YT-73 Saved comments & templates panel (watch) | Same | to do |
| YT-74 GIF comments (Tenor) | Same | to do |
| YT-76 Watch-page connect-channel banner (after web login) | Skip |  |
| YT-25 Thumbnail hover More Tools menu | Same | to do |
| YT-28 Inline video badges (VPH, outlier score, subscriber count) | Own data | to do |
| YT-30 Outlier score onboarding tooltip | Skip |  |
| YT-32 Shorts creation date chip | Same | to do |
| YT-33 Per-result 'Keywords' chip on search results | Own data | to do |
| YT-34 Search Companion sidebar | Own data | to do |
| YT-35 Search page settings (gear) + inline keywords | Same | to do |
| YT-36 Ask YouTube integration (button, placeholder, chip, Ask Companion) | Own data | to do |
| YT-37 Ask YouTube citation analysis | Own data | to do |
| YT-40 Feed inline filters (incl. Hide Shorts) | Same | to do |
| YT-54 Left guide (sidebar) shortcuts | Same | to do |
| YT-56 vidIQ section in YouTube three-dot menu | Same | to do |
| YT-79 Hover-preview player tools | Same | to do |
| YT-31 Engaged views badges on channel pages | Own data | to do |
| YT-41 Channel inline filters + outlier sort | Same | to do |
| YT-43 Channel stats modal | Own data | to do |
| YT-44 Channel header buttons (View channel stats, Analyze, trending, CSV) | Same | to do |
| YT-45 Channel trending / popular videos | Own data | to do |
| YT-46 Quick channel stats strip | Own data | to do |
| YT-47 Channel workspace ('vidIQ channel tools') | Own data | to do |
| YT-49 Top Keywords button (channel & playlist) | Own data | to do |
| YT-50 Channel video CSV export | Same | tags CSV built |
| YT-75 Community tab comment templates | Same | to do |
| YT-77 Shorts scorecard overlay | Own data | to do |
| YT-78 Shorts playback speed button | Same | to do |
| ST-01 vidIQ control bar (floating score pill) | Own data | to do |
| ST-02 Optimize Score modal (checklist) | Own data | to do |
| ST-03 Magic Fill (one-click A/B variants) + video package generator | Own data | to do |
| ST-04 A/B variants button + 'A/B testing isn't enabled' modal | Same | to do |
| ST-05 'Your A/B Testing variants are ready!' prompt | Same | to do |
| ST-06 A/B dialog: variant count + generate selector | Same | to do |
| ST-07 A/B dialog: title suggestions list | Own data | to do |
| ST-08 A/B dialog: per-slot Regenerate Title / Generate new thumbnail | Own data | to do |
| ST-09 A/B dialog: title score badges | Own data | to do |
| ST-10 'View all A/B Tests' button in experiment dialog | Same | to do |
| ST-11 A/B test views-during-test badge | Own data | to do |
| ST-15 Title suggestions (Title ideas / Title Generator) | Own data | to do |
| ST-16 Description suggestions + preferences | Own data | to do |
| ST-17 Chapter Generator | Own data | to do |
| ST-18 Affiliate link section in description + affiliate program | Skip |  |
| ST-19 Keyword highlighter + controversial words (title/description) | Own data | to do |
| ST-20 Target keywords / recommended keywords | Own data | to do |
| ST-21 Metadata version history (restore) | Same | to do |
| ST-22 Recommended tags panel + tag toolbar | Own data | to do |
| ST-23 Tag templates | Same | to do |
| ST-24 Tag autocomplete with scores | Own data | to do |
| ST-25 Inline tag score on each tag chip | Own data | to do |
| ST-26 Copy tags / tag CSV export (Studio) | Same | to do |
| ST-28 Studio preferences menu (left nav) | Same | to do |
| ST-29 Auto-expand 'Show more' on edit page | Same | to do |
| ST-30 Best time to post heatmap | Own data | to do |
| ST-35 Forecast check-in (published video) | Own data | to do |
| ST-37 Logged-out suggestion teasers (title/description) | Skip |  |
| ST-38 Thumbnail studio (AI thumbnail generator) | Own data | to do |
| ST-39 Quick Improve / Edit on current thumbnail | Own data | to do |
| ST-40 Legacy thumbnail builder (control) | Skip |  |
| ST-42 Logged-out thumbnail studio teaser | Skip |  |
| ST-43 Live feed preview (Preview button) | Same | to do |
| ST-44 Videos To Gain Views From | Own data | to do |
| ST-45 Card Generator (card suggestions) | Own data | to do |
| ST-46 Promote on Instagram Story / X | Own data | to do |
| ST-47 Connect channel prompt under title (Studio) | Skip |  |
| ST-48 Studio onboarding tour | Skip |  |
| ST-49 Credits exhausted / upsell modal (Studio) | Skip |  |
| ST-14 'Applying variants to your A/B test' header progress | Same | to do |
| ST-31 Schedule time score | Own data | to do |
| ST-32 Upload schedule helper ('Proceed to schedule') | Same | to do |
| ST-33 Pre-publish forecast card (Shorts / long-form readiness) | Own data | to do |
| ST-34 Pre-publish forecast report modal | Own data | to do |
| ST-36 Logged-out forecast teaser | Skip |  |
| ST-41 Auto-generated thumbnail on upload | Own data | to do |
| ST-50 Comment draft for upload (post after live) | Same | to do |
| ST-51 Create Shorts from this video (clipping) | Own data | to do |
| ST-12 A/B Tests summary tab (all tests) | Same | to do |
| ST-13 Open A/B tests from enterprise portal link | Skip |  |
| ST-27 Translate title/description (translations page + tags) | Own data | to do |
| ST-52 'Generate video' in Studio Create menu | Own data | to do |
| ST-53 Create button 'New' marker (Studio) | Skip |  |
| ST-54 Studio header toolbar stats | Own data | to do |
| ST-55 vidIQ AI header button (Today's suggestion / Toolkit) | Own data | to do |
| ST-56 Use vidIQ in ChatGPT and Claude (connect coachmark / MCP card) | Same | to do |
| ST-57 Optimize your latest video (dashboard panel) | Own data | to do |
| ST-58 vidIQ YouTube Education video (dashboard) | Can't |  |
| ST-59 Channel Audit button on dashboard | Same | to do |
| ST-60 Studio left-nav vidIQ shortcuts | Same | to do |
| ST-61 Injected vidIQ tabs (Content / Analytics / Community) | Same | to do |
| ST-62 Mass CSV export of all own videos | Same | to do |
| ST-63 Analytics hub vidIQ buttons | Same | to do |
| ST-64 Research tab tracked-competitor filter | Same | to do |
| ST-65 Title and thumbnail health | Own data | to do |
| ST-66 Engaged views in Studio (columns, metrics, realtime toggle) | Own data | to do |
| ST-67 Video actions menu in Content list (Advanced Embed) | Same | to do |
| ST-68 Saved comments/drafts counters | Same | to do |
| ST-69 Comment insights panel (Studio) | Own data | to do |
| ST-70 Studio comment filter (studioCommentFilter page-world helper) | Same | to do |
| ST-71 Per-comment insight tags + Keep | Own data | to do |
| ST-72 Commenter subscriber count (Studio) | Same | to do |
| ST-73 Comment templates + Generate Reply on comment actions (Studio) | Own data | to do |
| ST-74 Reply box tools (Generate / Templates / Save / Copy) (Studio) | Own data | to do |
| ST-75 Bulk reply to selected comments | Own data | to do |
| OS-01 TikTok vidIQ on/off pill | Same | to do |
| OS-02 TikTok For You / Following feed stats row | Same | to do |
| OS-03 TikTok video page stats | Same | to do |
| OS-04 TikTok profile grid per-video stat overlay | Same | to do |
| OS-05 TikTok profile Avg Engagement Rate badge | Same | to do |
| OS-06 TikTok search results stat row | Same | to do |
| OS-07 TikTok hashtag page stats + total video count | Same | to do |
| OS-08 TikTok music/sound page stats | Same | to do |
| OS-09 TikTok fetch interceptor (feed API capture) | Same | to do |
| OS-10 TikTok watch-event tracking | Skip |  |
| OS-11 TikTok remote config / selector override / spam guard | Skip |  |
| OS-12 Instagram Reels playback speed button | Same | to do |
| OS-13 Instagram reel Outlier + VPH badges | Own data | to do |
| OS-14 Instagram reel/feed video download button | Same | to do |
| OS-15 Instagram Reels Filters entry buttons | Own data | to do |
| OS-16 Instagram Reels Discovery grid (filters panel) | Own data | to do |
| OS-17 Instagram filter presets (built-in + custom) | Own data | to do |
| OS-18 Instagram reel card stat chooser | Own data | to do |
| OS-19 Instagram reel focus player + new reels pill | Own data | to do |
| OS-20 Instagram filters upsell / login modals | Skip |  |
| OS-21 Instagram AI Chat (AI Coach) widget + quick actions + profile Ask | Own data | to do |
| OS-22 Instagram Story composer entry buttons | Same | to do |
| OS-23 Instagram Story editor (desktop story publishing) | Own data | to do |
| OS-24 Instagram story watermark + Boost upsell | Skip |  |
| OS-25 Instagram story clipper (chunk-467) | Own data | to do |
| OS-26 YouTube-to-Instagram story handoff (receive) | Own data | to do |
| OS-27 Instagram Google Search profile banner | Skip |  |
| OS-28 Instagram billing / checkout popup | Skip |  |
| OS-29 Instagram creator suggestions snapshot | Skip |  |
| OS-30 Instagram audio fetch | Skip |  |
| OS-31 Instagram visit / share tracking | Skip |  |
| OS-32 X (Twitter) tweet scraping | Skip |  |
| OS-33 X video variant reader (MAIN world) | Skip |  |
| OS-34 YouTube clip to X post handoff (receive) | Own data | to do |
| OS-35 Reddit post scraping | Skip |  |
| OS-36 Claude vidIQ Toolkit (+ menu) + tour + snooze | Same | to do |
| OS-37 Claude connector connect card + automated setup | Same | to do |
| OS-38 Claude personalized suggestions | Own data | to do |
| OS-39 Claude welcome dialog + chat handoff | Same | to do |
| OS-40 ChatGPT vidIQ toolkit + auto-connect | Same | to do |
| OS-41 ChatGPT personalized home suggestions | Own data | to do |
| OS-42 ChatGPT app connection status bridge (MAIN world) | Skip |  |
| OS-43 ChatGPT / Claude AI-assistant setup window + welcome + handoff | Same | to do |
| OS-44 Gemini visit tracking | Skip |  |
| OS-52 embedQualityPin (app embed) | Same | to do |
| OS-53 getIframeVideoStill (frame capture) | Same | to do |
| OS-54 Short player page (short-player.html) + embed Referer rule | Same | to do |
| OS-45 Web app JWT session-sharing login | Skip |  |
| OS-46 Extension login indicator for web app | Skip |  |
| OS-47 Logout sync between web app and extension | Skip |  |
| OS-48 Checkout JWT handoff (in-extension billing) | Skip |  |
| OS-49 Web app event relay to all tabs | Skip |  |
| OS-50 Web app data bridge (hidden bridge.html iframe) | Same | to do |
| OS-51 YouTube Test & Compare control from web app | Same | to do |
| BG-01 YouTube search + autocomplete scraping | Same | to do |
| BG-02 Monetization signal scraping | Skip |  |
| BG-03 Social data scraping (Reddit, X, Instagram, TikTok reports) | Skip |  |
| BG-04 Performance telemetry (freeze, samples, watch navigation, memory) | Skip |  |
| BG-05 Telemetry relay (ExtensionAnalytics: Amplitude, GA, Ads, Facebook) | Skip |  |
| BG-06 Sentry error reporting | Skip |  |
| BG-07 getWindowData helper (MAIN world) | Same | to do |
| BG-08 pageRequest helper (MAIN world) | Same | to do |
| BG-09 getPageAvatars helper (MAIN world) | Same | to do |
| BG-10 getVideoLanguage helper (Studio MAIN world) | Same | to do |
| BG-11 Community post tracking | Skip |  |
| BG-12 vidIQ-run A/B test executor (studioTestsMain/Relay) | Same | to do |
| BG-13 Save/upload tracking + metadata snapshot | Same | to do |
| BG-14 Upload-flow video processing (transcript/frames/audio) | Same | to do |
| BG-15 Studio comment reply tracking | Skip |  |
| BG-16 Video type classification + throttled analytics tracking | Skip |  |
| BG-17 fetchDOMContent scrape bridge | Same | to do |
| BG-18 Post-install onboarding tab | Skip |  |
| BG-19 Install conversion tracking | Skip |  |
| BG-20 Uninstall survey URL | Skip |  |
| BG-21 Device ID cookie and storage | Skip |  |
| BG-22 JWT access/refresh token handling | Skip |  |
| BG-23 Session validation and forced logout | Skip |  |
| BG-24 User, channels, subscription and quota data | Same | to do |
| BG-25 API request headers and base URLs | Same | to do |
| BG-26 Feature flags / experiments | Same | to do |
| BG-27 Server-driven extension jobs (Studio analytics collection) | Same | to do |
| BG-28 GCM push wake for extension jobs | Skip |  |
| BG-29 YouTube search-suggestion job | Same | to do |
| BG-30 InnerTube proxy with Origin rewrite (DNR) | Same | to do |
| BG-31 Video frame / grid / audio extraction pipeline + bridge.html | Same | to do |
| BG-32 Transcript cache | Same | to do |
| BG-33 AI Coach streaming channel | Same | to do |
| BG-34 Language badge + auto-open popup | Skip |  |
| BG-35 UI language catalogs (24 locales) | Skip |  |
| BG-36 YouTube Data API proxy | Same | to do |
| BG-37 Misc API (translation, demonetization words, tag templates, Intercom image, uploads, legacy question) | Same | to do |
| BG-38 YouTube page fetchers | Same | to do |
| BG-39 Other lookups (Google, Reddit, Facebook, GeoIP) | Same | to do |
| BG-40 Startup cleanup and keepalive | Same | to do |
| BG-41 Image size / fetch-as-blob helper | Same | to do |
| BG-42 HTML-to-image capture chunk (html2canvas) | Same | to do |
