# 11: The last 8 vidIQ features (were "Can't")

**What to build:** the 8 features PARITY.md rated "Can't", copied as far as the user's rule demands (100% vidIQ, user 2026-12-19: "mandatory copy all vidiq"). Same layout as vidIQ; the parts only vidIQ's people or content can give come from vidIQ itself, never invented.

**Blocked by:** 02 (vidIQ connection and credits), 09 (web API: coaching and Learn have no MCP tool).

**Status:** ready-for-agent

- [ ] **Subscribers page** (`/subscribers`): vidIQ's three cards (Top videos, Top channels your audience watches, ...); data from `vidiq_subscriber_insights`, cached 24 h. On Free vidIQ shows a locked teaser with "Example" data: show the same.
- [ ] **Coaching plans and checkout:** vidIQ's page layout and plan list (from vidIQ's plans reply); availability from `GET /coach-approach/chat/availability`, plans from `GET /subscriptions/plans/available/authed-smart`; the buy buttons open vidIQ's own checkout (real coaches are vidIQ's paid service).
- [ ] **1-on-1 coaching:** vidIQ's page layout; booking opens vidIQ's own booking.
- [ ] **Coach matching quiz and directory** (`/coach-matching/*`): quiz from `GET|POST /coach-approach/coaches/matching/questions`; directory with vidIQ's niche chips and counts from `GET /coach-approach/coaches`, read live (not copied or stored, names and photos are real people's), each opening vidIQ's coach page.
- [ ] **Learn (Masterclasses)** (`/learn`): category tabs and course cards from `GET /learn/masterclasses`, course page from `GET /learn/masterclasses/{id}`; lessons play from vidIQ's signed video links (`.../sections/{sectionId}/signatures`) only where vidIQ gives them to the account, progress saved back with `PUT .../progress`; courses vidIQ marks "Upgrade to unlock" show the same badge. Videos are streamed from vidIQ, never downloaded or stored.
- [ ] **vidIQ YouTube Education video (extension dashboard, ST-58):** card "YouTube Education" at the bottom of the Studio dashboard: the public YouTube video vidIQ's flag `studio-dashboard-video` names (seen: `oTsIa7hxnzc`, "How To Grow Your YouTube Channel Using vidIQ in 2026 (Full-Guide)"), title and thumbnail from `videos.list`, button "WATCH ON YOUTUBE" opens it on YouTube.
- [ ] **Instagram onboarding and insights:** connect Instagram through vidIQ (`vidiq_instagram_connected_accounts`, `vidiq_instagram_owner_insights`, `vidiq_ig_profile`, `vidiq_ig_profile_reels`); needs the owner's Instagram sign-in at vidIQ once.
- [ ] **Instagram Daily Reels:** vidIQ's layout, ideas from `vidiq_instagram_tiktok_outlier_search`.
- [ ] PARITY.md: the 8 rows change from Can't to this ticket.
