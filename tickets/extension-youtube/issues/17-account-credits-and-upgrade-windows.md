# 17: Account, credits and upgrade windows in the extension

**What to build:** everything in vidIQ's extension that shows the account, its plan and its credits. Upgrade buttons open our Plans page; paying stays on vidIQ's site.

**Blocked by:** 01, 08.

**Status:** ready-for-agent

Seen live 2026-12-20 (extension 3.251.0, Free account): the popup shows the plan name under the logo ("Basic"), "Channel: Agent Desk", the email with "Log Out", and BILLING in the footer.

- [ ] Plan name in the popup and toolbar menu; a click opens our Plans page.
- [ ] Credits left with a bar, Refresh and Upgrade in the toolbar menu (numbers from `/api/vidiq/credits`).
- [ ] Channel switcher with "Upgrade to connect"; the "This channel isn't connected" window and its banner on the video page.
- [ ] Locked state in the AI Coach panel and the upgrade window, shown exactly when vidIQ shows them for the account's plan.
- [ ] Signed out: the popup's log in / sign up view. Open vidIQ's live in a signed-out browser first (ask the user: it signs them out).

## vidIQ features to match

- PO-02 Popup plan badge (upsell click)
- PO-10 Popup login / sign up (logged out)
- PO-39 Upsell routing (billing modal vs /plans tab)
- YT-05 Credits balance in toolbar menu
- YT-07 Channel switcher / connect-channel gate
- YT-10 Connect-channel prompt (YouTube)
- YT-18 AI Coach limit / upgrade / connect-channel banners
- YT-51 Account switcher badge
- YT-76 Watch-page connect-channel banner (after web login)
- YT-84 In-page Boost checkout iframe (YouTube)
- YT-85 Upgrade / Max upsell modal
