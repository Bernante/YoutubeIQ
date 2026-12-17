import { InputError } from './channels.ts';
import { normalize } from './keywords.ts';
import { matches, outlierScores, type OutlierFilters } from './outliers.ts';
import type { Searches } from './searches.ts';
import { newVideo, type Tracker } from './tracker.ts';
import { YouTubeError, type VideoInfo, type YouTube } from './youtube.ts';

/** How far back vidIQ looks, in months. */
const WINDOW_MONTHS = { video: 6, short: 3 } as const;
type Kind = keyof typeof WINDOW_MONTHS;
const AT_ONCE = 10; // uploads lists asked for side by side

/** The same day `months` earlier, or that month's last day when it is shorter (Aug 31 - 6 months = Feb 28). */
function monthsAgo(now: Date, months: number): string {
  const year = now.getUTCFullYear(), month = now.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(now.getUTCDate(), lastDay))).toISOString();
}

/** Outliers across all of YouTube for a phrase, each video scored against its own channel (vidIQ's Videos and Shorts search). */
export function createOutlierSearch(deps: { youtube: YouTube; searches: Searches; tracker: Tracker; now: () => Date }) {
  const { youtube, searches } = deps;

  /** The channel's newest 50 uploads; none when its list can't be read, so only its own videos go without a score. */
  async function uploadIds(channelId: string): Promise<string[]> {
    try {
      return (await youtube.getUploads('UU' + channelId.slice(2))).filter((u) => u.publishedAt).map((u) => u.videoId);
    } catch (err) {
      if (err instanceof YouTubeError) return [];
      throw err;
    }
  }

  /** Costs 1 unit per 50 videos found, 1 per 50 channels, and per channel 1 for its uploads list + 1 for 50 videos. */
  async function scoreAll(found: VideoInfo[], takenAt: string) {
    const channelIds = [...new Set(found.map((v) => v.channelId))];
    const subscribers = new Map((await youtube.getChannels(channelIds)).map((c) => [c.id, c.subscribers]));
    const ids = new Set<string>();
    for (let i = 0; i < channelIds.length; i += AT_ONCE) {
      for (const list of await Promise.all(channelIds.slice(i, i + AT_ONCE).map(uploadIds))) list.forEach((id) => ids.add(id));
    }
    found.forEach((v) => ids.delete(v.id));
    const others = await youtube.getVideos([...ids]);
    const toVideo = (v: VideoInfo) => newVideo(v, subscribers.get(v.channelId) ?? null, takenAt);
    const videos = found.map(toVideo);
    const scores = outlierScores([...videos, ...others.map(toVideo)]);
    return videos.map((v) => ({ ...v, outlierScore: scores.get(v.id) ?? null }));
  }

  /** Every result for a phrase, scored; kept 24 hours. `match` is YouTube's own order, vidIQ's "Best match". */
  async function results(phrase: string, kind: Kind) {
    const { ids, updatedAt } = await searches.search(`outliers:${kind}:${phrase}`, () => youtube.searchVideos(phrase, {
      regionCode: 'US', relevanceLanguage: 'en', publishedAfter: monthsAgo(deps.now(), WINDOW_MONTHS[kind]),
      ...(kind === 'short' ? { videoDuration: 'short' } : {}),
    }));
    return searches.once(`outliers-scored:${kind}:${phrase}`, async () => {
      const found = new Map((await youtube.getVideos(ids)).filter((v) => !v.upcoming).map((v) => [v.id, v]));
      const ordered = ids.flatMap((id) => found.get(id) ?? []);
      const videos = (await scoreAll(ordered, updatedAt)).filter((v) => v.isShort === (kind === 'short')).map((v, i) => ({ ...v, match: i + 1 }));
      return { videos, updatedAt };
    });
  }

  async function search(raw: string, filters: OutlierFilters, exact: boolean) {
    const phrase = normalize(raw);
    if (!phrase) throw new InputError('Type a phrase to search for.');
    if (!filters.kind) throw new InputError('kind must be video or short');
    const { videos, updatedAt } = await results(phrase, filters.kind);
    const stored = await deps.tracker.storedIds();
    return {
      videos: videos.filter((v) => matches(v, filters) && (!exact || normalize(v.title).includes(phrase)))
        .map((v) => ({ ...v, tracked: stored.has(v.id) })),
      updatedAt, searchesLeft: (await searches.limit()).left,
    };
  }

  return { search };
}
