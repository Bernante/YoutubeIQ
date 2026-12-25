import { unlessSwitched } from './accounts.ts';
import type { Analytics } from './analytics.ts';
import { estimateBestHour, HOUR, SLOT_HOURS, slotOf, STANDS_OUT, TIMEZONE, viewsAt } from './best-time.ts';
import { unread } from './channel-audit.ts';
import type { Channels } from './channels.ts';
import type { MyChannel } from './my-channel.ts';
import { median } from './outliers.ts';
import { privateKey, type Searches } from './searches.ts';
import type { Store } from './store.ts';
import type { Tracker } from './tracker.ts';
import type { Check } from './video-looks.ts';

const DAY = 24 * HOUR;
/** With fewer videos of my own, the map of the channels I follow is used. */
export const MIN_MINE = 10;
const MIN_IN_SLOT = 3;
const CHANCE = 0.05;
const FIRST = 48 * HOUR;
const CLOSE = 12 * HOUR; // two days in, views rise slowly enough for a straight line between checks this far apart
const MIN_OF_KIND = 5; // as for the outlier score
const SETTLED = 7 * DAY, RECENT = 365 * DAY; // of the videos of other channels
const WEEKDAYS = () => privateKey('weekdays'); // goes with the connection
const MIN_WEEKS = 4, MIN_WEEK_VIEWS = 70;

/** `times`: how many times its channel's usual views a video got. */
type Posted = { publishedAt: string; times: number; channel: string };
/** `better`: videos above their usual. `times`: the middle one of all; null: too few videos to say. */
export type Slot = { day: number; hour: number; videos: number; better: number; channels: string[]; times: number | null; peak: boolean };

/** How likely chance alone puts at least `better` of `videos` above their usual, when each has an even chance. */
function chance(videos: number, better: number): number {
  let exactly = 0.5 ** videos, sum = 0;
  for (let k = 0; k <= videos; k++) {
    if (k >= better) sum += exactly;
    exactly *= (videos - k) / (k + 1);
  }
  return sum;
}

/**
 * How videos did by the day and hour they came out; a time without videos isn't there. A peak must stand out and be
 * more than luck: of dozens of times a few look good by chance, so the more are judged, the surer each must be
 * (docs/calibration.md).
 */
function timeMap(posted: Posted[]) {
  const slots = [...Map.groupBy(posted, (p) => Object.values(slotOf(p.publishedAt)).join()).values()].map((all) => ({
    ...slotOf(all[0].publishedAt), videos: all.length, better: all.filter((p) => p.times > 1).length, channels: [...new Set(all.map((p) => p.channel))].sort(),
    times: all.length < MIN_IN_SLOT ? null : Math.round(100 * median(all.map((p) => p.times))) / 100,
  })).sort((a, b) => a.day - b.day || a.hour - b.hour);
  const known = slots.filter((s) => s.times !== null), sure = (videos: number, better: number) => chance(videos, better) * known.length <= CHANCE;
  const cells = slots.map((s): Slot => ({ ...s, peak: s.times !== null && s.times >= STANDS_OUT && sure(s.videos, s.better) }));
  /** `enough`: some time has so many videos that it could be a peak. */
  return { videos: posted.length, channels: new Set(posted.map((p) => p.channel)).size, cells, enough: known.some((s) => sure(s.videos, s.videos)) };
}

const n = (x: number) => x.toLocaleString('en-US');
const count = (x: number, one: string) => `${n(x)} ${one}${x === 1 ? '' : 's'}`;

type Video = Awaited<ReturnType<Tracker['videos']>>[number];

/** My videos by their views in the first 48 hours, against the usual ones of my videos of the same kind. `left`: those that can't be compared. */
function myMap(videos: Video[], checks: Map<string, Check[]>, now: number) {
  const left = { ads: 0, young: 0, uncounted: 0, fewOfKind: 0 }, counted: (Video & { first: number })[] = [];
  for (const v of videos) {
    const at = Date.parse(v.publishedAt) + FIRST;
    if (v.likelyAd) { left.ads++; continue; }
    if (at > now) { left.young++; continue; }
    const first = viewsAt((checks.get(v.id) ?? []).map((c) => ({ at: Date.parse(c.takenAt), views: c.views })), at, CLOSE);
    if (first === null) left.uncounted++; else counted.push({ ...v, first });
  }
  const posted = [...Map.groupBy(counted, (v) => v.isShort).values()].flatMap((kind): Posted[] => {
    const usual = median(kind.map((v) => v.first));
    if (kind.length >= MIN_OF_KIND && usual > 0) return kind.map((v) => ({ publishedAt: v.publishedAt, times: v.first / usual, channel: v.channelTitle }));
    left.fewOfKind += kind.length;
    return [];
  });
  return { ...timeMap(posted), left };
}

/** Best time to post: how videos did by the day and hour they came out, my own or those of the channels I follow. */
export function createPostingTimes(deps: {
  store: Store; channels: Channels; tracker: Tracker; searches: Searches; analytics: Analytics; myChannel: MyChannel; now: () => Date;
}) {
  /** Which days of the week bring my channel the most views, in the last whole weeks YouTube Analytics has counted. */
  async function readWeekdays() {
    const got = await deps.myChannel.analytics(new URLSearchParams({ days: '90' }));
    if (!got.connected) return got;
    const views = new Map(got.days.map((d) => [d.day, d.views])), end = Date.parse(got.end);
    const weeks = Array.from({ length: Math.floor(90 / 7) }, (_, week) => Array.from({ length: 7 }, (_, i) => {
      const day = new Date(end - (7 * week + i) * DAY);
      return { day: day.getUTCDay(), views: views.get(day.toISOString().slice(0, 10)) ?? 0 };
    })).map((days) => ({ days, all: days.reduce((sum, d) => sum + d.views, 0) })).filter((w) => w.all >= MIN_WEEK_VIEWS);
    const enough = weeks.length >= MIN_WEEKS;
    return {
      connected: true as const, end: got.end, weeks: weeks.length, updatedAt: deps.now().toISOString(),
      // The middle week, so that one video taking off doesn't make its day look busy.
      days: enough ? Array.from({ length: 7 }, (_, day) => ({ day, times: Math.round(100 * median(weeks.map((w) => (7 * w.days.find((d) => d.day === day)!.views) / w.all))) / 100 })) : [],
      note: enough ? `From ${weeks.length} weeks up to ${got.end}. A day is compared with the others of its own week: 1 is an average day.`
        : `Too little data: ${count(weeks.length, 'week')} with at least ${MIN_WEEK_VIEWS} views in the last 12; it takes ${MIN_WEEKS}.`,
    };
  }
  type Weekdays = Exclude<Awaited<ReturnType<typeof readWeekdays>>, { connected: false }>;

  async function weekdays(): Promise<Weekdays | { connected: true; error: string } | { connected: false; reconnect?: true }> {
    const state = await deps.analytics.connection();
    if (!state.connected) return state;
    const kept = await deps.searches.cached<Weekdays>(WEEKDAYS());
    if (kept) return kept;
    try {
      const made = await unlessSwitched(deps.store, readWeekdays);
      if (made.connected && (await deps.analytics.connection()).connected) await deps.searches.keepAll(new Map([[WEEKDAYS(), made]])); // removed meanwhile: keep nothing
      return made;
    } catch (err) { return { connected: true, ...unread(err) }; }
  }

  async function read() {
    const now = deps.now().getTime(), age = (v: Video) => now - Date.parse(v.publishedAt);
    const followed = (await deps.channels.list()).channels, me = followed.find((c) => c.isMine);
    const videos = await deps.tracker.videos(), checks = me ? await deps.tracker.viewChecks(me.id) : null;

    const mine = myMap(videos.filter((v) => v.channelId === me?.id), checks ?? new Map(), now);
    const { ads, young, uncounted, fewOfKind } = mine.left;
    const why = [
      ads && `${n(ads)} ${ads === 1 ? 'looks' : 'look'} like an ad`,
      young && `${n(young)} ${young === 1 ? 'is' : 'are'} younger than 48 hours`,
      uncounted && `${n(uncounted)} ${uncounted === 1 ? 'has' : 'have'} no view count from around the 48th hour any more, or never had one (counts are kept for 30 days)`,
      fewOfKind && `${n(fewOfKind)} ${fewOfKind === 1 ? 'waits' : 'wait'} for more of the same kind: it takes ${MIN_OF_KIND} long videos or ${MIN_OF_KIND} Shorts, most of them with views`,
    ].filter(Boolean);
    const tracked = timeMap(videos.filter((v) => v.channelId !== me?.id && v.outlierScore !== null && age(v) >= SETTLED && age(v) < RECENT)
      .map((v) => ({ publishedAt: v.publishedAt, times: v.outlierScore!, channel: v.channelTitle })));
    return {
      timezone: TIMEZONE, slotHours: SLOT_HOURS,
      // YouTube Studio's own chart goes in front of both once extension-studio 05 can read it.
      used: mine.videos >= MIN_MINE ? 'mine' as const : 'tracked' as const,
      mine: {
        ...mine, needed: MIN_MINE,
        note: !me ? 'youtubeIQ does not follow your channel yet, so connect your channel in Channel Settings.'
          : `${count(mine.videos, 'video')} of yours can be compared by the views of the first 48 hours${mine.videos < MIN_MINE ? `; it takes ${MIN_MINE}` : ''}.${why.length ? ` Not counted: ${why.join('; ')}.` : ''}`,
      },
      tracked: {
        ...tracked,
        note: followed.length === (me ? 1 : 0) ? 'You follow no other channel yet. Add some on Competitors.'
          : `${count(tracked.videos, 'video')} of ${count(tracked.channels, 'channel')} you follow, 7 days to 12 months old. Each is compared by all its views so far with the 10 latest videos of the same kind on its channel at that time, because the first 48 hours are only known since you follow a channel.`,
      },
      weekdays: await weekdays(),
      hours: estimateBestHour(checks && [...checks.values()], TIMEZONE),
    };
  }
  return { read };
}

export type BestTime = Awaited<ReturnType<ReturnType<typeof createPostingTimes>['read']>>;
