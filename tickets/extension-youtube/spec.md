# Spec: Chrome extension on YouTube

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

vidIQ shows scores, tags and charts right on YouTube. With youtubeIQ I have to copy links into another page.

## Solution

Our own Chrome extension (Manifest V3) that adds youtubeIQ's numbers and tools to YouTube pages, using our server for data.

## User Stories

1. As the channel owner, I want to install one extension that knows my youtubeIQ account, so that everything else can build on it.
2. As the channel owner, I want to see views per hour, outlier score and channel size on every video card, so that I spot outliers while browsing.
3. As the channel owner, I want to see how a video does and how it is set up while watching it, so that I learn from it.
4. As the channel owner, I want to see when a creator changed a title or thumbnail and what it did, so that I learn what works.
5. As the channel owner, I want to judge a search term while I search YouTube, so that I choose topics that can rank.
6. As the channel owner, I want to filter and sort the videos YouTube shows me, so that I only see useful ones.
7. As the channel owner, I want to see a channel's real numbers on its page, so that I size up a competitor at once.
8. As the channel owner, I want to see my channel's live numbers at the top of YouTube, so that I notice changes without opening anything.
9. As the channel owner, I want to copy a transcript, grab a frame or save a thumbnail while watching, so that I collect references fast.
10. As the channel owner, I want to save thumbnails I like and preview mine among them, so that I design better ones.
11. As the channel owner, I want to filter comments, reply with templates and save good ones, so that I answer faster.
12. As the channel owner, I want to ask questions about the video I watch and turn it into my own idea, so that I learn while browsing.
13. As the channel owner, I want to see the numbers of a Short while swiping, so that I spot formats that work.
14. As the channel owner, I want to see which videos YouTube's AI answer uses, so that I can aim to be one of them.
15. As the channel owner, I want to see engaged views next to normal views, so that I judge Shorts fairly.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- Our own code and look: nothing is copied from vidIQ's extension.
- The extension reads only what YouTube shows on the open page, and asks our server for the rest. No hidden requests to YouTube (DECISIONS #12).
- YouTube changes its pages often: every feature switches itself off quietly when its place on the page is not found.
- Tests run against saved copies of YouTube pages; each ticket ends with a check on the real site.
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
| 01 | Extension foundation: install, sign-in, popup and settings | vercel-supabase 12 (Setup and switch-over) | done |
| 02 | Badges on video cards | 01 (Extension foundation) | ready-for-agent |
| 03 | Video panel: performance and overview | 02 (Badges on video cards) | ready-for-agent |
| 04 | Title and thumbnail history | 03 (Video panel) | ready-for-agent |
| 05 | Search Companion | 02 (Badges on video cards), keyword-extras 01 (Related keywords) | ready-for-agent |
| 06 | Filters on YouTube pages | 02 (Badges on video cards) | ready-for-agent |
| 07 | Channel pages: stats, trending and export | 02 (Badges on video cards) | ready-for-agent |
| 08 | Toolbar: live stats, menu and shortcuts | 01 (Extension foundation), your-channel 07 (Real-time stats) | ready-for-agent |
| 09 | Transcript, screenshots and downloads | 01 (Extension foundation) | ready-for-agent |
| 10 | Thumbnail collections and preview | 09 (Transcript, screenshots and downloads) | ready-for-agent |
| 11 | Comment tools on YouTube | 01 (Extension foundation), your-channel 13 (Comments inbox) | ready-for-agent |
| 12 | Ask about this video, and Remix | 09 (Transcript, screenshots and downloads), ai-tools 04 (Title Generator), ai-tools 08 (AI Coach) | ready-for-agent |
| 13 | Shorts overlay | 03 (Video panel) | ready-for-agent |
| 14 | YouTube's AI answers: who gets cited | 05 (Search Companion) | ready-for-agent |
| 15 | Engaged views | 13 (Shorts overlay), your-channel 06 (Channel audit) | ready-for-agent |

Each ticket adds the switch for its own feature to the settings page (one entry in `SETTINGS` of `extension/src/settings.ts`), also when it doesn't list it: PO-19 with 06 and 08, PO-20 with 06, PO-21 with 02, 07, 10 and 12, PO-22 with 09 and 12, PO-23 with 07, PO-27 and PO-28 with 11. How to add a feature: `docs/HANDOFF.md`, and "Built" in ticket 01.

When a ticket is done, its rows in `docs/PARITY.md` are updated.
