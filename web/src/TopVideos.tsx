import { useEffect, useState } from 'react';
import { api } from './api.ts';
import { shortNumber } from './score.ts';
import { ago, OutlierScore, Skeletons, type Video } from './video.tsx';

const SORTS = [['views', 'Views'], ['vph', 'Views per hour'], ['newest', 'Date published']];
const PERIODS = [['2', 'Past 48 hours'], ['7', 'This week'], ['30', 'This month'], ['', 'All time']];
const LIST = 10, SHOWN = 8;

/** The compared channels' best videos as vidIQ's cards; `channels` are the selected competitors. */
export function TopVideos({ channels, mine, colors, anyTracked, onTrack }: {
  channels: string[]; mine: string | undefined; colors: Map<string, string>; anyTracked: boolean; onTrack: () => void;
}) {
  const [withMine, setWithMine] = useState(true);
  const [sort, setSort] = useState('views');
  const [days, setDays] = useState('30');
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const ids = [...channels, ...(withMine && mine ? [mine] : [])].join(',');
  const none = channels.length === 0;

  useEffect(() => {
    if (none) return;
    const ctrl = new AbortController();
    api<{ videos: Video[] }>('GET', `/api/videos?channels=${ids}&sort=${sort}&days=${days}`, undefined, ctrl.signal)
      .then((b) => { setVideos(b.videos.slice(0, LIST)); setError(null); }, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [ids, sort, days, none]);

  return (
    <section className="top-videos">
      <header>
        <h2>Top videos from these channels</h2>
        <label className="include-mine"><input type="checkbox" role="switch" checked={withMine} disabled={none} onChange={(e) => setWithMine(e.target.checked)} /> Include my channel</label>
        <select className="dropdown" value={sort} disabled={none || !videos?.length} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
          {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <select className="dropdown" value={days} onChange={(e) => setDays(e.target.value)} aria-label="Time period">
          {PERIODS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
      </header>
      {none ? (
        <div className="board-empty board-empty--plain">
          <h3>{anyTracked ? 'No competitors selected' : 'No competitors to compare'}</h3>
          <p>{anyTracked ? 'Select' : 'Track'} competitors to see their top videos.</p>
          <button className="btn btn--ghost" onClick={onTrack}>{anyTracked ? 'Select' : 'Track'} competitors</button>
        </div>
      ) : error ? <p className="notice notice--error" role="alert">Couldn't load videos: {error}</p>
        : videos?.length === 0 ? <p className="hint">No videos in this period yet.</p>
        : (
          <ul className="top-grid" aria-busy={!videos}>
            {!videos ? <Skeletons count={SHOWN} className="top-skeleton" li /> : videos.slice(0, all ? LIST : SHOWN).map((v) => (
              <li key={v.id}>
                <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer">
                  <span className="top-thumb">
                    <img src={`https://i.ytimg.com/vi/${v.id}/mqdefault.jpg`} alt="" loading="lazy" />{/* this size is always 16:9, without black bars */}
                    {(v.likelyAd || !!v.outlierScore) && <span className="top-score"><OutlierScore video={v} /></span>}
                  </span>
                  <strong>{v.title}</strong>
                </a>
                <span className="top-channel"><i style={{ background: colors.get(v.channelId) }} aria-hidden /><span>{v.channelId === mine ? 'You' : v.channelTitle}</span></span>
                <span className="top-channel">{shortNumber(v.views)} views · {ago(v.publishedAt)}</span>
              </li>
            ))}
          </ul>
        )}
      {!none && videos && videos.length > SHOWN && <div className="board-add"><button className="link-btn" onClick={() => setAll(!all)}>{all ? 'Show less' : `Show all ${videos.length}`}</button></div>}
    </section>
  );
}
