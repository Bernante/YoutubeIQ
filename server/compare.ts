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

/** What a total gained over the last `days`, or over the fewer we counted; `days` of the answer says which. Null without two counts. */
export function gained(totals: DayTotals[], metric: Metric, days: number): { value: number; days: number } | null {
  const points = pointsOf(totals, metric), last = points.at(-1), from = last && points.find((p) => p.t >= last.t - days * DAY)!;
  return last && from !== last ? { value: last.total - from!.total, days: Math.round((last.t - from!.t) / DAY) } : null;
}

/** A total under this gives no percentage: 3 views more on 4 would be +75% (DECISIONS #39). */
export const MIN_BASE = 10;
type Side = { total: number; gained: number; perDay: number; growthPct: number | null };
/** Two channels between the same two days; `line`: growth in percent since `from`, for each day counted for both. */
export type Pair = { from: string; to: string; you: Side; other: Side; line: { day: string; you: number; other: number }[] };
export type PairPeriod = Record<Metric, Pair | null> & { missing: string[] };

export const dayText = (day: string) => new Date(day).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** "Dec 20 to Dec 22, Dec 24". `days` in order. */
function ranges(days: string[]): string {
  const runs: [string, string][] = [];
  for (const day of days) {
    const last = runs.at(-1);
    if (last && Date.parse(day) - Date.parse(last[1]) === DAY) last[1] = day;
    else runs.push([day, day]);
  }
  return runs.map(([a, b]) => (a === b ? dayText(a) : `${dayText(a)} to ${dayText(b)}`)).join(', ');
}

/**
 * My channel and one other side by side, only from days counted for both, so both numbers always cover the same time.
 * `missing` says what is left out and why. `name`: the other channel's.
 */
export function comparePair(mine: DayTotals[], theirs: DayTotals[], name: string): Record<Period, PairPeriod> {
  const until = [mine.at(-1)?.day ?? '', theirs.at(-1)?.day ?? ''].sort()[1];
  const both = mine.flatMap((you) => { const other = theirs.find((d) => d.day === you.day); return other ? [{ day: you.day, you, other }] : []; });

  function period(days: number): PairPeriod {
    if (!until) return { views: null, subscribers: null, videos: null, missing: ['There are no daily counts of the last 30 days for either channel.'] };
    const back = (n: number) => new Date(Date.parse(until) - n * DAY).toISOString().slice(0, 10);
    const missing: string[] = [];
    // Counts are kept 30 days, so the day 30 days ago is usually gone: that one is not called missing.
    const wanted = Array.from({ length: days < 30 ? days + 1 : days }, (_, i) => i).map(back).reverse();
    for (const [who, totals] of [['Your channel', mine], [name, theirs]] as const) {
      const gone = wanted.filter((day) => !totals.some((d) => d.day === day));
      if (gone.length) missing.push(`${who} has no count for ${ranges(gone)} (${gone.length} of ${wanted.length} days).`);
    }
    const shared = both.filter((d) => d.day >= back(days));
    if (shared.length < 2) missing.push('A comparison needs at least 2 days counted for both channels.');

    function pair(metric: Metric): Pair | null {
      const known = shared.flatMap(({ day, you, other }) => (you[metric] === null || other[metric] === null ? [] : [{ day, you: you[metric], other: other[metric] }]));
      if (known.length < 2) {
        const hides = [['Your channel', mine], [name, theirs]].filter(([, totals]) => (totals as DayTotals[]).at(-1)?.[metric] === null).map(([who]) => who);
        if (shared.length >= 2) missing.push(hides.length ? `No ${metric}: ${hides.join(' and ')} ${hides.length > 1 ? 'hide' : 'hides'} them.` : `No ${metric}: fewer than 2 days have them for both channels.`);
        return null;
      }
      const first = known[0], last = known.at(-1)!, time = (Date.parse(last.day) - Date.parse(first.day)) / DAY;
      const small = (['you', 'other'] as const).filter((who) => first[who] < MIN_BASE);
      const pct = (total: number, from: number) => round1(((total - from) / from) * 100);
      const side = (who: 'you' | 'other'): Side => ({
        total: last[who], gained: last[who] - first[who], perDay: round1((last[who] - first[who]) / time), growthPct: small.length ? null : pct(last[who], first[who]),
      });
      if (small.length && metric !== 'videos') missing.push(`No growth in percent for ${metric}: ${small.map((who) => (who === 'you' ? 'your channel' : name)).join(' and ')} had fewer than ${MIN_BASE} on ${dayText(first.day)}.`);
      return {
        from: first.day, to: last.day, you: side('you'), other: side('other'),
        line: small.length ? [] : known.map((d) => ({ day: d.day, you: pct(d.you, first.you), other: pct(d.other, first.other) })),
      };
    }
    return { views: pair('views'), subscribers: pair('subscribers'), videos: pair('videos'), missing };
  }
  return Object.fromEntries((Object.keys(PERIODS) as Period[]).map((p) => [p, period(PERIODS[p])])) as Record<Period, PairPeriod>;
}
