# 01: Extension foundation: install, sign-in, popup and settings

**What to build:** A Chrome extension with a popup (shortcuts to YouTube and youtubeIQ pages, user block), a settings page with search, and a safe link to our server.

**Blocked by:** vercel-supabase 12 (Setup and switch-over).

**Status:** ready-for-agent

- [ ] Loads as an unpacked extension with written click-by-click steps; no Web Store needed.
- [ ] Pairing: press Connect while signed in to youtubeIQ; the extension gets its own key that can be removed in Channel Settings.
- [ ] It asks Chrome only for YouTube and our own address, nothing more.
- [ ] Settings: on/off per feature by category (toolbar, video page, channel page, comments, Studio), saved and synced, effective without a reload.
- [ ] Server unreachable or signed out: one small notice, YouTube keeps working.
- [ ] A shared page helper finds places on YouTube pages and gives up quietly; tested on saved pages.
- [ ] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- PO-01 Toolbar popup shell
- PO-06 Popup toast notifications
- PO-07 Popup YouTube Shortcuts group
- PO-08 Popup vidIQ Shortcuts + channel selector
- PO-09 Popup link click behaviour + tracking
- PO-11 Popup user block + Log Out
- PO-12 Popup footer links
- PO-14 Settings storage model (vidiq_options)
- PO-15 Options redesign: category sidebar
- PO-16 Options redesign: settings search
- PO-19 Options: Toolbar group (Toolbar Stats Dropdown, Filters Button)
- PO-20 Options: Inline Filters per page
- PO-21 Options: Video Settings (Thumbnail Collections, Subscriber Count, Channel Info on Hover, VPH, Outlier score, Remix Button, Shorts Creation Date)
- PO-22 Options: Watch Page Settings (Remix Button, Video Actions)
- PO-23 Options: Channel Page Settings (Quick channel stats, Header buttons, Analyze button)
- PO-27 Options: Comment Tools (Comment Actions, Reply Actions)
- PO-28 Options: Comment Insights (video / community)
- OS-50 Web app data bridge (hidden bridge.html iframe)
- PO-13 Options page: legacy vs redesign (copy the version seen live 2026-12-20: one long page, "Extension Settings")
- PO-36 Settings change tracking + live sync (the live sync; not the tracking)
- OS-45, OS-46, OS-47, BG-22, BG-23: sign-in shared between the web app and the extension, and signing out of both. Ours is the pairing key above; removing it signs the extension out.
