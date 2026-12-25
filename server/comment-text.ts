/** What the server and the Comments page both know of comments. */

/** YouTube's limit for one comment (developers.google.com/youtube/v3/docs/errors, read 2026-12-25). */
export const MAX_COMMENT = 10_000;
/** With a thread YouTube sends this many replies at most; the others must be asked for. */
export const REPLIES_SENT = 5;
/** Units of posting a reply (developers.google.com/youtube/v3/determine_quota_cost, read 2026-12-25). */
const POST = 50;

/** What one reply costs: posting it, and a look at the comment first, which takes more calls when it has many replies. */
export const replyUnits = (replyCount: number) => POST + 1 + (replyCount > REPLIES_SENT ? Math.ceil(replyCount / 100) : 0);

const PLACEHOLDER = /\{\s*(user|channel)[ -]name\s*\}/gi;
/** A template for one commenter. Filled in one go: a name that looks like a placeholder stays as it is. */
export const fillTemplate = (text: string, names: { user: string; channel: string }) => text.replace(PLACEHOLDER, (_, which: string) => names[which.toLowerCase() as keyof typeof names]);
export const hasPlaceholder = (text: string) => text.search(PLACEHOLDER) >= 0;
