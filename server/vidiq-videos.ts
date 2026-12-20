import { InputError } from './channels.ts';
import { normalize } from './keywords.ts';
import { PERIOD_DAYS } from './most-viewed.ts';
import { matches, parseFilters, type OutlierFilters } from './outliers.ts';
import type { Tracker } from './tracker.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';

const DAY = 86_400_000;
/** The countries of vidIQ's Videos, Shorts and Thumbnails tabs ("Country: 4 selected"). The MCP tool takes only one, so its reply is cut to these.
 * shortcut: a rare phrase can leave fewer cards than vidIQ shows; ask once per country (5 credits each) if that matters. */
export const COUNTRIES = ['US', 'GB', 'CA', 'AU'];
/** vidIQ's search windows, in days. */
const WINDOWS = [['thisWeek', 7], ['thisMonth', 30], ['threeMonths', 90], ['sixMonths', 180], ['oneYear', 365], ['twoYears', 730]] as const;
/** Our sort names in vidIQ's words; Best match is vidIQ's own order. */
const SORTS: Record<string, string> = { score: 'breakoutScore', views: 'viewCount', vph: 'vph', newest: 'publishedAt' };
/**
 * Free plan, seen live 2026-12-19: 12 videos, the last 4 blurred; 15 Shorts, the last 5 blurred.
 * `limit`: 50 gave vidIQ's page order for videos; Shorts need 100 to fill 15 cards from the 4 countries.
 */
const KINDS = {
  video: { contentType: 'long', window: 'sixMonths', limit: 50, cards: 12, open: 8 },
  short: { contentType: 'short', window: 'threeMonths', limit: 100, cards: 15, open: 10 },
} as const;
type Kind = keyof typeof KINDS;
const EMPTY = { videos: [], updatedAt: null, notice: 'Connect vidIQ in Settings to see this list.' };

type Item = {
  videoId: string; videoTitle: string; videoThumbnail?: string; videoPublishedAt: number | string; videoDuration: number;
  channelId: string; channelTitle: string; channelCountry?: string | null; subscriberCount?: number | null; viewCount: number;
  likeCount?: number; commentCount?: number; breakoutScore?: number | null; engagementRate?: number | null; vph?: number | null;
};

/** The videos of a reply, if it has any: outlier tools send them for vidIQ's widget, vidiq_trending_videos as structured content. */
function findItems(reply: object): Item[] | undefined {
  const r = reply as { _meta?: { widgetData?: { videos?: Item[] } }; structuredContent?: { videos?: Item[] } };
  const list = r._meta?.widgetData?.videos ?? r.structuredContent?.videos;
  return Array.isArray(list) ? list : undefined;
}

function items(reply: object): Item[] {
  const list = findItems(reply);
  if (!list) throw new VidiqError('vidIQ sent a video list youtubeIQ cannot read.');
  return list;
}

function toVideo(v: Item, kind: Kind) {
  return {
    id: v.videoId, title: v.videoTitle, channelId: v.channelId, channelTitle: v.channelTitle, channelSubscribers: v.subscriberCount ?? null,
    publishedAt: new Date(typeof v.videoPublishedAt === 'number' ? v.videoPublishedAt * 1000 : v.videoPublishedAt).toISOString(),
    durationSec: v.videoDuration, isShort: kind === 'short', thumbnail: v.videoThumbnail ?? `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
    views: v.viewCount, likes: v.likeCount ?? null, comments: v.commentCount ?? null, vph: v.vph ?? null,
    outlierScore: v.breakoutScore ?? null, likelyAd: false, engagementRate: v.engagementRate ?? null,
  };
}

/** vidIQ's outliers, similar thumbnails and trending videos (vidiq-data ticket 04); each new list costs 5 credits, kept 24 hours. */
export function createVidiqVideos(deps: {
  vidiq: Pick<Vidiq, 'callTool' | 'cachedReplies' | 'connected' | 'cutForPlan' | 'isFree'>; tracker: Tracker;
  topics: () => Promise<string[]>; now: () => Date;
}) {
  const { vidiq } = deps;

  /** Calls the tool, keeps the videos that pass, and cuts them to the cards vidIQ's Free plan shows. */
  async function list(tool: string, args: Record<string, unknown>, kind: Kind, keep: (v: ReturnType<typeof toVideo>, item: Item) => boolean) {
    const reply = await vidiq.callTool(tool, args);
    const all = items(reply).map((item) => ({ item, video: toVideo(item, kind) })).filter(({ item, video }) => keep(video, item));
    const { rows } = await vidiq.cutForPlan(all, KINDS[kind].cards);
    const free = await vidiq.isFree();
    const stored = await deps.tracker.storedIds();
    return {
      source: 'vidiq' as const, updatedAt: null, free, open: free ? Math.min(KINDS[kind].open, rows.length) : rows.length,
      videos: rows.map(({ video }, i) => ({ ...video, match: i + 1, tracked: stored.has(video.id) })),
      ...(reply.notice ? { notice: reply.notice } : {}),
    };
  }

  /** vidIQ's smallest search window that reaches back to `from`. */
  const windowFor = (from: number) => WINDOWS.find(([, days]) => deps.now().getTime() - days * DAY <= from)?.[0] ?? 'allTime';

  /** The filters both outlier tools take. */
  const sizeInputs = ({ minViews, minSubs, maxSubs }: OutlierFilters) => ({
    ...(minViews === undefined ? {} : { minViews }), ...(minSubs === undefined ? {} : { minSubscribers: minSubs }), ...(maxSubs === undefined ? {} : { maxSubscribers: maxSubs }),
  });
  const inCountries = (item: Item) => COUNTRIES.includes(item.channelCountry ?? '');

  /**
   * The Videos, Shorts and Thumbnails tabs, for a phrase or (null) the topics of my channel. On Free, filters and sorts
   * are locked as on vidIQ, so they are ignored here.
   */
  async function outliers(raw: string | null, q: URLSearchParams, kind: Kind, parsed: OutlierFilters) {
    const phrase = raw === null ? null : normalize(raw);
    if (phrase === '') throw new InputError('Type a phrase to search for.');
    const free = await vidiq.isFree();
    const f: OutlierFilters = free ? {} : parsed;
    const byThumbnail = q.get('by') === 'thumbnail';
    if (byThumbnail && phrase) {
      return list('vidiq_similar_thumbnails', { description: phrase, limit: 50, ...sizeInputs(f) }, 'video', (video, item) => inCountries(item) && matches(video, f));
    }
    const { contentType, window, limit } = KINDS[kind];
    const keyword = phrase ?? (await deps.topics()).map(normalize).join(', ');
    const sort = free ? undefined : SORTS[q.get('sort') ?? ''];
    const args = {
      contentType, publishedWithin: byThumbnail ? 'allTime' : f.from === undefined ? window : windowFor(f.from), limit, language: 'en',
      ...(keyword ? { keyword } : {}),
      ...(f.minScore === undefined ? {} : { minOutlierScore: f.minScore }), ...(f.minVph === undefined ? {} : { minVph: f.minVph }), ...sizeInputs(f),
      ...(!free && keyword && q.get('exact') === '1' ? { requireAllTitleTerms: true } : {}), ...(sort ? { sort } : {}),
    };
    // The tool has no input for exact dates and length: those are cut here.
    const { from, to, minSec, maxSec } = f;
    return list('vidiq_outliers', args, kind, (video, item) => inCountries(item) && matches(video, { from, to, minSec, maxSec }));
  }

  /** "Similar thumbnails" of one video, from any country as on vidIQ. */
  async function similar(videoId: string) {
    if (!(await vidiq.connected())) return EMPTY;
    return list('vidiq_similar_thumbnails', { videoId, limit: 50 }, 'video', () => true);
  }

  /** Most Viewed's Trending lists: the most views per hour of the past 7 days. Searching, filtering and sorting need a paid vidIQ plan. */
  async function trending(q: URLSearchParams) {
    const { kind, minSubs, maxSubs } = parseFilters(q);
    if (!kind) throw new InputError('kind must be video or short');
    if (!(await vidiq.connected())) return EMPTY;
    const free = await vidiq.isFree();
    const titleQuery = normalize(q.get('q') ?? '');
    const since = deps.now().getTime() - (free ? 7 : PERIOD_DAYS[q.get('period') as keyof typeof PERIOD_DAYS] ?? 7) * DAY;
    const reply = await vidiq.callTool('vidiq_trending_videos', {
      videoFormat: KINDS[kind].contentType, videoTitleLanguage: 'en', videoPublishedAfter: new Date(since).toISOString().slice(0, 10),
      sortBy: !free && q.get('sort') === 'views' ? 'viewCount' : 'vph', limit: 50,
      ...(free ? {} : {
        ...(titleQuery ? { titleQuery } : {}), ...(minSubs === undefined ? {} : { subscriberCountMin: minSubs }),
        ...(maxSubs === undefined ? {} : { subscriberCountMax: maxSubs }),
      }),
    });
    const stored = await deps.tracker.storedIds();
    const videos = items(reply).map((item) => ({ ...toVideo(item, kind), tracked: stored.has(item.videoId) }));
    return { source: 'vidiq' as const, updatedAt: null, free, videos, ...(reply.notice ? { notice: reply.notice } : {}) };
  }

  /** Our tracked videos with vidIQ's score where a cached vidIQ reply holds it (free, never a call). */
  async function withVidiqScores<T extends { id: string; outlierScore: number | null; likelyAd: boolean }>(videos: T[]): Promise<T[]> {
    if (!(await vidiq.connected())) return videos;
    const replies = [...await vidiq.cachedReplies('vidiq_similar_thumbnails'), ...await vidiq.cachedReplies('vidiq_outliers')];
    const scores = new Map(replies.flatMap((r) => findItems(r) ?? []).filter((v) => v.breakoutScore != null).map((v) => [v.videoId, v.breakoutScore]));
    return videos.map((v) => ({ ...v, outlierScore: (v.likelyAd ? null : scores.get(v.id)) ?? v.outlierScore }));
  }

  return { outliers, similar, trending, withVidiqScores };
}
