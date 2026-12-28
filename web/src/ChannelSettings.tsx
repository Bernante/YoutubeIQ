import { useState } from 'react';
import { Link2 } from 'lucide-react';
import { api, type ChannelList } from './api.ts';
import { ExtensionKeys } from './Extension.tsx';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';

/** `missing`: why private videos, captions and changing videos don't work; null when they do. */
type Connection = { connected: false; reconnect?: true } | { connected: true; connectedAt: string; endsAt: string; missing: string | null };

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

export const ChannelSettings = () => <div className="settings"><ChannelConnection /><ExtensionKeys /></div>;

/** In place of a page about my channel, while this account has none. */
export const ConnectFirst = () => (
  <div className="empty">
    <Link2 size={32} aria-hidden />
    <strong>Connect your channel</strong>
    <p>youtubeIQ shows you your own YouTube channel: its videos, competitors, keywords and drafts. Connect it once with your Google account.</p>
    <a className="btn btn--primary" href="/api/analytics/connect">Connect your YouTube channel</a>
  </div>
);

/** What the connection may do. */
function Permissions({ manage }: { manage: boolean }) {
  const list = [
    { can: 'Read your YouTube Analytics', yes: true },
    { can: 'See your private, unlisted and scheduled videos', yes: manage },
    { can: 'Read the captions of your videos', yes: manage },
    { can: 'Save changes to your videos', yes: manage },
  ];
  return (
    <ul className="permissions" aria-label="What youtubeIQ may do">
      {list.map(({ can, yes }) => <li key={can}><span>{can}</span><strong className={yes ? 'permission--yes' : undefined}>{yes ? 'Allowed' : 'Not allowed yet'}</strong></li>)}
    </ul>
  );
}

/** The clicks at Google. */
const Steps = ({ button }: { button: string }) => (
  <details className="steps">
    <summary>How to allow everything, click by click</summary>
    <ol>
      <li>Click <strong>{button}</strong> above and pick the Google account, then the channel, you want to see in youtubeIQ.</li>
      <li>If Google says it hasn't verified this app, click <strong>Continue</strong> or <strong>Go to {location.host} (unsafe)</strong>. This is your own app, which Google hasn't reviewed.</li>
      <li>Tick every box (or <strong>Select all</strong>): your YouTube Analytics, and your videos, ratings, comments and captions. Then click <strong>Continue</strong>.</li>
      <li>You come back to this page, and every line above says <strong>Allowed</strong>.</li>
    </ol>
  </details>
);

/** My YouTube channel and its Google connection, which Top Search Terms and the channel's own numbers need. */
export function ChannelConnection() {
  const { data, error } = useApi<Connection>('/api/analytics/connection');
  const mine = useApi<ChannelList>('/api/channels').data?.channels.find((c) => c.isMine);
  const [removed, setRemoved] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const connection: Connection | null = removed ? { connected: false } : data;
  const saved = connection && (connection.connected || connection.reconnect);
  const button = saved ? 'Re-authenticate' : 'Connect your YouTube channel';

  const remove = () => {
    if (!confirm('Remove the Google connection? youtubeIQ deletes the saved sign-in, its list of your private videos with their history, your captions and the AI chapters made from them. Top Search Terms and the numbers of your channel stop working until you connect again. Nothing changes on YouTube.')) return;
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
                : connection.reconnect ? 'The saved sign-in no longer works. Re-authenticate.' : 'Not connected to Google'}</small>
            </span>
          </span>
          <span className="auth-actions">
            <a className={'btn ' + (connection.connected ? 'btn--ghost' : 'btn--primary')} href="/api/analytics/connect">{button}</a>
            {saved && <button className="btn btn--ghost btn--danger" onClick={remove}>Remove connection</button>}
          </span>
        </div>
      )}
      {connection?.connected && (
        <>
          <Permissions manage={!connection.missing} />
          <p className="hint">
            {Date.parse(connection.endsAt) > Date.now() ? `Runs out ${when(connection.endsAt)}. ` : `Its 7 days were over ${when(connection.endsAt)}: click Re-authenticate. `}
            Google ends a connection after 7 days while the Google app is in testing. Telegram reminds you the day before.
          </p>
        </>
      )}
      {connection && <p className="hint">youtubeIQ shows you the channel you pick at Google. To change it, click {button} and pick another one. What belongs to the channel before, such as competitors, drafts and topics, is kept and comes back when you pick it again.</p>}
      {connection && (!connection.connected || connection.missing) && <Steps button={button} />}
      <p className="hint">youtubeIQ never deletes anything on YouTube, and changes a video only when you press a button that says so.</p>
    </section>
  );
}
