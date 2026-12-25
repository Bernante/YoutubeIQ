# 13: Comments inbox

**What to build:** Comments page for my channel: list, filters, saved comments, reply templates and replying.

**Blocked by:** 01 (Connect my channel).

**Status:** done

- [x] Filters: unanswered, questions, words, left-out phrases, author, minimum subscribers, has replies.
- [x] Saved comments and templates with {user-name} and {channel name}, for one video or all.
- [x] Reply posts only after I press Reply (51 units, shown: 50 to post, 1 to look first); several selected comments ask once with the full list.
- [x] Commenter's subscriber count next to the name (1 unit per 50 commenters).
- [x] Only the owner can reply.
- [x] Tests at the seam cover the points above; the rows in `docs/PARITY.md` are updated.

## vidIQ features to match

Read these entries first, in `VIDIQ_FEATURES_FULL.md` (web report) and `VIDIQ_EXTENSION_FULL.md` (IDs) of the REA folder named in the spec:

- YT-69 Comments filter tool (watch page)
- YT-70 Commenter subscriber count badge (watch)
- YT-73 Saved comments & templates panel (watch)
- ST-68 Saved comments/drafts counters

## Built (2026-12-25, merge `dc46e59`)

- **Page:** **Comments** under More tools (`#/comments`, `web/src/Comments.tsx`), with Inbox, Saved and Templates, for all videos or one (`?video=<ID>`, `?view=saved|templates`). A video's Overview on Optimize links to its comments, with the number of saved ones and templates.
- **Inbox:** 100 comments at a time, newest first, with each commenter's subscribers ("hidden" or "not known" when YouTube gives no number), the replies, and "Show all replies". Filters: unanswered, questions (a question mark, or an English sentence that starts like a question), replies, words, left-out words, author, least subscribers. They work on the loaded comments (`web/src/comment-list.ts`) and cost nothing. When YouTube sent only some replies of a long thread, it stays under Unanswered and the page says why.
- **Replying:** one reply on the owner's click, with its price on the button. Several at once: one text for all, a list of every reply as it goes out with the total price, one confirm, then one by one; it stops at the first fault and says which went out. 50 at most in one go.
- **Never twice:** the reply is written down first (`sent_replies`), so two clicks or two windows can't both post. Then YouTube is asked for the replies that are there: the same text is not posted again, and an answer of mine the page didn't show is shown first. When YouTube's answer gets lost, nothing more goes to that comment for 10 minutes unless the reply is found.
- **Saved comments** keep only their ID; the text is read anew when the list opens, and one that is gone is named. **Templates** are for all videos or one, with `{user-name}` and `{channel name}`, filled in one go; a text with a placeholder left is refused. Both belong to the channel they were made for (`channel_id`).
- **Routes** (`server/comments.ts`; POST and DELETE only for the owner): `GET /api/comments` (`?video=`, `?pageToken=`), `GET /api/comments/kept` (saved IDs and templates, free), `GET|POST|DELETE /api/comments/saved`, `POST /api/comments/templates[/<id>]`, `DELETE /api/comments/templates/<id>`, `GET /api/comments/<id>/replies`, `POST /api/comments/<id>/reply` with `{ text, seen: [<IDs of the replies shown>] }`.
- **Prices** (Google's page, read 2026-12-25): comments 1 unit per 100, subscribers 1 per 50 commenters (kept a day), a reply 50, plus 1 to look first (2 or more for a thread with over 5 replies).
- **Without a Google connection** public comments still show, with "You can't reply yet" and the link to connect.
- **Left out:** the profanity filter (not in this ticket's boxes), comments YouTube holds for review (YouTube Studio), AI replies (ai-tools 12), the parts on YouTube's own pages (extension-youtube 11).
- **Rules:** DECISIONS #47. Migration 022.
- **Checked:** 646 tests; the page in a browser at 1440 px and phone width with a stand-in Google (one reply, five at once with a fault in the middle, saving, templates, no connection); reading on the Vercel preview with the real YouTube (16 comments of Agent Desk, all with a subscriber count).
- **Not checked:** the page on the live site itself, because it needs a sign-in, and a reply with the real YouTube: no session ever posts one.
