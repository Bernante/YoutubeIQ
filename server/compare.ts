/** What the Competitors page and the channel cards show, from our own daily counts (kept 30 days, DECISIONS #7). */
const DAY = 86_400_000;
/** The periods to pick. Growth compares with the same time before, so with 30 days of counts only 7 days can have it. */
export const PERIODS = { '7days': 7, '30days': 30 } as const;
/** How many parts the line of a period has: one a day, or one per 3 days. */
const PARTS: Record<Period, number> = { '7days': 7, '30days': 10 };
export const METRICS = ['views', 'subscribers', 'videos'] as const;
export type Period = keyof typeof PERIODS;
export type Metric = (typeof METRICS)[number];
/** A channel's totals at the end of one day; subscribers can be hidden. */
export type DayTotals = { day: string; views: number; videos: number; subscribers: number | null };
export type Compared = { value: number; perDay: number; growthPct: number | null; series: (number | null)[] };
type Point = { t: number; total: number };

const round1 = (x: number) => Math.round(x * 10) / 10;
/** How far from the day asked for a count may be: a day for a week, five for a month. */
const tolerance = (days: number) => Math.ceil(days / 7) * DAY;
const nearest = (points: Point[], t: number) => points.reduce((best, p) => (Math.abs(p.t - t) < Math.abs(best.t - t) ? p : best));
const pointsOf = (totals: DayTotals[], metric: Metric): Point[] =>
  totals.flatMap((d) => (d[metric] === null ? [] : [{ t: Date.parse(d.day), total: d[metric] }]));

function compareOne(points: Point[], end: number, days: number, parts: number): Compared {
  if (!points.length) return { value: 0, perDay: 0, growthPct: null, series: Array(parts * 2).fill(null) };
  const start = end - days * DAY, before = start - days * DAY;
  const first = points[0], last = points.at(-1)!, from = nearest(points, start), previous = nearest(points, before);
  /** Gain per day between two counts; null when they are the same one. */
  const rate = (a: Point, b: Point) => (b.t > a.t ? ((b.total - a.total) * DAY) / (b.t - a.t) : null);
  const now = rate(from, last), then = rate(previous, from);
  const known = end - last.t <= DAY && Math.abs(from.t - start) <= tolerance(days) && Math.abs(previous.t - before) <= tolerance(days);

  function totalAt(t: number) {
    if (t < first.t || t > last.t) return null;
    const i = points.findIndex((p) => p.t >= t);
    const b = points[i], a = points[i - 1] ?? b;
    return a === b ? b.total : a.total + ((b.total - a.total) * (t - a.t)) / (b.t - a.t);
  }
  const marks = Array.from({ length: parts * 2 + 1 }, (_, i) => totalAt(before + (i * days * DAY) / parts));

  return {
    value: last.total - from.total,
    perDay: round1(now ?? 0),
    growthPct: !known || now === null || then === null || now < 0 || then <= 0 ? null : round1(((now - then) / then) * 100),
    series: marks.slice(1).map((m, i) => (m === null || marks[i] === null ? null : m - marks[i]!)),
  };
}

/** `totals`: one row per day, oldest first; the periods end on `until`, the last day counted. */
export function compare(totals: DayTotals[], until: string) {
  return Object.fromEntries((Object.keys(PERIODS) as Period[]).map((p) => [p, Object.fromEntries(METRICS.map((m) =>
    [m, compareOne(pointsOf(totals, m), Date.parse(until), PERIODS[p], PARTS[p])]))])) as Record<Period, Record<Metric, Compared>>;
}

/** How much bigger a total got over the last `days` counted, in percent; null without a count from that long ago. */
export function gainPct(totals: DayTotals[], metric: Metric, days: number): number | null {
  const points = pointsOf(totals, metric);
  if (!points.length) return null;
  const last = points.at(-1)!, start = last.t - days * DAY, from = nearest(points, start);
  return Math.abs(from.t - start) > tolerance(days) || from.total <= 0 ? null : round1(((last.total - from.total) / from.total) * 100);
}
