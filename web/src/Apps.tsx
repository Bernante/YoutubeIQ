import { useRef, useState, type ReactNode } from 'react';
import type { ConnectedApp } from '../../server/app-access.ts';
import { api } from './api.ts';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';

/** `address`: what an app needs to find youtubeIQ. */
type Apps = { address: string; apps: ConnectedApp[] };

/** Text to copy: an address or a command. */
function Copy({ text, label }: { text: string; label: string }) {
  const field = useRef<HTMLInputElement>(null);
  const [said, setSaid] = useState('');
  const copy = () => { field.current!.select(); navigator.clipboard.writeText(text).then(() => setSaid('Copied.'), () => setSaid('Press Ctrl + C to copy it.')); };
  return (
    <span className="copy-line">
      <input ref={field} readOnly value={text} aria-label={label} onFocus={(e) => e.target.select()} />
      <button className="btn btn--ghost" onClick={copy}>Copy</button>
      <small role="status">{said}</small>
    </span>
  );
}

type Guide = { name: string; plan: string; docs: string; steps: (address: string) => ReactNode[]; remove: ReactNode };

/** From each app's own docs, read on 2026-12-28. */
const GUIDES: Guide[] = [
  {
    name: 'Claude', docs: 'https://support.claude.com/en/articles/11175166-get-started-with-custom-connectors-using-remote-mcp',
    plan: 'Every plan. Free takes one own connector. On Team and Enterprise an owner of the organization adds it first, under Organization settings > Connectors.',
    steps: (address) => [
      <>Open <a href="https://claude.ai/customize/connectors" target="_blank" rel="noreferrer">claude.ai/customize/connectors</a> in a browser on your computer.</>,
      <>Click <strong>+ Add</strong>, then <strong>Add custom connector</strong>.</>,
      <>Paste this address and click <strong>Continue</strong>: <Copy text={address} label="Address for Claude" /></>,
      <>As name type <strong>youtubeIQ</strong>. Under <strong>Sign-in method</strong> choose <strong>OAuth</strong>. If Claude asks how, choose <strong>Automatic registration (DCR)</strong>.</>,
      <>Click <strong>Add</strong>. If Claude shows <strong>Connect</strong>, click it.</>,
      <>youtubeIQ opens. Sign in if it asks, then click <strong>Allow</strong>.</>,
      <>In a chat click <strong>+</strong> &gt; <strong>Connectors</strong> and switch youtubeIQ on. It then works in the desktop and phone app too.</>,
    ],
    remove: <>In Claude: <a href="https://claude.ai/customize/connectors/yours" target="_blank" rel="noreferrer">your connectors</a> &gt; youtubeIQ &gt; three dots &gt; <strong>Remove</strong>.</>,
  },
  {
    name: 'Claude Code', docs: 'https://code.claude.com/docs/en/mcp',
    plan: "Claude's docs name no plan for this.",
    steps: (address) => [
      <>Open PowerShell and run this once: <Copy text={`claude mcp add --transport http --scope user youtubeiq ${address}`} label="Command for Claude Code" /></>,
      <>Type <code>claude</code> and press Enter, then type <code>/mcp</code> and press Enter.</>,
      <>Choose <strong>youtubeiq</strong> and sign in from its menu. Your browser opens youtubeIQ.</>,
      <>Sign in if it asks, then click <strong>Allow</strong>.</>,
    ],
    remove: <>In PowerShell: <code>claude mcp logout youtubeiq</code>, then <code>claude mcp remove youtubeiq</code>.</>,
  },
  {
    name: 'ChatGPT', docs: 'https://help.openai.com/en/articles/12584461-developer-mode-and-full-mcp-connectors-in-chatgpt-beta',
    plan: "OpenAI's help says Business, Enterprise and Edu, in a browser only. It says nothing about Free, Go, Plus and Pro: if “Add custom MCP server” is missing, your plan doesn't have it. On Business only admins and owners can add it.",
    steps: (address) => [
      <>Open <a href="https://chatgpt.com/plugins" target="_blank" rel="noreferrer">chatgpt.com/plugins</a> in a browser.</>,
      <>Click the plus button, then <strong>Add custom MCP server</strong>.</>,
      <>As <strong>Name</strong> type <strong>youtubeIQ</strong>. Under <strong>Connection</strong> paste this as <strong>Server URL</strong>: <Copy text={address} label="Address for ChatGPT" /></>,
      <>As authentication choose <strong>OAuth</strong>. If ChatGPT asks how the app registers, choose dynamic registration (DCR).</>,
      <>Tick <strong>I understand and want to continue</strong> and click <strong>Create as a plugin</strong>.</>,
      <>Install the plugin. When youtubeIQ opens, sign in if it asks, then click <strong>Allow</strong>.</>,
      <>Start a new chat, type <code>@</code> and choose youtubeIQ.</>,
    ],
    remove: <>In ChatGPT: <strong>Settings</strong> &gt; <strong>Plugins</strong> &gt; youtubeIQ, and disconnect it.</>,
  },
  {
    name: 'Codex', docs: 'https://learn.chatgpt.com/docs/extend/mcp?surface=cli',
    plan: "OpenAI's price page lists it for Plus, Pro, Business, Enterprise, Edu and API keys.",
    steps: (address) => [
      <>Open PowerShell and run this once: <Copy text={`codex mcp add youtubeiq --url ${address}`} label="Command for Codex" /></>,
      <>If no browser opens by itself, run this: <Copy text="codex mcp login youtubeiq" label="Sign-in command for Codex" /></>,
      <>Sign in to youtubeIQ if it asks, then click <strong>Allow</strong>.</>,
      <>Type <code>codex</code> and press Enter. <code>/mcp</code> shows youtubeiq in the list.</>,
    ],
    remove: <>In PowerShell: <code>codex mcp logout youtubeiq</code>, then <code>codex mcp remove youtubeiq</code>.</>,
  },
  {
    name: 'Gemini CLI', docs: 'https://geminicli.com/docs/tools/mcp-server/',
    plan: 'Google replaced Gemini CLI with Antigravity CLI for free and Google One accounts on June 18, 2026. It still lists AI Pro and Ultra, Code Assist Standard and Enterprise, and API keys.',
    steps: (address) => [
      <>Open PowerShell and run this once: <Copy text={`gemini mcp add --transport http -s user youtubeiq ${address}`} label="Command for Gemini CLI" /></>,
      <>Type <code>gemini</code> and press Enter, then type <code>/mcp auth youtubeiq</code> and press Enter. Your browser opens youtubeIQ.</>,
      <>Sign in if it asks, then click <strong>Allow</strong>.</>,
    ],
    remove: <>In PowerShell: <code>gemini mcp remove -s user youtubeiq</code>.</>,
  },
];

const ASK = ['Which videos of my competitors did best this month, and why?', 'How did my channel do in the last 28 days?', 'What should I film next? Use my content gaps and keywords.', "What is planned on my calendar?"];

/** youtubeIQ in Claude, ChatGPT and others: how to connect them, and which ones may read my data. */
export function AppsPage() {
  const { data, error } = useApi<Apps>('/api/apps');
  const [gone, setGone] = useState<number[]>([]);
  const [failed, setFailed] = useState<string | null>(null);
  const [name, setName] = useState(GUIDES[0].name);
  const guide = GUIDES.find((g) => g.name === name)!, apps = data?.apps.filter((a) => !gone.includes(a.id));

  const remove = ({ id, app }: ConnectedApp) => {
    if (!confirm(`Remove ${app}? It can't read your youtubeIQ any more, from now on. To use it again you connect it again.`)) return;
    setFailed(null);
    api('DELETE', '/api/apps/' + id).then(() => setGone((ids) => [...ids, id]), (e: Error) => setFailed(e.message));
  };

  return (
    <div className="settings apps">
      <section className="card">
        <div className="card-head"><h2>Ask about your channel where you already chat</h2></div>
        <p className="hint">Claude, ChatGPT and others can read what youtubeIQ knows about your channel: videos, analytics, calendar, competitors, outliers, keywords and ideas. They can't change, post or delete anything.</p>
        <p className="hint">What they read goes to the company that makes the app. Two of the tools, searching outliers and scoring a keyword, use one of the day's YouTube searches.</p>
      </section>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {data && (
        <section className="card">
          <div className="card-head"><h2>Connect an app</h2></div>
          <div className="segmented apps-pick" role="group" aria-label="App">
            {GUIDES.map((g) => <button key={g.name} className={g.name === name ? 'on' : ''} aria-pressed={g.name === name} onClick={() => setName(g.name)}>{g.name}</button>)}
          </div>
          <p className="hint"><strong>Plan:</strong> {guide.plan}</p>
          <ol className="apps-steps" key={name}>{guide.steps(data.address).map((step, i) => <li key={i}>{step}</li>)}</ol>
          <p className="hint"><strong>Remove it again:</strong> below on this page, which works at once. {guide.remove}</p>
          <p className="hint">From <a href={guide.docs} target="_blank" rel="noreferrer">{guide.name}'s own help</a>, read on December 28, 2026. Names of buttons can change.</p>
        </section>
      )}
      <section className="card">
        <div className="card-head"><h2>Apps that can read your youtubeIQ</h2></div>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
        {!apps ? !error && <p className="hint">Loading…</p> : !apps.length ? <p className="hint">None yet.</p> : (
          <ul className="list">
            {apps.map((a) => (
              <li key={a.id} className="setting-line">
                <span><strong>{a.app}</strong><small className="apps-when">Connected {ago(a.connectedAt)}, {a.usedAt ? `last used ${ago(a.usedAt)}` : 'not used yet'}</small></span>
                <button className="btn btn--ghost btn--danger" aria-label={`Remove ${a.app}`} onClick={() => remove(a)}>Remove</button>
              </li>
            ))}
          </ul>
        )}
        <p className="hint">Only apps of your own account are listed. An app that isn't used for 30 days loses its access by itself.</p>
      </section>
      <section className="card">
        <div className="card-head"><h2>What you can ask</h2></div>
        <ul className="apps-steps">{ASK.map((q) => <li key={q}>{q}</li>)}</ul>
      </section>
    </div>
  );
}
