import { InputError } from './channels.ts';
import type { Life, LifeDay } from './life.ts';
import { down, manilaDay, plus, type createMilestones } from './milestones.ts';
import { LATE_DAYS } from './my-channel.ts';
import { pacificDay } from './pacific.ts';

const TOP = 200; // the most YouTube gives: private and deleted videos can be among them
const FIRSTS = [100, 1000, 10_000, 100_000, 1_000_000], ALWAYS = 10_000; // a later first shows once it is reached
const BEST_DAYS = 3, DAYS_PER_BEST = 7; // of a few days nearly all would be "best"
const SILENT_DAYS = 7; // no numbers for longer than this: nobody watched, YouTube is not that late
const MONTHS = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));

const earlier = (a: string, b: string) => (a < b ? a : b);
const hours = (minutes: number) => down(minutes / 60);
const sum = (all: number[]) => all.reduce((a, b) => a + b, 0);

/** Year in Review: one year of my channel from YouTube Analytics, and the channel's firsts (DECISIONS #45). */
export function createYearInReview(deps: { life: Life; milestones: ReturnType<typeof createMilestones>; now: () => Date }) {
  const { life } = deps;

  /** The year's most watched videos by ID, most views first. */
  const topVideos = (year: number) => life.asMe('year:' + year, async () => {
    const rows = await life.report({ startDate: `${year}-01-01`, endDate: earlier(`${year}-12-31`, pacificDay(deps.now())), metrics: ['views', 'estimatedMinutesWatched'], dimensions: ['video'], sort: '-views', maxResults: TOP });
    return { top: rows.map((r) => ({ id: String(r.video), views: Number(r.views ?? 0), minutes: Number(r.estimatedMinutesWatched ?? 0) })).sort((a, b) => b.views - a.views) };
  });

  /** What happened first, and the days with the most views. */
  async function journey(first: { id: string; title: string; day: string } | undefined, days: LifeDay[] | null) {
    const { kinds } = await deps.milestones.read(), { count, reached } = kinds.find((k) => k.key === 'views')!;
    const watched = (days ?? []).filter((d) => d.views > 0);
    return {
      first: first ? { id: first.id, title: first.title, day: first.day } : null, count, counted: days !== null,
      views: FIRSTS.map((at) => { const got = reached.find((m) => m.at === at); return { at, reached: !!got, on: got?.on ?? null }; }).filter((v) => v.reached || v.at <= ALWAYS),
      best: watched.sort((a, b) => b.views - a.views || a.day.localeCompare(b.day)).slice(0, Math.min(BEST_DAYS, Math.ceil(watched.length / DAYS_PER_BEST))).map(({ day, views }) => ({ day, views })),
    };
  }

  /** `?year=`; left out: the year it is, and in January the one before. */
  async function read(q: URLSearchParams) {
    const today = manilaDay(deps.now().toISOString()), thisYear = Number(today.slice(0, 4));
    const [info, videos, lived] = await Promise.all([life.channel(), life.publicVideos(), life.days()]);
    const days = 'why' in lived ? [] : lived.days;
    const published = videos.map((v) => ({ ...v, day: manilaDay(v.publishedAt) })).sort((a, b) => a.publishedAt.localeCompare(b.publishedAt));

    const began = [published[0]?.day, days.find((d) => d.views > 0)?.day, today].filter((d) => d !== undefined).sort()[0];
    const years = Array.from({ length: thisYear - Number(began.slice(0, 4)) + 1 }, (_, i) => thisYear - i);
    const year = Number(q.get('year') ?? (today.slice(5, 7) === '01' && years[1] ? years[1] : thisYear));
    if (!years.includes(year)) throw new InputError(`year must be one of ${years.join(', ')}`);

    const now = pacificDay(deps.now()), newest = days.at(-1)?.day ?? '';
    const last = newest >= plus(now, -SILENT_DAYS) ? newest : plus(now, -LATE_DAYS);
    const counted = { start: `${year}-01-01`, end: earlier(`${year}-12-31`, last) };
    const its = days.filter((d) => d.day >= counted.start && d.day <= counted.end), known = !('why' in lived) && counted.end >= counted.start;
    const uploads = published.filter((v) => v.day.startsWith(String(year)));
    const months = MONTHS.map((m) => {
      const month = `${year}-${m}`;
      return { month, views: known && month <= counted.end.slice(0, 7) ? sum(its.filter((d) => d.day.startsWith(month)).map((d) => d.views)) : null, uploads: uploads.filter((v) => v.day.startsWith(month)).length };
    });
    const best = months.reduce((a, b) => ((b.views ?? 0) > (a.views ?? 0) ? b : a));

    const top = known ? await topVideos(year) : null;
    const list = top && 'top' in top ? top.top : [];
    const at = list.findIndex((v) => videos.some((mine) => mine.id === v.id)), mine = videos.find((v) => v.id === list[at]?.id);

    const why = 'why' in lived ? lived.why : known ? null : `YouTube Analytics has not counted a day of ${year} yet: it runs 2 to 3 days late.`;
    return {
      channel: { title: info.title, handle: info.handle, thumbnail: info.thumbnail }, year, years,
      connected: !('off' in lived), why, counted: known ? counted : null,
      numbers: !known ? null : { views: sum(its.map((d) => d.views)), hours: hours(sum(its.map((d) => d.minutes))), gained: sum(its.map((d) => d.gained)), lost: sum(its.map((d) => d.lost)), best: best.views ? { month: best.month, views: best.views } : null },
      months,
      video: mine ? { id: mine.id, title: mine.title, thumbnail: mine.thumbnail, views: list[at].views, hours: hours(list[at].minutes) } : null,
      videoNote: !top ? null : 'why' in top ? top.why : at > 0 ? 'A video with more views is private, unlisted or deleted now.' : mine ? null : list.length ? 'The videos watched this year are private, unlisted or deleted now.' : `YouTube Analytics has counted no video with views in ${year}.`,
      uploads: { total: uploads.length, long: uploads.filter((v) => v.type === 'long').length, shorts: uploads.filter((v) => v.type === 'short').length, until: earlier(`${year}-12-31`, today) },
      journey: await journey(published[0], 'why' in lived ? null : days),
    };
  }

  return { read };
}

export type YearInReview = Awaited<ReturnType<ReturnType<typeof createYearInReview>['read']>>;
