import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Check } from 'lucide-react';
import type { Competitors } from '../../server/competitors.ts';
import { api, quotaChanged } from './api.ts';

type Setup = Awaited<ReturnType<Competitors['setup']>>;

/** While there are no topics or no competitors yet: both can be set here, or skipped for good. */
export function FirstSteps() {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [text, setText] = useState({ topics: '', channels: '' });
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const load = () => api<Setup>('GET', '/api/setup').then(setSetup);
  useEffect(() => { load().catch(() => {}); }, []); // no card is fine: the page itself says when the server is gone
  if (!setup || setup.skipped || (setup.topics && setup.competitors && !notice)) return null;

  /** Runs one step, then reads what is still open. */
  async function run(work: () => Promise<{ kind: 'ok' | 'error'; text: string } | null>) {
    setBusy(true);
    try {
      setNotice(await work());
      await load();
    } catch (err) {
      setNotice({ kind: 'error', text: (err as Error).message });
    } finally {
      setBusy(false);
      quotaChanged();
    }
  }
  const saveTopics = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const { topics } = await api<{ topics: string[] }>('POST', '/api/settings/topics', { topics: text.topics.split(/[,\n]/).filter((x) => x.trim()) });
      return { kind: 'ok', text: `Saved your topics: ${topics.join(', ')}.` };
    });
  };
  const addChannels = (e: FormEvent) => {
    e.preventDefault();
    run(async () => {
      const r = await api<{ added: string[]; alreadyTracked: string[]; failed: { line: string; error: string }[] }>('POST', '/api/channels/bulk', { text: text.channels });
      setText((x) => ({ ...x, channels: r.failed.map((f) => f.line).join('\n') }));
      const said = [`${r.added.length} added${r.alreadyTracked.length ? `, ${r.alreadyTracked.length} already tracked` : ''}`, ...r.failed.map((f) => f.error)];
      const none = !r.failed.length && !(await api<Setup>('GET', '/api/setup')).competitors;
      return { kind: r.failed.length || none ? 'error' : 'ok', text: [...said, ...(none ? ['Your own channel is no competitor: add another one'] : [])].join('. ') };
    });
  };
  const skip = () => run(async () => { await api('POST', '/api/settings/setup', { skipped: true }); return null; });
  const step = (title: string, done: string, open: ReactNode) => (
    <li><h3>{title}</h3>{done ? <p className="first-done"><Check size={16} aria-hidden /> {done}</p> : open}</li>
  );
  const ready = setup.topics > 0 && setup.competitors > 0;
  return (
    <section className="card first" aria-labelledby="first-title">
      <header className="card-head">
        <h2 id="first-title">{ready ? 'You are ready' : 'First steps'}</h2>
        {ready ? <button className="btn btn--ghost" onClick={() => setNotice(null)}>Close</button> : <button className="btn btn--ghost" disabled={busy} onClick={skip}>Skip</button>}
      </header>
      <p className="hint">Neither uses a YouTube search, and you can change both later: topics under Keywords, For you, Manage; competitors on the Competitors page.</p>
      {notice && <p className={'notice notice--' + notice.kind} role="status">{notice.text}</p>}
      <ol>
        {step('What your channel is about', setup.topics ? `${setup.topics} ${setup.topics === 1 ? 'topic' : 'topics'}` : '', (
          <form onSubmit={saveTopics}>
            <label className="field">Up to 5 topics, separated by commas
              <input value={text.topics} onChange={(e) => setText({ ...text, topics: e.target.value })} placeholder="AI agents, Claude Code" />
            </label>
            <button className="btn btn--primary" disabled={busy || !text.topics.replaceAll(',', '').trim()}>Save topics</button>
          </form>
        ))}
        {step('Who you compete with', setup.competitors ? `${setup.competitors} ${setup.competitors === 1 ? 'competitor' : 'competitors'}` : '', (
          <form onSubmit={addChannels}>
            <label className="field">Channels, one per line
              <textarea rows={3} value={text.channels} onChange={(e) => setText({ ...text, channels: e.target.value })} placeholder={'@nateherk\nhttps://www.youtube.com/@KevinStratvert'} />
            </label>
            <button className="btn btn--primary" disabled={busy || !text.channels.trim()}>Track channels</button>
          </form>
        ))}
        {setup.analysis && step('What youtubeIQ thinks of it', '', <p><a href="#/analysis">Check the channel analysis</a> and correct it: ideas and the AI Coach go by your version.</p>)}
      </ol>
    </section>
  );
}
