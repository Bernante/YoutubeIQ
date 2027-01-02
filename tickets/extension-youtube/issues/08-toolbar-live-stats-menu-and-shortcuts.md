# 08: Toolbar: live stats, menu and shortcuts

**What to build:** Stats bar with a hover chart, youtubeIQ menu, tools window, and links in YouTube's left menu and Create menu.

**Blocked by:** 01 (Extension foundation), your-channel 07 (Real-time stats).

**Status:** done

- [x] Shows the numbers chosen in Real-time stats; hover opens the chart.
- [x] Menu: Feed, Competitors, Most Viewed, Channel audit, Keywords, Daily Ideas, Coach, Settings.
- [x] Tools open our pages in a window over YouTube; Escape closes it.
- [x] New Feed cards show as a number on the menu button.
- [x] Left-menu links can be switched one by one; Create menu gets links to our own pages.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2027-01-02, merge `47ba00f`)

- **A dark bar at the top right of every YouTube page** (version 1.7): the numbers I chose in Real-time stats, exact or rounded as chosen there. Point at one (or use the keyboard): its chart, what it covers, and the videos most of it came from. A number that isn't known shows a dash and says why. In windows of 1,000 px or less only the menu button stays.
- **The IQ button with our menu:** Feed, Competitors, Most Viewed, Channel Audit, Keywords, Daily Ideas, AI Coach, Settings (of the extension). Its amber number is how many Feed cards came since I last looked at the Feed.
- **Tools open in one window over YouTube,** the next tool in the same window. Escape closes it, except while something in it is open or a text I typed would be lost.
- **Links in YouTube's menu on the left,** each with its own switch: Daily Ideas, Keywords and Competitors are on, Feed, Most Viewed, Channel Audit and AI Coach off.
- **Links in YouTube's Create menu:** Daily Ideas, Title Generator, Script Writer, New draft, with one switch.
- **Cost:** no YouTube units. All tabs share one answer for 5 minutes; a tab I don't look at asks nothing.
- **Code:** `GET /api/extension/toolbar` and `POST /api/feed/seen` (`newCards` and `see` in `server/feed.ts`), `extension/src/toolbar.ts` (the bar), `menu-links.ts` (YouTube's menus), `tools.ts` (the pages), `tool-window.ts` (the window), `closeWithEscape` in `web/src/extension-link.ts`. No migration. Rules: DECISIONS #71.

### Known limits

- The numbers and the count can be some minutes old. After connecting another account, a YouTube tab that was open already can show the earlier numbers for up to 5 minutes.
- "New" counts for the channel, as dismissing a card does: what one account saw is not new for another one of the same channel.
- Escape leaves the window open while any larger text box in it has text. Its own X closes it always.
- YouTube's narrow menu of icons on the left gets no links.

### Checked

- 1,110 tests, 25 of them new (`test/extension-toolbar.test.ts`, `test/escape.test.ts`, `extension/test/toolbar.test.ts`, `extension/test/tools.test.ts`, two in `link.test.ts`), types of both parts, and the build.
- In Chromium on the laptop, signed out, on the real YouTube with made-up numbers: the bar at 1440, 1250, 1100 and 760 px, light and dark, a chart, the menu, the window with the Feed and then Keywords, Escape, the count gone after the Feed, and the links on the left on the home page and next to a video.
- The Create menu is only there for who is signed in. YouTube's own code built one for the test, with made-up entries: ours stood under them, and not in another menu of YouTube in the same box.
- Two reviews; their findings are fixed or stand under "Known limits".
- **Not checked:** YouTube while signed in (also the real Create menu), the owner's own Chrome, and the bar against the live site with real numbers, because it needs a sign-in.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- PO-29 Options: Sidebar shortcuts (YouTube home + Studio)
- YT-04 vidIQ toolbar menu (logo button)
- YT-12 Tools modal (full-screen vidIQ tools)
- YT-52 vidIQ items in YouTube Create menu
- YT-54 Left guide (sidebar) shortcuts
