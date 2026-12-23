import type { Channels } from './channels.ts';
import type { OutlierSearch } from './outlier-search.ts';

/** What makes a breakout channel; the page writes the same numbers. */
export const BREAKOUT = { underSubscribers: 100_000, score: 5 };

/** Small channels with a strong outlier among the outlier searches of the last 24 hours, strongest first. Asks YouTube for nothing. */
export function createBreakout(deps: { outlierSearch: OutlierSearch; channels: Channels }) {
  return async function breakout() {
    const searches = await deps.outlierSearch.recent(); // oldest first, so the newest numbers win
    const found = new Map(searches.flatMap((s) => s.channels).map((c) => [c.id, c]));
    // No score and not an ad: that search couldn't compare the video, so an older score stands.
    const videos = new Map(searches.flatMap((s) => s.videos).filter((v) => v.outlierScore !== null || v.likelyAd).map((v) => [v.id, v]));
    const best = new Map<string, { id: string; title: string; outlierScore: number }>();
    for (const { id, title, channelId, outlierScore } of videos.values()) {
      if (outlierScore !== null && outlierScore >= BREAKOUT.score && outlierScore > (best.get(channelId)?.outlierScore ?? 0)) best.set(channelId, { id, title, outlierScore });
    }
    const small = [...best].sort(([, a], [, b]) => b.outlierScore - a.outlierScore).flatMap(([id]) => found.get(id) ?? [])
      .filter((c) => c.subscribers !== null && c.subscribers < BREAKOUT.underSubscribers);
    return {
      channels: (await deps.channels.withGrowth(small)).filter((c) => !c.isMine).map((c) => ({ ...c, best: best.get(c.id)! })),
      searches: searches.length,
    };
  };
}
