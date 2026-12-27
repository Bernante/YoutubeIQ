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
/** What only I can fill in, in a draft of the AI: [[which plan]]. */
export const GAP = /\[\[[^\]]*\]\]/g;
/** Not ready to go out: a name or a gap is not filled in. */
export const hasPlaceholder = (text: string) => text.search(PLACEHOLDER) >= 0 || text.search(GAP) >= 0;

type Answerable = { authorChannelId: string | null; replyCount: number; replies: { authorChannelId: string | null }[] };
/** `mine`: I answered it. `own`: I wrote it. `unknown`: YouTube sent only some of its replies, none of them mine. */
export function answerOf(c: Answerable, me: string): 'mine' | 'own' | 'unknown' | 'none' {
  if (c.authorChannelId === me) return 'own';
  if (c.replies.some((r) => r.authorChannelId === me)) return 'mine';
  return c.replyCount > c.replies.length ? 'unknown' : 'none';
}

/** English sentences that ask without a question mark. */
const ASKS = /(^|[.!,\n]\s*)((how|what|why|when|where|who|which) (do|does|did|is|are|was|were|can|could|should|would|will|much|many|long|to|about|if)|(can|could|would|will|do|does|did|should|is|are) (you|i|we|it|this|that|these|there|they|he|she|someone|anyone))\b/i;
export function isQuestion(text: string): boolean {
  const words = text.replace(/https?:\/\/\S+/g, '');
  return /[?？؟]/.test(words) || ASKS.test(words);
}

/** How many of the newest comments one scan reads. All go into one question, whose answer must fit the AI's 3 minutes. */
export const SCAN_SIZES = [50, 100, 200] as const;
export const MOODS = { positive: 'Positive', neutral: 'Neutral', negative: 'Negative' } as const;
export const TOPICS = {
  question: 'Questions', request: 'Requests', correction: 'Corrections', criticism: 'Criticism', business: 'Business', praise: 'Praise', spam: 'Spam', other: 'Other',
} as const;
export type Mood = keyof typeof MOODS;
export type Topic = keyof typeof TOPICS;
/** The tones of a reply; without one, each of the 3 drafts has its own. */
export const TONES = ['warm', 'helpful', 'playful', 'short', 'professional'] as const;
export const REPLIES = 3;
/** Earlier drafts a new question may name, so they don't come again. */
export const MAX_AVOID = 12;
