import { useEffect, useState } from 'react';
import { PlaySquare } from 'lucide-react';

type Video = {
  id: string; title: string; channelTitle: string; publishedAt: string; durationSec: number; isShort: boolean;
  thumbnail: string | null; views: number; likes: number | null; comments: number | null; vph: number | null; checkedAt: string;
};
type Sort = 'views' | 'vph';

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 });
const n = (x: number | null) => (x === null ? '–' : compact.format(x));

function length(sec: number) {
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = String(sec % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${s}` : `${m}:${s}`;
}

/** Top videos of the tracked channels, sorted by views or views per hour. `reload` changes when channels change. */
export function TopVideos({ reload }: { reload: number }) {
  const [sort, setSort] = useState<Sort>('vph');
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setVideos(null);
    fetch(`/api/videos?sort=${sort}`)
      .then((r) => (r.ok ? r.json() : r.json().then((b) => Promise.reject(new Error(b.error)))))
      .then((b: { videos: Video[] }) => { setVideos(b.videos); setError(null); }, (e: Error) => setError(e.message));
  }, [sort, reload]);

  const checked = videos?.reduce<string | null>((max, v) => (max && max > v.checkedAt ? max : v.checkedAt), null);

  return (
    <section className="card">
      <header className="card-head">
        <h2>Top videos</h2>
        <div className="card-tools">
          {checked && <span className="hint">Checked {new Date(checked).toLocaleString()}</span>}
          <div className="segmented" role="group" aria-label="Sort by">
            {(['vph', 'views'] as Sort[]).map((s) => (
              <button key={s} className={s === sort ? 'on' : ''} aria-pressed={s === sort} onClick={() => setSort(s)}>
                {s === 'vph' ? 'Views per hour' : 'Views'}
              </button>
            ))}
          </div>
        </div>
      </header>
      {error ? (
        <p className="notice notice--error">Couldn't load videos: {error}</p>
      ) : !videos ? (
        <p className="hint pad">Loading videos…</p>
      ) : videos.length === 0 ? (
        <div className="empty"><PlaySquare size={32} aria-hidden /><p>No videos yet. They appear after the first hourly run.</p></div>
      ) : (
        <table className="table">
          <thead>
            <tr>
              <th>Video</th><th>Published</th><th className="num">Length</th>
              <th className="num">Views</th><th className="num">Likes</th><th className="num">Comments</th><th className="num">VPH</th>
            </tr>
          </thead>
          <tbody>
            {videos.map((v) => (
              <tr key={v.id}>
                <td>
                  <a className="video-cell" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                    {v.thumbnail ? <img src={v.thumbnail} alt="" width={96} height={54} /> : <span className="thumb" />}
                    <span>
                      <span className="video-title">{v.title}</span>
                      <span className="hint block">
                        {v.channelTitle} · <span className={'kind' + (v.isShort ? ' kind--short' : '')}>{v.isShort ? 'Short' : 'Video'}</span>
                      </span>
                    </span>
                  </a>
                </td>
                <td className="hint">{new Date(v.publishedAt).toLocaleDateString()}</td>
                <td className="num">{length(v.durationSec)}</td>
                <td className="num">{n(v.views)}</td>
                <td className="num">{n(v.likes)}</td>
                <td className="num">{n(v.comments)}</td>
                <td className="num strong">{n(v.vph)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </section>
  );
}
