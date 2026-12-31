import { InputError } from './input-error.ts';

export const MEDIAN_OF = 10; // vidIQ's window, measured on 252 of its scores (docs/calibration.md)
const MIN_VIDEOS = 5; // fewer than this: no score
// Likely paid ads: a like rate far below normal (real data 2026-12-07: median 1.5%, 1st percentile 0.43%,
// Google-promoted videos 0.03-0.30%), judged only from 10,000 views up.
const AD_LIKE_RATE = 0.0035;
const AD_MIN_VIEWS = 10_000;
const AD_HASHTAG = /#\w*partner\b|#(?:ad|ads|sponsored)\b/i;
const AD_TAG = /^#?(?:\w*partner|ad|ads|sponsored)$/i;

/** True when the creator marked the video as paid: a #...Partner / #ad / #sponsored hashtag, or such a tag. */
export function adTagged(title: string, tags: string[], description: string): boolean {
  return AD_HASHTAG.test(title) || AD_HASHTAG.test(description) || tags.some((t) => AD_TAG.test(t.trim()));
}

/** Likely an ad: marked as paid, or so few likes per view that the views were probably bought. */
export function likelyAd(v: { adTagged: boolean; views: number; likes: number | null }): boolean {
  return v.adTagged || (v.likes !== null && v.views >= AD_MIN_VIEWS && v.likes / v.views < AD_LIKE_RATE);
}

type Scorable = { id: string; channelId: string; isShort: boolean; publishedAt: string; views: number; likelyAd: boolean };

export function median(xs: number[]): number {
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/**
 * The usual views each video is measured by, vidIQ's rule: the median views of the channel's 10 videos of the same kind (Shorts vs
 * normal videos) ending with this one. A video with fewer than 9 before it is compared with the 10 oldest. Null when the channel has fewer than 5 such videos. Likely ads have none and
 * don't count toward the median.
 */
export function usualViews(videos: Scorable[]): Map<string, number | null> {
  const groups = new Map<string, Scorable[]>();
  for (const v of videos) {
    if (v.likelyAd) continue;
    const key = v.channelId + (v.isShort ? ':short' : ':video');
    groups.set(key, [...(groups.get(key) ?? []), v]);
  }
  const out = new Map<string, number | null>();
  for (const group of groups.values()) {
    const newestFirst = [...group].sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
    newestFirst.forEach((v, i) => {
      const from = Math.min(i, Math.max(newestFirst.length - MEDIAN_OF, 0));
      const window = newestFirst.slice(from, from + MEDIAN_OF);
      out.set(v.id, (window.length >= MIN_VIDEOS && median(window.map((w) => w.views))) || null);
    });
  }
  return out;
}

/** Views against the usual ones, such as 7.1. */
export const scoreOf = (views: number, usual: number) => Math.round((views / usual) * 100) / 100;

/** Outlier score per video id: its views / its usual views; null without those. */
export function outlierScores(videos: Scorable[]): Map<string, number | null> {
  const usual = usualViews(videos);
  return new Map(videos.filter((v) => usual.has(v.id)).map((v) => [v.id, usual.get(v.id) ? scoreOf(v.views, usual.get(v.id)!) : null]));
}

type Listable = Filterable & { checkedAt: string };

/** Outliers list: filtered, highest score first, videos without a score last; plus when the data was last checked. */
export function listOutliers<T extends Listable>(videos: T[], filters: OutlierFilters) {
  const updatedAt = videos.reduce<string | null>((max, v) => (max && max > v.checkedAt ? max : v.checkedAt), null);
  const list = videos.filter((v) => matches(v, filters))
    .sort((a, b) => (b.outlierScore ?? -1) - (a.outlierScore ?? -1) || b.views - a.views);
  return { videos: list, updatedAt };
}

export type OutlierFilters = {
  minViews?: number; minScore?: number; minVph?: number; minSubs?: number; maxSubs?: number; minSec?: number; maxSec?: number;
  from?: number; to?: number; kind?: 'short' | 'video';
};

/** Reads the Outliers filters from the query string. from / to are UTC days (YYYY-MM-DD); "to" includes its whole day. */
export function parseFilters(q: URLSearchParams): OutlierFilters {
  const f: OutlierFilters = {};
  for (const key of ['minViews', 'minScore', 'minVph', 'minSubs', 'maxSubs', 'minSec', 'maxSec'] as const) {
    const raw = q.get(key);
    if (raw === null || raw === '') continue;
    const n = raw.trim() === '' ? NaN : Number(raw);
    if (!Number.isFinite(n) || n < 0) throw new InputError(`${key} must be a number of 0 or more`);
    f[key] = n;
  }
  for (const key of ['from', 'to'] as const) {
    const raw = q.get(key);
    if (raw === null || raw === '') continue;
    const day = /^\d{4}-\d{2}-\d{2}$/.test(raw) ? Date.parse(raw + 'T00:00:00Z') : NaN;
    // Date.parse rolls 2026-02-31 over into March; only a date that reads back the same is real.
    if (Number.isNaN(day) || new Date(day).toISOString().slice(0, 10) !== raw) throw new InputError(`${key} must be a date like 2026-12-18`);
    f[key] = key === 'to' ? day + 86_400_000 : day;
  }
  const kind = q.get('kind');
  if (kind && kind !== 'all') {
    if (kind !== 'short' && kind !== 'video') throw new InputError('kind must be all, short or video');
    f.kind = kind;
  }
  return f;
}

type Filterable = { views: number; outlierScore: number | null; vph: number | null; channelSubscribers: number | null; durationSec: number; publishedAt: string; isShort: boolean };

export function matches(v: Filterable, f: OutlierFilters): boolean {
  const published = Date.parse(v.publishedAt);
  return (f.minViews === undefined || v.views >= f.minViews)
    && (f.minScore === undefined || (v.outlierScore !== null && v.outlierScore >= f.minScore))
    && (f.minVph === undefined || (v.vph ?? 0) >= f.minVph)
    && (f.minSubs === undefined || (v.channelSubscribers !== null && v.channelSubscribers >= f.minSubs))
    && (f.maxSubs === undefined || (v.channelSubscribers !== null && v.channelSubscribers <= f.maxSubs))
    && (f.minSec === undefined || v.durationSec >= f.minSec)
    && (f.maxSec === undefined || v.durationSec <= f.maxSec)
    && (f.from === undefined || published >= f.from)
    && (f.to === undefined || published < f.to)
    && (f.kind === undefined || v.isShort === (f.kind === 'short'));
}
