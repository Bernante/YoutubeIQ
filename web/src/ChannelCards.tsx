import { useEffect, useState } from 'react';
import { ArrowUpDown, Check, Plus } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { ranked } from './leaderboard.ts';
import { shortNumber } from './score.ts';
import { Skeletons } from './video.tsx';

type FoundChannel = {
  id: string; title: string; thumbnail: string | null; subscribers: number | null; views: number; videoCount: number; avgViews: number | null; tracked: boolean;
  /** Only for tracked channels: they come from our own daily counts. */
  viewsGrowth7d: number | null; viewsGrowth30d: number | null; subsGrowth7d: number | null; subsGrowth30d: number | null;
  /** Suggestions only: how many of my keywords the channel came up for. */
  keywords?: number;
};
type Found = { channels: FoundChannel[]; topics?: string[] };

const SORTS: Record<string, [string, ((c: FoundChannel) => number | null) | null]> = {
  match: ['Best match', null], subs: ['Most subscribers', (c) => c.subscribers], fewest: ['Fewest subscribers', (c) => (c.subscribers === null ? null : -c.subscribers)],
  views: ['Most views', (c) => c.views], avg: ['Highest average views', (c) => c.avgViews],
};

/** Research > Channels: channels for a phrase (`q`), else for my own topics. */
export const ChannelsTab = ({ q, canTrack }: { q?: string; canTrack: boolean }) => (
  <ChannelResults path={'/api/channels/discover?q=' + encodeURIComponent(q ?? '')} canTrack={canTrack}
    hint={(d) => (q ? `${d.channels.length} channels for "${q}"` : d.topics?.length ? `Channels for your topics: ${d.topics.join(', ')}` : '')}
    empty={q ? 'YouTube found no channels for this.' : 'Search for a channel name or topic above, or set your topics under Keywords > For you > Manage to see channels here.'} />
);

/** Channels from one of our lists as cards with a Track button. */
export function ChannelResults({ path, canTrack, onTracked, hint, empty }: {
  path: string; canTrack: boolean; onTracked?: () => void; hint: (found: Found) => string; empty: string;
}) {
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const [sort, setSort] = useState('match');
  useEffect(() => {
    const ctrl = new AbortController();
    setFound(null);
    setError(null);
    api<Found>('GET', path, undefined, ctrl.signal)
      .then((d) => { setFound(d); quotaChanged(); }, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [path]);

  async function track(c: FoundChannel) {
    setTrackError(null);
    try {
      await api('POST', '/api/channels', { input: c.id });
      setFound((f) => f && { ...f, channels: f.channels.map((x) => (x.id === c.id ? { ...x, tracked: true } : x)) });
      onTracked?.();
    } catch (err) {
      setTrackError(`Couldn't track ${c.title}: ${(err as Error).message}`);
    } finally {
      quotaChanged();
    }
  }

  if (error) return <p className="notice notice--error" role="alert">Couldn't load channels: {error}</p>;
  const key = SORTS[sort][1];
  const channels = found && (key ? ranked(found.channels, key) : found.channels);
  if (channels?.length === 0) return <p className="hint" role="status">{empty}</p>;
  return (
    <>
      <div className="chip-row">
        <span className="hint" role="status">{found ? hint(found) : 'Loading channels…'}</span>
        <span className="push" />
        <label className="chip chip--outline sort">
          <ArrowUpDown size={14} aria-hidden /> Sort
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
            {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      {trackError && <p className="notice notice--error" role="alert">{trackError}</p>}
      <ul className="grid grid--channels" aria-busy={!channels}>
        {!channels ? <Skeletons count={6} className="card-channel" li /> : channels.map((c) => (
          <ChannelCard key={c.id} channel={c} track={canTrack ? () => track(c) : undefined} />
        ))}
      </ul>
    </>
  );
}

const signed = (pct: number) => (pct > 0 ? '+' : '') + pct + '%';
/** "Views +7% in 7 days, +12% in 30 days"; null without counts from that long ago. */
function growth(label: string, week: number | null, month: number | null): string | null {
  const parts = [week !== null && `${signed(week)} in 7 days`, month !== null && `${signed(month)} in 30 days`].filter(Boolean);
  return parts.length ? `${label} ${parts.join(', ')}` : null;
}

function ChannelCard({ channel: c, track }: { channel: FoundChannel; track?: () => Promise<void> }) {
  const grown = [growth('Views', c.viewsGrowth7d, c.viewsGrowth30d), growth('Subscribers', c.subsGrowth7d, c.subsGrowth30d)].filter((x) => x !== null);
  return (
    <li className="ccard">
      {c.thumbnail ? <img src={c.thumbnail} alt="" width={56} height={56} loading="lazy" referrerPolicy="no-referrer" /> : <span className="avatar avatar--56" />}
      <span className="ccard-text">
        <a className="ccard-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">{c.title}</a>
        <span className="meta">{c.subscribers === null ? 'Hidden' : shortNumber(c.subscribers)} subscribers · {shortNumber(c.views)} views</span>
        <span className="meta">{shortNumber(c.videoCount)} videos{c.avgViews !== null && ` · ${shortNumber(c.avgViews)} avg. views`}</span>
        {grown.map((text) => <span key={text} className="meta">{text}</span>)}
        {c.keywords !== undefined && <span className="meta">Found for {c.keywords} of your keywords</span>}
      </span>
      {c.tracked ? <span className="track-pill track-pill--on"><Check size={12} aria-hidden /> Tracked</span> : track && <TrackButton title={c.title} track={track} />}
    </li>
  );
}

function TrackButton({ title, track }: { title: string; track: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function click() {
    setBusy(true);
    await track();
    setBusy(false);
  }
  return (
    <button className="track-pill" disabled={busy} onClick={click} aria-label={'Track ' + title} title="Add as competitor">
      <Plus size={12} aria-hidden /> {busy ? 'Adding…' : 'Track'}
    </button>
  );
}
