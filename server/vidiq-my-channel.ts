import { type Analytics, type Report, type ReportQuery } from './analytics.ts';
import { PERIODS } from './analytics-periods.ts';
import { InputError, type Channels } from './channels.ts';
import { NOT_CONNECTED } from './keywords.ts';
import { pacificDay } from './pacific.ts';
import { parseVideoInput } from './tags.ts';
import type { Tracker } from './tracker.ts';
import { VidiqError, type Vidiq } from './vidiq.ts';

const DAY = 86_400_000;
/** YouTube counts the last days late: reports end at the last day it has counted, at most this many days ago. */
const LATE_DAYS = 3;
/** Since this day YouTube counts a view from the first frame, so `views` runs higher; `engagedViews` did not change (vidIQ's tool text). */
const VIEWS_CHANGED = '2026-08-27';
const PAGE = 50, COMMENT_PAGE = 100; // the most vidIQ's tools give for one payment
const ONLY_VIDIQ = 'Connect vidIQ in Settings to see this.';

/** A day's numbers that can be added up: our name, and YouTube's. */
const SUMS = {
  views: 'views', engagedViews: 'engagedViews', minutes: 'estimatedMinutesWatched', subscribersGained: 'subscribersGained',
  subscribersLost: 'subscribersLost', likes: 'likes', comments: 'comments', shares: 'shares',
} as const;
type Sum = keyof typeof SUMS;
type DayRow = Record<Sum | 'averageViewPercentage', number> & { day: string };
type Totals = Record<Sum, number> & { averageViewDuration: number | null; averageViewPercentage: number | null };

/** A report's rows as objects keyed by YouTube's column names. */
function table(report: Report): Record<string, string | number | null>[] {
  if (!Array.isArray(report.columnHeaders)) throw new VidiqError('The channel analytics came in a form youtubeIQ cannot read.');
  const names = report.columnHeaders.map((h) => h.name);
  return (report.rows ?? []).map((row) => Object.fromEntries(names.map((name, i) => [name, row[i]])));
}

type Upload = {
  videoId: string; title: string; tags: string[]; privacyStatus: 'public' | 'unlisted' | 'private'; publishedAt: string; scheduledPublishAt: string | null;
  videoType: 'long' | 'short' | 'live' | null; thumbnailUrl: string | null; viewCount: number | null; likeCount: number | null; commentCount: number | null;
};
type Reply = { structuredContent?: unknown; notice?: string };

/** The list a reply carries under `key`. */
function listIn<T>(reply: Reply, key: string): T[] {
  const list = (reply.structuredContent as Record<string, T[]> | undefined)?.[key];
  if (!Array.isArray(list)) throw new VidiqError('vidIQ sent channel numbers youtubeIQ cannot read.');
  return list;
}
const noticeOf = (reply: { notice?: string }) => (reply.notice ? { notice: reply.notice } : {});
const nextPage = (reply: Reply) => (reply.structuredContent as { nextPageToken?: string | null }).nextPageToken ?? null;
const pageOf = (q: URLSearchParams) => (q.get('pageToken') ? { pageToken: q.get('pageToken') } : {});

/** vidIQ's "[m:ss] text" and "[h:mm:ss] text" lines, with the second each one starts at. */
function timedLines(text: string) {
  const lines: { at: number; text: string }[] = [];
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\[((?:\d+:)?\d+:\d\d)\] ?(.*)$/);
    if (m) lines.push({ at: m[1].split(':').reduce((all, part) => all * 60 + Number(part), 0), text: m[2] });
    else if (lines.length && line.trim()) lines.at(-1)!.text += ' ' + line.trim();
  }
  return lines;
}

const round = (n: number) => Math.round(n * 10) / 10;

function totals(rows: DayRow[]): Totals {
  const sum = (key: Sum) => rows.reduce((all, r) => all + r[key], 0);
  const sums = Object.fromEntries((Object.keys(SUMS) as Sum[]).map((key) => [key, sum(key)])) as Record<Sum, number>;
  return {
    ...sums,
    averageViewDuration: sums.views ? round((sums.minutes * 60) / sums.views) : null, // seconds
    averageViewPercentage: sums.views ? round(rows.reduce((all, r) => all + r.averageViewPercentage * r.views, 0) / sums.views) : null,
  };
}

/** Percent change of each number; null when there is nothing before to compare with. */
function changes(now: Totals, before: Totals, viewsFrom: 'views' | 'engagedViews') {
  const percent = (a: number | null, b: number | null) => (a === null || !b ? null : Math.round(((a - b) / b) * 100));
  const out = Object.fromEntries((Object.keys(now) as (keyof Totals)[]).map((key) => [key, percent(now[key], before[key])])) as Record<keyof Totals, number | null>;
  if (viewsFrom === 'views') return out;
  return { ...out, views: out.engagedViews, averageViewDuration: null, averageViewPercentage: null }; // averages are per view, so they moved too
}

/** My own channel's numbers from vidIQ (vidiq-data ticket 07); YouTube Analytics through our Google connection without it. */
export function createMyChannel(deps: { vidiq: Vidiq; analytics: Analytics; channels: Channels; tracker: Tracker; now: () => Date }) {
  const { vidiq } = deps;

  /** The channel connected in vidIQ (0 credits): the first one, or `wanted` when it is one of them. */
  async function channelId(wanted: string | null): Promise<string> {
    const reply = await vidiq.callTool('vidiq_user_channels');
    const ids = ((reply.structuredContent as { channels?: { channelId: string }[] } | undefined)?.channels ?? []).map((c) => c.channelId);
    if (!ids.length) throw new InputError('No YouTube channel is connected to vidIQ. Connect it in Channel Settings.');
    if (wanted && !ids.includes(wanted)) throw new InputError("This channel isn't connected to vidIQ.");
    return wanted ?? ids[0];
  }

  /** A YouTube Analytics report through vidIQ (5 credits), or through our own Google connection when vidIQ is not connected. */
  async function report(query: ReportQuery, wanted: string | null) {
    if (await vidiq.connected()) {
      const id = await channelId(wanted);
      const reply = await vidiq.callTool('vidiq_channel_analytics', { channelId: id, ...query });
      return { source: 'vidiq' as const, channelId: id, rows: table((reply.structuredContent ?? {}) as Report), ...noticeOf(reply) };
    }
    const own = await deps.analytics.report(query);
    if (!own.connected) return { source: 'own' as const, channelId: null, rows: null, notice: ONLY_VIDIQ };
    return { source: 'own' as const, channelId: null, rows: table(own.report) };
  }

  function period(q: URLSearchParams): number {
    const days = Number(q.get('days') ?? 28);
    if (!(PERIODS as readonly number[]).includes(days)) throw new InputError('days must be 7, 28 or 90');
    return days;
  }

  /** The last 7, 28 or 90 days day by day, their totals, and the change against as many days before: one call for all of it. */
  async function analytics(q: URLSearchParams) {
    const days = period(q);
    const now = deps.now();
    const back = (n: number, from = Date.parse(pacificDay(now))) => new Date(from - n * DAY).toISOString().slice(0, 10);
    const length = 2 * days + LATE_DAYS; // both periods, wherever in the last days they end
    const { rows, ...from } = await report({
      startDate: back(length - 1), endDate: back(0), dimensions: ['day'], metrics: [...Object.values(SUMS), 'averageViewPercentage'],
      sort: 'day', maxResults: length,
    }, q.get('channel'));
    if (!rows) return { ...from, current: null, previous: null, change: null, days: [] };

    const list = rows.map((r): DayRow => ({
      day: String(r.day), averageViewPercentage: Number(r.averageViewPercentage ?? 0),
      ...Object.fromEntries((Object.keys(SUMS) as Sum[]).map((key) => [key, Number(r[SUMS[key]] ?? 0)])) as Record<Sum, number>,
    })).sort((a, b) => a.day.localeCompare(b.day));
    const oldest = back(LATE_DAYS), last = list.at(-1)?.day ?? oldest;
    const end = last > oldest ? last : oldest;
    const start = back(days - 1, Date.parse(end)), before = back(2 * days - 1, Date.parse(end));
    const current = list.filter((r) => r.day >= start && r.day <= end), previous = list.filter((r) => r.day >= before && r.day < start);
    const viewsChangeFrom = before < VIEWS_CHANGED && end >= VIEWS_CHANGED ? 'engagedViews' as const : 'views' as const;
    const sums = totals(current), then = totals(previous);
    return { ...from, start, end, current: sums, previous: then, change: changes(sums, then, viewsChangeFrom), viewsChangeFrom, days: current };
  }

  /** Where the views of the last 7, 28 or 90 days came from, most views first. */
  async function traffic(q: URLSearchParams) {
    const days = period(q), now = deps.now();
    const { rows, ...from } = await report({
      startDate: pacificDay(new Date(now.getTime() - (days - 1) * DAY)), endDate: pacificDay(now),
      metrics: ['views', 'engagedViews', 'estimatedMinutesWatched'], dimensions: ['insightTrafficSourceType'], sort: '-views', maxResults: 50,
    }, q.get('channel'));
    return {
      ...from, traffic: (rows ?? []).map((r) => ({
        from: String(r.insightTrafficSourceType), views: Number(r.views), engagedViews: Number(r.engagedViews ?? 0), minutes: Number(r.estimatedMinutesWatched ?? 0),
      })).sort((a, b) => b.views - a.views),
    };
  }

  /** vidIQ's own Top Search Terms: all its rows on every plan, most watch time first (0 credits), from `days` days ago to today as its page asks (seen 2026-12-20). */
  async function vidiqSearchTerms(days: number) {
    const now = deps.now();
    const dates = `start=${pacificDay(new Date(now.getTime() - days * DAY))}&end=${pacificDay(now)}`;
    const reply = await vidiq.webRead<{ data?: [string, number, number][] }>(`/youtube/channels/top-search-terms?yt_channel_id=${await channelId(null)}&${dates}`);
    if (!Array.isArray(reply?.data)) throw new VidiqError('vidIQ sent search terms youtubeIQ cannot read.');
    return { connected: true as const, source: 'vidiq' as const, days, terms: reply.data.map(([term, views, minutes]) => ({ term, views, minutes })) };
  }

  /** Top Search Terms from vidIQ; from our Google connection (the same YouTube numbers) without vidIQ or when it fails. */
  async function topSearchTerms(days: number) {
    if (!(await vidiq.connected())) return deps.analytics.topSearchTerms(days);
    try {
      return await vidiqSearchTerms(days);
    } catch (err) {
      if (!(err instanceof VidiqError || err instanceof InputError)) throw err;
      const own = await deps.analytics.topSearchTerms(days).catch(() => null);
      if (own?.connected) return own;
      throw err;
    }
  }

  /** Every video of my channel, private, unlisted and scheduled ones too, newest first (5 credits per 50). */
  async function videos(q: URLSearchParams) {
    if (!(await vidiq.connected())) {
      const mine = (await deps.channels.list()).channels.find((c) => c.isMine);
      const own = mine ? (await deps.tracker.videos(mine.id)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)) : [];
      return {
        source: 'own' as const, notice: NOT_CONNECTED, nextPageToken: null,
        videos: own.map((v) => ({
          id: v.id, title: v.title, tags: null, privacy: 'public' as const, scheduledAt: null, publishedAt: v.publishedAt,
          type: v.isShort ? 'short' as const : 'long' as const, thumbnail: v.thumbnail, views: v.views, likes: v.likes, comments: v.comments,
        })),
      };
    }
    const reply = await vidiq.callTool('vidiq_user_videos', { channelId: await channelId(q.get('channel')), limit: PAGE, order: 'newest', ...pageOf(q) });
    return {
      source: 'vidiq' as const, nextPageToken: nextPage(reply), ...noticeOf(reply),
      videos: listIn<Upload>(reply, 'videos').map((v) => ({
        id: v.videoId, title: v.title, tags: v.tags, privacy: v.privacyStatus, scheduledAt: v.scheduledPublishAt, publishedAt: v.publishedAt,
        type: v.videoType, thumbnail: v.thumbnailUrl, views: v.viewCount, likes: v.likeCount, comments: v.commentCount,
      })),
    };
  }

  /** Comment threads with their replies, as vidIQ sends them: of my whole channel, or of one video (5 credits per 100). */
  async function comments(q: URLSearchParams) {
    const order = q.get('order') ?? 'time';
    if (order !== 'time' && order !== 'relevance') throw new InputError('order must be time or relevance');
    const video = q.get('video') ? parseVideoInput(q.get('video')!) : null;
    if (!(await vidiq.connected())) return { source: 'own' as const, comments: [], nextPageToken: null, notice: ONLY_VIDIQ };
    const about = video ? { videoId: video } : { channelId: await channelId(q.get('channel')) };
    const reply = await vidiq.callTool('vidiq_video_comments', { ...about, order, maxResult: COMMENT_PAGE, ...pageOf(q) });
    return { source: 'vidiq' as const, comments: listIn<object>(reply, 'comments'), nextPageToken: nextPage(reply), ...noticeOf(reply) };
  }

  /** How many views my videos usually have some minutes after publishing (5 credits). */
  async function curve(q: URLSearchParams) {
    if (!(await vidiq.connected())) return { source: 'own' as const, curve: [], notice: ONLY_VIDIQ };
    const reply = await vidiq.callTool('vidiq_channel_performance_trends', { channelId: await channelId(q.get('channel')) });
    return { source: 'vidiq' as const, curve: listIn<object>(reply, 'trends'), ...noticeOf(reply) };
  }

  /** When my subscribers are active, and the channels they also follow (5 credits; free while vidIQ is still making the report). */
  async function audience(q: URLSearchParams) {
    const timezoneOffset = q.get('timezone') ?? 'Z';
    if (!/^(Z|[+-](0\d|1[0-7]):00|[+-]18:00)$/.test(timezoneOffset)) throw new InputError('timezone must be Z or a whole-hour offset like +08:00');
    const empty = { bestTimeToPost: null, topChannels: [] };
    if (!(await vidiq.connected())) return { source: 'own' as const, status: 'unavailable', ...empty, notes: [], notice: ONLY_VIDIQ };
    const reply = await vidiq.callTool('vidiq_subscriber_insights', { channelId: await channelId(q.get('channel')), timezoneOffset });
    const got = (reply.structuredContent ?? {}) as { reportStatus?: string; message?: string; bestTimeToPost?: object; notes?: string[] };
    if (got.reportStatus) return { source: 'vidiq' as const, status: got.reportStatus, ...empty, notes: got.message ? [got.message] : [] };
    return {
      source: 'vidiq' as const, status: 'ready', bestTimeToPost: got.bestTimeToPost ?? null, topChannels: listIn<object>(reply, 'topChannels'),
      notes: got.notes ?? [], ...noticeOf(reply),
    };
  }

  /** What a niche's viewers ask for in comments, or how they back one `idea` (5 credits). vidIQ works on it for a while: ask again while pending. */
  async function commentInsights(q: URLSearchParams) {
    const niche = q.get('niche')?.trim(), idea = q.get('idea')?.trim();
    if (!niche) throw new InputError('Type a niche (?niche=...)');
    if (!(await vidiq.connected())) return { source: 'own' as const, status: 'unavailable', insights: null, notice: ONLY_VIDIQ };
    const job = await vidiq.callJob('vidiq_comment_insights', idea ? { mode: 'validate', niche, idea } : { mode: 'discover', niche });
    return { source: 'vidiq' as const, status: job.result ? 'ready' : 'pending', insights: job.result, ...noticeOf(job) };
  }

  /** A video's captions as timed lines, in its own language (5 credits). */
  async function transcript(videoId: string) {
    if (!(await vidiq.connected())) return { source: 'own' as const, language: null, lines: [], notice: ONLY_VIDIQ };
    const reply = await vidiq.callTool('vidiq_video_transcript', { videoId });
    const got = reply.structuredContent as { transcription?: string; language?: string } | undefined;
    if (typeof got?.transcription !== 'string') throw new VidiqError('vidIQ sent a transcript youtubeIQ cannot read.');
    return { source: 'vidiq' as const, language: got.language ?? null, lines: timedLines(got.transcription), ...noticeOf(reply) };
  }

  return { channelId, analytics, traffic, topSearchTerms, videos, comments, curve, audience, commentInsights, transcript };
}
