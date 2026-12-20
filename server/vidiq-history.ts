import { InputError } from './channels.ts';
import { NOT_CONNECTED } from './keywords.ts';
import type { Store } from './store.ts';
import { parseVideoInput, VideoNotFoundError } from './tags.ts';
import type { Tracker } from './tracker.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';
import type { YouTube } from './youtube.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR;
/** vidIQ's chart tabs: hours after publishing each one asks for ("All": up to now). The numbers are its extension's own. */
const PERIOD_HOURS = { '24h': 1.1 * 24, '7d': 8 * 24, '28d': 29 * 24, all: null } as const;
type Period = keyof typeof PERIOD_HOURS;

/** The most videos vidIQ's tool takes in one call. */
const MAX_DETAILS = 50;
const ONLY_VIDIQ = 'Connect vidIQ in Settings to see this.';

type Reply = { structuredContent?: unknown };
type StatsRow = { timestamp: string; views: number | null; likes: number | null; comments: number | null; vph: number | null };
type Picture = { snapshotUrl: string };
type ChangeRow = { createdAt: string; title?: string | null; thumbnails?: Picture[] | null };
type Change = { kind: 'title' | 'thumbnail'; changedAt: string; abTest: boolean; before: string; after: string[] };
type Point = Pick<StatsRow, 'vph'> & { at: string };
type Details = {
  id: string; title: string; channelId: string; channelTitle: string; publishedAt: string; description: string; tags: string[] | null; thumbnail: string | null;
  viewCount: number | null; likeCount: number | null; commentCount: number | null; vph: number | null; outlierScore: number | null; engagementRate: number | null;
};

/** The list a reply carries under `key`. */
function listIn<T>(reply: Reply, key: string): T[] {
  const list = (reply.structuredContent as Record<string, T[]> | undefined)?.[key];
  if (!Array.isArray(list)) throw new VidiqError('vidIQ sent video numbers youtubeIQ cannot read.');
  return list;
}

/** vidIQ's rows as changes, newest first: each title or thumbnail against the one before it. The first one seen is the start, not a change. */
function pairChanges(rows: ChangeRow[]): Change[] {
  const out: Change[] = [];
  let title: string | undefined, thumbnail: string | undefined;
  for (const row of rows.toSorted((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt))) {
    const pictures = (row.thumbnails ?? []).map((p) => p.snapshotUrl);
    if (pictures.length) {
      if (thumbnail) out.push({ kind: 'thumbnail', changedAt: row.createdAt, abTest: pictures.length > 1, before: thumbnail, after: pictures });
      thumbnail = pictures[0];
    }
    if (row.title) {
      if (title) out.push({ kind: 'title', changedAt: row.createdAt, abTest: false, before: title, after: [row.title] });
      title = row.title;
    }
  }
  return out.reverse();
}

const mean = (list: number[]) => list.reduce((a, b) => a + b, 0) / list.length;

/**
 * How many percent views per hour moved after a change, by the rule of vidIQ's extension: the mean of the 3 days after
 * against the 3 days before. A video already slowing down gets a lower "before": 0.6 of its own decay (never faster than
 * a half-life of 24 hours) over the time between the two. Null without numbers on both sides, or when nothing moved.
 */
function vphChange(changedAt: string, points: Point[]): number | null {
  const near = points.flatMap((p) => (p.vph === null ? [] : [{ hours: (Date.parse(p.at) - Date.parse(changedAt)) / HOUR, vph: p.vph }]));
  const before = near.filter((p) => p.hours <= 0 && p.hours >= -72), after = near.filter((p) => p.hours > 0 && p.hours <= 72);
  if (!before.length || !after.length) return null;
  let baseline = mean(before.map((p) => p.vph));
  const viewed = before.filter((p) => p.vph > 0);
  if (viewed.length >= 4) {
    // Least-squares slope of log(VPH) per hour.
    const x = mean(viewed.map((p) => p.hours)), y = mean(viewed.map((p) => Math.log(p.vph)));
    const spread = mean(viewed.map((p) => (p.hours - x) ** 2));
    const slope = spread ? mean(viewed.map((p) => (p.hours - x) * (Math.log(p.vph) - y))) / spread : 0;
    const decay = Math.min(0, Math.max(slope, Math.log(0.5) / 24));
    baseline *= Math.exp(0.6 * decay * (mean(after.map((p) => p.hours)) - mean(before.map((p) => p.hours))));
  }
  if (baseline <= 0) return null;
  return Math.round(((mean(after.map((p) => p.vph)) - baseline) / baseline) * 100) || null;
}

/** One video's history, changes, earnings and details from vidIQ (vidiq-data ticket 06). */
export function createVidiqHistory(deps: {
  vidiq: Pick<Vidiq, 'callTool' | 'cachedReplies' | 'connected'>; tracker: Tracker; youtube: YouTube; store: Store; now: () => Date;
}) {
  const { vidiq } = deps;

  /** When the video went public: stored for tracked videos, else 1 YouTube unit. */
  async function publishedAt(videoId: string): Promise<Date> {
    const at = (await deps.store.get<{ at: string }>('SELECT published_at AS at FROM videos WHERE id = $1', [videoId]))?.at
      ?? (await deps.youtube.getVideos([videoId]))[0]?.publishedAt;
    if (!at) throw new VideoNotFoundError('YouTube has no public video with this ID. It may be private or deleted.');
    return new Date(at);
  }

  /** The step vidIQ's chart uses: hourly for the first day, and "All" by the video's age. */
  function stepFor(period: Period, from: Date) {
    if (period === '24h') return 'hourly';
    const days = (deps.now().getTime() - from.getTime()) / DAY;
    if (period === 'all' && days < 2) return 'hourly';
    return period === 'all' && days / 365 >= 2 ? 'monthly' : 'daily';
  }

  /** Views, likes, comments and views per hour over one of vidIQ's chart tabs (5 credits). */
  async function history(videoId: string, period: string) {
    if (!Object.hasOwn(PERIOD_HOURS, period)) throw new InputError('period must be 24h, 7d, 28d or all');
    const from = await publishedAt(videoId);
    const granularity = stepFor(period as Period, from);
    const hours = PERIOD_HOURS[period as Period];
    const to = hours === null ? null : new Date(from.getTime() + hours * HOUR).toISOString();
    if (!(await vidiq.connected())) {
      const own = (await deps.tracker.getVideo(videoId))?.snapshots.filter((p) => to === null || p.takenAt <= to) ?? [];
      return { source: 'own' as const, granularity, points: own.map(({ takenAt, ...p }) => ({ at: takenAt, ...p, vph: null })), notice: NOT_CONNECTED };
    }
    const reply = await vidiq.callTool('vidiq_video_stats', {
      videoId, granularity, from: from.toISOString(), ...(to === null ? {} : { to }),
    });
    const points = listIn<StatsRow>(reply, 'data').map(({ timestamp, views, likes, comments, vph }) => ({ at: timestamp, views, likes, comments, vph }));
    return { source: 'vidiq' as const, granularity, points, ...(reply.notice ? { notice: reply.notice } : {}) };
  }

  /** Title and thumbnail changes with their effect on views per hour (5 credits, and 5 for the chart's numbers when something changed). */
  async function changes(videoId: string) {
    if (!(await vidiq.connected())) return { source: 'own' as const, changes: [], notice: ONLY_VIDIQ };
    const reply = await vidiq.callTool('vidiq_video_change_history', { videoId });
    const tests = listIn<{ createdAt: string; variants: Picture[] }>(reply, 'abTests').map((t) => ({ createdAt: t.createdAt, thumbnails: t.variants }));
    // A row of several thumbnails is an A/B test; should vidIQ send it in both lists, it counts once.
    const rows = listIn<ChangeRow>(reply, 'changes').filter((c) => !tests.some((t) => t.createdAt === c.createdAt && (c.thumbnails?.length ?? 0) > 1));
    const found = pairChanges([...rows, ...tests]);
    let points: Point[] = [], notice = reply.notice;
    if (found.length) {
      try {
        const all = await history(videoId, 'all');
        points = all.points;
        notice ??= all.notice;
      } catch (err) {
        if (!(err instanceof VidiqError)) throw err;
        notice = err.message; // the changes are paid for: show them without their effect
      }
    }
    return { source: 'vidiq' as const, changes: found.map((c) => ({ ...c, vphChange: vphChange(c.changedAt, points) })), ...(notice ? { notice } : {}) };
  }

  /** vidIQ's estimate of what a video earned, in US dollars (5 credits). */
  async function earnings(videoId: string) {
    if (!(await vidiq.connected())) return { source: 'own' as const, estimate: null, notice: ONLY_VIDIQ };
    const reply = await vidiq.callTool('vidiq_video_earnings_estimate', { videoId });
    const estimate = (reply.structuredContent as { estimate?: { low: number; mid: number; high: number; currency: string } } | undefined)?.estimate;
    if (typeof estimate?.mid !== 'number') throw new VidiqError('vidIQ sent an earnings estimate youtubeIQ cannot read.');
    return { source: 'vidiq' as const, estimate, ...(reply.notice ? { notice: reply.notice } : {}) };
  }

  /**
   * Numbers for the badges of a page of video cards (up to 50): one call (5 credits) for the videos no reply of the last
   * hour holds, never one per card. Videos vidIQ doesn't know are left out, and not asked again for that hour.
   */
  async function details(rawIds: string) {
    const ids = [...new Set(rawIds.split(',').map(parseVideoInput))];
    if (ids.length > MAX_DETAILS) throw new InputError(`Ask for at most ${MAX_DETAILS} videos at once.`);
    if (!(await vidiq.connected())) {
      const own = new Map((await deps.tracker.videos()).map((v) => [v.id, v]));
      return {
        source: 'own' as const, notice: NOT_CONNECTED,
        videos: ids.flatMap((id) => own.get(id) ?? []).map((v) => ({
          id: v.id, title: v.title, channelId: v.channelId, channelTitle: v.channelTitle, publishedAt: v.publishedAt, description: null, tags: null, thumbnail: v.thumbnail,
          views: v.views, likes: v.likes, comments: v.comments, vph: v.vph, outlierScore: v.outlierScore,
          engagementRate: v.likes === null || !v.views ? null : (v.likes + (v.comments ?? 0)) / v.views,
        })),
      };
    }
    const known = new Map<string, Details | null>();
    const learn = (reply: Reply) => {
      for (const id of (reply.structuredContent as { missingVideoIds?: string[] } | undefined)?.missingVideoIds ?? []) known.set(id, null);
      for (const v of listIn<Details>(reply, 'videos')) known.set(v.id, v);
    };
    (await vidiq.cachedReplies('vidiq_get_videos_by_ids')).forEach(learn);
    const unknown = ids.filter((id) => !known.has(id)).sort();
    let notice: string | undefined;
    if (unknown.length) {
      try {
        const reply = await vidiq.callTool('vidiq_get_videos_by_ids', { videoIds: unknown });
        learn(reply);
        notice = reply.notice;
      } catch (err) {
        if (!(err instanceof VidiqError)) throw err;
        notice = err.message; // the cards already known keep their numbers
      }
    }
    return {
      source: 'vidiq' as const,
      videos: ids.flatMap((id) => known.get(id) ?? []).map((v) => ({
        id: v.id, title: v.title, channelId: v.channelId, channelTitle: v.channelTitle, publishedAt: v.publishedAt, description: v.description, tags: v.tags, thumbnail: v.thumbnail,
        views: v.viewCount, likes: v.likeCount, comments: v.commentCount, vph: v.vph, outlierScore: v.outlierScore, engagementRate: v.engagementRate,
      })),
      ...(notice ? { notice } : {}),
    };
  }

  return { history, changes, earnings, details };
}
