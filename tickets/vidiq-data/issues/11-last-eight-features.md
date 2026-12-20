# 11: The last 8 vidIQ features (were "Can't")

**What to build:** the 8 features PARITY.md rated "Can't", 100% as vidIQ shows them (user 2026-12-19: "mandatory copy all vidiq"). Every item below was checked live on app.vidiq.com and YouTube Studio on 2026-12-19 with the owner's Free account (captures: `Downloads\Agent_Desk\Research\vidIQ\live-2026-12-19\`). Where the live site differs from the 2026-12-14 REA report, the live site wins.

**Blocked by:** 02 (vidIQ connection and credits), 09 (web API: coaching, Learn and Plans have no MCP tool).

**Status:** built on branch `vidiq-data-11-last-eight` (2026-12-20); two items wait, see "Left open"

**Rule:** show what vidIQ shows for the connected account's plan. On Free, vidIQ sends 4 of these routes to its Plans page; youtubeIQ does the same, and builds the paid version of each page for when the account's plan opens it (verify that version live then, on a paid account).

- [x] **Subscribers** (`/subscribers`), live: title "Subscribers", three cards, each with an "Example" tag on Free: "Top videos" / "Videos your audience is watching" (7 video rows with thumbnails, button "See your top videos"); "Top channels" / "Channels your audience is subscribed to" (7 channels with avatars, button "See your top channels"); "Best Times to Post" / "The best times to post for your subscribers" (line "Current best times to post on Overall are 6pm - 9pm", picker "Overall", time zone "(GMT+00:00) London", heat map 12am-12am by M-S, button "See your best times"). The Example rows are vidIQ's fixed demo content (thumbnails from `app.vidiq.com/images/subscriber-assets/`): show them the same way, loaded from vidIQ, not copied into our repo. Paid version: data from `vidiq_subscriber_insights`, cached 24 h.
- [x] **Plans page** (`/plans`), live, the target of the redirects below: "Plans", Monthly / Annual toggle with "Best Value", "Get more from vidIQ", "Choose the plan that's right for you", Boost card (price, 2,000 / 2,500 / 3,000 credit picker, billing line, "Upgrade to Boost", feature list) and MAX card, "Let's chat about Enterprise". Prices and plans read live from `GET /subscriptions/plans/available/authed-smart`; every buy button opens vidIQ's own checkout.
- [x] **Coaching plans and checkout** (`/coaching`): live on Free it redirects to `/plans`. Same.
- [x] **1-on-1 coaching** (`/1on1-coaching`): live on Free it redirects to `/plans`. Same. Paid version (chat with the assigned coach, video uploads for review, feedback, coach switch): from `/coach-approach/*` per the REA report, verified live on a paid account first.
- [x] **Coach matching quiz** (`/coach-matching`, `/coach-matching/landing`): live on Free they redirect to `/plans`. Same.
- [x] **Coach directory** (`/coach-matching/directory`), live, open on Free: "Back", "Niche" chips with live counts (on 2026-12-19: Lifestyle & Personal Development 8, Health 8, Fitness 8, & Well-being 8, Entertainment & Pop Culture 6, Travel & Adventure 3, Business 6, Tech 5, & Finance 6, Family & Kids 3, Gaming 3; the "&" chips are split as vidIQ shows them); coach cards with first name, two skill tags in capitals, a quote, "View Profile". Data read live from `GET /coach-approach/coaches` each visit, never stored (real people). "View Profile" opens the coach's page on vidIQ.
- [x] **Learn** (`/learn`), live: "Learn", tabs Growth & Strategy, Creator Inspiration, Editing & Production, Storytelling & Creativity, Short-Form Content; course cards (length, "N Lessons", "Upgrade to unlock" badge on paid courses, author, title, category); "Show More". Data from `GET /learn/masterclasses`. Course page and lesson player: check live before building (not opened on 2026-12-19); videos streamed from vidIQ's links, never downloaded or stored.
- [x] **Instagram onboarding** (`/onboarding/instagram-connect`, `/onboarding/instagram-analyzing`): live on this account it redirects to `/feed`. Same. The flow itself shows only for accounts vidIQ sends there: verify live when the owner connects Instagram at vidIQ.
- [ ] **Instagram Daily Reels (AI Coach):** not seen live (needs a connected Instagram account). Verify live after Instagram is connected at vidIQ, then build from what is seen.
- [ ] **YouTube Education card (extension, Studio dashboard, ST-58)**, live: card "YouTube Education" at the bottom of the Studio dashboard after "Recent subscribers": title "How To Grow Your YouTube Channel Using vidIQ in 2026 (Full-Guide)", the video's description line, button "WATCH ON YOUTUBE" opening the video (`oTsIa7hxnzc`, chosen by vidIQ's flag `studio-dashboard-video`). The link in the description is vidIQ's: show it as YouTube shows it.
- [x] PARITY.md: the 8 rows point to this ticket (done 2026-12-19).

## Built (2026-12-20)

Server: `server/vidiq-pages.ts` (`/api/learn`, `/api/learn/<course>`, `/api/learn/<course>/lessons/<lesson>`, `/api/coaches`, `/api/plans`). Pages: `web/src/Learn.tsx`, `Plans.tsx`, `Subscribers.tsx`, `Coaches.tsx`. Tests: `test/vidiq-pages.test.ts`, `test/route.test.ts`, `test/postgres.test.ts`. No migration. Everything costs 0 credits, is read on each visit and never stored; a coach's email and booking link never leave our server.

Seen live 2026-12-20 (balance 48 before and after), different from the list above:

- **Subscribers:** the example rows are blurred, with a lock on each button; a button opens vidIQ's checkout.
- **Plans** opens on a usage card ("You've used all 150 free credits.", a bar by kind of use, "See plans for you"), then the plan cards. This is the current test version vidIQ shows this account; the version of 2026-12-19 is gone.
- **Coach directory:** 11 coaches; the niches are tick boxes. "View Profile" opens `/coach-matching/results/<coach>`, so youtubeIQ has that page too.
- **Learn** has a search box (title and teacher; the tabs then show counts). The first 3 courses show, then "Show More". A course opens on its first lesson; a locked lesson has a "Boost" mark and opens the checkout. Videos are signed Mux streams that play from any site.
- vidIQ's `/quota/balance/global` answers a server with 404, so the Plans page uses the balance tool (same numbers).

Also fixed: the app stalled on Supabase when several database questions went out at once (the pooler never answered the later ones; reproduced 8 of 8 times): `server/store.ts` now asks one at a time. This is the likely cause of the `/api/vidiq` stall noted in the handoff on 2026-12-19.

Differences from vidIQ:

- Every "upgrade" click leads to our Plans page, and buying opens vidIQ's own page: youtubeIQ takes no payments.
- "Covers your whole month at your pace" shows when the plan has more credits than this month's pace. vidIQ's other pace lines were not seen on a page, so nothing shows in that case.
- The Plans page follows the version seen on 2026-12-20, so the older texts listed above ("Get more from vidIQ", "Best Value", Enterprise) are not on it. Prices, use and free credits are live; the plans' credit sizes, "that's about" lines and questions are fixed texts as seen that day.
- Use by kind counts the last 100 tool calls, as vidIQ's page asks for; older ones land in "Other".
- The directory's "Back" leads to Plans (vidIQ's target was not checked).
- Lesson progress is kept at vidIQ's one shared account, so the whole team shares it.
- Lesson progress is saved at vidIQ every 5 percent (its own player's rhythm was not checked). Saving was tested only against a fake vidIQ.
- "Continue Watching" / "Recently Added" headings were not seen live (nothing watched yet), so they are not built.
- The skill icons for Partnership, Audience engagement, Performance analytics and Content strategy are our guess.
- The best-times example chart is our own drawing, not vidIQ's.

## Left open

- Paid versions of Subscribers, coaching plans, the matching quiz and 1-on-1 coaching: not visible on a Free account. The links lead to Plans on every plan until then.
- Instagram Daily Reels: needs Instagram connected at vidIQ.
- YouTube Education card: youtubeIQ has no Chrome extension yet; moved to extension-studio 07 (Studio dashboard).
