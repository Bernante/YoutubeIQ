# Spec: Chrome extension in YouTube Studio

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

I fill in titles, tags and schedules in YouTube Studio, where youtubeIQ cannot help me yet.

## Solution

The extension adds scores, suggestions, tag tools and A/B test helpers to Studio's own pages. Studio stays the place where I press Save.

## User Stories

1. As the channel owner, I want to see a live score while I edit a video, so that I fix weak spots before saving.
2. As the channel owner, I want to fill good tags quickly, so that I do not retype them for every video.
3. As the channel owner, I want to get AI suggestions next to the field I am filling, so that I do not switch pages.
4. As the channel owner, I want to go back to an older title or description and translate them, so that I can experiment safely.
5. As the channel owner, I want to see the best time while I schedule, so that I publish when viewers are online.
6. As the channel owner, I want to prepare and follow YouTube's title and thumbnail tests, so that I always have one running.
7. As the channel owner, I want to reach youtubeIQ from everywhere in Studio, so that it feels like one tool.
8. As the channel owner, I want to sort and answer comments in Studio faster, so that I keep up as the channel grows.
9. As the channel owner, I want to get help during the upload itself, so that a video is ready when it goes live.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- Reads only what Studio shows on the page (DECISIONS #12). It fills fields on a click; it never presses Save, Publish or Reply.
- Every ticket is tested on a private test video, and leaves it as it was.
- Studio changes often: each tool switches itself off quietly when its place is not found.
- Copy vidIQ's behaviour and layout from its REA entry, in our own brand and code (DECISIONS #13). Every ticket starts by reading the entries listed in it, and checks facts marked there as "code" on the real page before relying on them.
- YouTube calls go through the existing client and quota ledger; searches through the shared 50-a-day module. Costs are shown before a click spends them.
- YouTube statistics are kept 30 days (DECISIONS #7). Owner and member rights follow DECISIONS #16.
- A number we cannot have is left out or labelled as ours. No made-up values, and no "coming soon" left behind in a finished ticket.

## Testing Decisions

- The seam stays the server's outside edge: HTTP routes and job runs, with a fake clock and a fake network, as in the existing tests. Extension tickets add one seam: the extension's page code run on saved copies of real pages.
- Tests describe what the owner sees, never internals. AI answers are faked; quality is checked by hand on real examples and noted in the ticket.
- Pages are checked by hand at 1440 px and on a phone width, next to the vidIQ capture.

## Out of Scope

- vidIQ's billing, upgrade windows, credits, tracking, affiliate, coaching and courses (PARITY.md, rated Skip or Can't).
- Copying vidIQ's code, graphics, name or private data, and getting around its paid limits.

## Further Notes

| Ticket | Title | Blocked by | Status |
|---|---|---|---|
| 01 | Score bar and checklist on the edit page | extension-youtube 01 (Extension foundation), your-channel 03 (Video details) | ready-for-agent |
| 02 | Tag tools | 01 (Score bar) | ready-for-agent |
| 03 | Titles, descriptions and chapters in Studio | 01 (Score bar), ai-tools 03 (AI descriptions, tags, chapters) | ready-for-agent |
| 04 | Version history and translations | 03 (Titles, descriptions and chapters in Studio) | ready-for-agent |
| 05 | Schedule helper and best time | 01 (Score bar), your-channel 08 (Best time to post) | ready-for-agent |
| 06 | Title and thumbnail A/B tests | 03 (Titles, descriptions and chapters in Studio) | ready-for-agent |
| 07 | Studio dashboard and lists | 01 (Score bar), extension-youtube 08 (Toolbar) | ready-for-agent |
| 08 | Comment tools in Studio | 01 (Score bar), extension-youtube 11 (Comment tools on YouTube), ai-tools 12 (AI comment tools) | ready-for-agent |
| 09 | Upload helpers | 03 (Titles, descriptions and chapters in Studio), ai-tools 13 (AI video review and forecast) | ready-for-agent |

When a ticket is done, its rows in `docs/PARITY.md` are updated.
