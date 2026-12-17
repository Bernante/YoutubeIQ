/** Bits shared by every video list: the outlier badge, the likely-ad chip, placeholders and number formats. */
import type { LucideIcon } from 'lucide-react';
import { badgeTone } from './score.ts';

export type Video = {
  id: string; title: string; channelId: string; channelTitle: string; channelSubscribers: number | null; publishedAt: string;
  durationSec: number; isShort: boolean; thumbnail: string | null; views: number; likes: number | null;
  comments: number | null; vph: number | null; checkedAt: string; outlierScore: number | null; likelyAd: boolean;
  /** Most Viewed and YouTube search: false for a video we don't store (no views-over-time). */
  tracked?: boolean;
  /** YouTube search only: place in YouTube's own order, from 1. */
  match?: number;
};

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const n = (x: number | null) => (x === null ? '–' : compact.format(x));

export function length(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

const rel = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const STEPS: [Intl.RelativeTimeFormatUnit, number][] = [['year', 31_536_000], ['month', 2_592_000], ['week', 604_800], ['day', 86_400], ['hour', 3_600], ['minute', 60]];

/** "3 months ago". */
export function ago(iso: string) {
  const sec = (Date.now() - Date.parse(iso)) / 1000;
  const [unit, size] = STEPS.find(([, s]) => sec >= s) ?? ['minute', 60];
  return rel.format(-Math.floor(sec / size), unit);
}

/** Outlier score pill, coloured by score (grey / mint / amber / soft red). */
export function ScoreBadge({ score }: { score: number | null }) {
  if (score === null) return <span className="badge-score tone-none" title="Needs 5 videos of this kind from the channel">–</span>;
  return <span className={'badge-score tone-' + badgeTone(score)} title="Views compared with the channel's median">{score.toFixed(1)}x</span>;
}

export function OutlierScore({ video }: { video: Pick<Video, 'outlierScore' | 'likelyAd'> }) {
  return video.likelyAd ? <AdChip /> : <ScoreBadge score={video.outlierScore} />;
}

export function AdChip() {
  return <span className="ad-chip" title="Very few likes per view, or tagged #...Partner / #ad. Left out of outlier scores.">Likely ad</span>;
}

/** Grey placeholder blocks in the final item's size (no spinners). */
export function Skeletons({ count, className, li }: { count: number; className: string; li?: boolean }) {
  const Tag = li ? 'li' : 'span'; // li inside lists, so the list stays valid HTML
  return <>{Array.from({ length: count }, (_, i) => <Tag key={i} className={'skeleton ' + className} aria-hidden />)}</>;
}

/** Placeholder for anything a later ticket fills in. */
export function ComingSoon({ icon: Icon, title, text }: { icon: LucideIcon; title: string; text: string }) {
  return (
    <div className="empty">
      <Icon size={32} aria-hidden />
      <strong>{title}</strong>
      <p>{text}</p>
    </div>
  );
}
