# Spec: AI tools

Status: ready-for-agent

Sources: `docs/DECISIONS.md` (wins on any conflict; #23 is the parity goal), `docs/PARITY.md`, `docs/LAYOUT.md`, and the REA reports in `C:\Users\HUAWEI\Downloads\Agent_Desk\Research\vidIQ\rea-2026-12-14\`.

## Problem Statement

vidIQ's AI helps with ideas, titles, descriptions, scripts, comments and weekly reports. youtubeIQ only uses AI to pick my topics.

## Solution

The same tools on Groq (DECISIONS #9) with my own channel data, outliers and keywords as the source. No credits: a daily limit protects the free tier.

## User Stories

1. As the channel owner, I want to have AI tools that keep working inside the free limits, so that nothing breaks or costs money by surprise.
2. As the channel owner, I want to get better titles with a score and reasons, so that more people click.
3. As the channel owner, I want to fill the rest of a video's details quickly, so that every upload is complete.
4. As the channel owner, I want to turn an idea or script into titles, so that I can start from a strong title.
5. As the channel owner, I want to get a script in my style from an idea, so that I record faster.
6. As the channel owner, I want to get new video ideas every morning, so that I never start from zero.
7. As the channel owner, I want to browse ideas by where they come from, so that I pick the kind I need.
8. As the channel owner, I want to ask questions about my channel and get answers from real numbers, so that I know what to do.
9. As the channel owner, I want to organise chats and teach the coach my way of working, so that I do not repeat myself.
10. As the channel owner, I want to review the coach's changes before they happen, so that I stay in control.
11. As the channel owner, I want to receive regular reports on my channel and niche, so that I keep up without opening the app.
12. As the channel owner, I want to understand my comments and answer faster, so that viewers feel heard.
13. As the channel owner, I want to learn what to fix in a video before or after publishing, so that the next one holds viewers.
14. As the channel owner, I want to collect feedback on a video cut, so that I fix it before publishing.
15. As the channel owner, I want to ask Claude about my youtubeIQ data, so that I can work where I already chat.
16. As the channel owner, I want to get a first reading of my channel, so that topics and ideas fit from day one.

Each ticket's acceptance list adds the details.

## Implementation Decisions

- AI wording and scores will differ from vidIQ's: its prompts and models are private.
- Style rules come from the owner's guides (SCRIPT_GUIDE.md, the description format, 3 lowercase hashtags).
- AI never posts, publishes or replies by itself.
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
| 01 | AI foundation: models, limits and queue | None (can start immediately) | ready-for-agent |
| 02 | AI titles for my videos | 01 (AI foundation), your-channel 03 (Video details) | ready-for-agent |
| 03 | AI descriptions, tags, chapters and risk words | 02 (AI titles) | ready-for-agent |
| 04 | Title Generator page | 01 (AI foundation) | ready-for-agent |
| 05 | Script Writer | 01 (AI foundation) | ready-for-agent |
| 06 | Daily Ideas | 01 (AI foundation) | ready-for-agent |
| 07 | Create hub | 06 (Daily Ideas), your-channel 13 (Comments inbox) | ready-for-agent |
| 08 | AI Coach: chat with my channel data | 01 (AI foundation), your-channel 06 (Channel audit) | ready-for-agent |
| 09 | AI Coach: projects, files, voice and own skills | 08 (AI Coach) | ready-for-agent |
| 10 | AI Coach proposals | 08 (AI Coach), your-channel 03 (Video details) | ready-for-agent |
| 11 | Scheduled reports | 08 (AI Coach) | ready-for-agent |
| 12 | AI comment tools | 01 (AI foundation), your-channel 13 (Comments inbox) | ready-for-agent |
| 13 | AI video review and forecast | 02 (AI titles), your-channel 04 (Drafts) | ready-for-agent |
| 14 | Reviews with notes on frames | 09 (AI Coach: projects, files) | ready-for-agent |
| 15 | youtubeIQ inside Claude and ChatGPT | vercel-supabase 12 (Setup and switch-over) | ready-for-agent |
| 16 | Channel analysis on first run | 06 (Daily Ideas), your-channel 06 (Channel audit) | ready-for-agent |

When a ticket is done, its rows in `docs/PARITY.md` are updated.
