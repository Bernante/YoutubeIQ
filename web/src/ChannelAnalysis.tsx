import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Pencil, Plus, Sparkles, X } from 'lucide-react';
import { COUNTING, MAX_LINE, NEWEST, resultText, SECTIONS, VERDICTS, verdictOf, type Basis, type Section } from '../../server/analysis-rules.ts';
import type { Analysis, AnalysisLine } from '../../server/channel-analysis.ts';
import { AiJobStatus, isOpen } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { useStay } from './Comments.tsx';
import { ago } from './video.tsx';

const ANALYSIS = '/api/ai/analysis';
const SECTION_TEXT: Record<Section, { title: string; hint: string; empty: string; example: string }> = {
  positioning: { title: 'What your channel is about', hint: 'What makes it different, and what it promises a viewer.', empty: 'Nothing here yet.', example: 'Shows non-coders how to use AI agents, one real task at a time.' },
  audience: { title: 'Who it is for', hint: 'Who the videos are made for, and who really watches as far as YouTube tells.', empty: 'Nothing here yet.', example: 'Small business owners who never wrote code.' },
  formats: { title: 'Your kinds of videos', hint: 'How your videos are built, the one that did best first.', empty: 'Nothing here yet. A kind of video needs at least 3 videos.', example: 'Tests of one tool on a real job.' },
};
/** The line being written: one of mine to change, or a new one of a section. */
type Draft = { id: number | null; section: Section; was: string; text: string };

/** What my channel is about, who watches it and what works, which I correct. */
export function ChannelAnalysis({ mayAsk }: { mayAsk: boolean }) {
  return mayAsk ? <Page /> : <p className="notice">The analysis is written with the owner's own Claude plan, so only the owner can use this page.</p>;
}

function Page() {
  const [data, setData] = useState<Analysis | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [gone, setGone] = useState<AnalysisLine | null>(null);
  const reads = useRef(0);
  useStay(draft !== null && draft.text !== draft.was, 'Leave this page? The line you are writing is not saved.');

  const load = () => {
    const read = ++reads.current; // only the newest answer counts
    return api<Analysis>('GET', ANALYSIS).then((a) => { if (read === reads.current) { setData(a); setLost(null); } }, (e: Error) => { if (read === reads.current) setLost(e.message); });
  };
  useEffect(() => { void load(); }, []);
  // A new answer took the place of the line I am changing: what I typed becomes a line of its own.
  useEffect(() => { setDraft((d) => (d && d.id !== null && data && !data.lines.some((l) => l.id === d.id) ? { ...d, id: null, was: '' } : d)); }, [data]);

  /** Sends a change; the answer is the whole page again. True: it worked. */
  async function send(path: string, body: object): Promise<boolean> {
    setBusy(true);
    setFailed(null);
    try {
      const next = await api<Analysis>('POST', ANALYSIS + path, body);
      reads.current++;
      setData(next);
      return true;
    } catch (err) {
      setFailed((err as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  const run = () => void send('', {}).then(quotaChanged);
  async function save(e: FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const { id, section, text, was } = draft;
    if (await send(id === null ? '/lines' : '/lines/' + id, id === null ? { section, text } : { text, was })) setDraft(null);
  }
  const remove = async (line: AnalysisLine, removed: boolean) => { if (await send('/lines/' + line.id, { removed })) setGone(removed ? line : null); };

  if (lost && !data) return <p className="notice notice--error" role="alert">Couldn't load the analysis: {lost} <button className="link-btn" onClick={() => void load()}>Try again</button></p>;
  if (!data) return <span className="skeleton audit-skeleton" aria-label="Loading" />;

  const { lines, removed, job, madeFrom, notes } = data, open = isOpen(job), locked = busy || draft !== null, first = !madeFrom && !open;
  const form = (d: Draft) => (
    <form className="analysis-form" onSubmit={save}>
      <label className="field">{d.id === null ? 'Your line' : 'In your words'}
        <textarea rows={3} autoFocus maxLength={MAX_LINE} value={d.text} placeholder={`For example: ${SECTION_TEXT[d.section].example}`} onChange={(e) => setDraft({ ...d, text: e.target.value })} />
      </label>
      <div className="drawer-row">
        <button className="btn btn--primary" disabled={busy || !d.text.trim() || d.text === d.was}>Save</button>
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => setDraft(null)}>Cancel</button>
      </div>
    </form>
  );
  return (
    <div className="titles-page">
      <section className="card titles-form" aria-label="The analysis">
        <h2>{first ? 'Let the AI read your channel, then correct it' : 'What youtubeIQ thinks of your channel'}</h2>
        <p>Correct every line that is wrong. <a href="#/ideas">Daily Ideas</a> and the <a href="#/chat">AI Coach</a> work with your version.</p>
        {job && <AiJobStatus job={job} onEnd={(ended) => { if (ended.state === 'done') void load(); else setData((d) => d && { ...d, job: ended }); }} />}
        {open && <p className="hint">{madeFrom ? 'The new lines appear here once the AI has answered. What you changed or wrote stays.' : 'The lines appear here once the AI has answered. You can leave this page; the question is kept.'}</p>}
        {madeFrom && <p className="hint">Made from your {madeFrom.videos} newest public videos, {ago(madeFrom.at)}.{data.left > 0 && ` ${data.left} ${data.left === 1 ? 'line was' : 'lines were'} left out: too few videos behind it, or a number nobody gave.`}</p>}
        {madeFrom && data.found === 0 && <p className="notice">The AI found nothing new that enough of your videos show, so nothing was changed.</p>}
        {notes.map((note) => <p key={note} className="notice">{note}</p>)}
        {data.hidden > 0 && <p className="notice">{data.hidden === 1 ? 'One line rests' : `${data.hidden} lines rest`} on your YouTube Analytics. Connect your channel in <a href="#/channel-settings">Channel Settings</a> to see {data.hidden === 1 ? 'it' : 'them'}.</p>}
        {!open && <button className="btn btn--primary" disabled={locked} onClick={run}><Sparkles size={16} aria-hidden /> {madeFrom || job ? 'Run it again' : 'Analyse my channel'}</button>}
        <p className="hint">Reads your {NEWEST} newest public videos (about 3 YouTube units, no search) and is written by the AI, normally Claude on your laptop.{madeFrom && ' Running it again replaces only the lines of the AI: those you changed or wrote stay, and the AI is told to leave out what you removed.'}</p>
        <details className="ideas-rule">
          <summary>How this is counted</summary>
          {COUNTING.map((text) => <p key={text} className="hint">{text}</p>)}
        </details>
      </section>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {gone && <p className="notice" role="status">Removed: “{gone.text}” <button className="link-btn" disabled={locked} onClick={() => void remove(gone, false)}>Undo</button></p>}

      {SECTIONS.map((section) => {
        const { title, hint, empty } = SECTION_TEXT[section], own = lines.filter((l) => l.section === section);
        return (
          <section key={section} aria-label={title}>
            <h2 className="section-title">{title}</h2>
            <p className="hint">{hint}</p>
            {own.length ? <ul className="idea-list">{own.map((line) => (
              <li key={line.id} className={line.mine ? 'is-picked' : ''}>
                {draft?.id === line.id ? form(draft) : <Line line={line} locked={locked} onEdit={() => setDraft({ id: line.id, section, was: line.text, text: line.text })} onRemove={() => void remove(line, true)} />}
              </li>
            ))}</ul> : draft?.section !== section && <p className="hint">{empty}</p>}
            {draft && draft.id === null && draft.section === section ? form(draft)
              : <button className="btn btn--ghost" disabled={locked} aria-label={`Add a line: ${title}`} onClick={() => setDraft({ id: null, section, was: '', text: '' })}><Plus size={16} aria-hidden /> Add a line</button>}
          </section>
        );
      })}
      {removed.length > 0 && (
        <details className="ideas-rule">
          <summary>Lines you removed ({removed.length})</summary>
          <p className="hint">The AI is told not to say these again.</p>
          <ul className="idea-list">{removed.map((line) => <li key={line.id}><span>{line.text}</span><div className="drawer-row"><button className="link-btn" disabled={locked} aria-label={`Put back: ${line.text}`} onClick={() => void remove(line, false)}>Put back</button></div></li>)}</ul>
        </details>
      )}
    </div>
  );
}

function Line({ line: { text, section, mine, basis }, locked, onEdit, onRemove }: { line: AnalysisLine; locked: boolean; onEdit: () => void; onRemove: () => void }) {
  const verdict = section === 'formats' && basis && !mine ? verdictOf(basis.result) : null;
  return (
    <>
      <p className="titles-title"><strong>{text}</strong>{mine ? <span className="score-chip">Your words</span> : verdict && <span className={'score-chip' + (verdict === 'better' ? ' ideas-prediction--high' : verdict === 'unknown' ? ' score-chip--none' : '')}>{sentence(VERDICTS[verdict])}</span>}</p>
      {basis ? <Rests basis={basis} mine={mine} /> : !mine && <small>The numbers behind this were older than 30 days and are gone. Run the analysis again for new ones.</small>}
      <div className="drawer-row">
        <button className="link-btn titles-like" disabled={locked} aria-label={`Change: ${text}`} onClick={onEdit}><Pencil size={16} aria-hidden /> Change</button>
        <button className="link-btn titles-like" disabled={locked} aria-label={`Remove: ${text}`} onClick={onRemove}><X size={16} aria-hidden /> Remove</button>
      </div>
    </>
  );
}
const sentence = (text: string) => text[0].toUpperCase() + text.slice(1);

/** What the AI's words rest on. */
function Rests({ basis: { videos, count, of, facts, result }, mine }: { basis: Basis; mine: boolean }) {
  return (
    <>
      {count > 0 && <small>{mine ? "youtubeIQ's version rested on" : 'Rests on'} {count} of your {of} newest videos: {videos.map(({ id, title }, i) => <span key={id}>{i > 0 && ', '}<a href={'https://www.youtube.com/watch?v=' + id} target="_blank" rel="noreferrer">“{title}”</a></span>)}{count > videos.length && ` and ${count - videos.length} more`}.</small>}
      {facts.map((fact) => <small key={fact}>{!count && (mine ? "youtubeIQ's version rested on: " : 'Rests on: ')}{fact}</small>)}
      {result && <small>{resultText(result)}</small>}
    </>
  );
}
