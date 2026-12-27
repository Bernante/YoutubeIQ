import type { Card, Feed } from '../../server/feed.ts';
import { OVER, UNDER } from '../../server/feed-rules.ts';
import { longDay, n, noun } from './win.ts';

type Latest = Feed['latest'];
export const VERDICTS = { under: 'Underperforming', average: 'Average', over: 'Overperforming' } as const;

/** Where `times` the usual views stands on a bar of three equal parts, in percent. 3 times and more is the end. */
export function place(times: number): number {
  const part = times < UNDER ? times / UNDER : times <= OVER ? 1 + (times - UNDER) / (OVER - UNDER) : 2 + Math.min(1, (times - OVER) / (3 - OVER));
  return Math.min(98, Math.max(2, (100 * part) / 3));
}

const age = (hours: number) => (hours < 72 ? `${hours} hours` : `${Math.floor(hours / 24)} days`);
/** What the verdict on my latest video rests on, or why there is none. */
export function whyLatest(latest: Latest, when: (iso: string) => string): string {
  if (latest.verdict === null) return latest.note;
  if (latest.verdict === 'early') return `Too early to say: videos are compared from 24 hours after they came out, this one shortly after ${when(latest.readyAt)}.`;
  return `${latest.times}x your usual ${n(latest.usual)} views at the same age (${age(latest.ageHours)}), from ${latest.compared} earlier videos of the same kind.`;
}

/** The heading of a card. */
export function titleOf(card: Card): string {
  switch (card.kind) {
    case 'breakout': return "A competitor's video takes off";
    case 'competitors': return 'Suggested competitors';
    case 'keyword': return 'Trending keyword';
    case 'details': return card.fixes.length > 1 ? 'Add tags and a longer description' : card.fixes[0].kind === 'tags' ? 'Add missing tags' : 'Write a longer description';
    case 'terms': return 'Your top search terms';
    case 'related': return 'Views from related videos';
    case 'milestone': return `Milestone reached: ${n(card.at)} ${noun(card.metric, card.at)}`;
    case 'comments': return card.waiting.length === 1 ? '1 comment waits for your answer' : `${n(card.waiting.length)} comments wait for your answer`;
    case 'recap': return `Your week, ${longDay(card.from)} to ${longDay(card.to)}`;
  }
}

/** My videos with comments that wait, those with the most first. A video YouTube doesn't show any more has no name here. */
export function waitingOn({ waiting, videos }: Pick<Extract<Card, { kind: 'comments' }>, 'waiting' | 'videos'>) {
  return [...Map.groupBy(waiting, (c) => c.videoId)].map(([id, list]) => ({
    id, title: videos.find((v) => v.id === id)?.title ?? 'A video of yours', thumbnail: videos.find((v) => v.id === id)?.thumbnail ?? null,
    count: list.length, asks: list.filter((c) => c.asks).length, newest: list.map((c) => c.on).sort().at(-1)!,
  })).sort((a, b) => b.count - a.count || b.newest.localeCompare(a.newest));
}
