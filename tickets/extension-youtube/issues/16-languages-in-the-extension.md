# 16: Languages in the extension

**What to build:** the extension in 26 languages, with vidIQ's pickers. The words come from vidiq-data 18.

**Blocked by:** 01, 08, vidiq-data 18.

**Status:** ready-for-agent

Seen live 2026-12-20 (extension 3.251.0): the popup has a small picker top right (globe, "English"); Extension Settings starts with a "Language" row. Both list 26: English, العربية, Čeština, Dansk, Deutsch, Español, Français, עברית, हिन्दी, Bahasa Indonesia, Italiano, 日本語, 한국어, Norsk bokmål, Nederlands, Polski, Português, Română, Русский, Svenska, ไทย, Türkçe, Українська, Tiếng Việt, 简体中文, 繁體中文.

- [ ] Picker in the popup, in Extension Settings and in the YouTube toolbar menu; one choice for all three, remembered, effective without a reload.
- [ ] First start in the browser's own language, with "Switch to English" and the badge on the icon.
- [ ] Arabic and Hebrew read from right to left.
- [ ] "Language changed" message with "Report a translation issue" (ours goes to the team's Telegram group).

## vidIQ features to match

- PO-03 Popup language switcher
- PO-04 Auto-switched language coachmark
- PO-05 Translation feedback dialog (popup + options)
- PO-17 Options header language picker + 'Personalize your experience' intro
- PO-18 Options language toast
- YT-06 UI language switcher + translation issue report (YouTube menu)
- BG-34 Language badge + auto-open popup
- BG-35 UI language catalogs (24 locales; 26 on 2026-12-20)
