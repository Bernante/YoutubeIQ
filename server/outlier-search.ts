import { InputError } from './channels.ts';
import { normalize } from './keywords.ts';
import { matches, MEDIAN_OF, scoreOf, usualViews as usualOf, type OutlierFilters } from './outliers.ts';
import type { Searches } from './searches.ts';
import { VideoNotFoundError } from './tags.ts';
import { isShort, newVideo, type Tracker } from './tracker.ts';
import { YouTubeError, type ChannelInfo, type VideoInfo, type YouTube } from './youtube.ts';

/** How far back a search looks, in months. */
const WINDOW_MONTHS = { video: 6, short: 3 } as const;
type Kind = keyof typeof WINDOW_MONTHS;
/** YouTube's own list of a channel's long videos or Shorts: this + the channel ID without its UC. */
const UPLOADS_LIST = { video: 'UULF', short: 'UUSH' } as const;
const MAX_PAGES = 4; // 200 uploads back: enough for 93% of 253 scored vidIQ results (docs/calibration.md)
/** Where a phrase's scored results are kept: this + kind + phrase. */
const SCORED = 'outliers-and-channels:';
/** A phrase's scored results as they are kept for 24 hours, with the channels they are from. */
type Scored = { videos: (ReturnType<typeof newVideo> & { outlierScore: number | null; match: number })[]; channels: ChannelInfo[]; updatedAt: string };
const AT_ONCE = 10; // channels read side by side
const SIMILAR_TAGS = 3;

/** The same day `months` earlier, or that month's last day when it is shorter (Aug 31 - 6 months = Feb 28). */
function monthsAgo(now: Date, months: number): string {
  const year = now.getUTCFullYear(), month = now.getUTCMonth() - months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(now.getUTCDate(), lastDay))).toISOString();
}

/** What finds videos like this one: its title's words, or one of its first tags (`|` is "or" in YouTube's search). */
function similarPhrase(video: VideoInfo): string {
  const words = (text: string) => normalize(text.replace(/[^\p{L}\p{N}']+/gu, ' ')); // a "-" would leave the next word out
  const texts = [video.title.replace(/#\S+/g, ' '), ...video.tags.slice(0, SIMILAR_TAGS)];
  return [...new Set(texts.map(words).filter(Boolean))].join('|') || words(video.title); // a title of hashtags only
}

/** Outliers across all of YouTube for a phrase, each video scored against its own channel. */
export function createOutlierSearch(deps: { youtube: YouTube; searches: Searches; tracker: Tracker; now: () => Date }) {
  const { youtube, searches } = deps;

  /**
   * The videos each of `wanted` is scored against: the ones just before it in its channel's list. Reads pages until
   * they are all there; one further back than MAX_PAGES is compared with the 10 oldest read. Null when a page can't be
   * read, so only that channel's videos go without a score; empty when the channel has no such list.
   */
  async function comparedWith(channelId: string, wanted: string[], kind: Kind): Promise<string[] | null> {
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
      return err.status === 404 ? [] : null;
    }
    return wanted.flatMap((id) => {
      const oldestStart = Math.max(list.length - MEDIAN_OF, 0); // near the end, or not reached: the 10 oldest we have
      const at = list.indexOf(id);
      const from = at < 0 ? oldestStart : Math.min(at, oldestStart);
      return list.slice(from, from + MEDIAN_OF);
    });
  }

  /** `unread`: channels YouTube did not answer for just now. Costs 1 unit per 50 channels, 1 to 4 per channel for its uploads list, and 1 per 50 videos compared with. */
  async function scoreAll(found: VideoInfo[], kind: Kind, takenAt: string) {
    const channelIds = [...new Set(found.map((v) => v.channelId))];
    const channels = await youtube.getChannels(channelIds);
    const subscribers = new Map(channels.map((c) => [c.id, c.subscribers]));
    const ids = new Set<string>(), unread = new Set<string>();
    for (let i = 0; i < channelIds.length; i += AT_ONCE) {
      await Promise.all(channelIds.slice(i, i + AT_ONCE).map(async (channelId) => {
        const list = await comparedWith(channelId, found.filter((v) => v.channelId === channelId).map((v) => v.id), kind);
        if (list) list.forEach((id) => ids.add(id));
        else unread.add(channelId);
      }));
    }
    found.forEach((v) => ids.delete(v.id));
    const others = (await youtube.getVideos([...ids])).filter((v) => !v.upcoming);
    const toVideo = (v: VideoInfo) => newVideo(v, subscribers.get(v.channelId) ?? null, takenAt);
    const videos = found.map(toVideo);
    const all = usualOf([...videos, ...others.map(toVideo)]), usual = new Map(videos.map((v) => [v.id, all.get(v.id) ?? null]));
    return { videos: videos.map((v) => ({ ...v, outlierScore: usual.get(v.id) ? scoreOf(v.views, usual.get(v.id)!) : null })), channels, unread, usual };
  }

  /** Every result for a phrase, scored; kept 24 hours. `match` is YouTube's own order ("Best match"). */
  async function results(phrase: string, kind: Kind) {
    const { ids, updatedAt } = await searches.search(`outliers:${kind}:${phrase}`, () => youtube.searchVideos(phrase, {
      regionCode: 'US', relevanceLanguage: 'en', publishedAfter: monthsAgo(deps.now(), WINDOW_MONTHS[kind]),
      ...(kind === 'short' ? { videoDuration: 'short' } : {}),
    }));
    return searches.once<Scored>(`${SCORED}${kind}:${phrase}`, async () => {
      const found = new Map((await youtube.getVideos(ids)).filter((v) => !v.upcoming).map((v) => [v.id, v]));
      const ordered = [...new Set(ids)].flatMap((id) => found.get(id) ?? []).filter((v) => isShort(v.durationSec) === (kind === 'short'));
      const { videos, channels } = await scoreAll(ordered, kind, updatedAt);
      return { videos: videos.map((v, i) => ({ ...v, match: i + 1 })), channels, updatedAt };
    });
  }

  async function search(raw: string, filters: OutlierFilters, exact: boolean, without?: string) {
    const phrase = normalize(raw);
    if (!phrase) throw new InputError('Type a phrase to search for.');
    if (!filters.kind) throw new InputError('kind must be video or short');
    const { videos, updatedAt } = await results(phrase, filters.kind);
    const stored = await deps.tracker.followedIds();
    return {
      videos: videos.filter((v) => v.id !== without && matches(v, filters) && (!exact || normalize(v.title).includes(phrase)))
        .map((v) => ({ ...v, tracked: stored.has(v.id) })),
      updatedAt, searchesLeft: (await searches.limit()).left,
    };
  }

  /** Videos like one video, of its own kind and without itself: one search, free again for 24 hours. */
  async function similar(videoId: string) {
    const { title, phrase, kind } = await searches.once('similar:' + videoId, async () => {
      const [video] = await youtube.getVideos([videoId]);
      if (!video) throw new VideoNotFoundError();
      return { title: video.title, phrase: similarPhrase(video), kind: isShort(video.durationSec) ? 'short' as const : 'video' as const, updatedAt: deps.now().toISOString() };
    });
    if (!phrase) throw new InputError('This video has no words in its title or tags to search for.');
    return { title, ...await search(phrase, { kind }, false, videoId) };
  }

  /** All scored results of my searches of the last 24 hours, oldest first. Asks YouTube for nothing. */
  const recent = () => searches.recent<Scored>(SCORED, 'outliers:');

  /** The usual views of each video's channel (what its score divides by); null without a score. Missing: videos YouTube no longer gives, and those of a channel it did not answer for. */
  async function usualViews(ids: string[], kind: Kind): Promise<Map<string, number | null>> {
    const { videos, unread, usual } = await scoreAll(await youtube.getVideos(ids), kind, deps.now().toISOString());
    return new Map(videos.filter((v) => !unread.has(v.channelId)).map((v) => [v.id, usual.get(v.id)!]));
  }

  /** Whether this search was made in the last 24 hours, so it is free. */
  const isFree = async (raw: string, kind: Kind) => (await searches.cached(`outliers:${kind}:${normalize(raw)}`)) !== null;

  return { search, isFree, similar, recent, usualViews };
}

export type OutlierSearch = ReturnType<typeof createOutlierSearch>;
