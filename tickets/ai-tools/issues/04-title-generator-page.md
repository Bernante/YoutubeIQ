# 04: Title Generator page

**What to build:** Idea or script in, Long-form / Shorts switch, reference channels for style, favourites to get more like them, history.

**Blocked by:** 01 (AI foundation).

**Status:** done (2026-12-26)

- [x] 10 titles per run; favourites steer the next run.
- [x] Reference channels come from tracked ones; their outlier titles are style examples, never copied whole.
- [x] Can also start from a video ("Remix"): its title becomes new ideas for my channel.
- [x] History keeps every run; copy, or send to a draft.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- AI Title Generator (web report)
- YT-65 Remix Video modal (title ideas) + card Remix button

## Built (2026-12-26, merge `1365a1a`)

- **Page:** More tools > **Title Generator** (`#/title-generator`, `web/src/TitleGenerator.tsx`), only for the owner, because it uses the owner's Claude plan. Start from an idea or script (up to 15,000 characters) or from a video ("Remix a video"), Long-form or Shorts, an optional search phrase, up to 5 reference channels.
- **One run is 10 titles** with our score, the reason, a heart, Copy and "Send to a draft" (makes a new draft with that title). Fewer than 10 only when copies had to be left out; the page says so.
- **Favourites** are kept with their run. The next run about the same idea or video gets them ("more like these") and all its earlier titles ("not again"). The page names them above the button.
- **Reference channels** come from the channels I follow: the 5 best titles of each with at least twice the channel's usual views, from our own counts, free. A channel without one is named in a note.
- **Never copied whole:** our code drops a title that equals an example, or has a whole example of 4 words or more in it. My own words (idea, search phrase) are no copy.
- **Remix** takes any public video. Links to it: "Remix title" on the video cards of Research and in the Video Details window. `remixLink(id)` in `web/src/route.ts` is for the extension (extension-youtube 12).
- **History:** every run stays, in the table `title_runs` (migration 025), also after its question is deleted; see DECISIONS #51. "Use this again" fills the form with an old run.
- **Routes:** `POST /api/ai/titles` now also takes `remix`, `channels` and `favourites`; `GET /api/ai/title-runs?show=50`; `POST /api/ai/title-runs/<id>/favourites` with `{ title, on }`.
- **Cost:** the first time up to 1 search and about 250 units, within 24 hours about 5. A script without a search phrase takes no search.
- **Checked:** 685 tests, the history and favourites also over the network driver of the live database and on the Vercel preview; the page at 1440 px and phone width with a local app. Five questions exactly as the app makes them, from real YouTube data (2 searches), were answered by a Claude Sonnet helper: idea with reference channels, script, remix, remix as a Short, and favourites. All titles were about the right video, none was a copy, and the favourites were followed.
- **Not checked:** answers through `claude` on the laptop (its plan is refused, see "Waiting for the owner" in the handoff), and the page on the live site itself, because it needs a sign-in.
- **Known limit:** favourites count from the runs shown on the page (the newest 50, more with "Show older ones").
