import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { Channels } from '../../server/channels.ts';
import { api, quotaChanged, type Me } from './api.ts';
import { shortNumber } from './score.ts';

type LookedUp = Awaited<ReturnType<Channels['lookUp']>>;

/** Opened by a link with `?add=`: shows the channel and tracks it only on the owner's click. */
export function AddCompetitor({ input, role, onTracked, onClose }: { input: string; role: Me['role'] | null; onTracked: (id: string, isMine: boolean) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [found, setFound] = useState<LookedUp | null>(null);
  const [added, setAdded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => {
    const ctrl = new AbortController();
    api<LookedUp>('GET', '/api/channels/lookup?input=' + encodeURIComponent(input), undefined, ctrl.signal)
      .then(setFound, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); }).finally(quotaChanged);
    return () => ctrl.abort();
  }, [input]);

  async function track({ channel }: LookedUp) {
    setBusy(true);
    setError(null);
    try {
      await api('POST', '/api/channels', { input: channel.id });
      setAdded(true);
      onTracked(channel.id, channel.isMine);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
      quotaChanged();
    }
  }

  const c = found?.channel;
  const canTrack = found && !found.tracked && !added && role === 'owner';
  const text = !found || !c ? null
    : added ? (c.isMine ? 'Your own channel is counted every day from now on.' : `Successfully added ${c.title}. Its daily counts begin today.`)
    : found.tracked ? (c.isMine ? 'This is your own channel, and it is counted already.' : `${c.title} is already one of your competitors.`)
    : role === 'member' ? 'Only the owner can add competitors.'
    : c.isMine ? 'This is your own channel. Track it to compare it with your competitors?'
    : 'Track this channel as a competitor? youtubeIQ then counts its views, subscribers and videos every day.';
  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="add-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <header className="dialog-head">
        <h2 id="add-title">Add a competitor</h2>
        <button className="round-btn round-btn--32" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      </header>
      {c && (
        <p className="add-channel">
          {c.thumbnail ? <img src={c.thumbnail} alt="" width={56} height={56} referrerPolicy="no-referrer" /> : <span className="avatar avatar--56" />}
          <span><strong>{c.title}</strong><small>{c.handle}{c.subscribers !== null && ` · ${shortNumber(c.subscribers)} subscribers`}</small></span>
        </p>
      )}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <p role="status">{text ?? (error ? '' : 'Looking up the channel…')}</p>
      <span className="popover-actions">
        <button className="btn btn--ghost" onClick={() => ref.current?.close()}>{canTrack ? 'Cancel' : 'Close'}</button>
        {canTrack && <button className="btn btn--primary" disabled={busy} onClick={() => track(found)}>{busy ? 'Adding…' : 'Track'}</button>}
      </span>
    </dialog>
  );
}
