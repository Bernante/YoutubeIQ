import type { RepliesAnswer } from '../../server/ai-tools.ts';
import type { LabelledComment } from '../../server/comment-insights.ts';
import { answerOf, MOODS, TOPICS, type Mood, type Topic } from '../../server/comment-text.ts';

/** What the list under the insights shows. `by`: one commenter, by their channel. */
export type Pick = { kind: 'all' | 'picks' | 'questions' } | { kind: 'mood'; mood: Mood } | { kind: 'topic'; topic: Topic } | { kind: 'by'; author: string; name: string };
export const samePick = (a: Pick, b: Pick) => JSON.stringify(a) === JSON.stringify(b);

const FAME = 1_000, REGULAR = 3, NOTABLE = 5;

/** The comments behind a label. Unanswered questions: YouTube sends 5 replies at most, so one with more may have mine among the others. */
export function behind(comments: LabelledComment[], pick: Pick, me: string): LabelledComment[] {
  switch (pick.kind) {
    case 'all': return comments;
    case 'picks': return comments.filter((c) => c.pick !== null && !/mine|own/.test(answerOf(c, me))).sort((a, b) => a.pick! - b.pick!);
    case 'questions': return comments.filter((c) => c.topic === 'question' && /none|unknown/.test(answerOf(c, me)));
    case 'mood': return comments.filter((c) => c.mood === pick.mood);
    case 'topic': return comments.filter((c) => c.topic === pick.topic);
    case 'by': return comments.filter((c) => c.authorChannelId === pick.author);
  }
}

export function titleOfPick(pick: Pick): string {
  switch (pick.kind) {
    case 'all': return 'All scanned comments';
    case 'picks': return 'Top picks';
    case 'questions': return 'Unanswered questions';
    case 'mood': return MOODS[pick.mood];
    case 'topic': return TOPICS[pick.topic];
    case 'by': return `Written by ${pick.name}`;
  }
}

/** How often each of `keys` came up, with its share in whole percent. */
export function shares<K extends string>(keys: K[], found: K[]): { key: K; count: number; percent: number }[] {
  return keys.map((key) => { const count = found.filter((f) => f === key).length; return { key, count, percent: found.length ? Math.round((100 * count) / found.length) : 0 }; });
}

export type Commenter = { author: string; name: string; subscribers: number | null; comments: number };
/** Who to know: commenters with at least 1,000 subscribers or 3 comments here, the biggest channels first. */
export function notable(comments: LabelledComment[]): Commenter[] {
  const known = comments.filter((c) => c.authorChannelId);
  return [...Map.groupBy(known, (c) => c.authorChannelId!)].map(([author, list]) => ({ author, name: list[0].author, subscribers: typeof list[0].subscribers === 'number' ? list[0].subscribers : null, comments: list.length }))
    .filter((c) => (c.subscribers ?? 0) >= FAME || c.comments >= REGULAR).sort((a, b) => (b.subscribers ?? 0) - (a.subscribers ?? 0) || b.comments - a.comments).slice(0, NOTABLE);
}

/** What the drafts learned my way of writing from. */
export function voiceText({ replies, templates }: RepliesAnswer['voice']): string {
  const from = [replies && `${replies} ${replies === 1 ? 'reply' : 'replies'}`, templates && `${templates} ${templates === 1 ? 'template' : 'templates'}`].filter(Boolean).join(' and ');
  return from ? `Written like your last ${from}.` : 'You have no public replies or templates yet, so these are only friendly. They get closer to your own way with every reply you post.';
}
