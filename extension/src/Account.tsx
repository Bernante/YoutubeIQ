import { useEffect, useState } from 'react';
import { CONNECT_PAGE, VERSION } from './about.ts';
import { ask } from './ask.ts';
import type { Known } from './link.ts';

/** What we know of the connection, then what our server says now. */
export function useKnown() {
  const [known, setKnown] = useState<Known | null>(null), [busy, setBusy] = useState(true);
  const check = () => { setBusy(true); void ask('check').then((k) => { if (k) setKnown(k); }).finally(() => setBusy(false)); };
  useEffect(() => {
    void ask('last').then((k) => { if (k) setKnown((now) => now ?? k); });
    check();
  }, []);
  return { known, busy, check, setKnown };
}

/** Who the extension belongs to, or how to connect it. */
export function Account({ known, busy, check, setKnown }: ReturnType<typeof useKnown>) {
  const [said, setSaid] = useState('');
  const disconnect = () => {
    if (!confirm('Disconnect the extension from youtubeIQ in this browser?')) return;
    void ask('disconnect').then((done) => {
      setKnown({ state: 'signed-out', at: 0 });
      setSaid(done ? 'Disconnected.' : "Disconnected here, but youtubeIQ couldn't be reached. Open Channel Settings there and remove this browser from the list.");
    });
  };
  if (!known) return <p className="hint">Loading…</p>;
  return (
    <>
      {known.state === 'unreachable' && (
        <div className="notice account" role="alert">
          <span>youtubeIQ can't be reached just now.</span>
          <button className="btn" disabled={busy} onClick={check}>{busy ? 'Trying…' : 'Try again'}</button>
        </div>
      )}
      {known.state === 'signed-out' ? (
        <div className="connect">
          <p>{said || 'Connect the extension to your youtubeIQ. If a sign-in page opens, sign in, then click Connect here once more.'}</p>
          <a className="btn btn--primary" href={CONNECT_PAGE} target="_blank" rel="noreferrer">Connect</a>
        </div>
      ) : (
        <div className="account">
          <span>
            <strong>{known.channel?.title ?? (known.email === undefined ? 'Connected' : 'No channel connected yet')}</strong>
            <small>{known.email === null ? 'No sign-in needed here' : known.email}</small>
          </span>
          <button className="btn" onClick={disconnect}>Disconnect</button>
        </div>
      )}
      {known.version && known.version !== VERSION && (
        <p className="notice">Version {known.version} of this extension is ready. You have {VERSION}. <a href={CONNECT_PAGE} target="_blank" rel="noreferrer">How to update</a></p>
      )}
    </>
  );
}
