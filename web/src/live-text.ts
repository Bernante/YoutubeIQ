import type { NumberName } from '../../server/live-numbers.ts';
import type { LiveStats } from '../../server/live-stats.ts';
import { clockText, dayOf, dayText } from './calendar.ts';
import { shortNumber } from './score.ts';

export const LABELS: Record<NumberName, string> = {
  views60m: 'Views, last 60 min', views48h: 'Views, last 48 hours', views7d: 'Views, last 7 days', watch7d: 'Watch time, 7 days', subscribers: 'Subscribers',
};
/** Next to the number, where there is little room. */
export const SHORT: Record<NumberName, string> = { views60m: 'views 60 min', views48h: 'views 48 h', views7d: 'views 7 days', watch7d: 'watched 7 days', subscribers: 'subscribers' };

const number = (x: number, exact: boolean) => (exact ? x.toLocaleString('en-US') : shortNumber(x));
const minutes = (x: number, exact: boolean) => (x < 60 ? `${x} min` : exact ? `${Math.floor(x / 60).toLocaleString('en-US')} h ${x % 60} min` : `${shortNumber(Math.round(x / 6) / 10)} h`);

/** Words for a value of `name`: exact, or rounded as in 1.2K. */
export const shown = (name: NumberName, x: number, exact: boolean) => (name === 'watch7d' ? minutes(x, exact) : number(x, exact));

export function valueOf(name: NumberName, { numbers }: LiveStats): number | null {
  return name === 'watch7d' ? numbers.watch7d.minutes : name === 'subscribers' ? numbers.subscribers.count : numbers[name].views;
}

/** Such as "Dec 25, 2:15 PM", in Manila time. */
export const moment = (iso: string) => `${dayText(dayOf(iso), { month: 'short', day: 'numeric' })}, ${clockText(iso)}`;
const day = (text: string) => dayText(text, { month: 'short', day: 'numeric' });
const views = (x: number) => `${x.toLocaleString('en-US')} ${x === 1 ? 'view' : 'views'}`;

/** What `name` covers, or why it is missing. */
export function about(name: NumberName, stats: LiveStats): string[] {
  const { numbers, step, videos, checkedAt, paused, followed } = stats;
  if (name === 'subscribers') {
    const { count, at } = numbers.subscribers;
    if (count === null) return [followed ? 'YouTube shows no subscriber count for your channel.' : 'Connect your channel in Channel Settings first.'];
    return [`As YouTube showed it on ${moment(at!)}. While the checks run it is read every 8 hours. From 1,000 subscribers on, YouTube rounds the public count.`];
  }
  if (name === 'watch7d') {
    const watch = numbers.watch7d;
    if ('error' in watch) return [`No watch time just now: ${watch.error}`];
    if ('connected' in watch) return [`${watch.reconnect ? 'The Google connection of your channel no longer works' : 'Your channel is not connected to Google'}: watch time comes from there. Connect it in Channel Settings.`];
    return [`${day(watch.start)} to ${day(watch.end)}: the last 7 days YouTube Analytics has counted, in its Pacific time. It runs 2 to 3 days late.`];
  }
  if (!followed) return ['Connect your channel in Channel Settings first: its videos are counted from then on.'];
  if (!videos) return ['Your channel has no public video yet.'];
  const period = numbers[name];
  const stopped = paused ? [`The checks wait until ${moment(paused)}, because today's YouTube units are nearly used.`] : [];
  const how = `Counted in ${step}-minute steps from the public view counts of your newest videos, 50 at most. YouTube Studio counts by itself, so its numbers can differ.`;
  if (period.views === null) {
    const why = period.why === 'collecting' ? `The checks don't reach back far enough yet: the first one of this period was on ${moment(period.since)}. The number comes on ${moment(period.ready)}${paused ? ' at the earliest' : ''}.`
      : checkedAt ? `The last check was on ${moment(checkedAt)}. That is too long ago to say this now.` : 'There was no check yet. They run in the online youtubeIQ.';
    return [why, ...stopped, how];
  }
  return [
    `${moment(period.from)} to ${moment(period.to)}, the last check.`, ...stopped,
    ...(period.leftOut > 0 ? [`Not in it: ${views(period.leftOut)} of videos that came out earlier but were first counted during this time.`] : []),
    how,
  ];
}

/** One step of a number's chart. */
export type Bar = { from: number; to: number; value: number; label: string };

const DAY = 86_400_000;
const dayBar = (day: string, value: number): Bar => ({ from: Date.parse(day), to: Date.parse(day) + DAY, value, label: dayText(day, { weekday: 'short', month: 'short', day: 'numeric' }) });

/** The steps `name` is made of, for its chart. */
export function barsOf(name: NumberName, { numbers }: LiveStats): Bar[] {
  if (name === 'subscribers') return numbers.subscribers.days.filter((d) => d.count !== null).map((d) => dayBar(d.day, d.count!));
  if (name === 'watch7d') return 'days' in numbers.watch7d ? numbers.watch7d.days.map((d) => dayBar(d.day, d.minutes)) : [];
  const period = numbers[name];
  return period.views === null ? [] : period.bars.map((b) => ({ from: Date.parse(b.from), to: Date.parse(b.to), value: b.views, label: `${moment(b.from)} to ${moment(b.to)}` }));
}

/** A value of one step, with what it counts. */
export const amount = (name: NumberName, x: number) => shown(name, x, true) + (name === 'watch7d' ? '' : name === 'subscribers' ? ' subscribers' : x === 1 ? ' view' : ' views');
