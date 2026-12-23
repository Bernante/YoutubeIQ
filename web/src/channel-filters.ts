/** The Channels tab's filters. They work on the loaded channels, so they never cost a search. '' and 0: off. */
export type ChannelFilters = { subs: string; minViews: number; minAvgViews: number; country: string; age: string };
export const NO_CHANNEL_FILTERS: ChannelFilters = { subs: '', minViews: 0, minAvgViews: 0, country: '', age: '' };

/** Label, from (included), up to (not included). */
type Range = [label: string, from: number, below: number];
export const SIZES: Record<string, Range> = { s: ['Under 10K', 0, 10_000], m: ['10K–100K', 10_000, 100_000], l: ['100K–1M', 100_000, 1_000_000], xl: ['1M+', 1_000_000, Infinity] };
/** In years. */
export const AGES: Record<string, Range> = { half: ['Under 6 months', 0, 0.5], year: ['Under 1 year', 0, 1], three: ['1–3 years', 1, 3], more: ['Over 3 years', 3, Infinity] };
const YEAR_MS = 365.25 * 86_400_000;

type Row = { subscribers: number | null; views: number; avgViews: number | null; country: string | null; createdAt: string };

/** A channel that hides a number passes only while that number's filter is off. */
export function filterChannels<T extends Row>(channels: T[], f: ChannelFilters, now: number): T[] {
  const inside = (range: Range | undefined, x: number | null) => !range || (x !== null && x >= range[1] && x < range[2]);
  return channels.filter((c) => inside(SIZES[f.subs], c.subscribers) && inside(AGES[f.age], (now - Date.parse(c.createdAt)) / YEAR_MS)
    && c.views >= f.minViews && (c.avgViews ?? 0) >= f.minAvgViews && (!f.country || c.country === f.country));
}

const names = new Intl.DisplayNames('en', { type: 'region' });
export const countryName = (code: string) => names.of(code) ?? code;

/** The countries among `channels` as [code, name], by name. */
export const countries = (channels: Row[]): [string, string][] =>
  [...new Set(channels.flatMap((c) => c.country ?? []))].map((code): [string, string] => [code, countryName(code)]).sort(([, a], [, b]) => a.localeCompare(b));
