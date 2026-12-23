/** What the Optimize page shows of the loaded list; it never asks YouTube. */
export type Picked = { tab: 'long' | 'short'; show: 'all' | 'public' | 'drafts'; sort: 'newest' | 'views' | 'score'; q: string };

type Row = { type: Picked['tab']; visibility: string; title: string; views: number; titleScore: { score: number } };

/** `videos` come newest first. Drafts: everything that isn't public. */
export function pickVideos<T extends Row>(videos: T[], { tab, show, sort, q }: Picked): T[] {
  const words = q.toLowerCase().split(/\s+/);
  const found = videos.filter((v) => v.type === tab && (show === 'all' || (v.visibility === 'public') === (show === 'public'))
    && words.every((w) => v.title.toLowerCase().includes(w)));
  if (sort === 'views') found.sort((a, b) => b.views - a.views);
  if (sort === 'score') found.sort((a, b) => a.titleScore.score - b.titleScore.score); // the weakest title is the first to fix
  return found;
}

/** Videos, or Shorts on a channel that has only those. */
export const firstTab = (videos: Pick<Row, 'type'>[]): Picked['tab'] => (videos.length && videos.every((v) => v.type === 'short') ? 'short' : 'long');
