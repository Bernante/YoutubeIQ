# 07: Create hub

**What to build:** Sections: Topic of the Day, Start From Your Idea, Jump on Emerging Trends, Answer Your Audience, Reinvent Viral Videos, Evergreen, Top Search Terms, Content Gaps, Videos Sending You Traffic.

**Blocked by:** 06 (Daily Ideas), your-channel 13 (Comments inbox).

**Status:** done (2026-12-27)

- [x] Each section names its source and is hidden when it has none.
- [x] Content gaps: topics at least 3 tracked channels covered in 30 days that I have not.
- [x] Answer Your Audience: real questions from my comments, each linked to its comment.
- [x] Preview opens a blueprint: titles, outline, description, tags, hook, thumbnail idea; saved and editable.
- [x] "Surprise me" makes one from my topics.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ's own data (vidiq-data 09, 2026-12-20): void by DECISIONS #31

vidIQ's web API answers youtubeIQ's server for this page: read it with `webRead` (`server/vidiq.ts`, 0 credits, kept 1 hour) and show vidIQ's content. Where a point above makes the content itself (own ideas, own formulas, "no contest"), vidIQ's version wins (DECISIONS #27); our own version is only for when vidIQ is not connected. Check the page live first.

- Read: `/pyapi/feed/<section>?regenerate=false&submit_future=false&lastOnboarding=0&channel_id=` (`idea_of_the_day` and `content_gaps` tried; 9 sections). vidIQ's page sends `submit_future=true`, which starts new ones: not tried.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Create (daily idea hub) (web report)
- Blueprints (web report)
- Generate canvas (web report)

## Built (2026-12-27, merge `be24847`)

- **Page:** More tools > **Create** (`#/create`, `web/src/CreateHub.tsx`), only for the owner, because it uses the owner's Claude plan. On top **Start From Your Idea** and **Surprise me**, then the sections, then my blueprints.
- **Sections** (`server/create-hub.ts`), each with a line that says where it comes from. One without anything is hidden; a folded "Not shown now" list says why. One that fails doesn't take the others with it.
  - Topic of the Day: the best undecided idea of the newest night on Daily Ideas.
  - Jump on Emerging Trends: keywords I follow whose videos get more views per hour than 7 days ago.
  - Answer Your Audience: questions in my 100 newest comments, each with a link to its comment.
  - Reinvent Viral Videos: videos of the last 90 days from channels I follow, with at least twice the usual views.
  - Create Evergreen Content: their older videos that still get at least 10 views a day and half of their own average.
  - Try Out Top Search Terms and Videos Sending You Traffic: from my YouTube Analytics, last 28 days.
  - Fill Content Gaps (`server/content-gaps.ts`): topics in titles of at least 3 followed channels in 30 days that stand in no title or tag of mine.
- **Opening the page asks no AI and makes no YouTube search.** Only a click on Preview, on the button of my own idea or on Surprise me asks: one question, up to 5 units.
- **Blueprint** (`web/src/Blueprint.tsx`, `#/create?blueprint=<id>`): titles with our score, hook, outline, description, tags, thumbnail idea. Everything can be edited and saved; leaving with unsaved changes asks first. Copy all, Send to a draft, Write a script, Get more titles, Ask again, Delete. The same topic opens the blueprint that is there already; an idea I type always makes a new one.
- **Surprise me** takes my topics in turn, one at a time.
- **Checked by our code** (`blueprintFrom` in `server/ai-tools.ts`): whole titles of others, sentences with 8 words in a row from a comment or another video's description, and amounts nothing of mine says are left out.
- **Kept:** the plan for good. Titles, comments and search terms of others go after 30 days, and what only the connection gives goes with the connection.
- **Routes:** `GET /api/ai/create`; `POST /api/ai/blueprint` with `{ kind, id?, text?, type? }`; `GET /api/ai/blueprints?show=20`; `GET`, `POST` (`{ content, seen }`) and `DELETE /api/ai/blueprints/<id>`. Table: migration 028. Rules: DECISIONS #54.
- **Checked:** 732 tests; the routes on the Vercel preview; the page at 1440 px and phone width with a local app on real data of 7 followed channels (test rows deleted again); the evergreen rule on the live database, read only (7 sensible videos of 101 old ones). Two questions exactly as the app makes them were answered by a Claude Sonnet helper; both had the right form.
- **Not checked:** answers through `claude` on the laptop (its plan is refused), the page on the live site itself, because it needs a sign-in, and search terms and traffic videos from the real Google (stand-in only).
- **Left out:** making one part of a blueprint again (Get more titles and Write a script do that), pictures from the AI (#31), sound, and sharing.
