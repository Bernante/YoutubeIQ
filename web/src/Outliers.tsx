import { useEffect, useRef, useState } from 'react';
import { ExternalLink, TrendingUp, X } from 'lucide-react';
import { ViewsChart } from './ViewsChart.tsx';
import { AdChip, length, n, OutlierScore, type Video } from './video.tsx';

type Kind = 'all' | 'video' | 'short';
type Filters = { kind: Kind; minVph: string; subs: string; len: string; from: string; to: string };

const SUBS: Record<string, [string, string]> = {
  any: ['Any size', ''], s: ['Under 10K', 'maxSubs=9999'], m: ['10K–100K', 'minSubs=10000&maxSubs=99999'],
  l: ['100K–1M', 'minSubs=100000&maxSubs=999999'], xl: ['1M+', 'minSubs=1000000'],
};
const LENGTHS: Record<string, [string, string]> = {
  any: ['Any length', ''], s: ['Under 4 min', 'maxSec=239'], m: ['4–20 min', 'minSec=240&maxSec=1200'], l: ['Over 20 min', 'minSec=1201'],
};
const START: Filters = { kind: 'all', minVph: '', subs: 'any', len: 'any', from: '', to: '' };

function query(f: Filters) {
  const q = new URLSearchParams({ kind: f.kind, minVph: f.minVph, from: f.from, to: f.to });
  return [q.toString(), SUBS[f.subs][1], LENGTHS[f.len][1]].filter(Boolean).join('&');
}

export function Outliers() {
  const [filters, setFilters] = useState(START);
  const [data, setData] = useState<{ videos: Video[]; updatedAt: string | null } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Video | null>(null);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    // Wait until typing in Min VPH pauses; the old cards stay (dimmed) meanwhile so the page doesn't jump.
    const timer = setTimeout(() => fetch('/api/outliers?' + query(filters), { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : r.json().then((b) => Promise.reject(new Error(b.error)))))
      .then((d) => { setData(d); setError(null); setLoading(false); }, (e: Error) => {
        if (e.name !== 'AbortError') { setError(e.message); setLoading(false); }
      }), 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [filters]);

  return (
    <div className="page page--wide">
      <div className="filters" role="group" aria-label="Filters">
        <div className="segmented" role="group" aria-label="Type">
          {(['all', 'video', 'short'] as Kind[]).map((k) => (
            <button key={k} className={k === filters.kind ? 'on' : ''} aria-pressed={k === filters.kind} onClick={() => set({ kind: k })}>
              {k === 'all' ? 'All' : k === 'video' ? 'Videos' : 'Shorts'}
            </button>
          ))}
        </div>
        <label className="field">Min VPH
          <input type="number" min={0} inputMode="numeric" value={filters.minVph} onChange={(e) => set({ minVph: e.target.value })} placeholder="0" />
        </label>
        <label className="field">Subscribers
          <select value={filters.subs} onChange={(e) => set({ subs: e.target.value })}>
            {Object.entries(SUBS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="field">Length
          <select value={filters.len} onChange={(e) => set({ len: e.target.value })}>
            {Object.entries(LENGTHS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <label className="field">Published from
          <input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} />
        </label>
        <label className="field">Published to
          <input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} />
        </label>
        {query(filters) !== query(START) && <button className="btn btn--ghost" onClick={() => setFilters(START)}>Reset</button>}
        {data?.updatedAt && <span className="hint push">Updated {new Date(data.updatedAt).toLocaleString()}</span>}
      </div>

      {error ? (
        <p className="notice notice--error">Couldn't load outliers: {error}</p>
      ) : !data ? (
        <p className="hint pad">Loading outliers…</p>
      ) : data.videos.length === 0 ? (
        <div className="empty"><TrendingUp size={32} aria-hidden />
          <p>{data.updatedAt ? 'No videos match these filters.' : 'Outliers appear once tracked channels have videos (after the first hourly run).'}</p>
        </div>
      ) : (
        <ul className={'video-grid' + (loading ? ' is-loading' : '')} aria-busy={loading}>
          {data.videos.map((v) => (
            <li key={v.id}>
              <button className="video-card" onClick={() => setOpen(v)}>
                <span className="video-card-thumb">
                  {v.thumbnail ? <img src={v.thumbnail} alt="" loading="lazy" /> : <span className="thumb" />}
                  <span className="video-card-score"><OutlierScore video={v} /></span>
                  <span className="video-card-len">{v.isShort ? 'Short' : length(v.durationSec)}</span>
                </span>
                <span className="video-title">{v.title}</span>
                <span className="hint block">{v.channelTitle} · {n(v.channelSubscribers)} subs</span>
                <span className="hint block">{n(v.views)} views · {n(v.vph)} VPH · {new Date(v.publishedAt).toLocaleDateString()}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && <VideoDialog video={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

/** One video: its numbers and its views-over-time chart from our snapshots. */
function VideoDialog({ video, onClose }: { video: Video; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [snapshots, setSnapshots] = useState<{ takenAt: string; views: number }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/videos/${video.id}`, { signal: ctrl.signal })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then((d) => setSnapshots(d.snapshots), (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [video.id]);

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="video-dialog-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <header className="card-head">
        <h2 id="video-dialog-title">{video.title}</h2>
        <button className="icon-btn" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      </header>
      <div className="dialog-body">
        <p className="dialog-stats">
          <OutlierScore video={video} />
          <span>{video.views.toLocaleString('en-US')} views</span>
          <span>{n(video.vph)} VPH</span>
          <span>{n(video.likes)} likes</span>
          <span>{n(video.comments)} comments</span>
          <span className="hint">{video.channelTitle} · {new Date(video.publishedAt).toLocaleDateString()}</span>
        </p>
        {video.likelyAd && <p className="notice"><AdChip /> Very few likes per view or tagged as paid, so it is left out of outlier scores and alerts.</p>}
        <h3 className="dialog-sub">Views over time</h3>
        {error ? <p className="notice notice--error">Couldn't load the chart: {error}</p>
          : !snapshots ? <p className="hint">Loading chart…</p>
          : <ViewsChart snapshots={snapshots} />}
        <a className="btn btn--ghost" href={`https://www.youtube.com/watch?v=${video.id}`} target="_blank" rel="noreferrer">
          <ExternalLink size={16} aria-hidden /> Open on YouTube
        </a>
      </div>
    </dialog>
  );
}
