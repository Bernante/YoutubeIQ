import { useCallback, useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { VERSION, ZIP, type SiteAsks } from '../../extension/src/about.ts';
import type { ExtensionKey } from '../../server/extension-keys.ts';
import { api, type Me } from './api.ts';
import { connectExtension, helloExtension } from './extension-link.ts';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';

const FOLDER = ZIP.replace('.zip', '');
/** Our list of connected browsers changed; `ExtensionKeys` reads it again. */
const CHANGED = 'extension-changed';

/** The browsers whose extension has a key of my account, to remove one. */
export function ExtensionKeys() {
  const [keys, setKeys] = useState<ExtensionKey[] | null>(null), [failed, setFailed] = useState<string | null>(null);
  useEffect(() => {
    const read = () => void api<{ keys: ExtensionKey[] }>('GET', '/api/extension').then((d) => { setKeys(d.keys); setFailed(null); }, (e: Error) => setFailed(e.message));
    read();
    addEventListener(CHANGED, read);
    return () => removeEventListener(CHANGED, read);
  }, []);
  const remove = ({ id, browser }: ExtensionKey) => {
    if (!confirm(`Remove the extension in ${browser}? It can't read your youtubeIQ any more, from now on. To use it again you connect it again.`)) return;
    api('DELETE', '/api/extension/keys/' + id).then(() => dispatchEvent(new Event(CHANGED)), (e: Error) => setFailed(e.message));
  };
  return (
    <section className="card">
      <div className="card-head"><h2>Browsers with the extension</h2></div>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {!keys ? !failed && <p className="hint">Loading…</p> : !keys.length ? <p className="hint">None is connected yet. <a href="#/extension">How to install the extension</a></p> : (
        <ul className="list">
          {keys.map((k) => (
            <li key={k.id} className="setting-line">
              <span><strong>{k.browser}</strong><small className="apps-when">Connected {ago(k.connectedAt)}, {k.usedAt ? `last used ${ago(k.usedAt)}` : 'not used yet'}</small></span>
              <button className="btn btn--ghost btn--danger" aria-label={`Remove ${k.browser}`} onClick={() => remove(k)}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <p className="hint">Each browser has a key of its own. Remove ends it at once. One that isn't used for 90 days ends by itself.</p>
    </section>
  );
}

type Here = SiteAsks['hello'] | 'none' | null;

/** The extension in this browser: is it there, is it connected, and to whom. */
function ThisBrowser() {
  const me = useApi<Me>('/api/me').data;
  const [here, setHere] = useState<Here>(null), [busy, setBusy] = useState(false), [failed, setFailed] = useState<string | null>(null);
  const look = useCallback(() => helloExtension().then((h) => setHere(h ?? 'none')), []);
  useEffect(() => {
    void look();
    addEventListener(CHANGED, look);
    return () => removeEventListener(CHANGED, look);
  }, [look]);
  const connect = () => {
    setBusy(true);
    setFailed(null);
    connectExtension().catch((e: Error) => setFailed(e.message)).finally(() => { setBusy(false); dispatchEvent(new Event(CHANGED)); });
  };

  if (!here) return <p className="hint">Looking for the extension…</p>;
  if (here === 'none') return <p className="notice">The extension isn't in this browser yet. Install it with the steps below. Did you just install it? <button className="link-btn" onClick={() => location.reload()}>Reload this page</button></p>;
  const connected = here.state !== 'signed-out', other = connected && me && here.email !== undefined && here.email !== me.email;
  return (
    <>
      <div className="setting-line">
        <span><strong>{connected ? 'Connected' : 'Installed, not connected yet'}</strong><small className="apps-when">{connected && here.email ? `${here.email}, ` : ''}version {here.version}</small></span>
        {(!connected || other) && <button className="btn btn--primary" disabled={busy} onClick={connect}>{busy ? 'Connecting…' : 'Connect'}</button>}
      </div>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {other && <p className="hint">It belongs to another account. Connect gives it to {me.email ?? 'this one'}.</p>}
      {!connected && <p className="hint">Connect lets the extension show what youtubeIQ knows{me?.email ? ` for ${me.email}` : ''}. It gets a key of its own, not your password.</p>}
      {connected && !other && <p className="hint">{here.state === 'ok' ? "All set. Click the IQ button in Chrome's toolbar for your shortcuts and settings." : "The extension couldn't reach youtubeIQ just now. Reload this page in a minute."}</p>}
      {here.version !== VERSION && <p className="notice">Version {VERSION} is ready, you have {here.version}. The steps are under “Get a newer version”.</p>}
    </>
  );
}

/** The Chrome extension: is it here, how to install and update it, and which browsers have it. */
export function ExtensionPage() {
  const download = <a className="btn btn--ghost" href={'/' + ZIP} download={ZIP}><Download size={16} aria-hidden /> Download the extension</a>;
  return (
    <div className="settings apps">
      <section className="card">
        <div className="card-head"><h2>youtubeIQ on YouTube</h2></div>
        <ThisBrowser />
      </section>
      <section className="card">
        <div className="card-head"><h2>Install it, about 3 minutes</h2></div>
        <p className="hint">You need Chrome on a computer. It isn't in Chrome's store, because it is only for you, so you load it from a folder.</p>
        <ol className="apps-steps">
          <li>{download}</li>
          <li>Open your <strong>Downloads</strong> folder. Right-click <strong>{ZIP}</strong> and choose <strong>Extract All…</strong>, then click <strong>Extract</strong>. You get a folder <strong>{FOLDER}</strong>. Keep it there: without it the extension is gone.</li>
          <li>Open a new tab in Chrome, type <code>chrome://extensions</code> in the address bar and press Enter.</li>
          <li>Switch on <strong>Developer mode</strong>, top right.</li>
          <li>Click <strong>Load unpacked</strong>, top left. Go to <strong>Downloads</strong>, click the folder <strong>{FOLDER}</strong> once and click <strong>Select Folder</strong>.</li>
          <li>This page opens again in a new tab. Click <strong>Connect</strong> at the top of it. If you see the sign-in page or the Feed instead, sign in and open <strong>Install extension</strong> on the left.</li>
          <li>Click the puzzle piece at the top right of Chrome, then the pin next to <strong>youtubeIQ</strong>. Its IQ button stays in the toolbar.</li>
          <li>Were YouTube tabs open already? Reload them once.</li>
        </ol>
        <p className="hint">Chrome may ask now and then whether you want to keep extensions in developer mode. Yes: this one is yours.</p>
      </section>
      <section className="card">
        <div className="card-head"><h2>Get a newer version</h2></div>
        <p className="hint">Newest: version {VERSION}. The popup of the extension tells you when yours is older. You stay connected and keep your settings.</p>
        <ol className="apps-steps">
          <li>In <strong>Downloads</strong>, delete the old <strong>{ZIP}</strong> if it is still there. Leave the folder.</li>
          <li>{download}</li>
          <li>Right-click the new <strong>{ZIP}</strong>, choose <strong>Extract All…</strong> and click <strong>Extract</strong>. When Windows asks, choose <strong>Replace the files in the destination</strong>.</li>
          <li>Open <code>chrome://extensions</code> and click the round arrow on the card of <strong>youtubeIQ</strong>.</li>
          <li>Reload your open YouTube tabs.</li>
        </ol>
      </section>
      <ExtensionKeys />
      <section className="card">
        <div className="card-head"><h2>What it may do</h2></div>
        <ul className="apps-steps">
          <li>It runs on youtube.com and talks to youtubeIQ. It has no access to other websites.</li>
          <li>It reads what YouTube shows on the page you have open, and never asks YouTube for anything behind your back.</li>
          <li>Its key stays inside the extension. YouTube's pages can't see it.</li>
        </ul>
      </section>
    </div>
  );
}
