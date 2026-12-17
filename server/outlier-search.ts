import { InputError } from './channels.ts';
import { normalize } from './keywords.ts';
import { matches, MEDIAN_OF, outlierScores, type OutlierFilters } from './outliers.ts';
import type { Searches } from './searches.ts';
import { isShort, newVideo, type Tracker } from './tracker.ts';
import { YouTubeError, type VideoInfo, type YouTube } from './youtube.ts';

/** How far back vidIQ looks, in months. */
const WINDOW_MONTHS = { video: 6, short: 3 } as const;
type Kind = keyof typeof WINDOW_MONTHS;
/** YouTube's own list of a channel's long videos or Shorts: this + the channel ID without its UC. */
const UPLOADS_LIST = { video: 'UULF', short: 'UUSH' } as const;
const MAX_PAGES = 4; // 200 uploads back: enough for 93% of 253 scored vidIQ results (docs/calibration.md)
const AT_ONCE = 10; // channels read side by side

/** The same day `months` earlier, or that month's last day when it is shorter (Aug 31 - 6 months = Feb 28). */
function monthsAgo(now: Date, months: number): string {
  const year = now.getUTCFullYear(), month = now.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(now.getUTCDate(), lastDay))).toISOString();
}

/** Outliers across all of YouTube for a phrase, each video scored against its own channel (vidIQ's Videos and Shorts search). */
export function createOutlierSearch(deps: { youtube: YouTube; searches: Searches; tracker: Tracker; now: () => Date }) {
  const { youtube, searches } = deps;

  /**
   * The videos each of `wanted` is scored against: the ones just before it in its channel's list. Reads pages until
   * they are all there; one further back than MAX_PAGES is compared with the 10 oldest read. Empty when a page can't be
   * read, so only that channel's videos go without a score.
   */
  async function comparedWith(channelId: string, wanted: string[], kind: Kind): Promise<string[]> {
    const list: string[] = [];
    try {
      let next: string | undefined;
      for (let page = 0; page < MAX_PAGES; page++) {
        const { uploads, next: after } = await youtube.getUploadsPage(UPLOADS_LIST[kind] + channelId.slice(2), next);
        list.push(...uploads.filter((u) => u.publishedAt).map((u) => u.videoId));
        next = after;
        if (!next || wanted.every((id) => list.includes(id) && list.indexOf(id) + MEDIAN_OF <= list.length)) break;
      }
    } catch (err) {
      if (!(err instanceof YouTubeError)) throw err;
      return [];
    }
    return wanted.flatMap((id) => {
      const oldestStart = Math.max(list.length - MEDIAN_OF, 0); // near the end, or not reached: the 10 oldest we have
      const at = list.indexOf(id);
      const from = at < 0 ? oldestStart : Math.min(at, oldestStart);
      return list.slice(from, from + MEDIAN_OF);
    });
  }

  /** Costs 1 unit per 50 channels, 1 to 4 per channel for its uploads list, and 1 per 50 videos compared with. */
  async function scoreAll(found: VideoInfo[], kind: Kind, takenAt: string) {
    const channelIds = [...new Set(found.map((v) => v.channelId))];
    const subscribers = new Map((await youtube.getChannels(channelIds)).map((c) => [c.id, c.subscribers]));
    const ids = new Set<string>();
    for (let i = 0; i < channelIds.length; i += AT_ONCE) {
      for (const list of await Promise.all(channelIds.slice(i, i + AT_ONCE)
        .map((id) => comparedWith(id, found.filter((v) => v.channelId === id).map((v) => v.id), kind)))) list.forEach((id) => ids.add(id));
    }
    found.forEach((v) => ids.delete(v.id));
    const others = (await youtube.getVideos([...ids])).filter((v) => !v.upcoming);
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
      const ordered = [...new Set(ids)].flatMap((id) => found.get(id) ?? []).filter((v) => isShort(v.durationSec) === (kind === 'short'));
      const videos = (await scoreAll(ordered, kind, updatedAt)).map((v, i) => ({ ...v, match: i + 1 }));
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
