import type { Channels } from './channels.ts';
import type { Life, LifeDay } from './life.ts';
import type { createLiveStats } from './live-stats.ts';
import { LATE_DAYS } from './my-channel.ts';
import { pacificDay } from './pacific.ts';

const DAY = 86_400_000;
const PACE_DAYS = 28, HOURS_DAYS = 365, SHORTS_DAYS = 90, UPLOAD_DAYS = 90;
const MIN_GAINED = 10; // fewer new subscribers are chance
const MIN_DAYS = 7; // of the 28 with something watched: one good day is no pace
const FAR_DAYS = 730; // a date further away says nothing
const PER_REPORT = 100; // videos: YouTube refuses more than 50,000 videos x days

/** A limit that changes has its next value with the day it starts. */
type Limit = readonly (readonly [from: string, limit: number])[];
const always = (limit: number): Limit => [['', limit]];
const NEW_LIMITS = '2027-02-01';
/** YouTube's own limits to join the Partner Program, as its help pages gave them on `CHECKED` (DECISIONS #42). */
const CHECKED = '2026-12-25';
const HELP = 'https://support.google.com/youtube/answer/';
const SOURCES = [
  { title: 'YouTube Partner Program overview', url: HELP + '72851' }, { title: 'The first step from 500 subscribers', url: HELP + '13429240' },
  { title: 'Changes on February 1, 2027', url: HELP + '12843009' },
];
const TIERS = [
  { key: 'early', name: 'First step', gives: 'Money from viewers: memberships, Super Thanks, Super Chat and YouTube Shopping.', limits: { subscribers: always(500), uploads: always(3), hours: always(3000), shorts: always(3_000_000) } },
  { key: 'full', name: 'Full program', gives: 'Also a share of the money from ads and YouTube Premium.', limits: { subscribers: always(1000), hours: [['', 4000], [NEW_LIMITS, 8000]], shorts: [['', 10_000_000], [NEW_LIMITS, 20_000_000]] } },
] as const satisfies { key: string; name: string; gives: string; limits: Partial<Record<NeedKey, Limit>> }[];

type NeedKey = 'subscribers' | 'uploads' | 'hours' | 'shorts';
const NEEDS: Record<NeedKey, string> = { subscribers: 'Subscribers', uploads: `Public uploads, last ${UPLOAD_DAYS} days`, hours: 'Public watch hours, last 365 days', shorts: `Public Shorts views, last ${SHORTS_DAYS} days` };
/** `on`: the day the limit is reached at the pace of the last 28 days; null when none can be said, and `note` says why. */
type Need = { key: NeedKey; name: string; now: number | null; limit: number; next: { limit: number; from: string } | null; reached: boolean; on: string | null; note: string | null };
/** What a number does from here: `at(k)` is it `k` days after `from`, for at most `days` days. Else why that can't be said. */
type Pace = { from: string; at: (k: number) => number; days: number; gained: string; never: string } | { why: string };

/** 1, 10, 25, 50, 100, 250, 500, 1,000 and so on. */
const LADDER = [1, ...Array.from({ length: 9 }, (_, i) => [1, 2.5, 5].map((x) => x * 10 ** (i + 1))).flat()];
/** Where the steps begin, and what Analytics' daily numbers add to the total. */
const KINDS = {
  subscribers: { name: 'Subscribers', from: 1 }, views: { name: 'Views', from: 100 }, uploads: { name: 'Uploads', from: 1 },
  likes: { name: 'Likes', from: 1 }, hours: { name: 'Hours watched', from: 1 }, comments: { name: 'Comments', from: 1 },
} as const;
type Kind = keyof typeof KINDS;
type Counted = Exclude<Kind, 'uploads'>;
const ADDS: Record<Counted, (day: LifeDay) => number> = {
  subscribers: (d) => d.gained - d.lost, views: (d) => d.views, likes: (d) => d.likes, hours: (d) => d.minutes / 60, comments: (d) => d.comments,
};
/** The highest total there ever was, the total now, and the day each step was passed. */
type History = { top: number; total: number; on: Record<number, string> };

const HIDDEN = 'YouTube shows no subscriber count for your channel.';
const n = (x: number) => x.toLocaleString('en-US');
export const plus = (day: string, days: number) => new Date(Date.parse(day) + days * DAY).toISOString().slice(0, 10);
const text = (day: string) => new Date(day + 'T00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', year: 'numeric', month: 'short', day: 'numeric' });
/** The day it is in Manila, as YYYY-MM-DD. */
export const manilaDay = (iso: string) => new Date(Date.parse(iso) + 8 * 3_600_000).toISOString().slice(0, 10);
const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);
/** Rounded down, so 3,999.9 hours never look like 4,000. */
export const down = (x: number) => (x < 100 ? Math.floor(x * 10 + 1e-6) / 10 : Math.floor(x + 1e-6));
const limitOn = (limits: Limit, day: string) => limits.findLast(([from]) => from <= day)![1];

function judge(key: NeedKey, limits: Limit, today: string, now: number | null, pace: Pace): Need {
  const limit = limitOn(limits, today), later = limits.find(([from]) => from > today);
  const need = { key, name: NEEDS[key], now: now && down(now), limit, next: later ? { limit: later[1], from: later[0] } : null };
  if (now !== null && now >= limit) return { ...need, reached: true, on: null, note: null };
  if ('why' in pace) return { ...need, reached: false, on: null, note: pace.why };
  for (let k = 1; k <= pace.days; k++) {
    const on = plus(pace.from, k);
    if (on >= today && pace.at(k) >= limitOn(limits, on)) {
      const by = limitOn(limits, on);
      return { ...need, reached: false, on, note: `On pace for ${text(on)}${by === limit ? '' : `, for the ${n(by)} it takes by then`}: ${pace.gained}.` };
    }
  }
  return { ...need, reached: false, on: null, note: pace.never };
}

/** A sum over the last `window` days: the pace adds to it, and the days that get too old leave it. */
function rolling(days: Map<string, number>, end: string, window: number, first: string | null, what: string): { now: number; pace: Pace } {
  const inside = [...days].filter(([day]) => day > plus(end, -window) && day <= end), now = sum(inside.map(([, x]) => x));
  if (!first) return { now, pace: { why: 'There is no public video yet.' } };
  if (first > plus(end, 1 - PACE_DAYS)) {
    return { now, pace: { why: `Too little data for a date: your first public video came out on ${text(first)}, and a pace takes ${PACE_DAYS} full days. The first date can come around ${text(plus(first, PACE_DAYS - 1 + LATE_DAYS))}.` } };
  }
  const recent = inside.filter(([day, x]) => day > plus(end, -PACE_DAYS) && x > 0), gained = sum(recent.map(([, x]) => x)), perDay = gained / PACE_DAYS;
  if (down(gained) <= 0) return { now, pace: { why: `${gained > 0 ? 'Hardly any' : 'No'} ${what} in the last ${PACE_DAYS} days, so there is no date.` } };
  if (recent.length < MIN_DAYS) return { now, pace: { why: `Too little data for a date: ${what} came in on ${recent.length} of the last ${PACE_DAYS} days, and it takes ${MIN_DAYS}.` } };
  const said = `${n(down(gained))} ${what} in the last ${PACE_DAYS} days`;
  return {
    now, pace: {
      from: end, days: window, gained: said, at: (k) => perDay * k + sum(inside.filter(([day]) => day > plus(end, k - window)).map(([, x]) => x)),
      never: `Not reached at this pace: ${said} make about ${n(down(perDay * window))} in ${window} days.`,
    },
  };
}

/** The days a running total passed the steps. `counts`: our own daily counts, where only two days in a row show the day. */
function passed(days: { day: string; total: number }[], counts: boolean): Record<number, string> {
  const on: Record<number, string> = {};
  let top = 0, before = '';
  for (const { day, total } of days) {
    if (!counts || day === (before && plus(before, 1))) for (const step of LADDER) if (step > top && step <= total) on[step] = day;
    top = Math.max(top, total);
    before = day;
  }
  return on;
}

/** How far my channel is from YouTube's Partner Program, and the milestones it has passed (DECISIONS #42). */
export function createMilestones(deps: { life: Life; channels: Channels; liveStats: ReturnType<typeof createLiveStats>; now: () => Date }) {
  const { life, channels } = deps;

  /** Per day the watch hours and Shorts views that count for the Partner Program, as near as the reports come. */
  async function counting(videos: string[], first: string | null) {
    const today = pacificDay(deps.now()), oldest = plus(today, 1 - HOURS_DAYS - LATE_DAYS);
    const hours: Record<string, number> = {}, shorts: Record<string, number> = {};
    let last = plus(today, -LATE_DAYS);
    for (let i = 0; i < videos.length; i += PER_REPORT) {
      const rows = await life.report({
        startDate: first && first > oldest ? first : oldest, endDate: today, metrics: ['engagedViews', 'estimatedMinutesWatched'],
        dimensions: ['insightTrafficSourceType', 'creatorContentType', 'day'], filters: 'video==' + videos.slice(i, i + PER_REPORT).join(','),
      });
      for (const r of rows) {
        const day = String(r.day), source = r.insightTrafficSourceType, type = r.creatorContentType;
        if (day > last) last = day;
        if (type === 'SHORTS' && source === 'SHORTS') shorts[day] = (shorts[day] ?? 0) + Number(r.engagedViews ?? 0);
        if ((type === 'VIDEO_ON_DEMAND' || type === 'LIVE_STREAM') && source !== 'ADVERTISING') hours[day] = (hours[day] ?? 0) + Number(r.estimatedMinutesWatched ?? 0) / 60;
      }
    }
    return { hours, shorts, end: last };
  }

  /** What each number was day by day, and the days it passed the steps. */
  function histories(days: LifeDay[]) {
    const history = (add: (typeof ADDS)[Counted]): History => {
      let total = 0;
      const totals = days.map((d) => ({ day: d.day, total: total += add(d) }));
      return { top: Math.max(0, ...totals.map((d) => d.total)), total, on: passed(totals, false) };
    };
    return Object.fromEntries(Object.entries(ADDS).map(([kind, add]) => [kind, history(add)])) as Record<Counted, History>;
  }

  /** From our own daily counts (kept 30 days), which need no connection. */
  function subscriberPace(now: number | null, days: { day: string; subscribers: number | null }[]): Pace {
    const today = deps.now().toISOString().slice(0, 10); // our daily counts have UTC days
    if (now === null) return { why: HIDDEN };
    const points = days.flatMap((d) => (d.subscribers === null ? [] : [{ day: d.day, count: d.subscribers }]));
    if (!points.length) return { why: 'Too little data for a date: connect your channel in Channel Settings, so its subscribers are counted every day.' };
    const start = plus(today, -PACE_DAYS), from = points.findLast((p) => p.day <= start);
    if (!from) {
      return { why: `Too little data for a date: youtubeIQ has counted your subscribers since ${text(points[0].day)}, and a pace takes ${PACE_DAYS} days. The first date can come around ${text(plus(points[0].day, PACE_DAYS))}.` };
    }
    const gained = now - from.count, length = (Date.parse(today) - Date.parse(from.day)) / DAY, perDay = gained / length;
    const said = `${n(gained)} more in the last ${length} days`;
    if (gained < MIN_GAINED) return { why: gained <= 0 ? `No more subscribers than ${length} days ago, so there is no date.` : `Too few for a date: ${said}, and it takes ${MIN_GAINED}.` };
    return { from: today, at: (k) => now + perDay * k, days: FAR_DAYS, gained: said, never: `More than ${FAR_DAYS / 365} years away at this pace: ${said}.` };
  }

  /** Everything on the page; normally asks YouTube nothing (1 unit every 6 hours, for the channel). */
  async function read() {
    const now = deps.now(), today = pacificDay(now);
    const [info, videos, live] = await Promise.all([life.channel(), life.publicVideos(), deps.liveStats.read()]);
    const published = videos.map((v) => new Date(v.publishedAt).toISOString()).sort();
    const first = published.length ? pacificDay(new Date(published[0])) : null;
    const subscribers = live.numbers.subscribers.count ?? info.subscribers; // the count in the top bar
    const totals = (await channels.dailyTotals()).get(info.id) ?? [];
    const [counted, lived] = await Promise.all([life.asMe('counting', () => counting(videos.map((v) => v.id), first)), life.days()]);

    const sums = 'why' in counted ? null : {
      hours: rolling(new Map(Object.entries(counted.hours)), counted.end, HOURS_DAYS, first, 'hours'),
      shorts: rolling(new Map(Object.entries(counted.shorts)), counted.end, SHORTS_DAYS, first, 'views'),
    };
    const fresh = published.filter((at) => Date.parse(at) > now.getTime() - UPLOAD_DAYS * DAY).length;
    const numbers: Record<NeedKey, { now: number | null; pace: Pace }> = {
      subscribers: { now: subscribers, pace: subscriberPace(subscribers, totals) },
      uploads: { now: fresh, pace: { why: `${TIERS[0].limits.uploads[0][1] - fresh} more to publish.` } },
      hours: sums?.hours ?? { now: null, pace: counted as { why: string } }, shorts: sums?.shorts ?? { now: null, pace: counted as { why: string } },
    };
    const tiers = TIERS.map(({ limits, ...tier }) => ({ ...tier, needs: (Object.entries(limits) as [NeedKey, Limit][]).map(([key, limit]) => judge(key, limit, today, numbers[key].now, numbers[key].pace)) }));

    const reactions = (what: 'likes' | 'comments') => sum(videos.map((v) => v[what] ?? 0));
    const history = 'why' in lived ? null : histories(lived.days);
    const counts: Record<Kind, number | null> = { subscribers, views: info.views, uploads: published.length, likes: reactions('likes'), hours: history && Math.floor(history.hours.total + 1e-6), comments: reactions('comments') };
    const own = (what: 'subscribers' | 'views') => passed(totals.flatMap((d) => (d[what] === null ? [] : [{ day: d.day, total: d[what] }])), true);
    // Subscribers also go down: without the history, passing a step may not be the first time.
    const seen: Partial<Record<Kind, Record<number, string>>> = { views: own('views'), ...(history && { subscribers: own('subscribers') }) };
    const kinds = (Object.keys(KINDS) as Kind[]).map((key) => {
      const { name, from } = KINDS[key], count = counts[key], steps = LADDER.filter((step) => step >= from);
      const past = key === 'uploads' ? undefined : history?.[key];
      // Likes and comments are counted on my public videos; Analytics' total also has those of private and deleted ones.
      const top = Math.max(count ?? 0, key === 'likes' || key === 'comments' ? 0 : past?.top ?? 0);
      const reached = steps.filter((step) => step <= top + 1e-6).reverse()
        .map((at) => ({ at, on: (key === 'uploads' ? manilaDay(published[at - 1]) : past?.on[at] ?? seen[key]?.[at]) ?? null }));
      const unknown = count === null || reached.some((m) => !m.on);
      return {
        key, name, count, previous: reached[0]?.at ?? 0, next: steps.find((step) => step > top + 1e-6) ?? null, reached,
        note: !unknown ? null : key === 'subscribers' && count === null ? HIDDEN : 'why' in lived ? lived.why
          : 'Where the day is not known, YouTube Analytics has not counted that far yet. It runs 2 to 3 days late, and its totals can stay a little below the public count.',
      };
    });
    return {
      channel: { title: info.title, handle: info.handle, thumbnail: info.thumbnail },
      partner: { connected: !('off' in counted), checked: CHECKED, sources: SOURCES, counted: 'why' in counted || !first ? null : { start: plus(counted.end, 1 - HOURS_DAYS), startShorts: plus(counted.end, 1 - SHORTS_DAYS), end: counted.end }, tiers },
      kinds,
    };
  }

  return { read };
}

export type Milestones = Awaited<ReturnType<ReturnType<typeof createMilestones>['read']>>;
