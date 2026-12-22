import { useState } from 'react';
import { api, type ChannelList, type Me } from './api.ts';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';

type Connection = { connected: false; reconnect?: true } | { connected: true; connectedAt: string };

export const ChannelSettings = ({ role }: { role: Me['role'] | null }) => <div className="settings"><ChannelConnection role={role} /></div>;

/** My YouTube channel and its Google connection, which Top Search Terms and the channel's own numbers need. */
export function ChannelConnection({ role }: { role: Me['role'] | null }) {
  const { data, error } = useApi<Connection>('/api/analytics/connection');
  const mine = useApi<ChannelList>('/api/channels').data?.channels.find((c) => c.isMine);
  const [removed, setRemoved] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const connection: Connection | null = removed ? { connected: false } : data;
  const owner = role === 'owner';

  const remove = () => {
    if (!confirm('Remove the Google connection? Top Search Terms and the numbers of your channel stop working until you connect again. Your videos and channel stay as they are.')) return;
    api('DELETE', '/api/analytics/connection').then(() => setRemoved(true), (e: Error) => setFailed(e.message));
  };

  return (
    <section className="card">
      <div className="card-head"><h2>YouTube channel</h2></div>
      {(error ?? failed) && <p className="notice notice--error" role="alert">{error ?? failed}</p>}
      {!connection ? !error && <p className="hint">Loading…</p> : (
        <div className="auth-row">
          <span className="auth-channel">
            {mine?.thumbnail ? <img src={mine.thumbnail} alt="" width={32} height={32} /> : <span className="auth-avatar" aria-hidden />}
            <span>
              <strong>{mine?.title ?? 'Your channel'}</strong>
              <small>{connection.connected ? `Connected to Google ${ago(connection.connectedAt)}`
                : connection.reconnect ? 'Google no longer accepts the saved sign-in. Connect again.' : 'Not connected to Google'}</small>
            </span>
          </span>
          {owner ? (
            <span className="auth-actions">
              <a className={'btn ' + (connection.connected ? 'btn--ghost' : 'btn--primary')} href="/api/analytics/connect">{connection.connected ? 'Re-authenticate' : 'Connect your YouTube channel'}</a>
              {(connection.connected || connection.reconnect) && <button className="btn btn--ghost btn--danger" onClick={remove}>Remove connection</button>}
            </span>
          ) : role && <p className="hint">Only the owner can connect the channel.</p>}
        </div>
      )}
      <p className="hint">Read-only: youtubeIQ reads your channel's YouTube Analytics and changes nothing. It can't see your private, unlisted and scheduled videos or your captions: those need a wider Google permission, which it doesn't ask for yet. Google ends the connection after 7 days; Telegram reminds you the day before.</p>
    </section>
  );
}
