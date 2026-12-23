import type { Rising } from '../../server/rising.ts';
import { shownPercent } from './keyword-filters.ts';
import { day, tone } from './RisingKeywords.tsx';
import { useApi } from './use-api.ts';
import { n } from './video.tsx';
import { ViewsChart } from './ViewsChart.tsx';

const WHAT = 'Views per hour that the top 10 search results gained between our last two daily counts. Our own count, not a number of searches.';

/** A searched keyword's views per hour, now and day by day. Free: it reads the daily counts, never YouTube. */
export function KeywordTrend({ keyword }: { keyword: string }) {
  const { data, error } = useApi<Awaited<ReturnType<Rising['trend']>>>('/api/keywords/trend?q=' + encodeURIComponent(keyword));
  if (error) return <p className="notice notice--error">Couldn't load its views per hour: {error}</p>;
  if (!data) return <div className="kw-trend"><span className="skeleton trend-skeleton" aria-hidden /></div>;
  if (!data.since) return null; // not followed: no search went through, or YouTube has no videos for it
  const points = data.history.flatMap((h) => (h.vph === null ? [] : [{ takenAt: h.day + 'T12:00:00Z', views: h.vph, videos: h.videos }]));
  return (
    <section className="kw-trend" aria-label="Views per hour over time">
      <div className="stat-tile">
        <span>Views per hour</span>
        <strong>{data.vph === null ? '-' : n(data.vph)}</strong>
        <span className="meta">{data.collecting ? `collecting since ${day(data.since)}`
          : data.vphGrowth === null ? 'top 10 results' : <><span className={tone(data.vphGrowth)}>{data.vphGrowth > 0 && '+'}{shownPercent(data.vphGrowth)}</span> vs 7 days ago</>}</span>
      </div>
      <div className="trend-chart">
        {points.length >= 2 ? (
          <ViewsChart snapshots={points.map((p) => ({ ...p, note: `${p.videos} of ${data.videos} videos counted` }))} label="Views per hour" unit="views per hour" daily />
        ) : <p className="hint">{data.collecting ? 'The number comes after two daily counts of its top 10 videos, the chart one day later.' : 'The chart starts after one more daily count.'}</p>}
        <p className="hint">
          {WHAT} We keep 30 days of counts.
          {points.some((p) => p.videos !== points.at(-1)!.videos) && ' On some days the chart covers fewer videos, because the top 10 changed: a jump there is not growth. The change against 7 days ago compares the same videos.'}
        </p>
      </div>
    </section>
  );
}
