import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { VERSION } from './about.ts';
import { Account, useKnown } from './Account.tsx';
import { findSettings, onSettings, readSettings, saveSetting, SETTINGS, type SettingId, type Settings } from './settings.ts';

function SettingsPage() {
  const account = useKnown(), [settings, setSettings] = useState<Settings | null>(null);
  const [typed, setTyped] = useState(''), [failed, setFailed] = useState(false);
  const read = () => void readSettings().then(setSettings);
  useEffect(() => {
    read();
    return onSettings(read);
  }, []);

  const turn = (id: SettingId, on: boolean) => {
    setSettings((s) => s && { ...s, [id]: on });
    setFailed(false);
    saveSetting(id, on).catch(() => { setFailed(true); read(); });
  };
  const found = findSettings(typed);

  return (
    <main className="page">
      <header><span className="mark" aria-hidden>IQ</span><h1>Extension settings</h1></header>
      <section className="card" aria-label="Connection"><Account {...account} /></section>
      <input className="search" type="search" aria-label="Search all settings" placeholder="Search all settings" value={typed} onChange={(e) => setTyped(e.target.value)} />
      {failed && <p className="notice" role="alert">Chrome didn't save that. Wait a minute and try again.</p>}
      {settings && found.map(({ title, ids }) => (
        <section key={title} className="card">
          <h2>{title}</h2>
          {ids.map((id) => (
            <label key={id} className="switch">
              <span>{SETTINGS[id].label}<span>{SETTINGS[id].about}</span></span>
              <input type="checkbox" role="switch" checked={settings[id]} onChange={(e) => turn(id, e.target.checked)} />
            </label>
          ))}
        </section>
      ))}
      {!found.length && <p role="status">No settings found.</p>}
      <p className="hint">A change works at once, in open YouTube tabs too. Chrome keeps your settings, and shares them with your other computers if Chrome's sync is on. Version {VERSION}.</p>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><SettingsPage /></StrictMode>);
