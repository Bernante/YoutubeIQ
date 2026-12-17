import { useState, type FormEvent } from 'react';
import { Copy, Download } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { ago } from './video.tsx';

type Rank = { videoId: string; keyword: string; position: number | null; checked: number; updatedAt: string };
type Tag = { tag: string; score: number | null };
type Tags = { videoId: string; title: string; description: string; channelTitle: string; tags: Tag[]; channelTags: Tag[] };

/** Runs one request at a time and keeps its answer or its error. */
function useRequest<T>() {
  const [state, setState] = useState<{ busy: boolean; data: T | null; error: string | null }>({ busy: false, data: null, error: null });
  async function run(path: string) {
    setState({ busy: true, data: null, error: null });
    try {
      setState({ busy: false, data: await api<T>('GET', path), error: null });
    } catch (err) {
      setState({ busy: false, data: null, error: (err as Error).message });
    } finally {
      quotaChanged();
    }
  }
  return { ...state, run };
}

const field = (e: FormEvent<HTMLFormElement>, name: string) => encodeURIComponent(String(new FormData(e.currentTarget).get(name) ?? ''));

/** Where a video stands in YouTube search for a keyword. `onSearched` refreshes the searches-left count. */
export function RankChecker({ onSearched }: { onSearched: () => void }) {
  const { busy, data, error, run } = useRequest<Rank>();
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    await run(`/api/rank?video=${field(e, 'video')}&keyword=${field(e, 'keyword')}`);
    onSearched();
  }
  return (
    <section className="tool">
      <form className="tool-form" onSubmit={submit}>
        <label className="field">Video link or ID <input name="video" required placeholder="https://www.youtube.com/watch?v=…" /></label>
        <label className="field">Keyword <input name="keyword" required placeholder="claude code tutorial" /></label>
        <button className="btn btn--primary" disabled={busy}>{busy ? 'Checking…' : 'Check rank'}</button>
      </form>
      <p className="hint">Costs 100 YouTube units: uses 1 of today's 50 searches (free if the keyword was searched in the last 24 hours).</p>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {data && (
        <div className="kw-summary" role="status">
          <div className="stat-tile">
            <span>Rank for "{data.keyword}"</span>
            <strong>{data.position ? `#${data.position}` : 'Not in top 50'}</strong>
            <span className="meta">Checked {ago(data.updatedAt)}</span>
          </div>
        </div>
      )}
      {data && <p className="hint">This is YouTube's general search order. What one viewer sees can differ with their country and watch history.</p>}
    </section>
  );
}

/** Any video's tags with keyword scores, its channel's tags, title and description. */
export function TagExtractor() {
  const { busy, data, error, run } = useRequest<Tags>();
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    run('/api/tags?video=' + field(e, 'video'));
  }
  return (
    <section className="tool">
      <form className="tool-form" onSubmit={submit}>
        <label className="field">Video link or ID <input name="video" required placeholder="https://www.youtube.com/watch?v=…" /></label>
        <button className="btn btn--primary" disabled={busy}>{busy ? 'Getting tags…' : 'Get tags'}</button>
      </form>
      <p className="hint">Costs 2 YouTube units and no search. Works for any public video. Clicking a tag scores it: 100 units, 1 of today's 50 searches.</p>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {data && (
        <>
          <div>
            <h3 className="section-title">{data.title}</h3>
            <p className="hint">{data.channelTitle} • <a href={`https://www.youtube.com/watch?v=${data.videoId}`} target="_blank" rel="noreferrer">Open on YouTube</a></p>
          </div>
          <TagList title="Video Tags" tags={data.tags} empty="This video has no tags."
            csv={`/api/tags.csv?video=${data.videoId}`} />
          <TagList title="Channel Tags" tags={data.channelTags} empty="This channel has no tags." />
          <div>
            <div className="section-head"><h4 className="label">Description</h4>{data.description && <CopyButton label="Copy description" text={data.description} />}</div>
            {data.description ? <p className="tool-description">{data.description}</p> : <p className="hint">This video has no description.</p>}
          </div>
        </>
      )}
    </section>
  );
}

function TagList({ title, tags, empty, csv }: { title: string; tags: Tag[]; empty: string; csv?: string }) {
  return (
    <div>
      <div className="section-head">
        <h4 className="label">{title}{tags.length > 0 && ` (${tags.length})`}</h4>
        {tags.length > 0 && (
          <span className="tool-actions">
            <CopyButton label="Copy all tags" text={tags.map((t) => t.tag).join(', ')} />
            {csv && <a className="btn btn--ghost" href={csv} download onClick={() => setTimeout(quotaChanged, 1500)}><Download size={16} aria-hidden /> Download CSV</a>}
          </span>
        )}
      </div>
      {tags.length === 0 ? <p className="hint">{empty}</p> : (
        <ul className="tag-list">
          {tags.map((t, i) => (
            <li key={i}>
              <a className="pill tag-pill" href={'#/research/keywords?q=' + encodeURIComponent(t.tag)}
                title={t.score === null ? 'Click to score this tag: 100 units, 1 of today\'s 50 searches' : 'Overall keyword score'}>
                <strong>{t.score === null ? '–' : Math.round(t.score)}</strong> {t.tag}
              </a>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function CopyButton({ label, text }: { label: string; text: string }) {
  const [note, setNote] = useState<string | null>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text); // no clipboard at all on a plain http address
      setNote('Copied');
    } catch {
      setNote('Copy failed');
    }
    setTimeout(() => setNote(null), 2000);
  }
  return <button type="button" className="btn btn--ghost" onClick={copy}><Copy size={16} aria-hidden /> <span aria-live="polite">{note ?? label}</span></button>;
}
