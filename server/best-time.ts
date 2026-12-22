const HOUR = 3_600_000;
const MAX_GAP = 1.5 * HOUR; // checks further apart can't say in which hour the views came
const HALF_DAY = 12 * HOUR;
// Fewer than this and chance decides the "best" hour: 1,000 views are about 40 for each hour of the day.
const MIN_VIEWS = 1_000, MIN_VIDEOS = 3, MIN_CHECKS = 3;
const POSTING_WINDOW = 3; // a video posted at the best hour is out for the busiest 3 hours in a row

type Check = { takenAt: string; views: number };

const n = (x: number) => x.toLocaleString('en-US');

/** A video's views at `ms`, on a straight line between the checks around it; null outside them. */
function viewsAt(checks: { at: number; views: number }[], ms: number): number | null {
  const next = checks.findIndex((c) => c.at >= ms);
  if (next === -1 || (next === 0 && checks[0].at > ms)) return null;
  if (next === 0) return checks[0].views;
  const a = checks[next - 1], b = checks[next];
  return a.views + ((ms - a.at) / (b.at - a.at)) * (b.views - a.views);
}

/**
 * Our own estimate of the best hour to post, from the view gains between hourly checks. Every gain is compared with what
 * the same video got per hour over the 24 hours around it, so a video slowing down with age doesn't count against the
 * hour. `activity` 1 is an average hour, 2 twice as many views. `videos`: each video's checks, oldest first; null when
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
      if (gap <= 0 || gap > MAX_GAP) continue;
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
  if (!videos) return { ...about, status: 'too-little-data' as const, bestHour: null, hours: [], note: 'Too little data: youtubeIQ does not follow your channel yet, so add your channel on Competitors.' };
  if (used < MIN_VIDEOS || views < MIN_VIEWS || basis.hours < 24) {
    return {
      ...about, status: 'too-little-data' as const, bestHour: null, hours: [],
      note: `Too little data for the best time to post: it takes ${n(MIN_VIEWS)} views on ${MIN_VIDEOS} videos, checked about every hour, all around the clock. So far: ${n(views)} views, ${used} videos, ${basis.hours} of 24 hours.`,
    };
  }
  const activity = byHour.map((h) => h.gained / h.expected);
  const ahead = activity.map((_, hour) => Array.from({ length: POSTING_WINDOW }, (_, i) => activity[(hour + i) % 24]).reduce((a, b) => a + b));
  return {
    ...about, status: 'ready' as const, bestHour: ahead.indexOf(Math.max(...ahead)),
    hours: activity.map((a, hour) => ({ hour, activity: Math.round(a * 10) / 10 })), note: source,
  };
}
