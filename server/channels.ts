import type { Queries, Store } from './store.ts';
import { normalize } from './keywords.ts';
import type { Searches } from './searches.ts';
import type { ChannelInfo, ChannelRef, YouTube } from './youtube.ts';

export class InputError extends Error {}
export class ChannelNotFoundError extends Error {}

const CHANNEL_ID = /^UC[\w-]{22}$/;
const MAX_BULK_LINES = 100;
const HANDLE = /^@?[\w.-]{3,30}$/;
const DAY = 86_400_000;

export const GROWTH_DAYS = [7, 14, 28, 30] as const;
export const GROWTH_METRICS = ['views', 'subscribers', 'videoCount', 'avgDailyViews', 'avgDailySubscribers', 'avgDailyVideos'] as const;
export const GROWTH_MODES = ['daily', 'cumulative', 'total'] as const;
export type GrowthDays = (typeof GROWTH_DAYS)[number];
export type GrowthMetric = (typeof GROWTH_METRICS)[number];
export type GrowthMode = (typeof GROWTH_MODES)[number];
export type GrowthQuery = { days: GrowthDays; metric: GrowthMetric; mode: GrowthMode; normalize: boolean };

export function parseGrowthQuery(q: URLSearchParams): GrowthQuery {
  const rawDays = q.get('days');
  const days = rawDays === null || rawDays === '' ? 30 : Number(rawDays);
  if (!(GROWTH_DAYS as readonly number[]).includes(days)) throw new InputError('days must be 7, 14, 28 or 30');

  const rawMetric = q.get('metric') || 'views';
  if (!(GROWTH_METRICS as readonly string[]).includes(rawMetric)) throw new InputError(`Unknown metric: ${rawMetric}`);

  const rawMode = q.get('mode') || 'daily';
  if (!(GROWTH_MODES as readonly string[]).includes(rawMode)) throw new InputError('mode must be daily, cumulative or total');

  const rawNorm = q.get('normalize');
  let normalize = false;
  if (rawNorm !== null && rawNorm !== '') {
    if (rawNorm === '1' || rawNorm === 'true') normalize = true;
    else if (rawNorm === '0' || rawNorm === 'false') normalize = false;
    else throw new InputError('normalize must be 0, 1, true or false');
  }
  return { days: days as GrowthDays, metric: rawMetric as GrowthMetric, mode: rawMode as GrowthMode, normalize };
}

const dayMs = (day: string) => Date.parse(day + 'T00:00:00Z');
const daysBetween = (from: string, to: string) => Math.round((dayMs(to) - dayMs(from)) / DAY);

function snapValue(s: SnapshotRow, metric: GrowthMetric): number | null {
  if (metric === 'subscribers' || metric === 'avgDailySubscribers') return s.subscribers;
  if (metric === 'videoCount' || metric === 'avgDailyVideos') return s.video_count;
  return s.views;
}

function buildPoints(series: SnapshotRow[], cutoffMs: number, opts: GrowthQuery): { day: string; value: number | null }[] {
  const window = series.filter((s) => dayMs(s.day) >= cutoffMs);
  let points: { day: string; value: number | null }[] = [];

  if (opts.metric.startsWith('avgDaily')) {
    if (window.length >= 2) {
      const base = window[0];
      const v0 = snapValue(base, opts.metric);
      for (let i = 1; i < window.length; i++) {
        const cur = window[i];
        const vi = snapValue(cur, opts.metric);
        const span = daysBetween(base.day, cur.day);
        points.push({ day: cur.day, value: v0 === null || vi === null || span <= 0 ? null : (vi - v0) / span });
      }
    }
  } else if (opts.mode === 'total') {
    points = window.map((s) => ({ day: s.day, value: snapValue(s, opts.metric) }));
  } else if (opts.mode === 'cumulative') {
    if (window.length > 0) {
      const v0 = snapValue(window[0], opts.metric);
      points = window.map((s) => {
        const vi = snapValue(s, opts.metric);
        return { day: s.day, value: v0 === null || vi === null ? null : vi - v0 };
      });
    }
  } else {
    for (let i = 1; i < series.length; i++) {
      if (dayMs(series[i].day) <= cutoffMs) continue;
      const prev = snapValue(series[i - 1], opts.metric);
      const curr = snapValue(series[i], opts.metric);
      const span = daysBetween(series[i - 1].day, series[i].day);
      points.push({ day: series[i].day, value: prev === null || curr === null || span <= 0 ? null : (curr - prev) / span });
    }
  }

  if (opts.normalize) {
    const nums = points.map((p) => p.value).filter((v): v is number => v !== null);
    if (nums.length > 0) {
      const avg = nums.reduce((a, b) => a + b, 0) / nums.length;
      if (avg !== 0) points = points.map((p) => ({ day: p.day, value: p.value === null ? null : p.value / avg }));
      else if (nums.some((v) => v !== 0)) points = points.map((p) => ({ day: p.day, value: null }));
    }
  }
  return points;
}

function periodGrowth(series: SnapshotRow[], windowDays: number, daysTracked: number) {
  const { end, start } = periodEndpoints(series, windowDays);
  if (!start || !end) {
    return { enoughHistory: false, daysTracked, viewsGained: null, growthRatePct: null, avgDailyViews: null };
  }
  const viewsGained = end.views - start.views;
  const avgDailyViews = viewsGained / windowDays;
  const growthRatePct = start.views > 0 ? (viewsGained / start.views) * 100 : null;
  return { enoughHistory: true, daysTracked, viewsGained, growthRatePct, avgDailyViews };
}

function periodEndpoints(series: SnapshotRow[], days: number, offset = 0) {
  const latest = series.at(-1);
  const onDay = (ago: number) => latest && series.find((s) => daysBetween(s.day, latest.day) === ago);
  return { start: onDay(offset + days), end: onDay(offset) };
}

function compareStats(series: SnapshotRow[], metric: 'views' | 'subscribers' | 'videoCount') {
  function gain(days: number, offset = 0) {
    const { start, end } = periodEndpoints(series, days, offset);
    const before = start ? snapValue(start, metric) : null;
    const after = end ? snapValue(end, metric) : null;
    return before === null || after === null ? null : after - before;
  }
  const percent = (current: number | null, previous: number | null) =>
    current === null || previous === null || previous === 0 ? null : ((current - previous) / Math.abs(previous)) * 100;
  const latest = series.at(-1);
  const thisWeek = gain(7);
  const previousWeek = gain(7, 7);
  return {
    total: latest ? snapValue(latest, metric) : null,
    thisWeek, previousWeek, vsPreviousWeekPct: percent(thisWeek, previousWeek),
  };
}

/** Turns what the user typed (URL, @handle or channel ID) into a lookup for channels.list. */
export function parseChannelInput(raw: string): ChannelRef {
  const input = raw.trim();
  if (CHANNEL_ID.test(input)) return { id: input };
  if (/youtube\.com|youtu\.be/i.test(input)) {
    let url: URL;
    try { url = new URL(/^https?:\/\//i.test(input) ? input : 'https://' + input); } catch { throw new InputError(`Not a valid URL: ${input}`); }
    let first: string | undefined, second: string | undefined;
    try { [first, second] = url.pathname.split('/').filter(Boolean).map(decodeURIComponent); } catch { throw new InputError(`Not a valid URL: ${input}`); }
    if (first?.startsWith('@') && HANDLE.test(first)) return { handle: first };
    if (first === 'channel' && second && CHANNEL_ID.test(second)) return { id: second };
    throw new InputError(`Can't read a channel from ${input}. Use the channel's @handle or its /channel/UC… address.`);
  }
  if (HANDLE.test(input)) return { handle: input.startsWith('@') ? input : '@' + input };
  throw new InputError(`Not a channel URL, @handle or channel ID: ${input}`);
}

type Row = {
  id: string; title: string; handle: string; thumbnail: string | null; subscribers: number | null;
  views: number; video_count: number; added_at: string; stats_at: string;
};

type SnapshotRow = {
  channel_id: string; day: string; taken_at: string;
  subscribers: number | null; views: number; video_count: number;
};

export function createChannels(deps: { store: Store; youtube: YouTube; searches: Searches; now: () => Date; myHandle: string }) {
  const { store } = deps;
  const norm = (h: string) => h.replace(/^@/, '').toLowerCase();
  const toChannel = (r: Row) => ({
    id: r.id, title: r.title, handle: r.handle, thumbnail: r.thumbnail,
    subscribers: r.subscribers, views: r.stats_at ? r.views : null, videoCount: r.stats_at ? r.video_count : null,
    isMine: norm(r.handle) === norm(deps.myHandle), addedAt: r.added_at, statsAt: r.stats_at || null,
  });
  const byId = (q: Queries, id: string) => q.get<Row>('SELECT * FROM channels WHERE id = $1', [id]);
  const upsertSnapshot = (q: Queries, info: ChannelInfo, day: string, takenAt: string) => q.run(`
    INSERT INTO channel_snapshots (channel_id, day, taken_at, subscribers, views, video_count)
    VALUES ($1, $2, $3, $4, $5, $6)
    ON CONFLICT (channel_id, day) DO UPDATE SET
      taken_at = excluded.taken_at,
      subscribers = excluded.subscribers,
      views = excluded.views,
      video_count = excluded.video_count`, [info.id, day, takenAt, info.subscribers, info.views, info.videoCount]);

  /** `q`: the store, or the open transaction's `tx`. */
  async function find(q: Queries, ref: ChannelRef) {
    const row = 'id' in ref ? await byId(q, ref.id) : await q.get<Row>('SELECT * FROM channels WHERE lower(handle) = $1', ['@' + norm(ref.handle)]);
    return row && toChannel(row);
  }

  async function list() {
    const channels = (await store.all<Row>('SELECT * FROM channels ORDER BY lower(title)')).map(toChannel);
    const updatedAt = channels.reduce<string | null>((max, c) => c.statsAt && (!max || c.statsAt > max) ? c.statsAt : max, null);
    return { channels, updatedAt };
  }

  /** Adds one channel. Already tracked: returns it without calling YouTube when we can tell from the input. */
  async function add(input: string) {
    const ref = parseChannelInput(input);
    const known = await find(store, ref);
    if (known) return { status: 'already' as const, channel: known };
    const info = await deps.youtube.getChannel(ref);
    if (!info) throw new ChannelNotFoundError(`Channel not found: ${input.trim()}`);
    const now = deps.now().toISOString();
    return store.transaction(async (tx) => {
      const sameId = await find(tx, { id: info.id });
      if (sameId) return { status: 'already' as const, channel: sameId };
      await tx.run(`
        INSERT INTO channels (id, title, handle, thumbnail, uploads_playlist, subscribers, views, video_count, added_at, stats_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [info.id, info.title, info.handle, info.thumbnail, info.uploadsPlaylist, info.subscribers, info.views, info.videoCount, now, now]);
      await upsertSnapshot(tx, info, now.slice(0, 10), now);
      return { status: 'added' as const, channel: (await find(tx, { id: info.id }))! };
    });
  }

  /** Channels by name, in YouTube's order, with their numbers: one search + 1 unit, free again for 24 hours. */
  async function searchByName(raw: string) {
    const name = normalize(raw);
    if (!name) throw new InputError('Type a channel name.');
    const { ids, updatedAt } = await deps.searches.search('channels:' + name, () => deps.youtube.searchChannels(name));
    const { found } = await deps.searches.once('channels-stats:' + name, async () => ({ found: await deps.youtube.getChannels(ids), updatedAt }));
    const byId = new Map(found.map((c) => [c.id, c]));
    const tracked = new Set((await store.all<{ id: string }>('SELECT id FROM channels')).map((r) => r.id));
    return {
      channels: ids.flatMap((id) => byId.get(id) ?? []).map(({ uploadsPlaylist, ...c }) => ({ ...c, tracked: tracked.has(c.id) })),
      updatedAt, searchesLeft: (await deps.searches.limit()).left,
    };
  }

  /** One channel per line; blank lines skipped. Lines run one by one so each gets its own result. */
  async function addMany(text: string) {
    const report = { added: [] as string[], alreadyTracked: [] as string[], failed: [] as { line: string; error: string }[] };
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > MAX_BULK_LINES) throw new InputError(`Add at most ${MAX_BULK_LINES} channels at once (got ${lines.length}).`);
    for (const line of lines) {
      try {
        const { status } = await add(line);
        (status === 'added' ? report.added : report.alreadyTracked).push(line);
      } catch (err) {
        report.failed.push({ line, error: err instanceof Error ? err.message : String(err) });
      }
    }
    return report;
  }

  /** Stops tracking a channel; its stored data goes with it. Returns false when it wasn't tracked. */
  async function remove(id: string) {
    return (await store.run('DELETE FROM channels WHERE id = $1', [id])) > 0;
  }

  /** Refreshes stats and stores one snapshot per tracked channel per UTC day. */
  async function snapshotDaily(): Promise<string[]> {
    const tracked = await store.all<{ id: string; title: string }>('SELECT id, title FROM channels');
    if (tracked.length === 0) return [];
    const infos = new Map((await deps.youtube.getChannels(tracked.map((c) => c.id))).map((c) => [c.id, c]));
    const now = deps.now().toISOString();
    const day = now.slice(0, 10);
    const errors: string[] = [];
    await store.transaction(async (tx) => {
      for (const c of tracked) {
        const info = infos.get(c.id);
        if (!info) {
          if (await byId(tx, c.id)) errors.push(`Channel not found on YouTube: ${c.title}`);
          continue;
        }
        const changes = await tx.run(`
          UPDATE channels SET title = $1, handle = $2, thumbnail = $3, subscribers = $4, views = $5, video_count = $6, stats_at = $7
          WHERE id = $8`, [info.title, info.handle, info.thumbnail, info.subscribers, info.views, info.videoCount, now, info.id]);
        if (changes) await upsertSnapshot(tx, info, day, now);
      }
    });
    return errors;
  }

  async function growth(opts: GrowthQuery = { days: 30, metric: 'views', mode: 'daily', normalize: false }) {
    const rows = await store.all<Row>('SELECT * FROM channels ORDER BY lower(title)');
    const snaps = await store.all<SnapshotRow>('SELECT * FROM channel_snapshots ORDER BY day');
    const byChannel = new Map<string, SnapshotRow[]>();
    let updatedAt: string | null = null;
    let latestDay: string | null = null;
    for (const s of snaps) {
      if (!updatedAt || s.taken_at > updatedAt) updatedAt = s.taken_at;
      if (!latestDay || s.day > latestDay) latestDay = s.day;
      const list = byChannel.get(s.channel_id) ?? [];
      list.push(s);
      byChannel.set(s.channel_id, list);
    }
    const anchorDay = latestDay ?? deps.now().toISOString().slice(0, 10);
    const cutoffMs = dayMs(anchorDay) - opts.days * DAY;
    return {
      days: opts.days,
      metric: opts.metric,
      mode: opts.mode,
      normalize: opts.normalize,
      updatedAt,
      channels: rows.map((r) => {
        const ch = toChannel(r);
        const series = byChannel.get(ch.id) ?? [];
        const daysTracked = series.length >= 2 ? daysBetween(series[0].day, series[series.length - 1].day) : 0;
        return {
          ...ch,
          addedDay: ch.addedAt.slice(0, 10),
          daysTracked,
          periods: {
            7: periodGrowth(series, 7, daysTracked),
            14: periodGrowth(series, 14, daysTracked),
            28: periodGrowth(series, 28, daysTracked),
          },
          stats: {
            views: compareStats(series, 'views'),
            subscribers: compareStats(series, 'subscribers'),
            videoCount: compareStats(series, 'videoCount'),
          },
          points: buildPoints(series, cutoffMs, opts),
        };
      }),
    };
  }

  return { list, add, addMany, searchByName, remove, snapshotDaily, growth };
}

export type Channels = ReturnType<typeof createChannels>;
