import { useEffect, useState } from 'react';
import { PlaySquare } from 'lucide-react';
import { ago, n, OutlierScore, Skeletons, type Video } from './video.tsx';

type Sort = 'views' | 'vph';
type Period = 'week' | 'month' | 'all';
const PERIOD_DAYS: Record<Period, number> = { week: 7, month: 30, all: Infinity };

/** Top videos of the tracked channels as 70 px rows, by views or views per hour. `reload` changes when channels change. */
export function TopVideos({ reload }: { reload: number }) {
  const [sort, setSort] = useState<Sort>('views');
  const [period, setPeriod] = useState<Period>('month');
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setVideos(null);
    fetch(`/api/videos?sort=${sort}`)
      .then((r) => (r.ok ? r.json() : r.json().then((b) => Promise.reject(new Error(b.error)))))
      .then((b: { videos: Video[] }) => { setVideos(b.videos); setError(null); }, (e: Error) => setError(e.message));
  }, [sort, reload]);

  const since = Date.now() - PERIOD_DAYS[period] * 86_400_000;
  const shown = videos?.filter((v) => Date.parse(v.publishedAt) >= since).slice(0, 10);

  return (
    <section className="card">
      <h2 className="card-title">Top Videos From Your Competitors</h2>
      <div className="card-tools">
        <select className="dropdown" value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Metric">
          <option value="views">Views</option><option value="vph">Views per hour</option>
        </select>
        <select className="dropdown" value={period} onChange={(e) => setPeriod(e.target.value as Period)} aria-label="Published">
          <option value="week">This week</option><option value="month">This month</option><option value="all">All time</option>
        </select>
      </div>
      {error ? (
        <p className="notice notice--error">Couldn't load videos: {error}</p>
      ) : !shown ? (
        <div className="list"><Skeletons count={4} className="bar-skeleton" /></div>
      ) : shown.length === 0 ? (
        <div className="empty empty--small"><PlaySquare size={24} aria-hidden /><p>No videos in this period yet.</p></div>
      ) : (
        <ol className="top-list">
          {shown.map((v) => (
            <li key={v.id}>
              <a className="top-row" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                {v.thumbnail ? <img src={v.thumbnail} alt="" width={96} height={54} /> : <span className="thumb" />}
                <span className="top-text">
                  <span className="top-title">{v.title}</span>
                  <span className="meta">{v.channelTitle} • {v.isShort ? 'Short' : 'Video'} • {ago(v.publishedAt)}</span>
                </span>
                <span className="top-num"><strong>{n(sort === 'views' ? v.views : v.vph)}</strong><span className="meta">{sort === 'views' ? 'views' : 'VPH'}</span></span>
                <OutlierScore video={v} />
              </a>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
