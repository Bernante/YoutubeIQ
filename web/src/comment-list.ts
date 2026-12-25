import type { InboxComment, ReplyTemplate } from '../../server/comments.ts';

/** What the Comments page shows of the loaded comments; it never asks YouTube. `words`, `without`: phrases with commas between. */
export type Filter = { unanswered: boolean; questions: boolean; replies: 'any' | 'with' | 'without'; words: string; without: string; author: string; subscribers: number };
export const NO_FILTER: Filter = { unanswered: false, questions: false, replies: 'any', words: '', without: '', author: '', subscribers: 0 };

type Row = Pick<InboxComment, 'text' | 'author' | 'authorChannelId' | 'subscribers' | 'replyCount'> & { replies: { authorChannelId: string | null }[] };

/** `mine`: I answered it. `own`: I wrote it. `unknown`: YouTube sent only some of its replies, none of them mine. */
export function answerOf(c: Pick<Row, 'authorChannelId' | 'replyCount' | 'replies'>, me: string): 'mine' | 'own' | 'unknown' | 'none' {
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

const phrases = (text: string) => text.toLowerCase().split(',').map((p) => p.trim()).filter(Boolean);

export function pickComments<T extends Row>(comments: T[], f: Filter, me: string): T[] {
  const words = phrases(f.words), without = phrases(f.without), author = f.author.trim().replace(/^@/, '').toLowerCase();
  return comments.filter((c) => {
    const text = c.text.toLowerCase();
    return (!f.unanswered || /none|unknown/.test(answerOf(c, me))) && (!f.questions || isQuestion(c.text))
      && (f.replies === 'any' || (c.replyCount > 0) === (f.replies === 'with'))
      && (!words.length || words.some((w) => text.includes(w))) && !without.some((w) => text.includes(w))
      && c.author.toLowerCase().includes(author)
      && (!f.subscribers || (typeof c.subscribers === 'number' && c.subscribers >= f.subscribers));
  });
}

/** The templates that suit comments under all of `videos`. */
export const templatesFor = (templates: ReplyTemplate[], videos: (string | null)[]) => templates.filter((t) => t.videoId === null || videos.every((v) => v === t.videoId));
