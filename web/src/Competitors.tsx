import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, LineChart, Plus, Search, Trash2, Users } from 'lucide-react';
import { api, quotaChanged, type Channel, type ChannelList } from './api.ts';
import { TopVideos } from './TopVideos.tsx';
import { ComingSoon, n, Skeletons } from './video.tsx';

type Notice = { kind: 'ok' | 'error'; text: string };

/** Competitors page (LAYOUT.md 6): 746 px left column of cards, 320 px Add competitors card on the right. */
export function Competitors() {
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
        <section className="card">
          <header className="card-head">
            <h2>Compare Performance</h2>
            <div className="segmented" role="group" aria-label="Period">
              {['30 Days', '60 Days', '12 Months'].map((p, i) => <button key={p} className={i === 0 ? 'on' : ''} disabled>{p}</button>)}
            </div>
          </header>
          <ComingSoon icon={LineChart} title="Coming soon" text="Daily channel growth charts need the daily job (ticket 04)." />
        </section>
        <ChannelStats list={list} error={loadError} />
      </div>
      <AddCompetitors list={list} loadError={loadError} reload={load} />
    </div>
  );
}

function ChannelStats({ list, error }: { list: ChannelList | null; error: string | null }) {
  const soon = <td className="num faint" title="Needs daily stats (ticket 04)">–</td>;
  return (
    <section className="card">
      <header className="card-head">
        <h2>Channel Stats</h2>
        <span className="chip chip--outline">Views</span>
      </header>
      {error ? <p className="notice notice--error">Couldn't load channels: {error}</p> : (
        <table className="table">
          <thead>
            <tr><th>Channel</th><th className="num">Total Views</th><th className="num">This Week</th><th className="num">vs Previous Week</th>
              <th className="num">This Month</th><th className="num">vs Previous Month</th></tr>
          </thead>
          <tbody>
            {!list ? <tr><td colSpan={6}><Skeletons count={3} className="bar-skeleton" /></td></tr>
              : list.channels.length === 0 ? <tr><td colSpan={6} className="hint">No channels tracked yet.</td></tr>
              : list.channels.map((c) => (
                <tr key={c.id}><td>{c.title}</td><td className="num">{n(c.views)}</td>{soon}{soon}{soon}{soon}</tr>
              ))}
          </tbody>
        </table>
      )}
      {list?.updatedAt && <p className="hint card-foot">Stats from {new Date(list.updatedAt).toLocaleString()}</p>}
    </section>
  );
}

function AddCompetitors({ list, loadError, reload }: { list: ChannelList | null; loadError: string | null; reload: () => void }) {
  const [input, setInput] = useState('');
  const [bulk, setBulk] = useState(false);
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
      <h2 className="card-title">Add competitors</h2>
      <form className="add-form" onSubmit={submit}>
        {bulk ? (
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={6} aria-label="Channels, one per line"
            placeholder={'One channel per line:\n@nateherk\nhttps://www.youtube.com/@KevinStratvert\nUC…'} />
        ) : (
          <label className="input-box">
            <Search size={16} aria-hidden />
            <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Channel" placeholder="Channel URL, @handle or ID" />
          </label>
        )}
        <div className="add-actions">
          <button type="submit" className="btn btn--primary" disabled={busy || !input.trim()}>
            <Plus size={16} aria-hidden /> {busy ? 'Adding…' : bulk ? 'Add all' : 'Add'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => { setBulk(!bulk); setNotice(null); }}>
            {bulk ? 'Add one' : 'Add many'}
          </button>
        </div>
        <span className="hint">1 quota unit per channel</span>
      </form>
      {notice && <p className={'notice notice--' + notice.kind} role="status">{notice.text}</p>}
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
                    <span className="meta">{c.subscribers === null ? 'hidden' : n(c.subscribers)} subscribers</span>
                  </span>
                </a>
                <a className="icon-btn" href={`/api/channels/${c.id}/tags.csv`} download aria-label={`Download ${c.title} tags as CSV`} title="Export tags (CSV)">
                  <Download size={16} aria-hidden />
                </a>
                <button className="icon-btn icon-btn--danger" onClick={() => remove(c)} aria-label={`Remove ${c.title}`} title="Stop tracking">
                  <Trash2 size={16} aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
    </section>
  );
}
