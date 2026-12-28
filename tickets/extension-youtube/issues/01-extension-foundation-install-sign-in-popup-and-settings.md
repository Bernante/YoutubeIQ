# 01: Extension foundation: install, sign-in, popup and settings

**What to build:** A Chrome extension with a popup (shortcuts to YouTube and youtubeIQ pages, user block), a settings page with search, and a safe link to our server.

**Blocked by:** vercel-supabase 12 (Setup and switch-over).

**Status:** done

- [x] Loads as an unpacked extension with written click-by-click steps; no Web Store needed.
- [x] Pairing: press Connect while signed in to youtubeIQ; the extension gets its own key that can be removed in Channel Settings.
- [x] It asks Chrome only for YouTube and our own address, nothing more.
- [x] Settings: on/off per feature by category (toolbar, video page, channel page, comments, Studio), saved and synced, effective without a reload. (The categories named here have no feature yet, so there is no switch for them: each later ticket adds its own.)
- [x] Server unreachable or signed out: one small notice, YouTube keeps working.
- [x] A shared page helper finds places on YouTube pages and gives up quietly; tested on saved pages.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## Built (2026-12-29, merge `90f7435`)

- **The extension** is the folder `extension/`: our own code, Manifest V3, version 1.0. `npm run build` also builds it into `dist-extension/` and into `youtubeiq-extension.zip`, which the site offers.
- **Page Chrome extension** on the site (`#/extension`, the pill **Install extension**, or the account menu): is it in this browser, **Connect**, the steps to install it and to get a newer version, and what it may do. **Browsers with the extension** with **Remove** stands there and in Channel Settings.
- **Pairing** (`server/extension-keys.ts`, DECISIONS #64): the extension makes a secret and gives our page only its hash; the page swaps that for a code that works once within 2 minutes; the extension swaps code and secret for its key. The database holds only hashes. A key ends with Remove, Disconnect, a new password, an email that may no longer sign in, or 90 days without use. At most 20 for each account.
- **What a key opens:** only the routes in `EXTENSION_MAY` of `server/app.ts`, now one (`GET /api/extension/me`), and ending itself. With a key in a request, a sign-in next to it doesn't count.
- **The key stays in the background worker** (`extension/src/link.ts`). Chrome's storage for it is closed to our own script on YouTube. That script may only ask how the connection stands (`extension/src/messages.ts`).
- **Popup:** channel and account, Disconnect, shortcuts to YouTube, Studio and youtubeIQ, and a line when there is a newer version. **Settings page** with a search and three switches: connection notice, YouTube shortcuts, youtubeIQ shortcuts.
- **On YouTube:** only the small notice in the top bar when the extension isn't connected or youtubeIQ can't be reached, with a × to hide it. Our server is asked at most every 30 minutes, not for every page.
- **Page helper** (`extension/src/page.ts`): finds places, waits up to 10 seconds for them, puts ours back when YouTube builds its page anew, skips pages YouTube keeps hidden, and gives up without a word.
- **Routes:** `GET /api/extension`, `POST /api/extension/connect`, `DELETE /api/extension/keys/<id>` (signed in); `POST /api/extension/key` (code and secret); `GET /api/extension/me`, `DELETE /api/extension/key` (key). Table `extension_keys`: migration 037.

### What the manifest asks Chrome for, and why

| Asked for | Why |
|---|---|
| `storage` | the key, what we last knew of the connection, and the settings |
| Our own address (`host_permissions`) | the background worker asks our server |
| `https://www.youtube.com/*` (`content_scripts`) | our script on YouTube's pages |
| Our own start page may talk to it (`externally_connectable`) | the Connect button; no other page and no other extension |

Not asked for: tabs, history, cookies, scripting, other websites, YouTube Studio (it comes with its first ticket).

### Left out, with the reason

- PO-02, PO-09 and PO-36's tracking, OS-50 (the hidden bridge to vidIQ's web app), Billing in PO-12: only for vidIQ (DECISIONS #31).
- PO-06: vidIQ's popup shows that message only after a change of language. Ours says things in place.
- PO-08's channel selector: an account has one channel (DECISIONS #48).
- PO-13 and PO-15: one long page with groups, as seen live, not the sidebar of categories.
- PO-19 to PO-23, PO-27, PO-28: switches of features that don't exist yet. They come with their tickets.
- BG-40: nothing to clean up or keep awake. Chrome starts the worker when it is needed.

### Known limits

- Loaded from a folder, Chrome doesn't update it by itself: the popup says when there is a newer version, and I follow 5 short steps.
- After Remove on the site, the notice on YouTube can come up to 30 minutes later. The key itself is refused at once.
- Opened while signed out, `#/extension` is lost at the sign-in; the steps say how to go on.
- A key made with a stolen sign-in outlives that sign-in, as with connected apps (DECISIONS #62). It stands in the list, and today it can only read the email and channel.

### Checked

- 909 tests, 41 of them new (`extension/test/`, `test/extension-keys.test.ts`, one in `test/look.test.ts`), types of both parts, build, and the zip with `unzip` on GitHub.
- Refused in the tests: no key, a wrong, removed and expired one, another account's, every route that isn't the extension's, messages from other websites, from YouTube, from a frame, from shared pages of our own address and from other extensions, and a code the extension didn't ask for.
- In Chromium 153 on the laptop, in a temporary profile, with a local youtubeIQ: loading it, connecting, the popup, the settings, the notice on the real YouTube (signed out, 1440 and 800 px wide), moving to another page there, a switch working in an open tab, removing on the site, the server gone. Our script on YouTube can't read the key.
- Install page and settings at 1440 and 390 px wide.
- On the preview with its real database: the whole pairing, the refusals and Disconnect. On the live site: 200, the zip, the refusals, and the live extension talking to the live start page.
- A security pass and a review against this ticket and the repo's rules; the findings are fixed or stand under "Known limits".
- **Not checked:** the owner's own Chrome, connecting on the live site itself (it needs a sign-in), settings synced between two computers, and YouTube while signed in to it.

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
