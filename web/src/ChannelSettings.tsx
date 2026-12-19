import { useEffect, useState } from 'react';
import { api, type Me } from './api.ts';

type Channel = { id: string; title: string; handle: string; thumbnail: string | null };
type VidiqStatus = { connected: false; reconnect?: true } | { connected: true; channels: Channel[] };

const VIDIQ_CHANNEL_SETTINGS = 'https://app.vidiq.com/channel-settings';

/**
 * vidIQ's connect link opens in a new tab (Google consent at vidIQ, only the owner can do it). The tab is opened
 * before the server answers, so the browser counts it as the click's own window and does not block it.
 */
async function openVidiqConnect(): Promise<'tab' | 'here'> {
  const tab = window.open('', '_blank');
  try {
    const { url } = await api<{ url: string }>('POST', '/api/vidiq/connect-channel', {});
    if (tab) { tab.opener = null; tab.location.href = url; return 'tab'; }
    location.assign(url); // popups blocked: vidIQ's link opens here instead
    return 'here';
  } catch (err) {
    tab?.close();
    throw err;
  }
}

/**
 * Channel Settings (vidiq-data 10), copied from app.vidiq.com/channel-settings (measured live 2026-12-19 at 1426x788):
 * "YouTube Authentication" with each vidIQ-connected channel, "Re-authenticate" and "Remove this channel", then
 * "Instagram Authentication". The channel is connected once here, as in vidIQ.
 */
export function ChannelSettings({ role }: { role: Me['role'] | null }) {
  const [vidiq, setVidiq] = useState<VidiqStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<VidiqStatus>('GET', '/api/vidiq').then(setVidiq, (e: Error) => setError(e.message)); }, []);
  const owner = role === 'owner';

  const connect = () => openVidiqConnect().catch((e: Error) => setError(e.message));
  // Re-authenticate redoes vidIQ's channel connect (new tab) and youtubeIQ's own Google Analytics connection (this tab),
  // so Top Search Terms keeps working too.
  const reauthenticate = () => openVidiqConnect()
    .then((where) => { if (where === 'tab') location.assign('/api/analytics/connect'); }, (e: Error) => setError(e.message));
  const remove = (c: Channel) => {
    if (!confirm(`Remove ${c.title}? youtubeIQ forgets its Google connection to the channel. vidIQ keeps the channel until you remove it in vidIQ's Channel Settings, which opens next.`)) return;
    window.open(VIDIQ_CHANNEL_SETTINGS, '_blank', 'noreferrer'); // opened during the click, so it isn't blocked
    api('DELETE', '/api/analytics/connection').catch((e: Error) => setError(e.message));
  };

  return (
    <div className="channel-settings">
      {error && <p className="notice notice--error">{error}</p>}
      <section className="auth-card">
        <h3>YouTube Authentication</h3>
        {!vidiq ? <p className="auth-empty">Loading…</p>
          : !vidiq.connected ? <p className="auth-empty">Connect vidIQ first: Account Settings.</p>
          : vidiq.channels.length === 0 ? (
            <>
              <p className="auth-empty">No YouTube channel connected.</p>
              {owner && <button className="pill pill--light" onClick={connect}>Connect your YouTube channel</button>}
            </>
          ) : vidiq.channels.map((c) => (
            <div className="auth-row" key={c.id}>
              <span className="auth-channel">
                {c.thumbnail ? <img src={c.thumbnail} alt="" width={32} height={32} /> : <span className="auth-avatar" aria-hidden />}
                <span>{c.title}</span>
              </span>
              {owner && (
                <span className="auth-actions">
                  <button className="pill pill--light" onClick={reauthenticate} aria-label={`Re-authenticate ${c.title}`}>Re-authenticate</button>
                  <button className="pill pill--danger" onClick={() => remove(c)} aria-label={`Remove ${c.title}`}>Remove this channel</button>
                </span>
              )}
            </div>
          ))}
      </section>
      <section className="auth-card">
        <h3>Instagram Authentication</h3>
        <p className="auth-empty">No Instagram account connected.</p>
        {/* Instagram is the other-sites tickets' job: shown as vidIQ shows it, not working yet. */}
        <button className="pill pill--light" disabled title="Instagram comes in a later ticket">
          <span className="ig-icon" aria-hidden />Connect Instagram
        </button>
      </section>
    </div>
  );
}

/** vidIQ's channel limit per plan: Free connects 1 channel (`user.channels.max`, seen 2026-12-14). */
// shortcut: vidIQ's MCP tools don't give the limit of paid plans, so they get no limit here; read it when a tool offers it.
export const channelLimit = (plan: string | null | undefined) => (plan === 'Free' ? 1 : Infinity);

/**
 * vidIQ's "Add Channel" dialog from the account menu's "Add" (measured live 2026-12-19, 360x254): YouTube ("Connect via
 * Google account") starts vidIQ's channel connect, or sends a plan at its channel limit to vidIQ's plans; Instagram
 * is the other-sites tickets' job.
 */
export function AddChannelDialog({ atLimit, onClose }: { atLimit: boolean; onClose: () => void }) {
  const [error, setError] = useState<string | null>(null);
  const youtube = () => {
    if (atLimit) { window.open('https://app.vidiq.com/plans', '_blank', 'noreferrer'); onClose(); return; }
    openVidiqConnect().then(onClose, (e: Error) => setError(e.message));
  };
  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    addEventListener('keydown', esc);
    return () => removeEventListener('keydown', esc);
  }, [onClose]);
  return (
    <div className="add-channel-scrim" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
    <dialog className="add-channel" open aria-modal aria-labelledby="add-channel-title">
      <header>
        <p id="add-channel-title">Add Channel</p>
        <button className="add-channel-x" aria-label="Close" onClick={onClose} autoFocus>×</button>
      </header>
      <p className="sr-only">Choose a platform to connect</p>
      <button className="add-channel-option" onClick={youtube}>
        <span className="yt-icon" aria-hidden />
        <span><strong>YouTube</strong><small>{atLimit ? 'Upgrade to connect' : 'Connect via Google account'}</small></span>
      </button>
      <button className="add-channel-option" disabled title="Instagram comes in a later ticket">
        <span className="ig-icon" aria-hidden />
        <span><strong>Instagram</strong><small>Connect via Instagram handle</small></span>
      </button>
      {error && <p className="notice notice--error">{error}</p>}
    </dialog>
    </div>
  );
}
