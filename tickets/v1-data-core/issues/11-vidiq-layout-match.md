# 11: vidIQ layout match

**What to build:** Rebuild the app shell and the existing pages so their layout matches vidIQ's, using the measured numbers in `docs/LAYOUT.md` (decision 13: vidIQ's layout, our own brand). Pages not built yet get a "coming soon" placeholder in the right place, so later tickets drop into the final structure.

**Blocked by:** 05 (Outliers page). Do it before 07, 08, 09 and 10 so those pages are built inside the new layout. Sections 7, 7b and 7c of LAYOUT.md (Feed, other app pages, extension) are for later tickets, not this one.

**Status:** ready-for-agent

- [ ] Shell per LAYOUT.md section 3: 64 px icon rail, 255 px sidebar (radius 24 on the left), nav items 222 x 36, top bar 70 px with a 24 px page title, main area starting at x 320 at 1440 px wide.
- [ ] Sidebar order per section 4: New Chat, Feed, Optimize, Research, Race to 4K, the two pill buttons, More tools (Competitors, Most Viewed), and the Agent Desk account row at the bottom. Not-built items open a "coming soon" page.
- [ ] Research page per section 5: centred search box, tabs For You / Keywords / Videos / Shorts / Channels / Thumbnails with a 2 px accent line under the active tab. The Outliers page becomes the Videos and Shorts tabs and the Keywords page becomes the Keywords tab. Old routes (`#/outliers`, `#/keywords`) redirect.
- [ ] Videos tab per section 5a: 32 px pill filter chips with popovers (5h) and a Sort chip, 4-column grid of 257 x 294 cards with a 243 x 137 thumbnail, the badge under the thumbnail, a 2-line title and two meta lines.
- [ ] Shorts tab per section 5c: 5-column grid of 202 x 485 cards with a 190 x 317 thumbnail, badge + VPH pill.
- [ ] Outlier badge colour by score per section 5d (grey / mint / amber / soft red), everywhere the badge shows.
- [ ] Video window per section 5g: 800 px dialog, player + 2 x 2 stat tiles, channel row, Quick Actions grid (Open in YouTube and Add as competitor work; the rest "coming soon"), plus our views-over-time chart.
- [ ] For You, Channels and Thumbnails tabs exist with their layout (5, 5e, 5f); content that needs later tickets shows "coming soon".
- [ ] Loading placeholders per section 5h instead of spinners.
- [ ] Existing filters, the "Short" chip, the "Likely ad" chip and the views chart keep working.
- [ ] Keywords tab per section 5b: sub-tabs, chip row and the 44 px-row table shell with the listed columns (filled by ticket 08).
- [ ] Competitors page per section 6: two columns (746 + 320); left column cards Top Videos, Compare Performance ("coming soon" until 04) and Channel Stats; right column Add competitors card. Add one, add many, remove and the tags CSV keep working.
- [ ] Colour roles, type scale and radii per sections 1, 2 and 8, in our brand (mint accent, amber mid score, Space Grotesk titles, Inter text, Lucide icons). No vidIQ logo, icons, images or code.
- [ ] Side-by-side check per section 9 at 1440 x 900 for Research (Videos, Shorts, Keywords) and Competitors: a "vidIQ | ours | diff" table saved in `docs/layout-check.md`, every size within 2 px.
- [ ] All existing tests still pass; tests at the seam cover the old-route redirects.
