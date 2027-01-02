import { adTagged, likelyAd, outlierScores } from './outliers.ts';
import { QuotaExceededError } from './quota.ts';
import { myId } from './accounts.ts';
import type { Store } from './store.ts';
import type { VideoLooks } from './video-looks.ts';
import { YouTubeError, type VideoInfo, type YouTube } from './youtube.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const SHORT_MAX_SEC = 180; // shortcut: the API has no Short flag; 3 min or less counts as a Short. Revisit if often wrong.
// Vercel starts the hourly run up to 15 minutes late, so two runs can be 45 minutes apart; without slack an "hourly"
// video would be skipped every other run.
const SLACK = 20 * 60_000;

/** How often a video's views are checked, by its age (DECISIONS #7). */
export function snapshotInterval(ageMs: number): number {
  if (ageMs < 7 * DAY) return HOUR;
  if (ageMs < 30 * DAY) return 6 * HOUR;
  return DAY;
}

export type VideoSort = 'views' | 'vph' | 'newest';

type VideoRow = {
  id: string; channel_id: string; channel_title: string; channel_subscribers: number | null; title: string; published_at: string; duration_sec: number;
  is_short: number; thumbnail: string | null; ad_tagged: number; category_id: string | null; views: number; likes: number | null; comments: number | null;
  taken_at: string; prev_views: number | null; prev_taken_at: string | null;
};

/** Duration 0 = live stream or unknown length: not a Short. */
export const isShort = (durationSec: number) => durationSec > 0 && durationSec <= SHORT_MAX_SEC;

/** Views per hour from the two latest snapshots; with only one, from the publish time. */
export function vph(r: Pick<VideoRow, 'views' | 'taken_at' | 'prev_views' | 'prev_taken_at' | 'published_at'>): number | null {
  const [fromViews, fromTime] = r.prev_taken_at ? [r.prev_views!, r.prev_taken_at] : [0, r.published_at];
  const hours = (Date.parse(r.taken_at) - Date.parse(fromTime)) / HOUR;
  return hours > 0 ? Math.round((r.views - fromViews) / hours) : null;
}

/** A video checked once and not stored: search results. Same shape as the tracked videos', without a score yet. */
export function newVideo(v: VideoInfo, subscribers: number | null, takenAt: string) {
  return {
    id: v.id, title: v.title, channelId: v.channelId, channelTitle: v.channelTitle, channelSubscribers: subscribers, publishedAt: v.publishedAt,
    durationSec: v.durationSec, isShort: isShort(v.durationSec), thumbnail: v.thumbnail, views: v.views, likes: v.likes, comments: v.comments,
    vph: vph({ views: v.views, taken_at: takenAt, published_at: v.publishedAt, prev_views: null, prev_taken_at: null }), checkedAt: takenAt,
    likelyAd: likelyAd({ adTagged: adTagged(v.title, v.tags, v.description), views: v.views, likes: v.likes }),
  };
}

// Each video's two newest checks by the table's key: ranking all checks first took 0.8 s on the live database.
const nth = (n: number) => `(SELECT * FROM video_snapshots WHERE video_id = v.id ORDER BY taken_at DESC LIMIT 1 OFFSET ${n})`;
const LATEST = `
  SELECT v.id, v.channel_id, c.title AS channel_title, c.subscribers AS channel_subscribers, v.title, v.published_at, v.duration_sec, v.is_short, v.thumbnail, v.ad_tagged, v.category_id,
         s1.views, s1.likes, s1.comments, s1.taken_at, s2.views AS prev_views, s2.taken_at AS prev_taken_at
  FROM videos v
  JOIN channels c ON c.id = v.channel_id
  JOIN LATERAL ${nth(0)} s1 ON true
  LEFT JOIN LATERAL ${nth(1)} s2 ON true`;

/** Videos of my channel ($1) and its competitors, in a query where `v` is the video. */
const FOLLOWED = '(v.channel_id = $1 OR v.channel_id IN (SELECT rival_id FROM competitors WHERE channel_id = $1))';

export function createTracker(deps: { store: Store; youtube: YouTube; looks: Pick<VideoLooks, 'record'>; now: () => Date }) {
  const { store, youtube } = deps;

  async function save(videos: VideoInfo[], takenAt: string) {
    for (const v of videos) {
      if (v.upcoming) continue; // scheduled premiere: not published yet, picked up once it is
      await store.run(`
        INSERT INTO videos (id, channel_id, title, published_at, duration_sec, is_short, tags, thumbnail, first_seen_at, ad_tagged, category_id)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
        ON CONFLICT (id) DO UPDATE SET title = excluded.title, tags = excluded.tags, thumbnail = excluded.thumbnail,
          ad_tagged = excluded.ad_tagged, category_id = excluded.category_id`,
      [v.id, v.channelId, v.title, v.publishedAt, v.durationSec, isShort(v.durationSec) ? 1 : 0,
        JSON.stringify(v.tags), v.thumbnail, takenAt, adTagged(v.title, v.tags, v.description) ? 1 : 0, v.categoryId]);
      await store.run(`
        INSERT INTO video_snapshots (video_id, taken_at, views, likes, comments) VALUES ($1, $2, $3, $4, $5)
        ON CONFLICT DO NOTHING`, [v.id, takenAt, v.views, v.likes, v.comments]);
    }
    await deps.looks.record(videos.filter((v) => !v.upcoming), takenAt); // last: the counts are saved even if this fails
  }

  /** New uploads of every channel somebody follows, or of `only` one (1 unit per channel + 1 per 50 new videos). Errors are per channel. */
  async function pollUploads(only?: string): Promise<string[]> {
    const errors: string[] = [];
    const channels = await store.all<{ id: string; title: string; uploads_playlist: string; video_count: number }>('SELECT id, title, uploads_playlist, video_count FROM channels WHERE $1::text IS NULL OR id = $1', [only ?? null]);
    for (const c of channels) {
      try {
        const uploads = await youtube.getUploads(c.uploads_playlist);
        const fresh: string[] = [];
        for (const u of uploads) {
          if (u.publishedAt && !(await store.get('SELECT 1 FROM videos WHERE id = $1', [u.videoId]))) fresh.push(u.videoId);
        }
        if (fresh.length) await save(await youtube.getVideos(fresh), deps.now().toISOString());
      } catch (err) {
        if (err instanceof QuotaExceededError) throw err;
        if (err instanceof YouTubeError && err.status === 404 && !c.video_count) continue; // no uploads yet, so no list
        errors.push(`${c.title}: ${(err as Error).message}`);
      }
    }
    return errors;
  }

  /** Snapshots every video whose check is due, 50 per videos.list call. */
  async function snapshotDue(): Promise<number> {
    const now = deps.now().getTime();
    const rows = await store.all<{ id: string; published_at: string; last: string | null }>(`
      SELECT v.id, v.published_at, MAX(s.taken_at) AS last FROM videos v
      LEFT JOIN video_snapshots s ON s.video_id = v.id GROUP BY v.id`);
    const due = rows
      .filter((r) => r.last === null || now - Date.parse(r.last) >= snapshotInterval(now - Date.parse(r.published_at)) - SLACK)
      .map((r) => r.id);
    if (due.length) await save(await youtube.getVideos(due), new Date(now).toISOString());
    return due.length;
  }

  function toVideo(r: VideoRow) {
    const video = {
      id: r.id, title: r.title, channelId: r.channel_id, channelTitle: r.channel_title, channelSubscribers: r.channel_subscribers, publishedAt: r.published_at,
      durationSec: r.duration_sec, isShort: r.is_short === 1, thumbnail: r.thumbnail, categoryId: r.category_id,
      views: r.views, likes: r.likes, comments: r.comments, vph: vph(r), vphSince: r.prev_taken_at ? 'check' as const : 'published' as const, checkedAt: r.taken_at,
    };
    return { ...video, likelyAd: likelyAd({ adTagged: r.ad_tagged === 1, views: r.views, likes: r.likes }) };
  }

  /** Videos of my channel and its competitors, or of one of them, with their latest numbers and outlier score; scores need all of a channel's videos, so filter by channel only. */
  async function videos(channelId?: string) {
    const rows = await store.all<VideoRow>(`${LATEST} WHERE ${FOLLOWED} AND ($2::text IS NULL OR v.channel_id = $2)`, [myId(), channelId ?? null]);
    const list = rows.map(toVideo);
    const scores = outlierScores(list);
    return list.map((v) => ({ ...v, outlierScore: scores.get(v.id) ?? null }));
  }

  /** `videos` with their tags. */
  async function withTags<V extends { id: string; channelId: string }>(videos: V[]): Promise<(V & { tags: string[] })[]> {
    const tags = new Map((await store.all<{ id: string; tags: string }>(`SELECT v.id, v.tags FROM videos v WHERE ${FOLLOWED}`, [myId()])).map((r) => [r.id, JSON.parse(r.tags) as string[]]));
    return videos.map((v) => ({ ...v, tags: tags.get(v.id) ?? [] }));
  }

  /** What these videos gained between our first and last count of them (30 days at most), and the days between the two. */
  async function gains(ids: string[]): Promise<Map<string, { views: number; days: number }>> {
    if (!ids.length) return new Map();
    const rows = await store.all<{ id: string; views: number; first: string; last: string }>(`SELECT video_id AS id, ((array_agg(views ORDER BY taken_at DESC))[1] - (array_agg(views ORDER BY taken_at))[1])::float8 AS views, min(taken_at) AS first, max(taken_at) AS last
      FROM video_snapshots WHERE video_id IN (SELECT jsonb_array_elements_text($1::text::jsonb)) GROUP BY video_id`, [JSON.stringify(ids)]);
    return new Map(rows.map((r) => [r.id, { views: r.views, days: (Date.parse(r.last) - Date.parse(r.first)) / DAY }]));
  }

  /** The channel of each of these videos that is stored and followed. */
  const channelsOf = async (ids: string[]) => new Map((await store.all<{ id: string; channel_id: string }>(`SELECT v.id, v.channel_id FROM videos v WHERE ${FOLLOWED} AND v.id IN (SELECT jsonb_array_elements_text($2::text::jsonb))`, [myId(), JSON.stringify(ids)])).map((r) => [r.id, r.channel_id]));

  /** Which of these channels I follow, my own included. */
  const followed = async (channelIds: string[]) => (await store.all<{ id: string }>(`SELECT v.channel_id AS id FROM (SELECT jsonb_array_elements_text($2::text::jsonb) AS channel_id) v WHERE ${FOLLOWED}`, [myId(), JSON.stringify(channelIds)])).map((r) => r.id);

  /** The tags of all stored videos of my channel and its competitors, by channel, in small letters. */
  async function tagSets(): Promise<Map<string, Set<string>>> {
    const all = new Map<string, Set<string>>();
    for (const r of await store.all<{ id: string; tags: string }>(`SELECT v.channel_id AS id, v.tags FROM videos v WHERE ${FOLLOWED}`, [myId()])) {
      const its = all.get(r.id) ?? new Set<string>();
      for (const tag of JSON.parse(r.tags) as string[]) its.add(tag.trim().toLowerCase());
      all.set(r.id, its);
    }
    return all;
  }

  const followedIds = async () => new Set((await store.all<{ id: string }>(`SELECT v.id FROM videos v WHERE ${FOLLOWED}`, [myId()])).map((r) => r.id));

  /** `channelIds` and `since` narrow the list before it is cut to `limit`. */
  async function listVideos(opts: { sort: VideoSort; channelId?: string; channelIds?: string[]; since?: string; limit?: number }) {
    type Video = Awaited<ReturnType<typeof videos>>[number];
    const key = { vph: (v: Video) => v.vph ?? -1, views: (v: Video) => v.views, newest: (v: Video) => Date.parse(v.publishedAt) }[opts.sort];
    return (await videos(opts.channelId)).filter((v) => (!opts.channelIds || opts.channelIds.includes(v.channelId)) && (!opts.since || v.publishedAt >= opts.since)).sort((a, b) => key(b) - key(a)).slice(0, opts.limit ?? 100);
  }

  async function getVideo(id: string) {
    const owner = await store.get<{ channel_id: string }>('SELECT channel_id FROM videos WHERE id = $1', [id]);
    const row = owner && (await videos(owner.channel_id)).find((v) => v.id === id);
    if (!row) return null;
    const snapshots = await store.all<{ takenAt: string; views: number; likes: number | null; comments: number | null }>(
      'SELECT taken_at AS "takenAt", views, likes, comments FROM video_snapshots WHERE video_id = $1 ORDER BY taken_at', [id]);
    return { ...row, snapshots };
  }

  /** Every view check of a channel's videos, or of `only` some of them (30 days at most), oldest first, by video. */
  async function viewChecks(channelId: string, only?: string[]) {
    const rows = await store.all<{ id: string; takenAt: string; views: number }>(`
      SELECT s.video_id AS id, s.taken_at AS "takenAt", s.views FROM video_snapshots s JOIN videos v ON v.id = s.video_id
      WHERE v.channel_id = $1 AND ($2::text IS NULL OR v.id IN (SELECT jsonb_array_elements_text($2::text::jsonb))) ORDER BY s.taken_at`, [channelId, only ? JSON.stringify(only) : null]);
    return Map.groupBy(rows, (r) => r.id);
  }

  /** Every tag used by a channel's stored videos, with how many videos use it, most used first. */
  async function channelTags(channelId: string) {
    const counts = new Map<string, number>();
    for (const { tags } of await store.all<{ tags: string }>('SELECT tags FROM videos WHERE channel_id = $1', [channelId])) {
      for (const tag of new Set(JSON.parse(tags) as string[])) counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag, count]) => ({ tag, videos: count }));
  }

  return { pollUploads, snapshotDue, videos, withTags, gains, channelsOf, followed, followedIds, listVideos, getVideo, viewChecks, channelTags, tagSets };
}

export type Tracker = ReturnType<typeof createTracker>;
