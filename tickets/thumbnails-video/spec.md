# Spec: Thumbnails, clips and video tools

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

vidIQ scores and makes thumbnails, cuts long videos into Shorts and makes AI videos. youtubeIQ has none of this.

## Solution

Thumbnail score, preview and maker, clips from my own videos with captions, then an editor and AI video. Paid parts are built only after the owner agrees to the price.

## User Stories

1. As the channel owner, I want to get a score and tips for a thumbnail, so that I fix it before publishing.
2. As the channel owner, I want to see my title and thumbnail as viewers will, so that I catch problems early.
3. As the channel owner, I want to make a thumbnail from an idea, so that I do not start from an empty canvas.
4. As the channel owner, I want to use my own photo in thumbnails, so that the channel has a face if I want one.
5. As the channel owner, I want to get matching sets of title and thumbnail, so that they tell one story.
6. As the channel owner, I want to turn my long videos into Shorts, so that one video brings more viewers.
7. As the channel owner, I want to put captions in my style on clips, so that they match the channel.
8. As the channel owner, I want to fine-tune a clip without other software, so that I finish it in one place.
9. As the channel owner, I want to make short AI videos, voices and music from a prompt, so that I can illustrate ideas.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- Groq has no picture or video making, so tickets marked needs-info wait for the owner to choose a paid model and a monthly limit.
- Cutting video is heavy: it runs on the laptop, not on the free hosting.
- Only my own videos are cut.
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
| 01 | Thumbnail score and feedback | ai-tools 01 (AI foundation), your-channel 03 (Video details) | ready-for-agent |
| 02 | YouTube preview | your-channel 03 (Video details) | ready-for-agent |
| 03 | Thumbnail maker | 01 (Thumbnail score) | needs-info |
| 04 | My face and other people in thumbnails | 03 (Thumbnail maker) | needs-info |
| 05 | Title and thumbnail packages | 03 (Thumbnail maker), ai-tools 02 (AI titles) | ready-for-agent |
| 06 | Clips: cut Shorts from my videos | ai-tools 03 (AI descriptions, tags, chapters) | ready-for-agent |
| 07 | Caption styles for clips | 06 (Clips) | ready-for-agent |
| 08 | Clips editor | 07 (Caption styles) | ready-for-agent |
| 09 | AI video, voice and music | 08 (Clips editor), ai-tools 08 (AI Coach) | needs-info |

When a ticket is done, its rows in `docs/PARITY.md` are updated.
