import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { api } from './api.ts';
import type { Credits } from './App.tsx';
import { ASSISTANTS } from './mcp-guide.ts';
import { PageError, useApi } from './vidiq-page.tsx';

type Event = { id: string; tool: string; at: string; credits: number };
const KEYS_PAGE = 'https://app.vidiq.com/account/settings/mcp';
const time = (at: string) => new Date(at).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });

/** vidIQ's MCP settings (measured live 2026-12-20): how to use vidIQ in an AI assistant, and what that cost. */
export function McpSettings() {
  return (
    <>
      <h2 className="acc-title">YouTube data in your AI assistant</h2>
      <p className="acc-sub">Connect Claude, ChatGPT, Cursor, and more to analyze your channel, research competitors, and spot trends.</p>
      <SetupGuide />
      <div className="acc-keys">
        <div><h3>API Keys</h3><p className="acc-sub">Generate keys to connect AI assistants to your vidIQ data via <code>https://mcp.vidiq.com/mcp</code></p></div>
        <a className="acc-pill acc-pill--main acc-pill--small" href={KEYS_PAGE} target="_blank" rel="noreferrer">Generate New Key</a>
      </div>
      <p className="acc-box acc-sub">Keys are made and listed on vidIQ's own page: a key opens your vidIQ account, so youtubeIQ never sees it.</p>
      <h3>Usage</h3>
      <Usage />
      <h3>Recent Activity</h3>
      <Activity />
    </>
  );
}

function SetupGuide() {
  const [picked, setPicked] = useState(0);
  const a = ASSISTANTS[picked];
  return (
    <>
      <h3 className="acc-tight">Setup Guide</h3>
      <p className="acc-sub acc-tight">Choose your AI assistant and follow its setup steps.</p>
      <div className="acc-box">
        <div className="mcp-tabs" role="group" aria-label="AI assistant">
          {ASSISTANTS.map((x, i) => (
            <button key={x.name} aria-pressed={i === picked} onClick={() => setPicked(i)}>{x.name}{'quick' in x && <span>Quick setup</span>}</button>
          ))}
        </div>
        {'quick' in a ? (
          <><p>{a.text}</p><a className="acc-pill acc-pill--main" href={a.quick} target="_blank" rel="noreferrer">vidIQ for {a.name}</a></>
        ) : (
          <div className="mcp-steps">
            <div>
              <ol>{a.steps.map((s, i) => <li key={s}><span>{i === 0 && a.link ? <a href={a.link} target="_blank" rel="noreferrer">{s}</a> : s}</span></li>)}</ol>
              {a.warning && <p className="acc-sub">{a.warning}</p>}
              {a.env && <details><summary>Environment variables (optional)</summary><p className="acc-sub">{a.env}</p></details>}
            </div>
            <Config key={a.name} text={a.config} />
          </div>
        )}
      </div>
    </>
  );
}

function Config({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="mcp-config">
      <p className="acc-sub">CONFIGURATION</p>
      <pre>{text}</pre>
      <button className="acc-pill acc-pill--small" onClick={() => navigator.clipboard.writeText(text).then(() => setCopied(true), () => {})}>
        {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />} <span aria-live="polite">{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}

function Usage() {
  const { data, error } = useApi<Credits>('/api/vidiq/credits');
  if (error) return <PageError text={error} />;
  if (!data) return <p className="hint">Loading…</p>;
  if (!data.connected) return <PageError text="Connect vidIQ in Settings first." />;
  return (
    <div className="acc-box mcp-usage">
      <p><span className="acc-sub">Credits remaining</span><strong>{data.credits.toLocaleString('en-US')} / {data.of.toLocaleString('en-US')}</strong></p>
      <div><span style={{ width: `${data.of ? (data.credits / data.of) * 100 : 0}%` }} /></div>
    </div>
  );
}

function Activity() {
  const [events, setEvents] = useState<Event[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const load = (cursor: string | null) => {
    setBusy(true);
    api<{ events: Event[]; next: string | null }>('GET', '/api/vidiq/activity' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''))
      .then((r) => { setEvents((old) => (cursor && old ? [...old, ...r.events] : r.events)); setNext(r.next); setError(null); }, (e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };
  useEffect(() => load(null), []);
  return (
    <>
      {events && (
        <table className="mcp-activity">
          <caption className="sr-only">Recent MCP activity</caption>
          <thead><tr><th>Tool</th><th>Time</th><th>Status</th><th>Credits</th></tr></thead>
          <tbody>
            {events.map((e) => (
              <tr key={e.id}><td><code>{e.tool}</code></td><td>{time(e.at)}</td><td><span className="mcp-ok"><Check size={14} aria-hidden /> Success</span></td><td>{e.credits}</td></tr>
            ))}
            {!events.length && <tr><td colSpan={4}>No recent activity</td></tr>}
          </tbody>
        </table>
      )}
      {error && <PageError text={error} />}
      {!events && !error && <p className="hint">Loading…</p>}
      {next && <button className="acc-pill mcp-more" disabled={busy} onClick={() => load(next)}>Load More</button>}
    </>
  );
}
