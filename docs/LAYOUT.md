# youtubeIQ layout spec: measured from vidIQ

Measured 2026-12-07 at a **1440 x 900** window, signed in (Free plan), by normal use in the browser. Numbers come from the page as shown on screen (box sizes, spacing and text styles). No vidIQ code, files, logo or icons were copied. REA and network capture were not used.

Decision 13 applies: copy the **layout** (structure, sizes, spacing, tabs, filters, columns, card shapes, dark theme), keep **our own brand** (name, Lucide icons, Agent Desk colors, Space Grotesk + Inter).

## 1. Colour roles (match the role, use our palette)

| Role | vidIQ value | youtubeIQ value |
|---|---|---|
| Page background | `#0A0D15` | keep ours `#0B0F14` |
| Card / panel | `#161922` | ours `#151B23` |
| Raised control, active chip, table head | `#1D202A` / `#242733` | ours `#1C2430` (+ one step lighter for active) |
| Hairline border | `#1D202A`; table row divider `#3D414D` | ours `#232C38` |
| Main text | white | ours `#F2F5F8` |
| Muted text | `#82899B` | ours `#8B95A3` |
| Faint text | `#585C6A` | add ours: about `#5A6270` |
| Accent (links, active tab line, primary button) | blue `#2474F5` / `#0B5EE5` | **mint** `#2FE0A0` |
| Outlier badge | solid blue pill, white text | solid **mint** pill, dark text |
| Score good / mid / bad | green `#0DC565` / yellow `#F2C01C` / pink `#EF768E` | same three roles, ours: mint / **amber** / soft red |

## 2. Type scale (sizes and weights; our fonts)

vidIQ uses one font for everything. We use **Space Grotesk** for page titles and **Inter** for the rest.

| Use | Size / line height | Weight |
|---|---|---|
| Page title (top bar) | 24 / 36 | 660 (use 600) |
| Card / section title | 18 / 27 | 660 (use 600) |
| Sub-section label ("Outlier videos for you") | 16 / 24, muted | 660 |
| Tabs | 16 | 660; inactive muted |
| Body, table cells, nav items | 14 / 21 | 400 |
| Chips, buttons | 14 | 660 (use 600) |
| Table header | 14, muted | 460 (use 500) |
| Stat label (SUBSCRIBERS) | 12 / 18, uppercase, muted | 660 |
| Big stat number | 40 / 44 | 660 |
| Card meta (channel, views, age) | 12 / 15, muted | 660 (use 500) |
| Badge text | 12 / 18 | 660 |

## 3. App shell

| Part | vidIQ | youtubeIQ now | Change |
|---|---|---|---|
| Icon rail (far left) | 64 px wide, padding 16 / 8, gap 12: app icon + "+" | none | Add 64 px rail: youtubeIQ mark + "+" (new research) |
| Sidebar | x 64, **255 px** wide, padding 8, left corners radius 24, same colour as page | x 0, 232 px, card colour | 255 px after the rail, page colour, radius 24 on the left |
| Nav item | 222 x 36, padding 8 / 9, radius 8, gap 8 icon to text, 14 px / 400, 4 px between items | 207 x 39, padding 9 / 12, 500 | 222 x 36, padding 8 / 9, 400 |
| Active nav item | background `#161922`, white text | card colour | ours card colour (same idea) |
| Nav order | New Chat, Feed, Optimize, Research, Race to 4K, (Upgrade), pill buttons, More tools, Projects, Recents, account at the bottom | Competitors, Outliers, Most Viewed, Keywords | See section 4 |
| Pill buttons under nav | 214 x 32, full pill, `#1D202A`, 14 / 660 ("Install Extension", "Use vidIQ in AI apps") | none | Ours: "Install extension" (opens `#/extension` since extension-youtube 01) and "Use youtubeIQ in Claude" (opens `#/apps` since ai-tools 15); the first is still greyed "coming soon" |
| "More tools" | collapsible group label, 32 px, muted | none | Add, holds Competitors + Most Viewed + future tools |
| Account row | bottom, 33 px: email + plan | none | Bottom row: "Agent Desk" + "@agentdesklab" (no email) |
| Main area | starts at x 320, full height | starts x 232 | starts x 320 |
| Top bar | 70 px tall, page colour, title at x 340 / y 17 (20 px left padding) | 64 px, title 20 px | 70 px, title 24 px, 20 px left padding |
| Quota pill | (vidIQ shows credits in chat box) | top-right pill | keep ours, top-right |

## 4. Page map (vidIQ structure -> youtubeIQ)

| vidIQ | Route | youtubeIQ v1 | Notes |
|---|---|---|---|
| New Chat | /ai-coach | **New Chat** (`#/chat`) | A6, built (ai-tools 08) |
| Feed (home) | /feed | Feed, the home page (your-channel 10) | Built with our own cards; `/` opens it |
| Optimize | /optimize | **Optimize**: list of my videos (your-channel 02) | Video details: drawer on the right, 680 px (your-channel 03) |
| **Research** | /research/explore?tab= | **Research** with tabs: For You, **Keywords**, **Videos**, **Shorts**, **Channels**, Thumbnails | Our Outliers page becomes the Videos and Shorts tabs; our Keywords page becomes the Keywords tab; For You / Channels / Thumbnails start as "coming soon" tabs |
| Race to 4K | /race-to-4k | **Milestones** (your-channel 09) | `#/milestones`; `#/race-to-4k` leads there |
| 2026 Wrapped | /wrapped | **Year in Review** under More tools (your-channel 12) | `#/year`; slides 320 px wide, one at a time on a phone, and the channel's journey below |
| More tools > **Competitors** | /competition | **Competitors** | Moved under More tools |
| **Most Viewed** (extension > Tools; not in the web app) | | **Most Viewed** under More tools | Our A3, laid out like the extension's tool (REA report YT-15) |

## 5. Research page

- Top bar: title "Research" left; **search box centred**: 672 x 46, radius 12, card colour, 1 px hairline, padding 8 / 16, placeholder muted 16 px.
- Tabs row at y 86: tabs 36 px tall, 16 / 660, 36 px apart, no background; active white with a **2 px accent line** under it (at y 120, full tab width); inactive muted.
- Content left edge x 336 (16 px from main), width 1088-1104.

### 5a. Videos / Shorts tabs (our Outliers)

- Filter chip row at y 140: chips **32 px tall, full pill, padding 8 / 12, 14 / 660, muted**, 32 px apart; vidIQ chips: Views, Outlier, Views/hour, Subscribers, Published, Video length (+ AI label, Country, Exact match). First chip filled (`#1D202A` + hairline). "Sort" chip on the right with a hairline border.
- Ours: chips **Views, Outlier, Views/hour, Subscribers, Published, Video length** + Sort (right). Each chip opens a small popover with the current input (min VPH, size, from/to, length). Replaces our current inline inputs and selects.
- Card grid from y 200: **4 columns, card 257 x 294, 16 px gap**, card background card colour, radius 16, padding 6.
  - Thumbnail 243 x 137 (16:9), radius 12 (inside the card padding).
  - Under the thumbnail, 8 px padding left: **outlier badge pill** (22 px tall, padding 2 / 8, 12 / 660) at the start of the text area, not on the thumbnail; a small round "more" button (24 px) on the right of the same line.
  - Title 14 / 660, 2 lines max.
  - Meta line 1: channel name • subscribers (12, muted). Meta line 2: views • age ("3 months ago") (12, muted).
- Our extras keep their place: "Short" chip and "Likely ad" chip go on the thumbnail corner; VPH goes on meta line 2.

### 5b. Keywords tab

- Sub-tabs at y 138: For you / Top Search Terms / Rising / Saved (ours adds Rank checker and Tag extractor, ticket 09): **36 px, radius 8, padding 8 / 12, 14 / 660**; active filled `#242733`. Right side: "Manage".
- Filter chips at y 192 (32 px pills): Search volume, Competition, More filters; "Export" on the right.
- Table at y 242, full width: header row 44 px, filled `#242733`, header cells muted 14 / 460 with padding 0 / 16 and sort buttons; body rows **44 px**, 1 px divider; columns **checkbox (32) | Keyword (310) | Search volume (178) | Competition (162) | Overall (127) | Number of words (196) | actions (83)**.
- Ours (ticket 08) fills these columns from our own data; any column we can't fill yet shows "-".
- For You tab (5 at the top of the Research page): stacked sections, each a muted 16 / 660 label + "Show all" link: "Keywords for you" (table, 44 px rows), "Outlier videos for you" (one sideways-scrolling row of cards: thumbnail **200 x 113**, badge pill on the thumbnail top-left, title 12 / 660 2 lines, "2.6K views • 3mo ago" 10 / 460 muted, cards 16 px apart), then more rows of the same kind.

### 5c. Shorts tab

- Same chip row as Videos (no "AI label" / "Video Length" chips at this width).
- Grid of **5 columns: card 202 x 485**, 18 px gap, radius 16, padding 6.
- Thumbnail **190 x 317** (vertical), radius 12.
- Under it: outlier badge pill (22 px) + a **VPH pill** ("48 VPH", 22 px, raised colour `#242733`) + "more" button (24 px, right); title 14 / 660 up to 3 lines; channel; subscribers; views • age (12, muted).

### 5d. Outlier badge colour by score (seen on Shorts and Videos)

| Score | vidIQ colour | youtubeIQ |
|---|---|---|
| under 2x | dark grey `#222222` | grey |
| 2x to under 5x | blue `#0463FD` | mint |
| 5x to under ~13x | purple `#7554F9` | amber |
| ~13x and up | red `#B6253F` | soft red |

Thresholds read from the badges shown (2.2-3.5 blue, 5.1-5.3 purple, 13-86 red); the exact cut between purple and red is between 5.3 and 13.

### 5e. Channels tab

- Sub-tabs at y 138: All / Breakout (36 px, radius 8).
- Chip row at y 192: Views, Subscribers, Published, Type, Language, Faceless, Avg. Views, Country, View Growth (7d / 30d), Sub Growth (30d / 7d); row scrolls sideways; Sort on the right.
- Grid of **3 columns: card 352 x 88**, 16 px gap, radius 16, padding 16, card colour: avatar **56 x 56** round, name 14 / 660, "7.7K subscribers · 874K views" 12 / 460 muted, **"Track" pill** on the right (46 x 25, accent, 12 / 660).
- Ours: breakout channel = small channel with an outlier video (FEATURES E). "Track" = add as competitor.

### 5f. Thumbnails tab

- Same chip row and the same 4-column 257 x 294 card grid as Videos. Hover shows a dark overlay (`#0A0D15` at 80 %) with a "Similar thumbnails" pill (36 px).

### 5g. Video window (click on a card)

- Centred dialog **800 x 812**, colour `#1D202A`, radius 16, padding 24; close button 32 px round, top right; title "Video Details" 18 / 600.
- Top row: **video player 420 x 236** (radius 8) on the left; **2 x 2 stat tiles 140 x 109** on the right (raised `#242733`, radius 8, padding 16): Outlier Score, Views, Views Per Hour, Engagement; value 18 / 660, label 14 / 660 muted.
- Under: title 18 / 660; meta (views • age, 14 muted); channel row: avatar 24, name 14 / 660, two pills 28 px ("31K subscribers", "1,079 avg views").
- "Quick Actions" (18 / 600): **3 x 2 grid of tiles 240 x 123** (raised, radius 8, padding 16): Open in YouTube, Remix title, Remix thumbnail, Find similar titles, Find similar thumbnails, Add as competitor.
- Ours: same window; keep our **views-over-time chart** as an extra row under the stat tiles (vidIQ has none here). Remix title opens the Title Generator (ai-tools 04); Remix thumbnail = "coming soon" until thumbnails-video.

### 5h. Filter popovers and loading

- On the Free plan every filter chip opens an upsell dialog (400 x 307, `#1D202A`, radius 16, padding 32), so the real popover could not be measured. Ours: a small popover under the chip, same colour, radius 12, padding 16, with the input and Apply / Clear.
- Loading: grey placeholder blocks in the final card's size and radius (Channels: 352 x 88 radius 12 in `#242733`; Competitors list: 22 px bars radius 16, 70 px apart). No spinners.

## 6. Competitors page (/competition)

**Replaced 2026-12-20:** vidIQ redesigned this page. The new layout and sizes are in `web/src/CompareBoard.tsx`, `styles.css` ("Competitors page") and ticket vidiq-data 05. The notes below are the old page.

- Top bar 70 px, title "Competitors".
- **Two columns**: left **746 px** (x 336), right **320 px** (x 1098), 16 px gap, cards stacked with 16 px between.
- Left column, cards (card colour, radius 16, padding 24, title 18 / 600):
  1. **Top Videos From Your Competitors**: two dropdown pills (42 px, padding 20, raised colour + hairline): metric (Views) and period (This month); then a list of rows, 70 px apart.
  2. **Compare Performance**: segmented pills right of the title (36 px: 30 Days / 60 Days / 12 Months); left list of metric pills (Views, Subscribers, Public videos, Average daily views, Average subscribers/day, Average public videos/day); mode pills (Daily / Cumulative / Total); "Normalize Data" toggle; line chart; channel legend.
  3. **Channel Stats**: metric pill (Views); table, 44 px rows, header filled: Channel | Total Views | This Week | vs Previous Week | This Month | vs Previous Month; change % in score-green / pink.
- Right column: **Add competitors** card: title; search input 46 px, radius 12, hairline; "Select all" checkbox; list of channel rows (radius 8, padding 12, raised colour, avatar + name + count).
- Ours now: add form on top, one full-width table, then Top videos. Move to the two-column layout; Compare Performance and the weekly Channel Stats use ticket 04 data (show "coming soon" until 04 is in).

## 7. Feed (for Week 2, measured now so it is ready)

- One centred column **680 px** wide (x 537 at 1440), cards 16 px apart, radius 16, padding 24.
- First row: two stat cards **332 x 144** (Subscribers, Views) with a 16 px gap: 12 px uppercase muted label, 40 px number, small muted change line.
- "Latest Video" card (title 18 / 600 outside the card), then card types: Trending Keyword (score coloured by good/mid/bad, searches, % growth, VPH, area chart), Add Missing Tags, Suggested Competitors ("Track" button), milestones; ends with "You're all caught up!" (18 / 600 muted).
- Chat box pinned at the bottom: **768 x 136, radius 24**, card colour, 1 px hairline, padding 16; "Regular" mode pill and a send pill on the bottom row.

## 7b. Other app pages (for later tickets)

Every page has the 70 px top bar with the 24 px title at x 340 unless noted. Content starts at x 336.

| Page | Layout |
|---|---|
| **New Chat** (/ai-coach) | No title; "Get Boost" chip top-left. Centred "Where should we start?" 31 / 660 at y 263. Prompt box **672 x 130**, radius 24, card colour, padding 24 / 16 / 16; textarea; bottom row: attach (36 round), "Regular" mode pill (94 x 36), send (36 round). Under it, 3 starter rows **672 x 48**, radius 16, padding 8 / 16, 4 px apart: icon chip 36 x 20, label 14 / 660, text 14 / 460, right "4 views" pill 24 px. |
| **Optimize** | Top bar 98 px with a **channel switch pill** centred (Agent Desk / Instagram, 40 px); "Upload" accent pill right (93 x 36). Banner row (extension prompt + "Add to Chrome" pill 46 px). Tabs Videos / Shorts (16 / 660, 36 px) left; All / Public / Drafts (36 px, radius 8) right. Video cards: thumbnail **250 x 140** radius 16, then two score chips 26 px radius 6 ("Title 50", "Thumbnail 50", raised colour), title 14 / 660, 2 lines. |
| **Race to 4K** | Contest hero (we skip). Keep only the **YPP progress card**: 1066 x 122, radius 16, padding 24: "1,000 Subscribers" and "4,000 Watch hours" as 42 / 660 numbers with 14 / 460 labels, status text right in score-green. |
| **Create** | Section title 21 / 660 + optional 14 muted line, 32 px gap between sections. "Topic of the Day" card 1082 x 233 radius 16 (image 350 x 197 left, title 21 / 660, white "Preview this topic" pill 46 px). "Start From Your Idea": input 1082 x 46 radius 12 with a 32 px round send. "Jump on Emerging Trends": row of cards **259 x 145**, radius 16, 16 px gap, title 16 / 660 3 lines, white "Preview" pill 36 px bottom-right. |
| **Daily Ideas** (/daily-video-ideas) | Title "Ideas". Centred "Start From Your Ideas" 31 / 660; prompt box **800 x 122** radius 24 with a 40 px round accent send. Then "Ideas for your Agent Desk" 21 / 660 + segmented pill **New today / Saved / Dismissed** (36 px, active = accent fill) + two 32 px icon buttons right. Table full width: header 44 px filled, columns Idea (598) | View prediction (294) | actions. |
| **Calendar** | Toolbar at y 73: prev / next (32 round), "December 2026" 16 / 660, "Today" pill, "Month" select pill, filter "All", segmented **Calendar / Board** (45 px pill, padding 4), "New Video" accent pill (117 x 36). Month grid 1088 x 755, radius 16, hairline; weekday header 46 px in card colour (14 / 660 muted); day cells **154 x 155**, padding 12. |
| **Scheduled** | Centred column **672 px**: title 24 / 660 + white "New task" pill right; prompt pill box 672 x 52 (full pill) with "Regular" + send; "Create a schedule" 14 / 660 muted; template rows **704 x 67**, radius 12, padding 0 / 16: icon, name 16 / 660, one-line description. |
| **Generate** | Centred hero: "Start your next video" 40 / 460; input pill **693 x 80** (card colour, 1 px `#3D414D`) with "Generate" accent pill 46 px; "I'm not sure what to make, surprise me" link line. |
| **Subscribers** | Three columns of cards **350 px** wide, full height, radius 16, padding 24: "Top videos" (title 18 / 660, sub-line 12 muted, "Example" pill), rows of thumbnail **96 x 54** radius 12 + title 14 / 660. (Audience data has no API: we skip these; keep only Best times = A14.) |
| **Title Generator** | Centred card **900 px**: heading 24 / 660; input card 900 x 173 radius 12 (textarea, 12 px hint, **Long-form / Shorts** segmented 36 px radius 8, cost pill right); "Reference channels for style" card 900 x 110. |
| **Learn** | Skip (decision: not needed). |

Not measured: the tool windows opened from Feed (Thumbnails, Clipping, Script Writer, Video Generator open as `/feed?tool=...` overlays) and the Race to 4K leaderboard. Measure them when their ticket starts.

## 7c. Extension (Week 3), measured in Chrome on YouTube and Studio

Measured with the vidIQ extension in your Chrome (window 1440 x 900, Windows scale 112.5 %, so the page is 1707 px wide). The extension uses its own font (Satoshi) on top of YouTube's dark page `#0F0F0F`. Ours: Inter, Agent Desk colours, Lucide icons.

| Place | What vidIQ adds | Sizes |
|---|---|---|
| YouTube top bar | Stat strip right of the search box: 3 icon + number buttons (14 px icons, 12 / 460 numbers) and 3 small icon buttons | box 263 x 40, `#181818`, radius 8, padding 8 / 12 |
| Search results, left of results | "Filters" button | 88 x 37, 18 px icon + 14 / 700 text |
| Each search result | Chip row under the title: **VPH pill** + **outlier pill** + "Remix" | pills 18 px tall, 10 / 600, radius full, padding 3 / 8; VPH `#222222`; outlier red `#A90741` (31.9x); channel line pill "2.13M Subscribers" 20 px (`#222222`, number in accent blue 12 / 660) |
| Search results, right column | **Search Companion** panel | 385 px wide; title 16 / 660 with 2 round 28 px buttons; "Keyword Score" 14 / 660 muted; big score 48 / 460 + "Overall Score" + level (HIGH in green); rows VOLUME / COMPETITION (12 / 460 faint label, value 14 / 660 coloured); "VPH over time" chart; "Search Term Statistics" box 351 x 199 radius 12, 1 px border (`#A9AEBB` at 20 %), 2 x 2 stats with 28 px icon squares (HIGHEST VIEWS, AVG VIEWS, AVG SUBSCRIBERS, AVG AGE; label 12 / 460 faint, value 14 / 660) and a 2 x 2 count grid (In Title, In Desc, Last 7 Days, Captions, "9/18"); "Top channels for this search" list rows 351 x 53 radius 8; "Related keywords" list rows 44 px apart |
| Watch page, right column | **Video panel** above the recommendations | **571 px** wide, `#0F0F0F`, radius 24, padding 16, 1 px border (`#A9AEBB` 20 %); 32 px logo + segmented control **453 x 40** radius 20 with 3 segments **143 x 32** (Views / Overview / AI Coach; active = page colour, inactive 12 / 700 at 50 % white) |
| Video panel, Overview | Channel block centred: avatar 64 round, name 20 / 600, @handle 16 / 500 grey, two pills 18 px ("445 videos", "11 years old"); Subs / Views pills 265 x 30 (Views in purple `#6742F4`); growth chart; "Controversial Keywords" (upsell box `#272727` radius 8); **SEO score box** 537 x 82 radius 8 ("93.7 /100", "vidIQ SEO score" 12 / 600 grey); **Channel Tags** box 537 x 209 radius 16 with tag pills 26 px (12 / 700, padding 6 / 10) | |
| Video panel, Views | Three stat columns: Engagement, Outlier, VPH (label 12 / 700, value pill 168 x 30); period tabs **24 hours / 1st 7 days / 1st 28 days / All** (12 / 600); chart box 537 x 312 radius 16 with a metric select ("Total views", "VPH over time") and "This video" legend; thumbnail 124 x 70 radius 10 + "Updated <date>" + "See similar thumbnails" link (accent); "Changes" list with Newest / All changes buttons | |
| Under the video | "Remix" pill next to Subscribe (82 x 36, white 10 %); 4 icon buttons in the player bar (48 x 40 each, 192 px); "All comments" filter (144 x 32) above comments | |
| Studio dashboard | Top bar stat strip (same as YouTube, 263 x 40); sidebar links **Daily Ideas, Thumbnail Preview, More Tools** (239 x 40 rows, 20 px icons, Studio's own style); **"Channel Audit" button** top right (126 x 34, radius 12); card **"Optimize your latest video"** 394 x 421 (title 18 / 500, thumbnail 360 x 203, title 16 / 500, meta 14 muted, "Optimize" pill 80 x 36 `#1E212B`) | |
| Studio video edit page | vidIQ draws its panels inside its own extension frame there; Claude in Chrome is not allowed to read another extension's frame, so it **could not be measured**. Use FEATURES.md section F (content list) and a screenshot side by side when the Week 3 ticket starts. | |

## 8. Same for every page

- Loading: grey skeleton bars in the card colour + one step lighter, radius 16 (vidIQ shows 22 px bars 70 px apart).
- Pills are full round; cards radius 16; inputs radius 12; nav items and sub-tabs radius 8.
- 16 px between cards; 24 px inside cards; 16 px page side padding inside main.

## 9. How to check (the "done" test)

Open vidIQ and youtubeIQ at the same 1440 x 900 size. For each page in section 4, measure the boxes in this file on both and write a table "vidIQ | ours | diff". Pass = every size within 2 px and every listed part present, with only the brand differences from section 1 and 2.
