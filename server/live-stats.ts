import { actAs, type Account } from './accounts.ts';
import type { Analytics } from './analytics.ts';
import { reason } from './alerts.ts';
import { InputError, type Channels } from './channels.ts';
import type { JobResult } from './jobs.ts';
import { MIN_SHOWN, NUMBERS, type NumberName } from './live-numbers.ts';
import type { MyChannel } from './my-channel.ts';
import { pacificDay } from './pacific.ts';
import type { createQuotaLedger } from './quota.ts';
import { privateKey, type Searches } from './searches.ts';
import { readMine, writeMine } from './settings.ts';
import type { Store } from './store.ts';
import { NoAccessError, YouTubeError, type YouTube } from './youtube.ts';

const MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;
/** As in vercel.json. */
const STEP_MINUTES = 15;
const NEWEST = 50; // one videos.list call takes 50
/** YouTube units a Pacific day for one channel: 96 checks, and the subscribers 3 times. */
const MAX_UNITS = 99;
const SUBSCRIBERS_EVERY = 8 * HOUR - 5 * MINUTE;
const TWICE = 5 * MINUTE; // a start this soon after the last check is the same one delivered again
const WATCH_EVERY = 6 * HOUR;
const TOP = 3;

type Display = { show: NumberName[]; exact: boolean };
const DISPLAY = 'live_stats'; // settings table

/**
 * `off`: how far from its exact start a period may begin, as checks can be missed. `late`: how old the last check may
 * be; an older one says nothing about now. `bar`: what one bar of the chart covers.
 */
const PERIODS = {
  views60m: { length: HOUR, off: 5 * MINUTE, late: 20 * MINUTE, bar: STEP_MINUTES * MINUTE },
  views48h: { length: 2 * DAY, off: 30 * MINUTE, late: 3 * HOUR, bar: HOUR },
  views7d: { length: 7 * DAY, off: 2 * HOUR, late: 12 * HOUR, bar: DAY },
} as const;
const LONGEST = PERIODS.views7d.length + PERIODS.views7d.off + PERIODS.views7d.late;

type Counts = Record<string, number>;
type Check = { at: number; gained: Counts; found: Record<string, string> };
type Bar = { from: string; to: string; views: number };
type Views =
  | { views: number; from: string; to: string; /** Views of videos that came out before `from` but were counted for the first time after it. */ leftOut: number; bars: Bar[]; top: { id: string; title: string; views: number }[] }
  /** late: no check, or the last one is too old. collecting: none stands at the start of the period; `since`: the first one in it, from which the number comes at `ready`. */
  | { views: null; why: 'late' } | { views: null; why: 'collecting'; since: string; ready: string };
type Watch = { minutes: number; start: string; end: string; days: { day: string; minutes: number }[] } | { minutes: null; connected: false; reconnect?: true } | { minutes: null; error: string };

const iso = (ms: number) => new Date(ms).toISOString();

/** The growth of the public counts over one period that ends at the last check. */
function viewsOf(name: keyof typeof PERIODS, checks: Check[], titles: Map<string, string>, now: number): Views {
  const { length, off, late, bar } = PERIODS[name], last = checks.at(-1);
  if (!last || now - last.at > late) return { views: null, why: 'late' };
  const start = last.at - length;
  const base = checks.reduce((best, c) => (Math.abs(c.at - start) < Math.abs(best.at - start) ? c : best));
  if (Math.abs(base.at - start) > off) {
    const since = checks.find((c) => c.at > start)!.at;
    return { views: null, why: 'collecting', since: iso(since), ready: iso(since + length) };
  }
  const byVideo = new Map<string, number>(), bars = new Map<number, Bar>();
  let views = 0, leftOut = 0;
  for (let i = checks.indexOf(base) + 1; i < checks.length; i++) {
    const { at, gained, found } = checks[i], from = checks[i - 1].at;
    let step = 0;
    for (const [id, count] of Object.entries(gained)) {
      if (found[id] && Date.parse(found[id]) < base.at) { leftOut += count; continue; }
      step += count;
      byVideo.set(id, (byVideo.get(id) ?? 0) + count);
    }
    views += step;
    const slot = Math.floor((from - base.at + MINUTE) / bar); // a start can come a moment early
    bars.set(slot, { from: bars.get(slot)?.from ?? iso(from), to: iso(at), views: (bars.get(slot)?.views ?? 0) + step });
  }
  const top = [...byVideo].filter(([, count]) => count > 0).sort((a, b) => b[1] - a[1]).slice(0, TOP).map(([id, count]) => ({ id, title: titles.get(id) ?? id, views: count }));
  return { views, from: iso(base.at), to: iso(last.at), leftOut, bars: [...bars.values()], top };
}

/**
 * Real-time stats: how fast my newest videos gain views, from our own checks of YouTube's public counts, because YouTube
 * Analytics runs 2 to 3 days late (DECISIONS #40).
 */
export function createLiveStats(deps: {
  store: Store; youtube: YouTube; channels: Channels; searches: Searches; analytics: Analytics; myChannel: MyChannel;
  quota: Pick<ReturnType<typeof createQuotaLedger>, 'status'>; /** No checks from this many units a day on. */ stopAt: number; everyChannel: () => Promise<Account[]>; now: () => Date;
}) {
  const { store, youtube } = deps;
  const followedMine = async () => (await deps.channels.list()).channels.find((c) => c.isMine);
  const newestVideos = (channelId: string) => store.all<{ id: string; title: string }>('SELECT id, title FROM videos WHERE channel_id = $1 ORDER BY published_at DESC LIMIT $2', [channelId, NEWEST]);

  /** Started every 15 minutes (vercel.json): every connected channel, one after the other. One that fails doesn't stop the others. */
  async function check(): Promise<JobResult> {
    const all = await deps.everyChannel(), done: JobResult[] = [];
    for (const who of all) {
      const result = await actAs(who, checkMine).catch((err): JobResult => ({ status: 'error', units: 0, detail: reason(err) }));
      done.push(all.length > 1 && result.detail ? { ...result, detail: `${who.channel!.handle}: ${result.detail}` } : result);
    }
    if (!done.length) return { status: 'skipped', units: 0, detail: 'No channel is connected.' };
    return {
      status: (['error', 'ok', 'skipped'] as const).find((status) => done.some((d) => d.status === status))!,
      units: done.reduce((sum, d) => sum + d.units, 0), detail: done.flatMap((d) => d.detail ?? []).join('\n') || null,
    };
  }

  /** New videos come from the hourly job, which looks for uploads anyway. */
  async function checkMine(): Promise<JobResult> {
    const skipped = (detail: string): JobResult => ({ status: 'skipped', units: 0, detail });
    const mine = await followedMine();
    if (!mine) return skipped('My channel is not counted yet.');
    const videos = await newestVideos(mine.id);
    if (!videos.length) return skipped('My channel has no videos yet.');
    const quota = await deps.quota.status(), now = deps.now();
    if (quota.used >= deps.stopAt) return skipped(`${quota.used} of today's ${quota.limit} YouTube units are used.`);
    const before = await store.get<{ takenAt: string; counts: string }>('SELECT taken_at AS "takenAt", counts FROM live_checks WHERE channel_id = $1 ORDER BY taken_at DESC LIMIT 1', [mine.id]);
    if (before && now.getTime() - Date.parse(before.takenAt) < TWICE) return skipped('The last check was only just made.');
    const day = pacificDay(now);
    const spent = Number((await store.get<{ units: number }>('SELECT coalesce(sum(units), 0) AS units FROM live_checks WHERE channel_id = $1 AND day = $2', [mine.id, day]))!.units);
    if (spent >= MAX_UNITS) return skipped(`These checks used their ${MAX_UNITS} units of today.`);

    const seen = (await youtube.getVideos(videos.map((v) => v.id))).filter((v) => !v.upcoming);
    if (!seen.length) throw new YouTubeError('YouTube showed none of my videos.');
    const known: Counts = before ? JSON.parse(before.counts) : {};
    const counts: Counts = {}, gained: Counts = {}, found: Record<string, string> = {};
    for (const { id } of videos) if (id in known) counts[id] = known[id]; // missing from this answer: it goes on from here later
    for (const v of seen) {
      counts[v.id] = v.views;
      const growth = v.views - (known[v.id] ?? 0);
      if (!before || !growth) continue;
      gained[v.id] = growth;
      if (!(v.id in known)) found[v.id] = v.publishedAt;
    }

    let subscribers: number | null = null, asked = 0;
    if (spent + 2 <= MAX_UNITS && !await store.get('SELECT 1 FROM live_checks WHERE channel_id = $1 AND subscribers_asked = 1 AND taken_at > $2', [mine.id, iso(now.getTime() - SUBSCRIBERS_EVERY)])) {
      asked = 1;
      subscribers = (await youtube.getChannel({ id: mine.id }).catch((err) => { // the views are worth keeping without it
        console.error(`Subscribers not read: ${err instanceof Error ? err.message : err}`);
        return null;
      }))?.subscribers ?? null;
    }
    const stored = await store.run(`INSERT INTO live_checks (channel_id, taken_at, previous_at, day, units, counts, gained, found, subscribers, subscribers_asked)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) ON CONFLICT DO NOTHING`,
    [mine.id, now.toISOString(), before?.takenAt ?? null, day, 1 + asked, JSON.stringify(counts), JSON.stringify(gained), JSON.stringify(found), subscribers, asked]);
    return { status: stored ? 'ok' : 'skipped', units: 1 + asked, detail: stored ? null : 'Another check at the same moment was kept.' };
  }

  /** The last 7 days YouTube Analytics has counted. */
  async function watchTime(): Promise<Watch> {
    const state = await deps.analytics.connection();
    if (!state.connected) return { minutes: null, ...state };
    try {
      const key = privateKey('watch7d:' + Math.floor(deps.now().getTime() / WATCH_EVERY));
      const { updatedAt, ...watch } = await deps.searches.once(key, async () => {
        const all = await deps.myChannel.analytics(new URLSearchParams({ days: '7' }));
        if (!all.connected || !(await deps.analytics.connection()).connected) throw new NoAccessError(); // removed meanwhile: keep nothing
        return { minutes: Math.round(all.current.minutes), start: all.start, end: all.end, days: all.days.map(({ day, minutes }) => ({ day, minutes })), updatedAt: deps.now().toISOString() };
      });
      return watch;
    } catch (err) {
      if (err instanceof NoAccessError) return { minutes: null, connected: false, reconnect: true };
      if (!(err instanceof YouTubeError)) console.error(err);
      return { minutes: null, error: err instanceof YouTubeError ? err.message : 'YouTube Analytics could not be reached just now.' };
    }
  }

  const display = async (): Promise<Display> => (await readMine<Display>(store, DISPLAY)) ?? { show: [...NUMBERS], exact: false };

  /** Which numbers show, and exact or rounded: one choice for the page and the extension. */
  async function setDisplay({ show, exact }: Record<string, unknown>): Promise<Display> {
    if (!Array.isArray(show) || show.some((s) => !NUMBERS.includes(s)) || new Set(show).size < MIN_SHOWN) throw new InputError(`Choose at least ${MIN_SHOWN} of ${NUMBERS.join(', ')}.`);
    if (typeof exact !== 'boolean') throw new InputError('exact must be true or false');
    const chosen = { show: NUMBERS.filter((name) => show.includes(name)), exact };
    await writeMine(store, DISPLAY, chosen);
    return chosen;
  }

  /** Everything the stats bar shows. Asks YouTube nothing, and YouTube Analytics (free) every 6 hours. */
  async function read() {
    const now = deps.now().getTime(), mine = await followedMine(), id = mine?.id ?? '';
    const videos = await newestVideos(id), titles = new Map(videos.map((v) => [v.id, v.title]));
    const checks = (await store.all<{ takenAt: string; gained: string; found: string }>('SELECT taken_at AS "takenAt", gained, found FROM live_checks WHERE channel_id = $1 AND taken_at > $2 ORDER BY taken_at', [id, iso(now - LONGEST)]))
      .map((r): Check => ({ at: Date.parse(r.takenAt), gained: JSON.parse(r.gained), found: JSON.parse(r.found) }));
    const checkedAt = (await store.get<{ at: string | null }>('SELECT max(taken_at) AS at FROM live_checks WHERE channel_id = $1', [id]))!.at;
    const last = await store.get<{ takenAt: string; subscribers: number }>('SELECT taken_at AS "takenAt", subscribers FROM live_checks WHERE channel_id = $1 AND subscribers IS NOT NULL ORDER BY taken_at DESC LIMIT 1', [id]);
    const own = last && last.takenAt > (mine?.statsAt ?? '') ? { count: last.subscribers, at: last.takenAt } : { count: mine?.subscribers ?? null, at: mine?.statsAt ?? null };
    const quota = await deps.quota.status();
    const views = (name: keyof typeof PERIODS) => viewsOf(name, checks, titles, now);
    return {
      ...await display(), step: STEP_MINUTES, followed: Boolean(mine), videos: videos.length, checkedAt,
      paused: quota.used >= deps.stopAt ? quota.resetsAt : null,
      numbers: {
        views60m: views('views60m'), views48h: views('views48h'), views7d: views('views7d'), watch7d: await watchTime(),
        subscribers: { ...own, days: ((await deps.channels.dailyTotals()).get(id) ?? []).map(({ day, subscribers }) => ({ day, count: subscribers })) },
      },
    };
  }

  return { check, read, setDisplay };
}

export type LiveStats = Awaited<ReturnType<ReturnType<typeof createLiveStats>['read']>>;
/** What stands at the top of YouTube: my channel's numbers, and how many cards of the Feed I haven't seen. */
export type Toolbar = { stats: LiveStats; newCards: number };
