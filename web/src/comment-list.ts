import { answerOf, isQuestion } from '../../server/comment-text.ts';
import type { InboxComment, ReplyTemplate } from '../../server/comments.ts';

/** What the Comments page shows of the loaded comments; it never asks YouTube. `words`, `without`: phrases with commas between. */
export type Filter = { unanswered: boolean; questions: boolean; replies: 'any' | 'with' | 'without'; words: string; without: string; author: string; subscribers: number };
export const NO_FILTER: Filter = { unanswered: false, questions: false, replies: 'any', words: '', without: '', author: '', subscribers: 0 };

type Row = Pick<InboxComment, 'text' | 'author' | 'authorChannelId' | 'subscribers' | 'replyCount'> & { replies: { authorChannelId: string | null }[] };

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
