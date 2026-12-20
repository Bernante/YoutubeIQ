# 18: youtubeIQ in vidIQ's languages

**What to build:** the account menu's language list works like vidIQ's: pick a language and every page changes to it, remembered per browser.

**Blocked by:** None. Best after the feature tickets: every new page adds words to translate.

**Status:** ready-for-agent

Seen live 2026-12-20: the menu's "English" row opens a list of 15: English, Deutsch, Español, Français, हिन्दी, Italiano, 日本語, 한국어, Polski, Português, Русский, Türkçe, Tiếng Việt, 简体中文, 繁體中文. The extension has 26 (extension-youtube 16).

- [ ] The list in the account menu, in vidIQ's order, with the current one marked (today it holds only English).
- [ ] Every text in `web/src` comes from one word list per language; a missing word shows in English. Numbers and dates follow the language.
- [ ] Our own translations, not vidIQ's word files (DECISIONS #13: no vidIQ code or files).
- [ ] A test that no language has an unknown or empty word.
- [ ] Server messages and Telegram stay in English (say so in PARITY.md).
