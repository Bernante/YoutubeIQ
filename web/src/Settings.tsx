import { useEffect, useState } from 'react';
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
