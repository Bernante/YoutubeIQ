# Layout check: vidIQ vs youtubeIQ (ticket 11)

Checked 2026-12-07 at **1440 x 900**, LAYOUT.md section 9. The vidIQ column is the measurement in `docs/LAYOUT.md` (taken the same day at the same size). The ours column was measured from the running app in headless Chrome (`getBoundingClientRect`, 1440 x 900, scale 1), with real data. Sizes are width x height; positions are x / y in the window.

Pass rule: every size within 2 px. **Result: every measured size passes (largest diff 0 px).** Parts not built yet or built differently are listed at the end.

## App shell (section 3)

| Part | vidIQ | ours | diff |
|---|---|---|---|
| Icon rail width | 64 | 64 | 0 |
| Sidebar x / width | 64 / 255 | 64 / 255 | 0 |
| Sidebar left radius | 24 | 24 | 0 |
| Nav item | 222 x 36 | 222 x 36 | 0 |
| Pill buttons | 214 x 32 | 214 x 32 | 0 |
| Account row height | 33 | 33 | 0 |
| Main area x | 320 | 320 | 0 |
| Top bar height | 70 | 70 | 0 |
| Page title x / y, size | 340 / 17, 24 px | 340 / 17, 24 px | 0 |

## Research: Videos tab (sections 5, 5a)

| Part | vidIQ | ours | diff |
|---|---|---|---|
| Search box | 672 x 46, centred, radius 12 | 672 x 46, centred (x 544-1216), radius 12 | 0 |
| Tabs row y / height | 86 / 36 | 86 / 36 | 0 |
| Active tab line | 2 px at y 120 | 2 px at y 120 | 0 |
| Content left x | 336 | 336 | 0 |
| Filter chip row y | 140 | 140 | 0 |
| Chip height | 32 | 32 | 0 |
| Grid y | 200 | 200 | 0 |
| Columns | 4 | 4 | 0 |
| Card | 257 x 294 | 257 x 294 | 0 |
| Card gap | 16 | 16 (card 2 at x 609) | 0 |
| Thumbnail | 243 x 137 | 243 x 137 | 0 |
| Outlier badge height | 22 | 22 | 0 |
| More button | 24 | 24 | 0 |

## Research: Shorts tab (5c)

| Part | vidIQ | ours | diff |
|---|---|---|---|
| Grid y | 200 | 200 | 0 |
| Columns | 5 | 5 | 0 |
| Card | 202 x 485 | 202 x 485 | 0 |
| Card gap | 18 | 18 (card 2 at x 556) | 0 |
| Thumbnail | 190 x 317 | 190 x 317 | 0 |
| Badge / VPH pill height | 22 / 22 | 22 / 22 | 0 |
| More button | 24 | 24 | 0 |

## Research: Keywords tab (5b)

| Part | vidIQ | ours | diff |
|---|---|---|---|
| Sub-tabs y / height / radius | 138 / 36 / 8 | 138 / 36 / 8 | 0 |
| Filter chips y | 192 | 192 | 0 |
| Table y | 242 | 242 | 0 |
| Header / body row height | 44 / 44 | 44 / 44 | 0 |
| Column widths | 32, 310, 178, 162, 127, 196, 83 | 32, 310, 178, 162, 127, 196, 83 | 0 |

## Other Research tabs and the video window

| Part | vidIQ | ours | diff |
|---|---|---|---|
| For You mini thumbnail | 200 x 113 | 200 x 113 | 0 |
| Channels card | 352 x 88, 3 columns, gap 16 | 352 x 88, 3 columns, gap 16 | 0 |
| Channels avatar | 56 x 56 | 56 x 56 | 0 |
| Track pill height | 25 | 25 | 0 |
| Thumbnails card | 257 x 294 | 257 x 294 | 0 |
| Video window width | 800 | 800 | 0 |
| Player | 420 x 236 | 420 x 236 | 0 |
| Stat tile | 140 x 109 | 140 x 109 | 0 |
| Quick Action tile | 240 x 123 | 240 x 123 | 0 |
| Close button | 32 | 32 | 0 |
| Channel pills height | 28 | 28 | 0 |

## Competitors (section 6)

| Part | vidIQ | ours | diff |
|---|---|---|---|
| Left column x / width | 336 / 746 | 336 / 746 | 0 |
| Right column x / width | 1098 / 320 | 1098 / 320 | 0 |
| First card y | 86 | 86 | 0 |
| Dropdown pill height | 42 | 42 | 0 |
| Top video rows | 70 apart | 70 apart | 0 |
| Search input height / radius | 46 / 12 | 46 / 12 | 0 |
| Channel Stats rows | 44 | 44 | 0 |

## Known differences (on purpose or for later tickets)

- Brand: mint / amber / soft red instead of blue / purple / red, Space Grotesk titles, Inter text, Lucide icons, own name and mark (sections 1, 2).
- The video window is 792 px tall, not 812: our views chart sits under the stat tiles (5g asks for it) and the dialog scrolls past 92 % of the window height.
- Filter chips have no dropdown arrow, like vidIQ's. Only chips with a value are filled; vidIQ fills its first chip.
- The card "more" button opens the video on YouTube (our only per-card action for now).
- Add competitors card: no "Select all" checkbox yet (there is no bulk action to select for). Remove and the tags CSV sit on each channel row.
- Coming soon until their tickets: New Chat, Feed, Optimize, Race to 4K, Keywords data (08), channel search and Breakout (10), Compare Performance and weekly Channel Stats (04), Remix / Find similar actions (AI tickets), Similar thumbnails.
- Channels tab shows our tracked channels meanwhile, with a "Tracked" pill in the Track pill's place.

## Most Viewed (ticket 07, 2026-12-17)

vidIQ's tool opens in a 1,517 px wide window inside YouTube, ours fills the page, so widths differ by design. vidIQ's numbers are read from the screenshot `extension-live2/YT-15_MostViewed.jpg` (about 1 px accuracy).

| | vidIQ | ours (1440 x 900) | diff |
|---|---|---|---|
| Cards per row | 3 | 3 | 0 |
| Card width | 377 | 352 | -25 (narrower page) |
| Gap between cards | 15 | 16 | +1 |
| Thumbnail | 16:9, views + VPH pills bottom left, length bottom right | same | |
| Search box height | 42 | 42 | 0 |
| Under the thumbnail | title (2 lines), channel • age | same | |

## Channel Settings (vidiq-data 10)

Checked 2026-12-19 at **1426 x 788** against app.vidiq.com/channel-settings, same day, same size (`getBoundingClientRect`).

| Part | vidIQ | ours | diff |
|---|---|---|---|
| YouTube card x / y / size | 377 / 86, 992 x 149 | 377 / 86, 992 x 148 | 1 |
| Instagram card y / size | 283, 992 x 173 | 282, 992 x 172 | 1 |
| Card title x / y, size | 402 / 111, 21 px 660 | 401 / 110, 21 px 660 | 1 |
| Channel picture | 414 / 160, 32 x 32 | 413 / 160, 32 x 32 | 1 |
| Buttons y / height, right edge | 158 / 36, 1332 | 158 / 36, 1332 | 0 |
| Button widths | 127, 157, 174 | 134, 165, 182 | +7/+8: vidIQ's font is not loaded yet (ticket 16) |
| Add Channel dialog | 533 / 267, 360 x 254 | 533 / 268, 360 x 252 | 2 |
| Dialog option text x | 614, 603 | 613, 605 | 2 |
