# 14: Dark Mode switch (vidIQ's light look)

**What to build:** the account menu's Dark Mode switch works like vidIQ's: off shows vidIQ's light look, on the dark one, remembered per browser.

**Blocked by:** None.

**Status:** ready-for-agent

- [ ] Measure vidIQ's light colours live (app.vidiq.com, Dark Mode off; ask the user first: it changes their vidIQ setting) or read them from vidIQ's stylesheet.
- [ ] A light set of the `:root` colour variables in `web/src/styles.css`; the switch toggles it; choice kept in localStorage.
- [ ] Every page checked in both looks against vidIQ at 1426x788.

Today the switch shows "on" and can't be turned off (title says so).
