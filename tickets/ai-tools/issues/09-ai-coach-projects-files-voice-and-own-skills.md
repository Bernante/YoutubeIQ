# 09: AI Coach: projects, files, voice and own skills

**What to build:** Folders, search, rename, delete, share a read-only link; attach files and pictures; dictation; custom skills.

**Blocked by:** 08 (AI Coach).

**Status:** done

- [x] Projects and Recents in the sidebar; search in titles and messages.
- [x] Attach text, PDF, Word, Excel and pictures up to 20 MB; kept 30 days.
- [x] Dictation uses the browser's speech recognition; hidden where it does not exist.
- [x] Skills: name up to 80, description 240, instructions 12,000 characters; on/off; previous versions.
- [x] Shared links are off until made, show only that chat, and can be switched off.
- [ ] Connections to other apps (Notion, Gmail, Airtable) are off in vidIQ too: ask the owner which, if any, before building one. **None built, on purpose:** each one needs a new account key and a consent of the owner, and nobody has asked for one. A file from any of these apps can be attached instead.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- Conversations, folders (Projects), search, share (web report)
- Attachments and image edits (web report)
- Custom skills (web report)
- Connectors (web report)
- YT-20 AI Chat widget settings and hotkey
- YT-21 AI Chat voice input
- YT-22 AI Chat file attachments

## Built (2026-12-27, merge `a110abe`)

- **Your chats** (`web/src/CoachChats.tsx`): Projects and Recents, both beside the chat, not in the app's main menu. Search looks in names, questions and answers. Over an open chat: its project, Rename, Share. Deleting a project keeps its chats, under Recents.
- **Files** (`web/src/read-file.ts`): the browser reads them, so a file of 20 MB never has to be sent (Vercel takes 4.5 MB). Our server gets the text (100,000 characters at most, else the beginning, and the page says so) or a small copy of a picture. Text, CSV, PDF, Word (.docx), Excel (.xlsx), JPG, PNG, WebP, GIF; 5 with one question. They go along with later questions in the same chat too.
- **PDF** is read by Mozilla's `pdfjs-dist` (Apache-2.0), loaded only when a PDF is attached. Word and Excel are read by our own code.
- **30 days:** the content of a file is kept once, in `chat_files`, and goes after 30 days; its name stays in the chat. A question to the AI with a file's text in it is deleted when the answer is there or it is stopped. All files of a channel together: 30 million characters.
- **Pictures** go to Claude on the laptop, as its own pictures (`files` of a question in `server/ai-jobs.ts`). Groq never gets a question with a file.
- **Numbers from a picture** can't be checked by our code. They stay, and the page (the shared one too) says that nobody checked them. All other numbers are checked as before; those in the text of a file count.
- **Dictation** with the browser's own speech recognition, in the browser's language; no button where there is none.
- **My skills** (`web/src/CoachSkills.tsx`): name, when to use it, instructions, on or off, previous versions. At most 5 are on, because all of them go along with every question.
- **Shared link** (`/shared/<43 random characters>`, `server/shared-page.ts`): one plain page without a script, not for search engines. It shows the answers there were when I shared it, until **Update the page**. Answers with my Analytics, or made after I attached a file, are left out until I tick a box. **Switch off** kills the link for good.

Routes: `POST` and `DELETE /api/ai/chat-files`, `GET`, `POST` and `DELETE /api/ai/chat-projects` and `/api/ai/chat-skills` (with `/<id>/versions`), `POST /api/ai/chats/<id>/details`, `POST` and `DELETE /api/ai/chats/<id>/share`; `GET /api/ai/chats?q=&project=`. Migration 030.

**Checked:** 760 tests; the pages at 1440 px and 390 px with stand-in data, with a real PDF and a picture; 12 real Word and Excel files read without leftovers; the new database queries on the real preview database. The laptop's `claude` is refused, so a Sonnet subagent answered one real question with a PDF, a spreadsheet, a picture and a skill: numbers right, the skill and the style guide followed, and a planted "ignore your instructions" in the PDF not obeyed.

**Not checked:** answers and pictures through `claude` on the laptop, dictation with a real microphone (a stand-in only), and the page on the live site itself, because it needs a sign-in.

**Left out:** changing pictures (no free source), PowerPoint, video files, the widget settings and hotkey of YT-20 (they belong to the extension).
