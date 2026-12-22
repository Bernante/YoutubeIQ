import { InputError } from './channels.ts';
import { adTagged, likelyAd, matches, parseFilters, type OutlierFilters } from './outliers.ts';
import { normalize } from './keywords.ts';
import type { createOutlierSearch } from './outlier-search.ts';
import type { Searches } from './searches.ts';
import { readSetting, writeSetting } from './settings.ts';
import type { Queries, Store } from './store.ts';
import { isShort, vph, type Tracker } from './tracker.ts';
import { YouTubeError, type VideoInfo, type YouTube } from './youtube.ts';

const DAY = 86_400_000;

/** YouTube's categories we pull next to the chart of everything: Science & Technology and Entertainment (DECISIONS #11). */
const CATEGORIES = ['28', '24'] as const;
export type ChartCategory = 'all' | (typeof CATEGORIES)[number];
/** Our niche (AI agents and Claude tools for non-coders) until the owner changes it in settings. */
const DEFAULT_NICHE = ['ai', 'ai agent', 'ai agents', 'claude', 'chatgpt', 'gpt', 'gemini', 'openai', 'anthropic', 'automation'];
const MAX_NICHE = 50;
export const PERIOD_DAYS = { '48h': 2, '7d': 7, '30d': 30 } as const;
const SORTS = ['vph', 'views', 'score'] as const;
const TRENDING = 60; // videos scored per list: 1 to 4 units per channel, and the charts hold about 600 channels

type Query = { category: ChartCategory; period: keyof typeof PERIOD_DAYS; sort: (typeof SORTS)[number]; words: string[]; filters: OutlierFilters };

/** One of `allowed`, its first when the query leaves it out; anything else is a 400. */
function choice<T extends string>(q: URLSearchParams, name: string, allowed: readonly T[]): T {
  const raw = q.get(name) || allowed[0];
  if (!(allowed as readonly string[]).includes(raw)) throw new InputError(`${name} must be ${allowed.join(', ')}`);
  return raw as T;
}

/** Reads the page's filters: videos of the past week, fastest first, unless asked otherwise. */
export function parseMostViewedQuery(q: URLSearchParams, sort: Query['sort'] = 'vph'): Query {
  return {
    category: choice(q, 'category', ['all', ...CATEGORIES]),
    period: choice(q, 'period', ['7d', '48h', '30d']),
    sort: choice(q, 'sort', [sort, ...SORTS.filter((s) => s !== sort)]),
    words: (q.get('q') ?? '').toLowerCase().split(/\s+/).filter(Boolean),
    filters: parseFilters(q),
  };
}

type ChartRow = {
  id: string; channel_id: string; channel_title: string; title: string; published_at: string; duration_sec: number;
  tags: string; thumbnail: string | null; ad_tagged: number; views: number; likes: number | null; comments: number | null;
  taken_at: string; prev_views: number | null; prev_taken_at: string | null; subscribers: number | null;
};

/** True when the title or a tag holds one of the keywords as whole words ("ai" is not in "rain"). */
function matchesNiche(video: { title: string; tags: string[] }, keywords: string[]): boolean {
  const text = [video.title, ...video.tags].join('\n');
  return keywords.some((k) => new RegExp(`(?<![\\p{L}\\p{N}])${RegExp.escape(k)}(?![\\p{L}\\p{N}])`, 'iu').test(text));
}

/** YouTube's US popular charts, ranked by views per hour (A3). */
export function createMostViewed(deps: {
  store: Store; youtube: YouTube; tracker: Tracker; searches: Searches; outlierSearch: ReturnType<typeof createOutlierSearch>; now: () => Date;
}) {
  const { store, youtube, tracker } = deps;

  /** Saves chart videos in one statement (hundreds of rows, over the network online); the last check becomes `prev`. */
  async function saveVideos(tx: Queries, videos: VideoInfo[], takenAt: string) {
    const rows = videos.map((v) => ({
      id: v.id, channel_id: v.channelId, channel_title: v.channelTitle, title: v.title, published_at: v.publishedAt,
      duration_sec: v.durationSec, tags: JSON.stringify(v.tags), thumbnail: v.thumbnail,
      ad_tagged: adTagged(v.title, v.tags, v.description) ? 1 : 0, views: v.views, likes: v.likes, comments: v.comments,
    }));
    await tx.run(`
      INSERT INTO chart_videos (id, channel_id, channel_title, title, published_at, duration_sec, tags, thumbnail, ad_tagged, views, likes, comments, taken_at)
      SELECT r.*, $2 FROM jsonb_to_recordset($1::text::jsonb) AS r (id text, channel_id text, channel_title text, title text,
        published_at text, duration_sec int, tags text, thumbnail text, ad_tagged int, views bigint, likes bigint, comments bigint)
      ON CONFLICT (id) DO UPDATE SET channel_title = excluded.channel_title, title = excluded.title, tags = excluded.tags,
        thumbnail = excluded.thumbnail, ad_tagged = excluded.ad_tagged, views = excluded.views, likes = excluded.likes,
        comments = excluded.comments, taken_at = excluded.taken_at,
        prev_views = chart_videos.views, prev_taken_at = chart_videos.taken_at`, [JSON.stringify(rows), takenAt]);
  }

  /** Subscriber counts of the channels in the charts (1 unit per 50 channels), each asked at most once a day. */
  async function checkChannels() {
    const now = deps.now();
    const due = await store.all<{ channel_id: string }>(`
      SELECT DISTINCT v.channel_id FROM chart_videos v LEFT JOIN chart_channels c ON c.id = v.channel_id
      WHERE c.id IS NULL OR c.checked_at < $1`, [new Date(now.getTime() - DAY).toISOString()]);
    if (!due.length) return;
    const ids = due.map((r) => r.channel_id);
    const found = new Map((await youtube.getChannels(ids)).map((c) => [c.id, c.subscribers]));
    await store.run(`
      INSERT INTO chart_channels (id, subscribers, checked_at)
      SELECT r.id, r.subscribers, $2 FROM jsonb_to_recordset($1::text::jsonb) AS r (id text, subscribers bigint)
      ON CONFLICT (id) DO UPDATE SET subscribers = excluded.subscribers, checked_at = excluded.checked_at`,
    [JSON.stringify(ids.map((id) => ({ id, subscribers: found.get(id) ?? null }))), now.toISOString()]);
  }

  /**
   * Hourly: replaces the stored charts with YouTube's current ones. A category YouTube has no chart for is stored empty,
   * so the page falls back to the niche keywords; one that fails for another reason keeps its last chart and is reported.
   */
  async function pullCharts(): Promise<string[]> {
    const errors: string[] = [];
    const charts = new Map<ChartCategory, VideoInfo[]>([['all', await youtube.getChart()]]);
    for (const category of CATEGORIES) {
      try {
        charts.set(category, await youtube.getChart(category));
      } catch (err) {
        if (!(err instanceof YouTubeError)) throw err;
        if (err.status === 400 || err.status === 404) charts.set(category, []);
        else errors.push(`Most Viewed, category ${category}: ${err.message}`);
      }
    }
    const takenAt = deps.now().toISOString();
    await store.transaction(async (tx) => {
      const videos = new Map([...charts.values()].flat().map((v) => [v.id, v]));
      await saveVideos(tx, [...videos.values()], takenAt);
      for (const [category, list] of charts) {
        await tx.run('DELETE FROM chart_entries WHERE category = $1', [category]);
        await tx.run(`INSERT INTO chart_entries (category, video_id)
          SELECT DISTINCT $1, value FROM jsonb_array_elements_text($2::text::jsonb)`, [category, JSON.stringify(list.map((v) => v.id))]);
      }
      await tx.run('DELETE FROM chart_videos WHERE id NOT IN (SELECT video_id FROM chart_entries)');
    });
    await checkChannels();
    return errors;
  }

  async function nicheKeywords(): Promise<string[]> {
    return (await readSetting<string[]>(store, 'niche_keywords')) ?? DEFAULT_NICHE;
  }

  async function setNicheKeywords(input: unknown): Promise<string[]> {
    if (!Array.isArray(input) || !input.every((k) => typeof k === 'string')) throw new InputError('Send { "keywords": ["<keyword>", ...] }');
    const keywords = [...new Set(input.map(normalize).filter(Boolean))];
    if (!keywords.length) throw new InputError('Keep at least one niche keyword.');
    if (keywords.length > MAX_NICHE) throw new InputError(`Use at most ${MAX_NICHE} niche keywords.`);
    await writeSetting(store, 'niche_keywords', keywords);
    return keywords;
  }

  function chartRows(category: ChartCategory) {
    return store.all<ChartRow>(`
      SELECT v.*, c.subscribers FROM chart_videos v JOIN chart_entries e ON e.video_id = v.id AND e.category = $1
      LEFT JOIN chart_channels c ON c.id = v.channel_id`, [category]);
  }

  function toVideo(r: ChartRow) {
    return {
      id: r.id, title: r.title, channelId: r.channel_id, channelTitle: r.channel_title, channelSubscribers: r.subscribers,
      publishedAt: r.published_at, durationSec: r.duration_sec, isShort: isShort(r.duration_sec), thumbnail: r.thumbnail,
      views: r.views, likes: r.likes, comments: r.comments, vph: vph(r), checkedAt: r.taken_at,
      likelyAd: likelyAd({ adTagged: r.ad_tagged === 1, views: r.views, likes: r.likes }), outlierScore: null,
    };
  }

  const chartsAt = async () => (await store.get<{ at: string | null }>('SELECT MAX(taken_at) AS at FROM chart_videos'))?.at ?? null;
  const wanted = ({ filters, period, words }: Query) => (v: Parameters<typeof matches>[0] & { title: string }) =>
    matches(v, { ...filters, from: deps.now().getTime() - PERIOD_DAYS[period] * DAY }) && words.every((w) => v.title.toLowerCase().includes(w));
  type Sortable = { vph: number | null; views: number; outlierScore: number | null };
  const by = (sort: Query['sort']) => (a: Sortable, b: Sortable) => {
    const value = (v: Sortable) => (sort === 'score' ? v.outlierScore : v[sort]) ?? -1;
    return value(b) - value(a) || b.views - a.views;
  };

  async function list(query: Query) {
    let rows = await chartRows(query.category);
    let fallback = false;
    if (!rows.length && query.category !== 'all') {
      const everything = await chartRows('all');
      const niche = await nicheKeywords();
      fallback = everything.length > 0; // nothing at all: the first hourly run hasn't happened
      rows = everything.filter((r) => matchesNiche({ title: r.title, tags: JSON.parse(r.tags) }, niche));
    }
    const tracked = (await tracker.videos()).filter((v) => query.category === 'all' || v.categoryId === query.category);
    const trackedIds = new Set(tracked.map((v) => v.id));
    const all = [
      ...rows.filter((r) => !trackedIds.has(r.id)).map((r) => ({ ...toVideo(r), tracked: false })),
      ...tracked.map(({ categoryId, ...v }) => ({ ...v, tracked: true })),
    ];
    return { videos: all.filter(wanted(query)).sort(by(query.sort)), updatedAt: await chartsAt(), fallback };
  }

  /** Trending: the fastest videos of YouTube's charts, of one kind, scored against their own channel. No search. */
  async function trending(query: Query) {
    const { kind } = query.filters;
    if (!kind) throw new InputError('kind must be video or short');
    const rows = await store.all<ChartRow>('SELECT v.*, c.subscribers FROM chart_videos v LEFT JOIN chart_channels c ON c.id = v.channel_id');
    const fastest = rows.map(toVideo).filter(wanted(query)).sort(by('vph')).slice(0, TRENDING);
    const usual = await usualViews(fastest.map((v) => v.id), kind);
    const stored = await tracker.storedIds();
    const videos = fastest.map((v) => {
      const views = usual.get(v.id);
      return { ...v, tracked: stored.has(v.id), outlierScore: views && !v.likelyAd ? Math.round((v.views / views) * 100) / 100 : null };
    });
    return { videos: videos.sort(by(query.sort)), updatedAt: await chartsAt() };
  }

  /** Each video's usual channel views, worked out once in 24 hours; the views it is divided into stay as fresh as the chart. */
  async function usualViews(ids: string[], kind: 'short' | 'video'): Promise<Map<string, number | null>> {
    const key = (id: string) => 'usual-views:' + id;
    const known = await deps.searches.cachedAll<{ views: number | null; updatedAt: string }>(ids.map(key));
    const missing = ids.filter((id) => !known.has(key(id)));
    const made = missing.length ? await deps.outlierSearch.usualViews(missing, kind) : new Map<string, number | null>();
    const updatedAt = deps.now().toISOString();
    await deps.searches.keepAll(new Map(missing.map((id) => [key(id), { views: made.get(id) ?? null, updatedAt }])));
    return new Map(ids.map((id) => [id, known.get(key(id))?.views ?? made.get(id) ?? null]));
  }

  return { pullCharts, list, trending, nicheKeywords, setNicheKeywords };
}

export type MostViewed = ReturnType<typeof createMostViewed>;
