/** Bits shared by every video list: the outlier badge, the likely-ad chip and number formats. */
export type Video = {
  id: string; title: string; channelTitle: string; channelSubscribers: number | null; publishedAt: string;
  durationSec: number; isShort: boolean; thumbnail: string | null; views: number; likes: number | null;
  comments: number | null; vph: number | null; checkedAt: string; outlierScore: number | null; likelyAd: boolean;
};

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
export const n = (x: number | null) => (x === null ? '–' : compact.format(x));

export function length(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** "5.0x"; highlighted from 3x up (the breakout line used for alerts too). */
export function OutlierScore({ video }: { video: Pick<Video, 'outlierScore' | 'likelyAd'> }) {
  if (video.likelyAd) return <AdChip />;
  if (video.outlierScore === null) return <span className="hint" title="Needs 5 videos of this kind from the channel">–</span>;
  const hot = video.outlierScore >= 3;
  return <span className={'score' + (hot ? ' score--hot' : '')} title={hot ? 'Outlier: 3x or more its channel\'s median' : undefined}>
    {video.outlierScore.toFixed(1)}x
  </span>;
}

export function AdChip() {
  return <span className="ad-chip" title="Very few likes per view, or tagged #...Partner / #ad. Left out of outlier scores.">Likely ad</span>;
}
