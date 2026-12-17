# Spec: TikTok, Instagram, X, Claude and ChatGPT

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

vidIQ also adds numbers to TikTok and Instagram, helps post clips there, and puts its prompts in Claude and ChatGPT.

## Solution

The extension adds the parts we can do from what these pages show, plus prompts for Claude and ChatGPT that use our own MCP server.

## User Stories

1. As the channel owner, I want to see engagement on TikTok videos, so that I find ideas that also work there.
2. As the channel owner, I want to judge Reels and browse the strong ones, so that I find formats for Shorts.
3. As the channel owner, I want to bring a clip from YouTube to Instagram or X, so that more people find the video.
4. As the channel owner, I want to ask the coach about a profile or reel, so that I learn why it works.
5. As the channel owner, I want to start youtubeIQ prompts inside Claude and ChatGPT, so that I do not type them again.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- Most Instagram, X and ChatGPT features were read from code only, never seen working (the owner skipped those sign-ins). Each such ticket starts with a look at the real page.
- Nothing is collected in the background: vidIQ sends page data to its servers, we do not.
- The sites' own rules on automated reading apply; each ticket reads only the page the owner has open.
- Lowest priority: Agent Desk is a YouTube channel.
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
| 01 | TikTok numbers | extension-youtube 01 (Extension foundation) | ready-for-agent |
| 02 | Instagram Reels: numbers, speed and filters | extension-youtube 01 (Extension foundation) | needs-info |
| 03 | Share a clip to Instagram Stories and X | thumbnails-video 06 (Clips) | needs-info |
| 04 | Coach on Instagram | 02 (Instagram Reels), ai-tools 08 (AI Coach) | needs-info |
| 05 | Prompts and suggestions in Claude and ChatGPT | extension-youtube 01 (Extension foundation), ai-tools 15 (youtubeIQ inside Claude and ChatGPT) | ready-for-agent |

When a ticket is done, its rows in `docs/PARITY.md` are updated.
