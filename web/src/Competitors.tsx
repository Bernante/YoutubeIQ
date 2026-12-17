import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Plus, Search, Trash2, Users } from 'lucide-react';
import { api, quotaChanged, type Channel, type ChannelList, type Me } from './api.ts';
import { ChannelSearch, SEARCH_COST } from './ChannelCards.tsx';
import { CompetitorGrowth } from './CompetitorGrowth.tsx';
import { TopVideos } from './TopVideos.tsx';
import { n, Skeletons } from './video.tsx';

type Notice = { kind: 'ok' | 'error'; text: string };

/**
 * Competitors page (LAYOUT.md 6): 746 px left column of cards, 320 px Add competitors card on the right.
 * Members see the same data; only the owner gets the add and remove controls (the server refuses them anyway).
 */
export function Competitors({ role }: { role: Me['role'] | null }) {
  const [list, setList] = useState<ChannelList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [version, setVersion] = useState(0); // bumps when channels change, so the video list reloads

  const load = useCallback(() => {
    api<ChannelList>('GET', '/api/channels').then((l) => { setList(l); setLoadError(null); setVersion((x) => x + 1); }, (e: Error) => setLoadError(e.message));
  }, []);
  useEffect(load, [load]);

  return (
    <div className="two-col">
      <div className="col-main">
        <TopVideos reload={version} />
        <CompetitorGrowth reload={version} />
      </div>
      <AddCompetitors list={list} loadError={loadError} reload={load} role={role} />
    </div>
  );
}

/** `role` is null until /api/me answers; until then neither the owner's controls nor the member note show. */
function AddCompetitors({ list, loadError, reload, role }: { list: ChannelList | null; loadError: string | null; reload: () => void; role: Me['role'] | null }) {
  const isOwner = role === 'owner';
  const [input, setInput] = useState('');
  const [bulk, setBulk] = useState(false);
  const [name, setName] = useState<string | null>(null); // the channel name being searched
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (!input.trim() || busy) return;
    setBusy(true);
    setNotice(null);
    try {
      if (bulk) {
        const r = await api<{ added: string[]; alreadyTracked: string[]; failed: { line: string; error: string }[] }>(
          'POST', '/api/channels/bulk', { text: input });
        const parts = [`${r.added.length} added`, `${r.alreadyTracked.length} already tracked`];
        if (r.failed.length) parts.push(`${r.failed.length} failed: ${r.failed.map((f) => f.error).join('; ')}`);
        setNotice({ kind: r.failed.length ? 'error' : 'ok', text: parts.join(', ') });
        setInput(r.failed.map((f) => f.line).join('\n'));
      } else {
        const r = await api<{ status: 'added' | 'already'; channel: Channel }>('POST', '/api/channels', { input });
        setNotice({ kind: 'ok', text: r.status === 'added' ? `Added ${r.channel.title}.` : `${r.channel.title} is already tracked.` });
        setInput('');
      }
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
      quotaChanged();
      reload();
    }
  }

  async function remove(c: Channel) {
    if (!confirm(`Stop tracking ${c.title}? Its stored data is deleted.`)) return;
    try {
      await api('DELETE', `/api/channels/${c.id}`);
      setNotice({ kind: 'ok', text: `Removed ${c.title}.` });
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
    reload();
  }

  return (
    <section className="card col-side">
      <h2 className="card-title">{role === 'member' ? 'Competitors' : 'Add competitors'}</h2>
      {role === 'member' && <p className="hint">Only the owner can add or remove competitors.</p>}
      {isOwner && <form className="add-form" onSubmit={submit}>
        {bulk ? (
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={6} aria-label="Channels, one per line"
            placeholder={'One channel per line:\n@nateherk\nhttps://www.youtube.com/@KevinStratvert\nUC…'} />
        ) : (
          <label className="input-box">
            <Search size={16} aria-hidden />
            <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Channel" placeholder="Channel name, URL, @handle or ID" />
          </label>
        )}
        <div className="add-actions">
          <button type="submit" className="btn btn--primary" disabled={busy || !input.trim()}>
            <Plus size={16} aria-hidden /> {busy ? 'Adding…' : bulk ? 'Add all' : 'Add'}
          </button>
          {!bulk && (
            <button type="button" className="btn btn--ghost" disabled={busy || !input.trim()} title={SEARCH_COST}
              onClick={() => { setNotice(null); setName(input.trim()); }}>Find by name</button>
          )}
          <button type="button" className="btn btn--ghost" onClick={() => { setName(null); setBulk(!bulk); setNotice(null); }}>
            {bulk ? 'Add one' : 'Add many'}
          </button>
        </div>
        <span className="hint">Add: 1 unit per channel. {!bulk && 'Find by name: 100 units, 1 of today\'s 50 searches.'}</span>
      </form>}
      {notice && <p className={'notice notice--' + notice.kind} role="status">{notice.text}</p>}
      {name && (
        <div className="found-channels">
          <div className="section-head"><h3 className="label">Found on YouTube</h3><button className="link-btn" onClick={() => setName(null)}>Close</button></div>
          <ChannelSearch q={name} canTrack={isOwner} onTracked={reload} />
        </div>
      )}
      <h3 className="label">Tracked{list ? ` (${list.channels.length})` : ''}</h3>
      {loadError ? <p className="notice notice--error">Couldn't load channels: {loadError}</p>
        : !list ? <div className="list"><Skeletons count={4} className="bar-skeleton" /></div>
        : list.channels.length === 0 ? <div className="empty empty--small"><Users size={24} aria-hidden /><p>No channels tracked yet.</p></div>
        : (
          <ul className="list">
            {list.channels.map((c) => (
              <li key={c.id} className="channel-item">
                <a className="channel-cell" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">
                  {c.thumbnail ? <img src={c.thumbnail} alt="" width={32} height={32} /> : <span className="avatar" />}
                  <span className="channel-text">
                    <span className="channel-title">{c.title}{c.isMine && <span className="badge">Mine</span>}</span>
                    <span className="meta">{c.views === null ? 'Stats unavailable' : `${c.subscribers === null ? 'Hidden' : n(c.subscribers)} subscribers`}</span>
                  </span>
                </a>
                <a className="icon-btn" href={`/api/channels/${c.id}/tags.csv`} download aria-label={`Download ${c.title} tags as CSV`} title="Export tags (CSV)">
                  <Download size={16} aria-hidden />
                </a>
                {isOwner && (
                  <button className="icon-btn icon-btn--danger" onClick={() => remove(c)} aria-label={`Remove ${c.title}`} title="Stop tracking">
                    <Trash2 size={16} aria-hidden />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
