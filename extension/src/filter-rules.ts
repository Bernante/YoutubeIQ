import type { Badge } from '../../server/extension-badges.ts';
import { median, outlierScores } from '../../server/outliers.ts';

const DAY = 86_400_000;
/** A video card on the page; `badge`: its numbers, null while we have none. */
export type Row = { id: string; title: string; short: boolean; badge: Badge | null };

/** The fields as the form holds them; '' lets everything through. `gems`: only a preset sets it. */
export type Filters = { type: string; title: string; views: string; vph: string; score: string; subs: string; length: string; date: string; gems?: boolean };
export const NONE: Filters = { type: '', title: '', views: '', vph: '', score: '', subs: '', length: '', date: '' };
export const isNone = (filters: Filters) => !Object.values(filters).some(Boolean);

type Span = { name: string; min?: number; max?: number };
/** The same steps as on the site's Outliers page (web/src/Outliers.tsx). */
export const SUBS: Record<string, Span> = { small: { name: 'Under 10K', max: 9_999 }, mid: { name: '10K–100K', min: 10_000, max: 99_999 }, big: { name: '100K–1M', min: 100_000, max: 999_999 }, huge: { name: '1M+', min: 1_000_000 } };
export const LENGTHS: Record<string, Span> = { short: { name: 'Under 4 min', max: 239 }, mid: { name: '4–20 min', min: 240, max: 1_200 }, long: { name: 'Over 20 min', min: 1_201 } };
/** In days since the video came out. */
export const DATES: Record<string, Span> = { 1: { name: 'Last 24 hours', max: 1 }, 7: { name: 'Last 7 days', max: 7 }, 30: { name: 'Last 30 days', max: 30 }, 90: { name: 'Last 90 days', max: 90 }, 365: { name: 'Last year', max: 365 }, old: { name: 'Over 6 months ago', min: 180 } };

export const SORTS = { '': "YouTube's order", views: 'Most views', vph: 'Most views per hour', score: 'Highest outlier score', subscribers: 'Most subscribers', newest: 'Newest', oldest: 'Oldest' };
export type Sort = keyof typeof SORTS;

type Preset = { on: 'channel' | 'feed'; label: string; about: string; filters: Partial<Filters>; sort: Sort };
export const PRESETS: Preset[] = [
  { on: 'channel', label: 'Outliers 2x+', about: "At least twice the channel's usual views.", filters: { score: '2' }, sort: 'score' },
  { on: 'channel', label: 'Top hits', about: "At least the channel's usual views, the most viewed first.", filters: { score: '1' }, sort: 'views' },
  { on: 'channel', label: 'Evergreens', about: "Over 6 months old with at least 1.5x the channel's usual views, those with the most views per hour first.", filters: { date: 'old', score: '1.5' }, sort: 'vph' },
  { on: 'channel', label: 'Hidden gems', about: "Fewer views than usual for the channel, but at least a quarter more likes per view than its usual video.", filters: { gems: true }, sort: 'views' },
  { on: 'channel', label: 'Blowing up', about: 'From the last 30 days, with at least 50 views per hour.', filters: { vph: '50', date: '30' }, sort: 'vph' },
  { on: 'channel', label: 'Recent hits', about: "From the last 90 days, with at least 1.5x the channel's usual views.", filters: { score: '1.5', date: '90' }, sort: 'score' },
  { on: 'feed', label: 'Outliers 2x+', about: "At least twice the usual views of its channel. A score is known for channels you follow in youtubeIQ; others you can have worked out.", filters: { score: '2' }, sort: 'score' },
  { on: 'feed', label: 'Blowing up', about: 'From the last 30 days, with at least 50 views per hour.', filters: { vph: '50', date: '30' }, sort: 'vph' },
  { on: 'feed', label: 'Small channels', about: 'At least 10,000 views on a channel with under 10,000 subscribers.', filters: { subs: 'small', views: '10000' }, sort: 'views' },
  { on: 'feed', label: 'Last 7 days', about: 'Came out in the last 7 days, the newest first.', filters: { date: '7' }, sort: 'newest' },
];

/** Likes per view from which a video is liked more than usual. */
const LIKED = 1.25;
const rate = ({ badge }: Row) => (badge && badge.likes !== null && badge.views > 0 ? badge.likes / badge.views : null);
/** The middle like rate of the videos on the page; null without any. */
export function usualLikes(rows: Row[]): number | null {
  const rates = rows.flatMap((r) => rate(r) ?? []);
  return rates.length ? median(rates) : null;
}

/** Whether a video passes all filters. null: that depends on a number we don't have. */
export function fits(row: Row, f: Filters, { now, usualLikes: usual }: { now: number; usualLikes: number | null }): boolean | null {
  const { badge } = row, title = row.title.toLowerCase(), score = badge?.outlier;
  /** `value` undefined: not known yet; null: there is none. */
  const within = (value: number | null | undefined, { min = -Infinity, max = Infinity }: Partial<Span> = {}) => (value === undefined ? null : value !== null && value >= min && value <= max);
  const known = score === 'ask' ? undefined : score;
  const checks: (boolean | null)[] = [
    !f.type || row.short === (f.type === 'short'),
    f.title.toLowerCase().split(/\s+/).every((word) => title.includes(word)),
    !f.views || within(badge?.views, { min: Number(f.views) }),
    !f.vph || within(badge?.vph, { min: Number(f.vph) }),
    !f.score || within(known, { min: Number(f.score) }),
    !f.subs || within(badge?.subscribers, SUBS[f.subs]),
    !f.length || within(badge?.seconds ?? undefined, LENGTHS[f.length]),
    !f.date || within(badge ? (now - Date.parse(badge.publishedAt)) / DAY : undefined, DATES[f.date]),
    !f.gems || (known === undefined ? null : known !== null && known < 1 && usual !== null && (rate(row) ?? 0) >= usual * LIKED),
  ];
  return checks.includes(false) ? false : checks.includes(null) ? null : true;
}
/** Whether these need more than what stands on the card. */
export const needNumbers = (f: Filters, sort: Sort) => Boolean(sort || f.views || f.vph || f.score || f.subs || f.length || f.date || f.gems);
export const needScores = (f: Filters, sort: Sort) => Boolean(sort === 'score' || f.score || f.gems);

const KEYS: Record<Exclude<Sort, ''>, (b: Badge) => number | null | 'ask'> = {
  views: (b) => b.views, vph: (b) => b.vph, score: (b) => b.outlier, subscribers: (b) => b.subscribers, newest: (b) => Date.parse(b.publishedAt), oldest: (b) => -Date.parse(b.publishedAt),
};
export function sorted(rows: Row[], sort: Sort): Row[] {
  if (!sort) return rows;
  const value = ({ badge }: Row) => { const it = badge && KEYS[sort](badge); return typeof it === 'number' ? it : -Infinity; };
  return rows.toSorted((a, b) => (value(a) === value(b) ? 0 : value(b) - value(a)));
}

/**
 * Outlier scores from the page itself, for a channel nobody follows: its videos stand there one after the other, which is all the rule needs.
 * Only while they are in the order of their dates: sorted by popularity, the usual video isn't among them.
 */
export function pageScores(rows: Row[]): Row[] {
  const badges = rows.flatMap(({ badge, short }) => (badge ? [{ ...badge, isShort: short, likelyAd: badge.ad }] : []));
  const steps = badges.slice(1).map((b, i) => Math.sign(Date.parse(b.publishedAt) - Date.parse(badges[i].publishedAt)));
  // A premiere or a pinned video can stand a little out of line.
  if (Math.max(...[1, -1].map((way) => steps.filter((s) => s === way || s === 0).length)) < steps.length * 0.9) return rows;
  const scores = outlierScores(badges);
  return rows.map((row) => (row.badge?.outlier === 'ask' ? { ...row, badge: { ...row.badge, outlier: scores.get(row.id) ?? null } } : row));
}

export const csvRows = (rows: Row[]): string[][] => [
  ['Video ID', 'Title', 'Link', 'Type', 'Views', 'VPH', 'Outlier score', 'Channel', 'Subscribers', 'Published', 'Length (seconds)', 'Likes', 'Comments'],
  ...rows.map(({ id, title, short, badge: b }) => [id, title, `https://www.youtube.com/${short ? 'shorts/' : 'watch?v='}${id}`, short ? 'Short' : 'Video',
    ...[b?.views, b?.vph, b?.outlier === 'ask' ? null : b?.outlier, b?.channelTitle, b?.subscribers, b?.publishedAt, b?.seconds, b?.likes, b?.comments].map((it) => String(it ?? ''))]),
];
