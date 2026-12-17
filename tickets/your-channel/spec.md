# Spec: Your channel

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

youtubeIQ knows my competitors better than my own channel. vidIQ opens on a Feed of cards about my channel, scores all my videos, shows a calendar and audits the channel.

## Solution

Feed, Optimize, Calendar, Channel audit, Best time to post and Milestones for Agent Desk, from YouTube's own data for the connected channel.

## User Stories

1. As the channel owner, I want to connect my channel once with the right permissions, so that the other pages can read my private videos and save changes.
2. As the channel owner, I want to see all my videos with their scores, so that I know which to fix first.
3. As the channel owner, I want to edit a video's details and publish them from youtubeIQ, so that I do not jump to Studio.
4. As the channel owner, I want to prepare a video's title, description and time in youtubeIQ, so that uploads are ready in advance.
5. As the channel owner, I want to see posted, scheduled and planned videos on a calendar and a board, so that I keep a steady rhythm.
6. As the channel owner, I want to get a score and a to-do list for my channel, so that I fix the biggest problem first.
7. As the channel owner, I want to see views from the last hour and last 48 hours, so that I notice a video taking off.
8. As the channel owner, I want to know when my viewers watch, so that I publish at the right hour.
9. As the channel owner, I want to see my milestones and how far I am from monetisation, so that I stay motivated.
10. As the channel owner, I want to open youtubeIQ on cards about what matters today, so that I know what to do next.
11. As the channel owner, I want to get suggestions for channels to track and add them from a link, so that my list stays fresh.
12. As the channel owner, I want to see my year in pictures, so that I can look back and share it.
13. As the channel owner, I want to see and answer my comments in one place, so that no question is missed.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- YouTube Analytics is about 2 days behind; every number says which day it covers.
- Reading private videos and publishing changes need wider Google permissions than today's connection. The owner reconnects once (ticket 01).
- Nothing is published without the owner pressing a button that says what will change.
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
| 01 | Connect my channel for reading and publishing | vercel-supabase 11 (Connect my channel online) | ready-for-agent |
| 02 | Optimize: list of my videos | 01 (Connect my channel) | ready-for-agent |
| 03 | Optimize: video details and publishing | 02 (Optimize: list of my videos) | ready-for-agent |
| 04 | Drafts and scheduling | 03 (Optimize: video details and publishing) | ready-for-agent |
| 05 | Calendar | 04 (Drafts and scheduling) | ready-for-agent |
| 06 | Channel audit | 02 (Optimize: list of my videos) | ready-for-agent |
| 07 | Real-time stats | 02 (Optimize: list of my videos) | ready-for-agent |
| 08 | Best time to post | 05 (Calendar), 06 (Channel audit) | ready-for-agent |
| 09 | Milestones and Partner Program progress | 06 (Channel audit) | ready-for-agent |
| 10 | Feed as the home page | 03 (Optimize: video details and publishing), 09 (Milestones), 11 (Suggested competitors), keyword-extras 03 (Keyword trend) | ready-for-agent |
| 11 | Suggested competitors and quick track | None (can start immediately) | ready-for-agent |
| 12 | Year in review and channel journey | 09 (Milestones) | ready-for-agent |
| 13 | Comments inbox | 01 (Connect my channel) | ready-for-agent |

When a ticket is done, its rows in `docs/PARITY.md` are updated.
