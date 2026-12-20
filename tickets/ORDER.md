# Build order

Every ticket still to build, in an order where each one's blockers come first. Run one command per chat, and type `/clear` before the next.

In PowerShell: `cd C:\Users\HUAWEI\Downloads\youtubeiq; claude`

Add this after each command: `Make a new branch from the latest finished ticket branch.`

## First: finish version 1 and go online

| # | Ticket | Command |
|---|---|---|
| 1 | Rising keywords | `/mattpocock-skills:implement tickets/v1-data-core/issues/14-rising-keywords.md` |
| 2 | Nightly backup | `/mattpocock-skills:implement tickets/vercel-supabase/issues/10-nightly-encrypted-backup.md` |
| 3 | Connect my channel online | `/mattpocock-skills:implement tickets/vercel-supabase/issues/11-connect-channel-online.md` |
| 4 | Accounts and switch-over (with you) | `/mattpocock-skills:wizard tickets/vercel-supabase/issues/12-setup-and-switch-over.md` |

## Next: vidIQ's own data (DECISIONS #28)

Before the feature tickets below: these swap youtubeIQ's own numbers for vidIQ's. A feature ticket below whose data a vidIQ-data ticket supplies builds only the layout on top of it.

| # | Ticket | Command |
|---|---|---|
| V1 | Connect vidIQ (sign in once, with you) | `/mattpocock-skills:implement tickets/vidiq-data/issues/01-connect-vidiq.md` |
| V2 | Credits, reply cache and daily limit | `/mattpocock-skills:implement tickets/vidiq-data/issues/02-credits-cache-and-limit.md` |
| V3 | Connect the channel once, like vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/10-channel-connect-like-vidiq.md` |
| V4 | Keywords from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/03-keywords-from-vidiq.md` |
| V5 | Outliers, trending and similar videos from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/04-outliers-and-trending-from-vidiq.md` |
| V6 | Channels from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/05-channels-from-vidiq.md` |
| V7 | Video history from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/06-video-history-from-vidiq.md` |
| V8 | My channel from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/07-my-channel-from-vidiq.md` |
| V9 | AI scores and texts from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/08-ai-scores-and-texts-from-vidiq.md` |
| V10 | vidIQ web API for pages with no MCP tool (triage after V1) | `/mattpocock-skills:implement tickets/vidiq-data/issues/09-web-api-for-pages-without-a-tool.md` |
| V11 | The last 8 vidIQ features (were "Can't") | `/mattpocock-skills:implement tickets/vidiq-data/issues/11-last-eight-features.md` |
| V12 | Copy the "Skip" rows too | `/mattpocock-skills:implement tickets/vidiq-data/issues/12-copy-the-skip-rows.md` |
| V13 | Rising from vidIQ | `/mattpocock-skills:implement tickets/vidiq-data/issues/17-rising-from-vidiq.md` |
| V14 | youtubeIQ in vidIQ's languages (best after the feature tickets) | `/mattpocock-skills:implement tickets/vidiq-data/issues/18-languages.md` |

## Then: the vidIQ features

| # | Group | Ticket | Command |
|---|---|---|---|
| 5 | Keyword extras | Related, Matching terms and Questions | `/mattpocock-skills:implement tickets/keyword-extras/issues/01-related-matching-terms-and-questions.md` |
| 6 | Keyword extras | Bulk keyword search and Compare | `/mattpocock-skills:implement tickets/keyword-extras/issues/02-bulk-keyword-search-and-compare.md` |
| 7 | Keyword extras | Keyword trend: views per hour over time | `/mattpocock-skills:implement tickets/keyword-extras/issues/03-keyword-trend-views-per-hour-over-time.md` |
| 8 | Keyword extras | Breakout channels and channel filters | `/mattpocock-skills:implement tickets/keyword-extras/issues/04-breakout-channels-and-channel-filters.md` |
| 9 | Your channel | Connect my channel for reading and publishing | `/mattpocock-skills:implement tickets/your-channel/issues/01-connect-my-channel-for-reading-and-publishing.md` |
| 10 | Your channel | Optimize: list of my videos | `/mattpocock-skills:implement tickets/your-channel/issues/02-optimize-list-of-my-videos.md` |
| 11 | Your channel | Optimize: video details and publishing | `/mattpocock-skills:implement tickets/your-channel/issues/03-optimize-video-details-and-publishing.md` |
| 12 | Your channel | Drafts and scheduling | `/mattpocock-skills:implement tickets/your-channel/issues/04-drafts-and-scheduling.md` |
| 13 | Your channel | Calendar | `/mattpocock-skills:implement tickets/your-channel/issues/05-calendar.md` |
| 14 | Your channel | Channel audit | `/mattpocock-skills:implement tickets/your-channel/issues/06-channel-audit.md` |
| 15 | Your channel | Real-time stats | `/mattpocock-skills:implement tickets/your-channel/issues/07-real-time-stats.md` |
| 16 | Your channel | Best time to post | `/mattpocock-skills:implement tickets/your-channel/issues/08-best-time-to-post.md` |
| 17 | Your channel | Milestones and Partner Program progress | `/mattpocock-skills:implement tickets/your-channel/issues/09-milestones-and-partner-program-progress.md` |
| 18 | Your channel | Suggested competitors and quick track | `/mattpocock-skills:implement tickets/your-channel/issues/11-suggested-competitors-and-quick-track.md` |
| 19 | Your channel | Feed as the home page | `/mattpocock-skills:implement tickets/your-channel/issues/10-feed-as-the-home-page.md` |
| 20 | Your channel | Year in review and channel journey | `/mattpocock-skills:implement tickets/your-channel/issues/12-year-in-review-and-channel-journey.md` |
| 21 | Your channel | Comments inbox | `/mattpocock-skills:implement tickets/your-channel/issues/13-comments-inbox.md` |
| 22 | AI tools | AI foundation: models, limits and queue | `/mattpocock-skills:implement tickets/ai-tools/issues/01-ai-foundation-models-limits-and-queue.md` |
| 23 | AI tools | AI titles for my videos | `/mattpocock-skills:implement tickets/ai-tools/issues/02-ai-titles-for-my-videos.md` |
| 24 | AI tools | AI descriptions, tags, chapters and risk words | `/mattpocock-skills:implement tickets/ai-tools/issues/03-ai-descriptions-tags-chapters-and-risk-words.md` |
| 25 | AI tools | Title Generator page | `/mattpocock-skills:implement tickets/ai-tools/issues/04-title-generator-page.md` |
| 26 | AI tools | Script Writer | `/mattpocock-skills:implement tickets/ai-tools/issues/05-script-writer.md` |
| 27 | AI tools | Daily Ideas | `/mattpocock-skills:implement tickets/ai-tools/issues/06-daily-ideas.md` |
| 28 | AI tools | Create hub | `/mattpocock-skills:implement tickets/ai-tools/issues/07-create-hub.md` |
| 29 | AI tools | AI Coach: chat with my channel data | `/mattpocock-skills:implement tickets/ai-tools/issues/08-ai-coach-chat-with-my-channel-data.md` |
| 30 | AI tools | AI Coach: projects, files, voice and own skills | `/mattpocock-skills:implement tickets/ai-tools/issues/09-ai-coach-projects-files-voice-and-own-skills.md` |
| 31 | AI tools | AI Coach proposals | `/mattpocock-skills:implement tickets/ai-tools/issues/10-ai-coach-proposals.md` |
| 32 | AI tools | Scheduled reports | `/mattpocock-skills:implement tickets/ai-tools/issues/11-scheduled-reports.md` |
| 33 | AI tools | AI comment tools | `/mattpocock-skills:implement tickets/ai-tools/issues/12-ai-comment-tools.md` |
| 34 | AI tools | AI video review and forecast | `/mattpocock-skills:implement tickets/ai-tools/issues/13-ai-video-review-and-forecast.md` |
| 35 | AI tools | Reviews with notes on frames | `/mattpocock-skills:implement tickets/ai-tools/issues/14-reviews-with-notes-on-frames.md` |
| 36 | AI tools | youtubeIQ inside Claude and ChatGPT | `/mattpocock-skills:implement tickets/ai-tools/issues/15-youtubeiq-inside-claude-and-chatgpt.md` |
| 37 | AI tools | Channel analysis on first run | `/mattpocock-skills:implement tickets/ai-tools/issues/16-channel-analysis-on-first-run.md` |
| 38 | Chrome extension on YouTube | Extension foundation: install, sign-in, popup and settings | `/mattpocock-skills:implement tickets/extension-youtube/issues/01-extension-foundation-install-sign-in-popup-and-settings.md` |
| 39 | Chrome extension on YouTube | Badges on video cards | `/mattpocock-skills:implement tickets/extension-youtube/issues/02-badges-on-video-cards.md` |
| 40 | Chrome extension on YouTube | Video panel: performance and overview | `/mattpocock-skills:implement tickets/extension-youtube/issues/03-video-panel-performance-and-overview.md` |
| 41 | Chrome extension on YouTube | Title and thumbnail history | `/mattpocock-skills:implement tickets/extension-youtube/issues/04-title-and-thumbnail-history.md` |
| 42 | Chrome extension on YouTube | Search Companion | `/mattpocock-skills:implement tickets/extension-youtube/issues/05-search-companion.md` |
| 43 | Chrome extension on YouTube | Filters on YouTube pages | `/mattpocock-skills:implement tickets/extension-youtube/issues/06-filters-on-youtube-pages.md` |
| 44 | Chrome extension on YouTube | Channel pages: stats, trending and export | `/mattpocock-skills:implement tickets/extension-youtube/issues/07-channel-pages-stats-trending-and-export.md` |
| 45 | Chrome extension on YouTube | Toolbar: live stats, menu and shortcuts | `/mattpocock-skills:implement tickets/extension-youtube/issues/08-toolbar-live-stats-menu-and-shortcuts.md` |
| 46 | Chrome extension on YouTube | Transcript, screenshots and downloads | `/mattpocock-skills:implement tickets/extension-youtube/issues/09-transcript-screenshots-and-downloads.md` |
| 47 | Chrome extension on YouTube | Thumbnail collections and preview | `/mattpocock-skills:implement tickets/extension-youtube/issues/10-thumbnail-collections-and-preview.md` |
| 48 | Chrome extension on YouTube | Comment tools on YouTube | `/mattpocock-skills:implement tickets/extension-youtube/issues/11-comment-tools-on-youtube.md` |
| 49 | Chrome extension on YouTube | Ask about this video, and Remix | `/mattpocock-skills:implement tickets/extension-youtube/issues/12-ask-about-this-video-and-remix.md` |
| 50 | Chrome extension on YouTube | Shorts overlay | `/mattpocock-skills:implement tickets/extension-youtube/issues/13-shorts-overlay.md` |
| 51 | Chrome extension on YouTube | YouTube's AI answers: who gets cited | `/mattpocock-skills:implement tickets/extension-youtube/issues/14-youtube-s-ai-answers-who-gets-cited.md` |
| 52 | Chrome extension on YouTube | Engaged views | `/mattpocock-skills:implement tickets/extension-youtube/issues/15-engaged-views.md` |
| 52a | Chrome extension on YouTube | Account, credits and upgrade windows | `/mattpocock-skills:implement tickets/extension-youtube/issues/17-account-credits-and-upgrade-windows.md` |
| 52b | Chrome extension on YouTube | First steps, hints and signed-out previews | `/mattpocock-skills:implement tickets/extension-youtube/issues/18-first-steps-hints-and-signed-out-previews.md` |
| 52c | Chrome extension on YouTube | Languages in the extension (after V14) | `/mattpocock-skills:implement tickets/extension-youtube/issues/16-languages-in-the-extension.md` |
| 53 | Chrome extension in YouTube Studio | Score bar and checklist on the edit page | `/mattpocock-skills:implement tickets/extension-studio/issues/01-score-bar-and-checklist-on-the-edit-page.md` |
| 54 | Chrome extension in YouTube Studio | Tag tools | `/mattpocock-skills:implement tickets/extension-studio/issues/02-tag-tools.md` |
| 55 | Chrome extension in YouTube Studio | Titles, descriptions and chapters in Studio | `/mattpocock-skills:implement tickets/extension-studio/issues/03-titles-descriptions-and-chapters-in-studio.md` |
| 56 | Chrome extension in YouTube Studio | Version history and translations | `/mattpocock-skills:implement tickets/extension-studio/issues/04-version-history-and-translations.md` |
| 57 | Chrome extension in YouTube Studio | Schedule helper and best time | `/mattpocock-skills:implement tickets/extension-studio/issues/05-schedule-helper-and-best-time.md` |
| 58 | Chrome extension in YouTube Studio | Title and thumbnail A/B tests | `/mattpocock-skills:implement tickets/extension-studio/issues/06-title-and-thumbnail-a-b-tests.md` |
| 59 | Chrome extension in YouTube Studio | Studio dashboard and lists | `/mattpocock-skills:implement tickets/extension-studio/issues/07-studio-dashboard-and-lists.md` |
| 60 | Chrome extension in YouTube Studio | Comment tools in Studio | `/mattpocock-skills:implement tickets/extension-studio/issues/08-comment-tools-in-studio.md` |
| 61 | Chrome extension in YouTube Studio | Upload helpers | `/mattpocock-skills:implement tickets/extension-studio/issues/09-upload-helpers.md` |
| 61a | Chrome extension in YouTube Studio | Tour, connect line, out-of-credits window | `/mattpocock-skills:implement tickets/extension-studio/issues/10-studio-tour-connect-line-and-out-of-credits.md` |
| 62 | Thumbnails, clips and video tools | Thumbnail score and feedback | `/mattpocock-skills:implement tickets/thumbnails-video/issues/01-thumbnail-score-and-feedback.md` |
| 63 | Thumbnails, clips and video tools | YouTube preview | `/mattpocock-skills:implement tickets/thumbnails-video/issues/02-youtube-preview.md` |
| 64 | Thumbnails, clips and video tools | Clips: cut Shorts from my videos | `/mattpocock-skills:implement tickets/thumbnails-video/issues/06-clips-cut-shorts-from-my-videos.md` |
| 65 | Thumbnails, clips and video tools | Caption styles for clips | `/mattpocock-skills:implement tickets/thumbnails-video/issues/07-caption-styles-for-clips.md` |
| 66 | Thumbnails, clips and video tools | Clips editor | `/mattpocock-skills:implement tickets/thumbnails-video/issues/08-clips-editor.md` |
| 67 | TikTok, Instagram, X, Claude and ChatGPT | TikTok numbers | `/mattpocock-skills:implement tickets/other-sites/issues/01-tiktok-numbers.md` |
| 68 | TikTok, Instagram, X, Claude and ChatGPT | Prompts and suggestions in Claude and ChatGPT | `/mattpocock-skills:implement tickets/other-sites/issues/05-prompts-and-suggestions-in-claude-and-chatgpt.md` |

## Last: these need a decision from you first (or wait for one that does)

| # | Group | Ticket | Command |
|---|---|---|---|
| 69 | Keyword extras | Similar thumbnails (your decision first) | `/mattpocock-skills:implement tickets/keyword-extras/issues/05-similar-thumbnails.md` |
| 70 | Thumbnails, clips and video tools | Thumbnail maker (your decision first) | `/mattpocock-skills:implement tickets/thumbnails-video/issues/03-thumbnail-maker.md` |
| 71 | Thumbnails, clips and video tools | My face and other people in thumbnails (your decision first) | `/mattpocock-skills:implement tickets/thumbnails-video/issues/04-my-face-and-other-people-in-thumbnails.md` |
| 72 | Thumbnails, clips and video tools | Title and thumbnail packages | `/mattpocock-skills:implement tickets/thumbnails-video/issues/05-title-and-thumbnail-packages.md` |
| 73 | Thumbnails, clips and video tools | AI video, voice and music (your decision first) | `/mattpocock-skills:implement tickets/thumbnails-video/issues/09-ai-video-voice-and-music.md` |
| 74 | TikTok, Instagram, X, Claude and ChatGPT | Instagram Reels: numbers, speed and filters (your decision first) | `/mattpocock-skills:implement tickets/other-sites/issues/02-instagram-reels-numbers-speed-and-filters.md` |
| 75 | TikTok, Instagram, X, Claude and ChatGPT | Share a clip to Instagram Stories and X (your decision first) | `/mattpocock-skills:implement tickets/other-sites/issues/03-share-a-clip-to-instagram-stories-and-x.md` |
| 76 | TikTok, Instagram, X, Claude and ChatGPT | Coach on Instagram (your decision first) | `/mattpocock-skills:implement tickets/other-sites/issues/04-coach-on-instagram.md` |
| 77 | TikTok, Instagram, X, Claude and ChatGPT | Instagram windows and watermark (connect Instagram first) | `/mattpocock-skills:implement tickets/other-sites/issues/06-instagram-windows-and-watermark.md` |
