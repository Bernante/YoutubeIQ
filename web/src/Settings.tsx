import { useEffect, useState, type FormEvent } from 'react';
import { Link2 } from 'lucide-react';
import { api, type Me } from './api.ts';
import { ago } from './video.tsx';

type VidiqStatus =
  | { connected: false; reconnect?: true }
  | { connected: true; connectedBy: string | null; connectedAt: string; email: string | null; channels: { id: string; title: string; handle: string }[] };

/** Settings: the vidIQ account youtubeIQ takes its data from (vidiq-data ticket 01). */
export function Settings({ role }: { role: Me['role'] | null }) {
  const [vidiq, setVidiq] = useState<VidiqStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<VidiqStatus>('GET', '/api/vidiq').then(setVidiq, (e: Error) => setError(e.message)); }, []);

  const owner = role === 'owner';
  const disconnect = () => api('DELETE', '/api/vidiq/connection').then(() => setVidiq({ connected: false }), (e: Error) => setError(e.message));

  return (
    <section className="card">
      <div className="card-head"><h2>vidIQ</h2></div>
      {error ? <p className="notice notice--error">{error}</p>
        : !vidiq ? <p className="hint">Loading…</p>
        : vidiq.connected ? (
          <>
            <p>Connected as <strong>{vidiq.email ?? 'unknown'}</strong></p>
            <p className="hint">Channels: {vidiq.channels.length ? vidiq.channels.map((c) => `${c.title} (${c.handle})`).join(', ') : 'none connected at vidIQ'}</p>
            <p className="hint">Connected{vidiq.connectedBy ? ` by ${vidiq.connectedBy}` : ''} {ago(vidiq.connectedAt)}.</p>
            <DailyLimit owner={owner} />
            {owner && <div className="card-foot"><button className="btn btn--ghost" onClick={disconnect}>Disconnect</button></div>}
          </>
        ) : (
          <div className="empty empty--small">
            <Link2 size={32} aria-hidden />
            <strong>{vidiq.reconnect ? 'vidIQ connection stopped' : 'Connect vidIQ'}</strong>
            <p>{vidiq.reconnect
              ? 'vidIQ no longer accepts the saved sign-in. Connect again to keep vidIQ data coming.'
              : 'Sign in at vidIQ with the account that has your channel connected. youtubeIQ shows vidIQ’s own data from it.'}</p>
            {owner ? <a className="btn btn--primary" href="/api/vidiq/connect">{vidiq.reconnect ? 'Reconnect' : 'Connect vidIQ'}</a>
              : role && <p className="hint">Only the owner can connect vidIQ.</p>}
          </div>
        )}
    </section>
  );
}

/** The team's daily vidIQ credit limit (ticket 02): a call that would pass it is refused; the owner changes it. */
function DailyLimit({ owner }: { owner: boolean }) {
  const [spend, setSpend] = useState<{ used: number; limit: number } | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  useEffect(() => { api<{ connected: boolean; used?: number; limit?: number }>('GET', '/api/vidiq/credits')
    .then((c) => c.connected && setSpend({ used: c.used!, limit: c.limit! }), (e: Error) => setMessage(e.message)); }, []);
  const save = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const limit = Number(new FormData(e.currentTarget).get('limit'));
    api<{ used: number; limit: number }>('POST', '/api/settings/vidiq-limit', { limit })
      .then((s) => { setSpend(s); setMessage('Saved.'); }, (err: Error) => setMessage(err.message));
  };
  if (!spend) return message ? <p className="notice notice--error">{message}</p> : null;
  return (
    <form className="limit-form" onSubmit={save}>
      <p className="hint">youtubeIQ used {spend.used} of {spend.limit} vidIQ credits today (resets at midnight Pacific). A reply from the last 24 hours is reused for free.</p>
      {owner && (
        <label className="hint">Daily vidIQ credit limit{' '}
          <input name="limit" type="number" min={0} max={100000} step={1} defaultValue={spend.limit} key={spend.limit} aria-label="Daily vidIQ credit limit" />{' '}
          <button type="submit" className="btn btn--ghost">Save</button>
        </label>
      )}
      {message && <p className="hint" aria-live="polite">{message}</p>}
    </form>
  );
}
