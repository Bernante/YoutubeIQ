import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Download, Plus, Trash2, Users } from 'lucide-react';
import { TopVideos } from './TopVideos.tsx';

type Channel = {
  id: string; title: string; handle: string; thumbnail: string | null;
  subscribers: number | null; views: number; videoCount: number; isMine: boolean;
};
type ChannelList = { channels: Channel[]; updatedAt: string | null };
type Notice = { kind: 'ok' | 'error'; text: string };

const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

/** Every paid call changes the quota; the header counter listens for this. */
const quotaChanged = () => dispatchEvent(new Event('quota-changed'));

async function api<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(path, {
    method,
    headers: body === undefined ? undefined : { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = res.status === 204 ? null : await res.json();
  if (!res.ok) throw new Error(data?.error ?? `HTTP ${res.status}`);
  return data as T;
}

export function Competitors() {
  const [list, setList] = useState<ChannelList | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [bulk, setBulk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [version, setVersion] = useState(0); // bumps when channels change, so the video list reloads

  const load = useCallback(() => {
    api<ChannelList>('GET', '/api/channels').then((l) => { setList(l); setLoadError(null); setVersion((x) => x + 1); }, (e: Error) => setLoadError(e.message));
  }, []);
  useEffect(load, [load]);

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
      load();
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
    load();
  }

  return (
    <div className="page">
      <form className="add-bar" onSubmit={submit}>
        {bulk ? (
          <textarea value={input} onChange={(e) => setInput(e.target.value)} rows={6} aria-label="Channels, one per line"
            placeholder={'One channel per line:\n@nateherk\nhttps://www.youtube.com/@KevinStratvert\nUC…'} />
        ) : (
          <input value={input} onChange={(e) => setInput(e.target.value)} aria-label="Channel"
            placeholder="Channel URL, @handle or channel ID" />
        )}
        <div className="add-actions">
          <button type="submit" className="btn btn--primary" disabled={busy || !input.trim()}>
            <Plus size={16} aria-hidden /> {busy ? 'Adding…' : bulk ? 'Add all' : 'Add competitor'}
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => { setBulk(!bulk); setNotice(null); }}>
            {bulk ? 'Add one' : 'Add many'}
          </button>
          <span className="hint">1 quota unit per channel</span>
        </div>
      </form>

      {notice && <p className={'notice notice--' + notice.kind} role="status">{notice.text}</p>}

      <section className="card">
        <header className="card-head">
          <h2>Tracked channels{list ? ` (${list.channels.length})` : ''}</h2>
          {list?.updatedAt && <span className="hint">Stats from {new Date(list.updatedAt).toLocaleString()}</span>}
        </header>
        {loadError ? (
          <p className="notice notice--error">Couldn't load channels: {loadError}</p>
        ) : !list ? (
          <p className="hint pad">Loading channels…</p>
        ) : list.channels.length === 0 ? (
          <div className="empty"><Users size={32} aria-hidden /><p>No channels tracked yet. Add one above.</p></div>
        ) : (
          <table className="table">
            <thead>
              <tr><th>Channel</th><th className="num">Subscribers</th><th className="num">Views</th><th className="num">Videos</th><th aria-label="Remove" /></tr>
            </thead>
            <tbody>
              {list.channels.map((c) => (
                <tr key={c.id}>
                  <td>
                    <a className="channel-cell" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">
                      {c.thumbnail ? <img src={c.thumbnail} alt="" width={32} height={32} /> : <span className="avatar" />}
                      <span>
                        <span className="channel-title">{c.title}</span>
                        {c.isMine && <span className="badge">Mine</span>}
                        <span className="hint block">{c.handle}</span>
                      </span>
                    </a>
                  </td>
                  <td className="num">{c.subscribers === null ? 'hidden' : compact.format(c.subscribers)}</td>
                  <td className="num">{compact.format(c.views)}</td>
                  <td className="num">{c.videoCount.toLocaleString('en-US')}</td>
                  <td className="num actions">
                    <a className="icon-btn" href={`/api/channels/${c.id}/tags.csv`} download aria-label={`Download ${c.title} tags as CSV`} title="Export tags (CSV)">
                      <Download size={16} aria-hidden />
                    </a>
                    <button className="icon-btn icon-btn--danger" onClick={() => remove(c)} aria-label={`Remove ${c.title}`} title="Stop tracking">
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <TopVideos reload={version} />
    </div>
  );
}
