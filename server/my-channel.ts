import { type Analytics, type Report } from './analytics.ts';
import { PERIODS } from './analytics-periods.ts';
import { InputError, type Channels } from './channels.ts';
import { pacificDay } from './pacific.ts';
import type { Tracker } from './tracker.ts';
import { YouTubeError } from './youtube.ts';

const DAY = 86_400_000;
/** YouTube counts the last days late: reports end at the last day it has counted, at most this many days ago. */
const LATE_DAYS = 3;
/** Since this day YouTube counts a view from the first frame, so `views` runs higher; `engagedViews` did not change. */
const VIEWS_CHANGED = '2026-08-27';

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
  if (!Array.isArray(report.columnHeaders)) throw new YouTubeError('The channel analytics came in a form youtubeIQ cannot read.');
  const names = report.columnHeaders.map((h) => h.name);
  return (report.rows ?? []).map((row) => Object.fromEntries(names.map((name, i) => [name, row[i]])));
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

/** My own channel's numbers: YouTube Analytics through the Google connection, and the videos we follow. */
export function createMyChannel(deps: { analytics: Analytics; channels: Channels; tracker: Tracker; now: () => Date }) {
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
    const answer = await deps.analytics.report({
      startDate: back(length - 1), endDate: back(0), dimensions: ['day'], metrics: [...Object.values(SUMS), 'averageViewPercentage'],
      sort: 'day', maxResults: length,
    });
    if (!answer.connected) return answer;

    const list = table(answer.report).map((r): DayRow => ({
      day: String(r.day), averageViewPercentage: Number(r.averageViewPercentage ?? 0),
      ...Object.fromEntries((Object.keys(SUMS) as Sum[]).map((key) => [key, Number(r[SUMS[key]] ?? 0)])) as Record<Sum, number>,
    })).sort((a, b) => a.day.localeCompare(b.day));
    const oldest = back(LATE_DAYS), last = list.at(-1)?.day ?? oldest;
    const end = last > oldest ? last : oldest;
    const start = back(days - 1, Date.parse(end)), before = back(2 * days - 1, Date.parse(end));
    const current = list.filter((r) => r.day >= start && r.day <= end), previous = list.filter((r) => r.day >= before && r.day < start);
    const viewsChangeFrom = before < VIEWS_CHANGED && end >= VIEWS_CHANGED ? 'engagedViews' as const : 'views' as const;
    const sums = totals(current), then = totals(previous);
    return { connected: true as const, start, end, current: sums, previous: then, change: changes(sums, then, viewsChangeFrom), viewsChangeFrom, days: current };
  }

  /** Where the views of the last 7, 28 or 90 days came from, most views first. */
  async function traffic(q: URLSearchParams) {
    const days = period(q), now = deps.now();
    const answer = await deps.analytics.report({
      startDate: pacificDay(new Date(now.getTime() - (days - 1) * DAY)), endDate: pacificDay(now),
      metrics: ['views', 'engagedViews', 'estimatedMinutesWatched'], dimensions: ['insightTrafficSourceType'], sort: '-views', maxResults: 50,
    });
    if (!answer.connected) return answer;
    return {
      connected: true as const, traffic: table(answer.report).map((r) => ({
        from: String(r.insightTrafficSourceType), views: Number(r.views), engagedViews: Number(r.engagedViews ?? 0), minutes: Number(r.estimatedMinutesWatched ?? 0),
      })).sort((a, b) => b.views - a.views),
    };
  }

  /** My channel's public videos, newest first: the ones we follow. */
  async function videos() {
    const mine = (await deps.channels.list()).channels.find((c) => c.isMine);
    const own = mine ? (await deps.tracker.videos(mine.id)).sort((a, b) => b.publishedAt.localeCompare(a.publishedAt)) : [];
    return {
      videos: own.map((v) => ({
        id: v.id, title: v.title, publishedAt: v.publishedAt, type: v.isShort ? 'short' as const : 'long' as const,
        thumbnail: v.thumbnail, views: v.views, likes: v.likes, comments: v.comments,
      })),
    };
  }

  return { analytics, traffic, videos };
}
