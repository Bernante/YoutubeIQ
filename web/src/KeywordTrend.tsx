import type { Rising } from '../../server/rising.ts';
import { shownPercent } from './keyword-filters.ts';
import { day, tone } from './RisingKeywords.tsx';
import { useApi } from './use-api.ts';
import { n } from './video.tsx';
import { ViewsChart } from './ViewsChart.tsx';

const WHAT = 'Views that the top 10 results gained between our last two daily counts, per hour. Our own count, not a number of searches.';

/** A searched keyword's views per hour, now and day by day. Free: it reads the daily counts, never YouTube. */
export function KeywordTrend({ keyword }: { keyword: string }) {
  const { data, error } = useApi<Awaited<ReturnType<Rising['trend']>>>('/api/keywords/trend?q=' + encodeURIComponent(keyword));
  if (error) return <p className="notice notice--error">Couldn't load its views per hour: {error}</p>;
  if (!data) return <div className="kw-trend"><span className="skeleton trend-skeleton" aria-hidden /></div>;
  if (!data.since) return null; // not followed: no search went through, or YouTube has no videos for it
  const points = data.history.flatMap((h) => (h.vph === null ? [] : [{ takenAt: h.day + 'T12:00:00Z', views: h.vph, videos: h.videos }]));
  return (
    <section className="kw-trend">
      <div className="stat-tile">
        <span>Views per hour</span>
        <strong>{data.vph === null ? '-' : n(data.vph)}</strong>
        <span className="meta">{data.collecting ? `collecting since ${day(data.since)}`
          : data.vphGrowth === null ? 'top 10 results' : <><span className={tone(data.vphGrowth)}>{data.vphGrowth > 0 && '+'}{shownPercent(data.vphGrowth)}</span> in 7 days</>}</span>
      </div>
      <div className="trend-chart">
        {points.length >= 2 ? (
          <ViewsChart snapshots={points.map((p) => ({ ...p, note: `${p.videos} of ${data.videos} videos counted` }))} label="Views per hour" unit="views per hour" daily />
        ) : <p className="hint">{data.collecting ? 'The number comes after two daily counts of its top 10 videos, the line one day later.' : 'The line starts after one more daily count.'}</p>}
        <p className="hint">
          {WHAT} Kept 30 days.
          {points.some((p) => p.videos !== points.at(-1)!.videos) && ' On some days it covers fewer videos, because the top 10 changed: a jump there is not growth.'}
        </p>
      </div>
    </section>
  );
}
