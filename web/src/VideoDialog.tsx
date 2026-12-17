import { useEffect, useRef, useState } from 'react';
import { ExternalLink, Images, Search, Type, UserPlus, WandSparkles, X, type LucideIcon } from 'lucide-react';
import { api, quotaChanged, type ChannelList, type Me } from './api.ts';
import { ViewsChart } from './ViewsChart.tsx';
import { AdChip, ago, n, OutlierScore, type Video } from './video.tsx';

type Action = { label: string; icon: LucideIcon; href?: string; run?: () => void };

/** Video window (LAYOUT.md 5g): player, 2 x 2 stats, our views-over-time chart, channel row, Quick Actions. */
export function VideoDialog({ video, onClose }: { video: Video; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [snapshots, setSnapshots] = useState<{ takenAt: string; views: number }[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [channels, setChannels] = useState<ChannelList | null>(null);
  const [me, setMe] = useState<Me | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    if (video.tracked !== false) api<{ snapshots: { takenAt: string; views: number }[] }>('GET', `/api/videos/${video.id}`, undefined, ctrl.signal)
      .then((d) => setSnapshots(d.snapshots), (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    api<ChannelList>('GET', '/api/channels', undefined, ctrl.signal).then(setChannels, () => {});
    api<Me>('GET', '/api/me', undefined, ctrl.signal).then(setMe, () => {});
    return () => ctrl.abort();
  }, [video.id]);

  const channel = channels?.channels.find((c) => c.id === video.channelId);
  const engagement = video.likes === null || !video.views ? null : ((video.likes + (video.comments ?? 0)) / video.views) * 100;

  async function track() {
    setNotice('Adding…');
    try {
      const r = await api<{ status: 'added' | 'already'; channel: { title: string } }>('POST', '/api/channels', { input: video.channelId });
      setNotice(r.status === 'added' ? `Added ${r.channel.title} as a competitor.` : `${r.channel.title} is already tracked.`);
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      quotaChanged();
    }
  }

  const actions: Action[] = [
    { label: 'Open in YouTube', icon: ExternalLink, href: `https://www.youtube.com/watch?v=${video.id}` },
    { label: 'Remix title', icon: Type },
    { label: 'Remix thumbnail', icon: WandSparkles },
    { label: 'Find similar titles', icon: Search },
    { label: 'Find similar thumbnails', icon: Images },
    ...(me?.role === 'owner' ? [{ label: 'Add as competitor', icon: UserPlus, run: track }] : []),
  ];

  return (
    <dialog ref={ref} className="dialog" aria-labelledby="video-dialog-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <header className="dialog-head">
        <h2 id="video-dialog-title">Video Details</h2>
        <button className="round-btn round-btn--32" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      </header>
      <div className="dialog-top">
        <iframe className="player" src={`https://www.youtube-nocookie.com/embed/${video.id}`} title={video.title}
          allow="encrypted-media; picture-in-picture; fullscreen" />
        <div className="stat-tiles">
          <div className="stat-tile"><strong><OutlierScore video={video} /></strong><span>Outlier Score</span></div>
          <div className="stat-tile"><strong>{n(video.views)}</strong><span>Views</span></div>
          <div className="stat-tile"><strong>{n(video.vph)}</strong><span>Views Per Hour</span></div>
          <div className="stat-tile"><strong>{engagement === null ? '–' : engagement.toFixed(1) + '%'}</strong><span>Engagement</span></div>
        </div>
      </div>
      <div className="dialog-chart">
        {video.tracked === false ? <p className="hint">Views over time are recorded for tracked channels only.{me?.role === 'owner' && ' Use Add as competitor below.'}</p>
          : error ? <p className="notice notice--error">Couldn't load the chart: {error}</p>
          : !snapshots ? <span className="skeleton chart-skeleton" aria-hidden />
          : <ViewsChart snapshots={snapshots} />}
      </div>
      <h3 className="dialog-title">{video.title}</h3>
      <p className="hint">{video.views.toLocaleString('en-US')} views • {ago(video.publishedAt)}</p>
      {video.likelyAd && <p className="notice"><AdChip /> Very few likes per view or tagged as paid, so it is left out of outlier scores and alerts.</p>}
      <div className="channel-row">
        {channel?.thumbnail ? <img src={channel.thumbnail} alt="" width={24} height={24} /> : <span className="avatar avatar--24" />}
        <strong>{video.channelTitle}</strong>
        <span className="pill">{n(video.channelSubscribers)} subscribers</span>
        {channel && channel.views !== null && channel.videoCount && channel.videoCount > 0
          ? <span className="pill">{n(Math.round(channel.views / channel.videoCount))} avg views</span> : null}
      </div>
      <h3 className="section-title">Quick Actions</h3>
      {notice && <p className="notice" role="status">{notice}</p>}
      <div className="actions-grid">
        {actions.map((a) => {
          const body = <><a.icon size={20} aria-hidden /><strong>{a.label}</strong>{!a.href && !a.run && <span className="faint">Coming soon</span>}</>;
          return a.href
            ? <a key={a.label} className="action-tile" href={a.href} target="_blank" rel="noreferrer">{body}</a>
            : <button key={a.label} className="action-tile" disabled={!a.run} onClick={a.run}>{body}</button>;
        })}
      </div>
    </dialog>
  );
}
