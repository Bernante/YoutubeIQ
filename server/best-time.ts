import type { BestTime } from './posting-times.ts';
import type { Check } from './video-looks.ts';

export type { BestTime };

export const HOUR = 3_600_000;
const MAX_GAP = 1.5 * HOUR; // checks further apart can't say in which hour the views came
const HALF_DAY = 12 * HOUR;
const LAUNCH = 24 * HOUR; // views fall so fast in the first day that its hours can't be compared
// Fewer than this and chance decides the "best" hour: 1,000 views are about 40 for each hour of the day.
const MIN_VIEWS = 1_000, MIN_VIDEOS = 3, MIN_CHECKS = 3;
export const STANDS_OUT = 1.25; // the best 3 hours must bring at least a quarter more than an average hour
const POSTING_WINDOW = 3; // a video posted at the best hour is out for the busiest 3 hours in a row

const n = (x: number) => x.toLocaleString('en-US');

/** A video's views at `ms`, on a straight line between the checks around it; null when those are more than `maxGap` apart. */
export function viewsAt(checks: { at: number; views: number }[], ms: number, maxGap = MAX_GAP): number | null {
  const next = checks.findIndex((c) => c.at >= ms);
  if (next === -1 || (next === 0 && checks[0].at > ms)) return null;
  if (next === 0) return checks[0].views;
  const a = checks[next - 1], b = checks[next];
  if (b.at - a.at > maxGap) return null;
  return a.views + ((ms - a.at) / (b.at - a.at)) * (b.views - a.views);
}

/**
 * Our own estimate of the best hour to post, from the view gains between hourly checks. Every gain is compared with what
 * the same video got per hour over the 24 hours around it, so a video slowing down with age hardly counts against the
 * hour (docs/calibration.md). `activity` 1 is an average hour, 2 twice as many views. `videos`: each video's checks, oldest first; null when
 * the channel isn't followed.
 */
export function estimateBestHour(videos: Check[][] | null, timezone: string) {
  const localHour = new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', hourCycle: 'h23' });
  const byHour = Array.from({ length: 24 }, () => ({ gained: 0, expected: 0, checks: 0 }));
  let used = 0, views = 0;
  for (const list of videos ?? []) {
    const checks = list.map((c) => ({ at: Date.parse(c.takenAt), views: c.views }));
    let counted = false;
    for (let i = 1; i < checks.length; i++) {
      const from = checks[i - 1], to = checks[i], gap = to.at - from.at, middle = (from.at + to.at) / 2;
      if (gap <= 0 || gap > MAX_GAP || middle - HALF_DAY < checks[0].at + LAUNCH) continue;
      const start = viewsAt(checks, middle - HALF_DAY), end = viewsAt(checks, middle + HALF_DAY);
      if (start === null || end === null || end <= start) continue;
      const hour = byHour[Number(localHour.format(middle))], gained = Math.max(0, to.views - from.views);
      hour.gained += gained;
      hour.expected += (end - start) * (gap / (2 * HALF_DAY));
      hour.checks++;
      views += gained;
      counted = true;
    }
    if (counted) used++;
  }
  const basis = { videos: used, views, hours: byHour.filter((h) => h.checks >= MIN_CHECKS).length };
  const about = { estimate: true as const, timezone, basis };
  const source = 'Our own estimate from how fast your videos gained views at each hour in the last 30 days; YouTube shares its "When your viewers are on YouTube" chart only in YouTube Studio.';
  if (!videos) return { ...about, status: 'too-little-data' as const, bestHour: null, hours: [], note: 'Too little data: youtubeIQ does not follow your channel yet, so connect your channel in Channel Settings.' };
  if (used < MIN_VIDEOS || views < MIN_VIEWS || basis.hours < 24) {
    return {
      ...about, status: 'too-little-data' as const, bestHour: null, hours: [],
      note: `Too little data for the best time to post: it takes ${n(MIN_VIEWS)} views on ${MIN_VIDEOS} videos, checked about every hour, all around the clock. So far: ${n(views)} views, ${used} videos, ${basis.hours} of 24 hours.`,
    };
  }
  const activity = byHour.map((h) => h.gained / h.expected);
  const ahead = activity.map((_, hour) => Array.from({ length: POSTING_WINDOW }, (_, i) => activity[(hour + i) % 24]).reduce((a, b) => a + b));
  const best = Math.max(...ahead), hours = activity.map((a, hour) => ({ hour, activity: Math.round(a * 10) / 10 }));
  if (best < STANDS_OUT * POSTING_WINDOW) return { ...about, status: 'no-clear-hour' as const, bestHour: null, hours, note: 'No hour stands out: your videos gain views about evenly around the clock. ' + source };
  return { ...about, status: 'ready' as const, bestHour: ahead.indexOf(best), hours, note: source };
}

/** Days and hours to post are those of Manila, as on the Calendar (DECISIONS #38). */
export const TIMEZONE = 'Asia/Manila';
export const MANILA = 8 * HOUR; // no summer time there
/** One time on the map: single hours would leave most of a week's 168 with a video or two. */
export const SLOT_HOURS = 3;

/** Where `iso` stands on the map; `day` 0 is Sunday. */
export function slotOf(iso: string): { day: number; hour: number } {
  const manila = new Date(Date.parse(iso) + MANILA);
  return { day: manila.getUTCDay(), hour: Math.floor(manila.getUTCHours() / SLOT_HOURS) * SLOT_HOURS };
}

type Maps = Pick<BestTime, 'used' | 'mine' | 'tracked'>;

/**
 * The times that can be judged: from my map when I have enough videos, and where that one has too few, from the channels
 * I follow.
 */
export function judged({ used, mine, tracked }: Maps) {
  const from = (of: 'mine' | 'tracked', map: BestTime['tracked']) => map.cells.flatMap((c) => (c.times === null ? [] : [{ ...c, times: c.times, of }]));
  const own = used === 'mine' ? from('mine', mine) : [];
  return [...own, ...from('tracked', tracked).filter((c) => !own.some((o) => o.day === c.day && o.hour === c.hour))];
}

/** What the maps say about posting at `iso`. `score`: 50 is as many views as usual, 100 twice as many or more. Null: too little data. */
export function judgeTime(best: Maps, iso: string) {
  const { day, hour } = slotOf(iso), found = judged(best).find((c) => c.day === day && c.hour === hour);
  if (!found) return null;
  const { of, times, videos, channels, peak } = found;
  return { of, score: Math.round(50 * Math.min(2, times)), times, videos, channels, peak };
}
