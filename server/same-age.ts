import { viewsAt } from './best-time.ts';
import { MEDIAN_OF } from './outliers.ts';

/** With fewer videos to compare with, chance decides. */
export const MIN_COMPARED = 5;

type Counted = { id: string; publishedAt: string; isShort: boolean; likelyAd: boolean };
/** A video's views at our checks, oldest first. */
type Counts = { at: number; views: number }[];

/** The videos of its channel that one is compared with at the same age: the 9 of its kind that came out before it. */
export const earlier = <V extends Counted>(videos: V[], than: Counted): V[] => videos
  .filter((v) => v.id !== than.id && v.isShort === than.isShort && !v.likelyAd && Date.parse(v.publishedAt) <= Date.parse(than.publishedAt))
  .sort((a, b) => Date.parse(b.publishedAt) - Date.parse(a.publishedAt)).slice(0, MEDIAN_OF - 1);

/** Our checks of a channel's videos (`viewChecks` of tracker.ts) as `Counts`. */
export function countsIn(checks: Map<string, { takenAt: string; views: number }[]>): (id: string) => Counts {
  const counts = new Map([...checks].map(([id, all]) => [id, all.map((c) => ({ at: Date.parse(c.takenAt), views: c.views }))]));
  return (id) => counts.get(id) ?? [];
}

/** What `videos` had when they were `age` old, those we counted then. The older a video, the slower its views grow, so the further apart two checks may be. */
export const viewsAtAge = (videos: Counted[], countsOf: (id: string) => Counts, age: number): number[] =>
  videos.flatMap((v) => viewsAt(countsOf(v.id), Date.parse(v.publishedAt) + age, age / 4) ?? []);
