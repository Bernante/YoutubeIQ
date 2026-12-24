import { MANILA } from '../../server/best-time.ts';
import type { VideoDraft } from '../../server/drafts.ts';
import type { MyVideos } from '../../server/optimize.ts';

/** What the Calendar page shows, and where a dropped card goes. Days are texts such as 2026-12-24, in Manila. */
export const VIEWS = ['month', 'week', 'day', 'board'] as const;
export type View = (typeof VIEWS)[number];
export const STAGES = ['idea', 'draft', 'scheduled', 'published'] as const;
export type Stage = (typeof STAGES)[number];

type Video = Pick<MyVideos['videos'][number], 'id' | 'title' | 'visibility' | 'publishedAt' | 'publishAt' | 'thumbnail'> & { upcoming?: boolean };
/** `at`: when it was or will be published. `fixed`: why it can't be moved here. `note`: what else to know. */
export type Item = { key: string; stage: Stage; title: string; at: string | null; picture: string | null; note: string | null; fixed: string | null } & ({ draft: VideoDraft; video?: undefined } | { video: Video; draft?: undefined });

const HOUR = 3_600_000, DAY = 24 * HOUR;
const AHEAD = 5 * 60_000; // as our server asks: YouTube publishes at once when a time has passed
const NOON = '12:00';

const manila = (iso: string | Date) => new Date(new Date(iso).getTime() + MANILA).toISOString();
export const dayOf = (iso: string | Date) => manila(iso).slice(0, 10);
export const timeOf = (iso: string | Date) => manila(iso).slice(11, 16);
export const at = (day: string, time: string) => new Date(Date.parse(`${day}T${time}:00Z`) - MANILA).toISOString();

const utc = (day: string) => Date.parse(day + 'T00:00:00Z');
const plus = (day: string, days: number) => new Date(utc(day) + days * DAY).toISOString().slice(0, 10);
const weekday = (day: string) => new Date(utc(day)).getUTCDay(); // 0: Sunday
export const inMonth = (day: string, month: string) => day.slice(0, 7) === month.slice(0, 7);

/** The day in words, such as { weekday: 'long' }. */
export const dayText = (day: string, format: Intl.DateTimeFormatOptions) => new Date(utc(day)).toLocaleDateString('en-US', { timeZone: 'UTC', ...format });
export const clockText = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { timeZone: 'Asia/Manila', hour: 'numeric', minute: '2-digit' });
export const whenText = (iso: string) => `${dayText(dayOf(iso), { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}, ${clockText(iso)}`;

export const weekDays = (day: string) => Array.from({ length: 7 }, (_, i) => plus(day, i - weekday(day)));

/** The weeks that show all of a month. */
export function monthDays(day: string): string[] {
  const days: string[] = [];
  for (let first = weekDays(day.slice(0, 8) + '01'); !days.length || inMonth(first[0], day); first = weekDays(plus(first[0], 7))) days.push(...first);
  return days;
}

/** The day the arrows go to. */
export function step(view: View, day: string, by: 1 | -1): string {
  if (view !== 'month') return plus(day, view === 'week' ? 7 * by : by);
  const first = new Date(utc(day.slice(0, 8) + '01'));
  first.setUTCMonth(first.getUTCMonth() + by);
  return first.toISOString().slice(0, 10);
}

/** Published and scheduled videos from YouTube, ideas and drafts from us. `hidden`: private videos, which have no day to stand on. */
export function toItems(videos: Video[], drafts: VideoDraft[]): { items: Item[]; hidden: number } {
  const shown = videos.filter((v) => v.visibility !== 'private');
  const known = new Set(shown.map((v) => v.id)), uploaded = new Set(drafts.map((d) => d.upload?.videoId));
  const items: Item[] = shown.map((v) => {
    const scheduled = v.visibility === 'scheduled';
    return {
      key: v.id, video: v, stage: scheduled ? 'scheduled' : 'published', title: v.title, at: scheduled ? v.publishAt : v.publishedAt, picture: v.thumbnail,
      note: v.visibility === 'unlisted' ? 'Unlisted' : v.upcoming ? 'Premiere or live' : null,
      fixed: !scheduled ? 'It is already published.' : v.upcoming ? 'Change the time of a premiere or live stream in YouTube Studio.' : null,
    };
  });
  // A draft whose video YouTube already shows would stand there twice.
  for (const d of drafts.filter((d) => !d.upload?.videoId || !known.has(d.upload.videoId))) {
    items.push({
      key: `draft-${d.id}`, draft: d, stage: d.idea ? 'idea' : 'draft', title: d.title || 'No title yet', at: d.upload?.goesPublicAt ?? d.plannedAt, picture: d.picture ? `/api/drafts/${d.id}/picture?v=${d.version}` : null,
      note: d.upload && 'Upload not finished', fixed: d.upload && 'Its upload has begun. Finish or stop the upload first.',
    });
  }
  return { items, hidden: videos.filter((v) => v.visibility === 'private' && !uploaded.has(v.id)).length };
}

const byTime = (a: Item, b: Item) => (a.at ? Date.parse(a.at) : Infinity) - (b.at ? Date.parse(b.at) : Infinity) || 0;
export const onDay = (items: Item[], day: string) => items.filter((i) => i.at && dayOf(i.at) === day).sort(byTime);
/** One column of the board. */
export function board(items: Item[], stage: Stage): Item[] {
  const found = items.filter((i) => i.stage === stage).sort(byTime);
  return stage === 'published' ? found.reverse() : found;
}

/** Whether `time` is past or about to come, which is too late to plan. */
export const tooSoon = (time: string, now: Date) => Date.parse(time) < now.getTime() + AHEAD;

/** The time a card gets when it is dropped on a day, or on one hour of it; null when it is there already. */
export function dropTime(item: Item, day: string, hour: number | null, now: Date): { at: string } | { error: string } | null {
  if (item.at && dayOf(item.at) === day && (hour === null || Number(timeOf(item.at).slice(0, 2)) === hour)) return null;
  const wanted = at(day, hour === null ? (item.at ? timeOf(item.at) : NOON) : `${String(hour).padStart(2, '0')}:00`);
  if (!tooSoon(wanted, now)) return { at: wanted };
  const nextHour = new Date(Math.ceil((now.getTime() + AHEAD) / HOUR) * HOUR).toISOString();
  if (hour === null && day === dayOf(now) && dayOf(nextHour) === day) return { at: nextHour };
  return { error: hour === null ? 'That day has passed. Choose a later one.' : 'That hour has passed. Choose a later one.' };
}
