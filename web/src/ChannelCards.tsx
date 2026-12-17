import { useEffect, useState } from 'react';
import { Check, Plus } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { n, Skeletons } from './video.tsx';

export type FoundChannel = {
  id: string; title: string; handle: string; thumbnail: string | null;
  subscribers: number | null; views: number; videoCount: number; tracked: boolean;
};
type Found = { channels: FoundChannel[]; updatedAt: string; searchesLeft: number };

export const SEARCH_COST = 'Uses 1 of today\'s 50 searches (about 100 YouTube units; free again for 24 hours).';

const avgViews = (c: FoundChannel) => (c.videoCount ? c.views / c.videoCount : 0);
const SORTS: Record<string, [string, ((c: FoundChannel) => number) | null]> = {
  match: ['Best match', null], subs: ['Subscribers', (c) => c.subscribers ?? -1], views: ['Views', (c) => c.views], avg: ['Avg. views', avgViews],
};

/** Channels YouTube finds for a name, as 352 x 88 cards with a Track button (LAYOUT.md 5e). */
export function ChannelSearch({ q, canTrack, onTracked }: { q: string; canTrack: boolean; onTracked?: () => void }) {
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [sort, setSort] = useState('match');
  useEffect(() => {
    const ctrl = new AbortController();
    setFound(null);
    setError(null);
    api<Found>('GET', '/api/channels/search?q=' + encodeURIComponent(q), undefined, ctrl.signal)
      .then((d) => { setFound(d); quotaChanged(); }, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [q]);

  async function track(c: FoundChannel) {
    try {
      await api('POST', '/api/channels', { input: c.id });
      setFound((f) => f && { ...f, channels: f.channels.map((x) => (x.id === c.id ? { ...x, tracked: true } : x)) });
      onTracked?.();
    } finally {
      quotaChanged();
    }
  }

  if (error) return <p className="notice notice--error" role="alert">Couldn't search channels: {error}</p>;
  const key = SORTS[sort][1];
  const channels = found && (key ? [...found.channels].sort((a, b) => key(b) - key(a)) : found.channels);
  return (
    <>
      <div className="chip-row">
        <span className="hint">{found ? `${found.channels.length} channels for "${q}" • ${found.searchesLeft} searches left today` : `Searching YouTube for "${q}"…`}</span>
        <span className="push" />
        <label className="chip chip--outline sort">Sort:
          <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
            {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      {channels?.length === 0 ? <p className="hint">YouTube found no channels for this name.</p> : (
        <ul className="grid grid--channels" aria-busy={!channels}>
          {!channels ? <Skeletons count={6} className="card-channel" li /> : channels.map((c) => (
            <li key={c.id} className="ccard">
              {c.thumbnail ? <img src={c.thumbnail} alt="" width={56} height={56} loading="lazy" /> : <span className="avatar avatar--56" />}
              <span className="ccard-text">
                <a className="ccard-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">{c.title}</a>
                <span className="meta">{c.subscribers === null ? 'Hidden' : n(c.subscribers)} subscribers · {n(c.views)} views</span>
                <span className="meta">{n(c.videoCount)} videos · {n(Math.round(avgViews(c)))} avg. views</span>
              </span>
              {c.tracked ? <span className="track-pill track-pill--on"><Check size={12} aria-hidden /> Tracked</span>
                : canTrack && <TrackButton title={c.title} track={() => track(c)} />}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function TrackButton({ title, track }: { title: string; track: () => Promise<void> }) {
  const [state, setState] = useState<{ busy: boolean; error?: string }>({ busy: false });
  async function click() {
    setState({ busy: true });
    await track().catch((e: Error) => setState({ busy: false, error: e.message }));
  }
  return (
    <button className="track-pill" disabled={state.busy} onClick={click} aria-label={'Track ' + title}
      title={state.error ?? 'Add as competitor (1 unit)'}>
      <Plus size={12} aria-hidden /> {state.busy ? 'Adding…' : state.error ? 'Try again' : 'Track'}
    </button>
  );
}
