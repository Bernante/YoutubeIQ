import { useState, type FormEvent } from 'react';
import { Download, Ellipsis, ExternalLink, GitCompareArrows, Search, Trash2 } from 'lucide-react';
import { api, quotaChanged, SEARCH_COST, type Channel } from './api.ts';
import { ChannelResults, Suggestions } from './ChannelCards.tsx';
import { competitorsLink } from './route.ts';
import { shortNumber } from './score.ts';

/** My channel's colour on the Competitors page. */
export const MINE = '#2fe0a0';
/** What can be tracked without a search: an address, @handle or channel ID. */
const EXACT = /^(@|https?:|www\.|(m\.)?youtube\.com|UC[\w-]{22}$)/i;

/** "Compare channels": find or track a channel, and tick the ones to compare. Members compare; only the owner changes the list. */
export function ChannelPicker({ mine, others, selected, select, reload, close, isOwner }: {
  mine: Channel | undefined; others: Channel[]; selected: string[]; select: (ids: string[]) => void; reload: () => void; close: () => void; isOwner: boolean;
}) {
  const [input, setInput] = useState('');
  const [bulk, setBulk] = useState(false);
  const [name, setName] = useState<string | null>(null); // the channel name being searched on YouTube
  const [suggest, setSuggest] = useState(false);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const typed = input.trim().toLowerCase();
  const shown = bulk ? others : others.filter((c) => c.title.toLowerCase().includes(typed) || c.handle.toLowerCase().includes(typed));

  async function submit(e: FormEvent) {
    e.preventDefault();
    const text = input.trim();
    if (!text || busy) return;
    setNotice(null);
    if (!bulk && !EXACT.test(text)) { setName(text); setSuggest(false); return; }
    setBusy(true);
    try {
      if (bulk) {
        const r = await api<{ added: string[]; alreadyTracked: string[]; failed: { line: string; error: string }[] }>('POST', '/api/channels/bulk', { text });
        const parts = [`${r.added.length} added`, `${r.alreadyTracked.length} already tracked`];
        if (r.failed.length) parts.push(`${r.failed.length} failed: ${r.failed.map((f) => f.error).join('; ')}`);
        setNotice({ kind: r.failed.length ? 'error' : 'ok', text: parts.join(', ') });
        setInput(r.failed.map((f) => f.line).join('\n'));
      } else {
        const { status, channel } = await api<{ status: 'added' | 'already'; channel: Channel }>('POST', '/api/channels', { input: text });
        setNotice({ kind: 'ok', text: status === 'added' ? `Successfully added ${channel.title}.` : `${channel.title} is already one of your competitors.` });
        if (status === 'added' && !channel.isMine) select([...selected, channel.id]); // a new one is ticked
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
      select(selected.filter((id) => id !== c.id));
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    }
    reload();
  }

  return (
    <div className="picker" role="dialog" aria-label="Compare channels">
      {isOwner ? (
        <form className="add-form" onSubmit={submit}>
          {bulk ? (
            <textarea autoFocus value={input} onChange={(e) => setInput(e.target.value)} rows={5} aria-label="Channels, one per line" placeholder={'One channel per line:\n@nateherk\nhttps://www.youtube.com/@KevinStratvert'} />
          ) : (
            <label className="input-box">
              <input autoFocus value={input} onChange={(e) => { setInput(e.target.value); setName(null); }} aria-label="Find or track a channel" placeholder="Find or track a channel" title={`Name, address, @handle or ID. A name searches YouTube: ${SEARCH_COST}`} />
              <button className="icon-btn" disabled={busy} aria-label="Search"><Search size={16} aria-hidden /></button>
            </label>
          )}
          <div className="add-actions">
            {bulk && <button className="btn btn--primary" disabled={busy || !input.trim()}>{busy ? 'Adding…' : 'Add all'}</button>}
            <button type="button" className="link-btn" onClick={() => { setBulk(!bulk); setName(null); setNotice(null); }}>{bulk ? 'Add one' : 'Add many'}</button>
            <button type="button" className="link-btn" aria-expanded={suggest} onClick={() => { setSuggest(!suggest); setName(null); }}>Suggested competitors</button>
          </div>
        </form>
      ) : <p className="hint">Only the owner can add or remove competitors.</p>}
      {notice && <p className={'notice notice--' + notice.kind} role="status">{notice.text}</p>}
      {name && <div className="found-channels"><ChannelResults path={'/api/channels/search?q=' + encodeURIComponent(name)} canTrack={isOwner} onTracked={reload}
        hint={(d) => `${d.channels.length} channels for "${name}"`} empty={() => 'YouTube found no channels for this name.'} /></div>}
      {suggest && <div className="found-channels"><Suggestions canTrack={isOwner} onTracked={reload} /></div>}
      <div className="picker-head">
        <strong>Comparing {selected.length + 1} {selected.length ? 'channels' : 'channel'}</strong>
        <button className="link-btn" disabled={selected.length === others.length} onClick={() => select(others.map((c) => c.id))}>Select all</button>
        <button className="link-btn" disabled={!selected.length} onClick={() => select([])}>Clear</button>
      </div>
      <ul>
        {mine && <li><span className="picker-dot" style={{ background: MINE }} aria-hidden /><Name channel={mine} under="Your channel" /><small>Always shown</small></li>}
        {shown.map((c) => (
          <li key={c.id}>
            <label>
              <input type="checkbox" checked={selected.includes(c.id)} onChange={() => select(selected.includes(c.id) ? selected.filter((id) => id !== c.id) : [...selected, c.id])} />
              <Name channel={c} under={`${c.subscribers === null ? 'N/A' : shortNumber(c.subscribers)} subscribers`} />
            </label>
            <details className="row-menu">
              <summary className="icon-btn" aria-label={`Menu of ${c.title}`}><Ellipsis size={16} aria-hidden /></summary>
              <a className="menu-item" href={competitorsLink({ versus: c.id })} onClick={close}><GitCompareArrows size={14} aria-hidden /> Compare with my channel</a>
              <a className="menu-item" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer"><ExternalLink size={14} aria-hidden /> View channel on YouTube</a>
              <a className="menu-item" href={`/api/channels/${c.id}/tags.csv`} download><Download size={14} aria-hidden /> Export tags (CSV)</a>
              {isOwner && <button className="menu-item" onClick={() => remove(c)}><Trash2 size={14} aria-hidden /> Untrack competitor</button>}
            </details>
          </li>
        ))}
      </ul>
      {selected.length < others.length && <p className="hint">Unselected channels are hidden, not untracked. To untrack one, use its menu.</p>}
    </div>
  );
}

function Name({ channel: c, under }: { channel: Channel; under: string }) {
  return (
    <>
      {c.thumbnail ? <img src={c.thumbnail} alt="" width={32} height={32} /> : <span className="avatar" />}
      <span className="picker-text"><strong>{c.title}</strong><small>{under}</small></span>
    </>
  );
}
