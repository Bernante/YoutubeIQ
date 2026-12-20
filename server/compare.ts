/** The Competitors page's numbers, calculated the way vidIQ's page does it (read from its code and checked against the page, 2026-12-20). */
const DAY = 86_400_000;
const NEAR = 7 * DAY; // growth needs a count within a week of each end
const POINTS = 12; // per period: the line shows the previous period and this one
export const PERIODS = { '30days': 30, '60days': 60, year: 365 } as const;
export const METRICS = ['views', 'subscribers', 'videos'] as const;
export type Period = keyof typeof PERIODS;
export type Metric = (typeof METRICS)[number];
/** A channel's totals at the end of one day; subscribers can be hidden. */
export type DayTotals = { day: string; views: number; videos: number; subscribers: number | null };
export type Compared = { value: number; perDay: number; growthPct: number | null; series: (number | null)[] };

const round1 = (x: number) => Math.round(x * 10) / 10;

function compareOne(points: { t: number; total: number }[], today: number, days: number): Compared {
  if (!points.length) return { value: 0, perDay: 0, growthPct: null, series: Array(POINTS * 2).fill(null) };
  const nearest = (t: number) => points.reduce((best, p, i) => (Math.abs(p.t - t) < Math.abs(points[best].t - t) ? i : best), 0);
  const total = (t: number) => points[nearest(t)].total;
  const start = today - days * DAY, before = start - days * DAY;

  function gain(from: number, to: number) {
    const a = nearest(from), b = nearest(to);
    const far = Math.abs(points[a].t - from) > NEAR || Math.abs(points[b].t - to) > NEAR;
    return far || a === b ? null : points[b].total - points[a].total;
  }
  const now = gain(start, today), previous = gain(before, start);

  const first = points[0], last = points.at(-1)!;
  function totalAt(t: number) {
    if (t < first.t - NEAR || t > last.t + NEAR) return null;
    if (t <= first.t) return first.total;
    const i = points.findIndex((p) => p.t >= t);
    if (i < 0) return last.total;
    const a = points[i - 1], b = points[i];
    return a.total + ((b.total - a.total) * (t - a.t)) / (b.t - a.t);
  }
  const marks = Array.from({ length: POINTS * 2 + 1 }, (_, i) => totalAt(before + (i * days * DAY) / POINTS));

  return {
    // vidIQ counts up to the start of yesterday here, and up to now in the growth and the averages.
    value: total(today - 2 * DAY) - total(start),
    perDay: round1((last.total - total(start)) / (days === PERIODS.year ? Math.min(Math.max(points.length - 1, 1), days) : days)),
    growthPct: now === null || previous === null || now < 0 || previous <= 0 ? null : round1(((now - previous) / previous) * 100),
    series: marks.slice(1).map((m, i) => (m === null || marks[i] === null ? null : m - marks[i]!)),
  };
}

/** `totals`: one row per day, oldest first. */
export function compare(totals: DayTotals[], today: string) {
  const at = Date.parse(today);
  const one = (metric: Metric, days: number) =>
    compareOne(totals.flatMap((d) => (d[metric] === null ? [] : [{ t: Date.parse(d.day), total: d[metric] }])), at, days);
  return Object.fromEntries(Object.entries(PERIODS).map(([period, days]) =>
    [period, Object.fromEntries(METRICS.map((m) => [m, one(m, days)]))])) as Record<Period, Record<Metric, Compared>>;
}
