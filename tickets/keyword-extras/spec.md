# Spec: Keyword extras

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

The Keywords tab scores one keyword and lists autocomplete ideas. vidIQ also groups ideas into Related, Matching and Questions, compares many keywords at once, shows how a keyword's views per hour move, and finds breakout channels and similar thumbnails.

## Solution

The same views on our Keywords, Channels and Thumbnails tabs, from autocomplete, our search cache and daily snapshots. vidIQ's search volume stays out: the pages keep saying "Demand (from views)".

## User Stories

1. As the channel owner, I want to see related keywords, longer phrases and questions for a keyword, so that I find angles I would not think of.
2. As the channel owner, I want to score several keywords side by side, so that I pick the best one in one go.
3. As the channel owner, I want to see whether a keyword is heating up, so that I publish while it still grows.
4. As the channel owner, I want to find small channels that are taking off, so that I study them early.
5. As the channel owner, I want to find videos with thumbnails like one I like, so that I borrow a style that works.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- Every new list is free (autocomplete) or uses the shared 50 searches a day and the 24-hour cache. No list spends a search without a click.
- Related score is our own: vidIQ's comes from its private search logs.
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
| 01 | Related, Matching terms and Questions | None (can start immediately) | ready-for-agent |
| 02 | Bulk keyword search and Compare | 01 (Related, Matching terms and Questions) | ready-for-agent |
| 03 | Keyword trend: views per hour over time | v1-data-core 14 (Rising keywords) | ready-for-agent |
| 04 | Breakout channels and channel filters | None (can start immediately) | ready-for-agent |
| 05 | Similar thumbnails | None (can start immediately) | needs-info |

When a ticket is done, its rows in `docs/PARITY.md` are updated.
