import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, Check, Download, FileText, RotateCcw, Sparkles, Trash2 } from 'lucide-react';
import type { ScriptChangeAnswer } from '../../server/ai-tools.ts';
import {
  CHECK, claims, compareScripts, LENGTHS, MAX_EXAMPLES, MAX_IDEA, MAX_SCRIPT, MAX_SOURCES, MAX_STYLE, MAX_TRANSCRIPT, partOf, putPart, voiceVersion, WORDS_A_MINUTE, type Change, type Difference,
} from '../../server/script-text.ts';
import type { Script, ScriptRow, StyleProfile, Version } from '../../server/scripts.ts';
import { clock } from '../../server/transcript.ts';
import { AiJobStatus, isOpen } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { leaving, scriptLink, type StartIdea } from './route.ts';
import { AGENT_DESK, EMPTY, formFor, formOf, lengthText, USUAL, versionText, type ScriptForm } from './script-form.ts';
import { videoIn } from './title-runs.ts';
import { ago } from './video.tsx';
import { CopyButton } from './VideoTools.tsx';
import { pictureName, saveBlob } from './win.ts';

const LIST = '/api/ai/scripts', STYLES = '/api/ai/styles', PAGE = 50;
const TONES = ['Friendly', 'Calm', 'Confident', 'Funny', 'Serious', 'Dramatic'];
const n = (x: number) => x.toLocaleString('en-US');
const short = (text: string, max = 120) => (text.length > max ? text.slice(0, max).trimEnd() + '…' : text);
const time = (seconds: number) => clock(Math.round(seconds));

/** Scripts from an idea, and an editor that keeps every version. `script`: the one that is open; `start`: an idea to begin with. */
export function ScriptWriter({ script, start, mayAsk }: { script?: number; start?: StartIdea; mayAsk: boolean }) {
  const [aiIdea] = useState(start?.idea);
  const [form, setForm] = useState(start ? formFor(start) : EMPTY); // stays while a script is open
  const [notice, setNotice] = useState<string | null>(null); // about the script just asked for
  if (!mayAsk) return <p className="notice">The scripts are written with the owner's own Claude plan, so only the owner can use this page.</p>;
  return script === undefined ? <Start form={form} byAi={form.idea === aiIdea} onForm={setForm} onAsked={setNotice} />
    : <Editor key={script} id={script} notice={notice} onAgain={(s) => { setForm(formOf(s)); location.hash = '#/script-writer'; }} />;
}

/** `byAi`: the idea came from Daily Ideas and I haven't changed it. */
function Start({ form, byAi, onForm, onAsked }: { form: ScriptForm; byAi: boolean; onForm: (form: ScriptForm) => void; onAsked: (notice: string | null) => void }) {
  const [styles, setStyles] = useState<StyleProfile[] | null>(null);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const change = (part: Partial<ScriptForm>) => onForm({ ...form, ...part });
  const loadStyles = () => api<{ styles: StyleProfile[] }>('GET', STYLES).then((r) => setStyles(r.styles), (e: Error) => setFailed(e.message));
  const top = useRef<HTMLDivElement>(null);
  useEffect(() => { top.current?.scrollIntoView(); void loadStyles(); }, []);

  const video = videoIn(form.reference), profile = styles?.find((s) => s.id === form.profile) ?? null;
  const tooLong = [['idea', form.idea, MAX_IDEA], ['facts', form.sources, MAX_SOURCES], ['transcript', form.transcript, MAX_TRANSCRIPT]].find(([, text, max]) => (text as string).trim().length > (max as number));
  const wrong = form.reference.trim() && !video ? 'Paste a YouTube video link or its 11-character ID.' : form.transcript.trim() && !video ? 'Give the reference video of this transcript too.' : null;
  const ready = !asking && !tooLong && !wrong && form.idea.trim() !== '' && (form.profile === null || styles !== null);

  async function ask(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setAsking(true);
    setFailed(null);
    try {
      const { idea, sources, type, seconds, tone, transcript } = form;
      const asked = await api<{ script: number; notice: string | null }>('POST', '/api/ai/script', { idea, sources, type, seconds, tone, transcript, profile: profile?.id ?? null, ...(video ? { reference: video } : {}) });
      onAsked(asked.notice);
      location.hash = scriptLink(asked.script);
    } catch (err) {
      setFailed((err as Error).message);
      setAsking(false);
    } finally {
      quotaChanged();
    }
  }

  return (
    <div ref={top} className="titles-page">
      <form className="card titles-form" onSubmit={ask} aria-label="New script">
        <h2>Write a script for your next video</h2>
        <div className="titles-switches">
          <div className="segmented" role="group" aria-label="Kind of video">
            {([['long', 'Long-form'], ['short', 'Shorts']] as const).map(([type, label]) => (
              <button key={type} type="button" className={form.type === type ? 'on' : ''} aria-pressed={form.type === type} onClick={() => type !== form.type && change({ type, seconds: USUAL[type] })}>{label}</button>
            ))}
          </div>
        </div>
        <label className="field">Your idea
          <textarea rows={3} value={form.idea} onChange={(e) => change({ idea: e.target.value })} placeholder="What is the video about, and what should the viewer get from it?" />
        </label>
        {byAi && <p className="notice">The AI wrote this idea. Take out what isn't true: the script counts everything here as your own facts.</p>}
        <label className="field">What you know is true about it (optional)
          <textarea rows={5} value={form.sources} onChange={(e) => change({ sources: e.target.value })} placeholder="Paste your notes, facts, prices, dates, or text from a page you trust" />
        </label>
        <p className="hint">The script is built on this. A claim that stands neither here nor in your idea gets the mark {CHECK}, so you know what to look up.</p>
        <div className="script-options">
          <label className="field">Length
            <select value={form.seconds} onChange={(e) => change({ seconds: Number(e.target.value) })}>{LENGTHS[form.type].map((s) => <option key={s} value={s}>{lengthText(s)}</option>)}</select>
          </label>
          <label className="field">Tone (optional)
            <input list="script-tones" maxLength={100} value={form.tone} onChange={(e) => change({ tone: e.target.value })} placeholder="Friendly, calm, funny…" />
          </label>
          <label className="field">Style
            <select value={profile?.id ?? ''} onChange={(e) => change({ profile: e.target.value ? Number(e.target.value) : null })}>
              <option value="">No style</option>
              {styles?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
        </div>
        <Tones />
        <details className="script-more">
          <summary>Reference video (optional){video && ': 1 video'}</summary>
          <p className="hint">The AI learns how it is built: how it begins, its order and its pace. It never takes sentences or facts from it.</p>
          <label className="field">Link to the video
            <input value={form.reference} onChange={(e) => change({ reference: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" />
          </label>
          <label className="field">What is said in it (optional)
            <textarea rows={4} value={form.transcript} onChange={(e) => change({ transcript: e.target.value })} placeholder="Paste its transcript" />
          </label>
          <p className="hint">YouTube gives us the words only of your own videos. For another one: open it on YouTube, click “…more” under the video, then “Show transcript”, and copy it. We keep it for 30 days at most.</p>
          {wrong && <p className="notice notice--error" role="alert">{wrong}</p>}
        </details>
        {tooLong && <p className="notice notice--error" role="alert">Too long: the {tooLong[0]} can have {n(tooLong[2] as number)} characters, this has {n((tooLong[1] as string).trim().length)}.</p>}
        <button className="btn btn--primary" disabled={!ready}><Sparkles size={16} aria-hidden /> {asking ? 'Asking…' : 'Write the script'}</button>
        <p className="hint">Written by the AI, normally Claude on your laptop, in one to three minutes. It costs no YouTube search. Lengths go up to 15 minutes, because the AI has 3 minutes for an answer.</p>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      </form>
      <Styles styles={styles} onChange={loadStyles} onPick={(profile) => change({ profile })} />
      <Scripts />
    </div>
  );
}

const Tones = () => <datalist id="script-tones">{TONES.map((t) => <option key={t} value={t} />)}</datalist>;

function Styles({ styles, onChange, onPick }: { styles: StyleProfile[] | null; onChange: () => Promise<void>; onPick: (id: number) => void }) {
  const [open, setOpen] = useState<{ id: number | null; name: string; tone: string; examples: string } | null>(null);
  const [busy, setBusy] = useState(false); // a double click would make two
  const [failed, setFailed] = useState<string | null>(null);
  const attempt = async (work: () => Promise<void>) => { setBusy(true); setFailed(null); try { await work(); } catch (e) { setFailed((e as Error).message); } finally { setBusy(false); } };
  const save = (e: FormEvent) => {
    e.preventDefault();
    void attempt(async () => {
      const { id, name, tone, examples } = open!;
      const saved = await api<StyleProfile>('POST', id === null ? STYLES : `${STYLES}/${id}`, { name, tone, examples });
      await onChange();
      if (id === null) onPick(saved.id);
      setOpen(null);
    });
  };
  const remove = (s: StyleProfile) => confirm(`Delete the style “${s.name}”? Scripts written with it stay.`) && attempt(async () => {
    await api('DELETE', `${STYLES}/${s.id}`);
    await onChange();
    if (open?.id === s.id) setOpen(null);
  });
  return (
    <section aria-label="Your styles">
      <h2 className="section-title">Your styles</h2>
      <p className="hint">How a channel sounds: its tone, its rules and examples. Pick one for each script above.</p>
      {styles && styles.length > 0 && (
        <ul className="script-list">
          {styles.map((s) => (
            <li key={s.id} className="card">
              <span><strong>{s.name}</strong><small>{short(s.tone || s.examples)}</small></span>
              <span className="tool-actions">
                <button className="btn btn--ghost" aria-label={`Change the style ${s.name}`} onClick={() => setOpen(s)}>Change</button>
                <button className="btn btn--ghost" aria-label={`Delete the style ${s.name}`} onClick={() => remove(s)}><Trash2 size={16} aria-hidden /></button>
              </span>
            </li>
          ))}
        </ul>
      )}
      {!open && styles && (
        <div className="script-row">
          <button className="btn btn--ghost" onClick={() => setOpen({ id: null, name: '', tone: '', examples: '' })}>New style</button>
          {!styles.some((s) => s.name === AGENT_DESK.name) && <button className="btn btn--ghost" onClick={() => setOpen({ id: null, ...AGENT_DESK })}>Start from the Agent Desk style</button>}
        </div>
      )}
      {open && (
        <form className="card titles-form" onSubmit={save} aria-label={open.id === null ? 'New style' : 'Change the style'}>
          <label className="field">Name<input value={open.name} maxLength={60} required onChange={(e) => setOpen({ ...open, name: e.target.value })} /></label>
          <label className="field">Tone and rules
            <textarea rows={10} value={open.tone} maxLength={MAX_STYLE} onChange={(e) => setOpen({ ...open, tone: e.target.value })} placeholder="Who speaks to whom, how it sounds, what it always or never does" />
          </label>
          <label className="field">Examples (optional)
            <textarea rows={6} value={open.examples} maxLength={MAX_EXAMPLES} onChange={(e) => setOpen({ ...open, examples: e.target.value })} placeholder="Paste one or two scripts that sound right" />
          </label>
          <div className="script-row">
            <button className="btn btn--primary" disabled={busy || !open.name.trim() || !(open.tone.trim() || open.examples.trim())}>Save the style</button>
            <button type="button" className="btn btn--ghost" onClick={() => setOpen(null)}>Cancel</button>
          </div>
        </form>
      )}
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
    </section>
  );
}

function Scripts() {
  const [list, setList] = useState<{ scripts: ScriptRow[]; more: boolean } | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const show = useRef(PAGE);
  const load = () => api<{ scripts: ScriptRow[]; more: boolean }>('GET', `${LIST}?show=${show.current}`).then((r) => { setList(r); setLost(null); }, (e: Error) => setLost(e.message));
  useEffect(() => { void load(); }, []);
  return (
    <section aria-label="Your scripts">
      <h2 className="section-title">Your scripts</h2>
      {lost && <p className="notice notice--error" role="alert">Couldn't load your scripts: {lost} <button className="link-btn" onClick={() => void load()}>Try again</button></p>}
      {!list ? !lost && <span className="skeleton drawer-skeleton" aria-label="Loading" />
        : !list.scripts.length ? <div className="empty"><FileText size={32} aria-hidden /><p>No scripts yet. Every script stays here, with all its versions.</p></div>
        : (
          <ul className="script-list">
            {list.scripts.map((s) => (
              <li key={s.id} className="card">
                <a href={scriptLink(s.id)}><strong>{short(s.idea)}</strong><small>{ago(s.madeAt)} · {s.type === 'short' ? 'Shorts' : 'Long-form'} · {lengthText(s.seconds)} · {s.versions ? `${s.versions} version${s.versions === 1 ? '' : 's'}` : 'not written yet'}</small></a>
              </li>
            ))}
          </ul>
        )}
      {list?.more && <button className="btn btn--ghost" onClick={() => { show.current += PAGE; void load(); }}>Show older ones</button>}
    </section>
  );
}

function Editor({ id, notice, onAgain }: { id: number; notice: string | null; onAgain: (script: Script) => void }) {
  const [script, setScript] = useState<Script | null>(null);
  const [base, setBase] = useState({ number: 0, text: '' }); // the version the text began as
  const [text, setText] = useState('');
  const [picked, setPicked] = useState<[number, number]>([0, 0]);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const area = useRef<HTMLTextAreaElement>(null);
  const dirty = text !== base.text, isDirty = useRef(false);
  isDirty.current = dirty;
  /** Another text, not typed by me: what was selected is somewhere else now. */
  const replace = (next: string) => { setText(next); setPicked([0, 0]); };

  /** Takes over what the server has; my unsaved text stays. */
  function show(s: Script, saved = false) {
    setScript(s);
    if (s.text !== null && (saved || !isDirty.current)) {
      setBase({ number: s.versions[0].number, text: s.text });
      if (s.text !== text) replace(s.text);
    }
  }
  const load = () => api<Script>('GET', `${LIST}/${id}`).then((s) => show(s), (e: Error) => setFailed(e.message === 'not found' ? 'This script is gone. It was deleted, or it belongs to another channel.' : e.message));
  useEffect(() => {
    void load();
    const stay = (e: BeforeUnloadEvent) => { if (isDirty.current) e.preventDefault(); };
    addEventListener('beforeunload', stay);
    // The browser's own event: React's onSelect misses the handles a phone selects with.
    const pick = () => { const a = area.current; if (a && document.activeElement === a) setPicked([a.selectionStart, a.selectionEnd]); };
    document.addEventListener('selectionchange', pick);
    leaving.allowed = () => !isDirty.current || confirm('Leave without saving? Your changes to this script are lost.');
    return () => { removeEventListener('beforeunload', stay); document.removeEventListener('selectionchange', pick); leaving.allowed = null; };
  }, []);

  async function attempt(work: () => Promise<void>) {
    setBusy(true);
    setFailed(null);
    try { await work(); } catch (e) { setFailed((e as Error).message); } finally { setBusy(false); }
  }
  /** Saves my own edits as a version first, then what `how` made of them, so each can be put back by itself. */
  async function save(next: string, how: Version['how'], detail = '') {
    let seen = base.number;
    if (dirty && how !== 'edited') {
      const mine = await api<Script>('POST', `${LIST}/${id}/versions`, { seen, text, how: 'edited' });
      seen = mine.versions[0].number;
      show(mine, true);
    }
    show(await api<Script>('POST', `${LIST}/${id}/versions`, { seen, text: next, how, detail }), true);
  }
  const ask = (change: Change, value: string) => attempt(async () => {
    const part = partOf(text, ...picked);
    if (typeof part === 'string') throw new Error(part);
    if (dirty) await save(text, 'edited');
    await api('POST', '/api/ai/script-change', { script: id, ...part, change, value });
    await load();
  });
  const drop = () => attempt(async () => { await api('DELETE', `${LIST}/${id}/change`); await load(); });
  const remove = () => confirm('Delete this script with all its versions? It is not kept anywhere else.') && attempt(async () => {
    await api('DELETE', `${LIST}/${id}`);
    isDirty.current = false;
    leaving.allowed = null;
    location.hash = '#/script-writer';
  });
  function select(from: number, to: number) {
    area.current?.blur(); // focusing again scrolls to the selection
    area.current?.setSelectionRange(from, to);
    area.current?.focus();
    setPicked([from, to]);
  }

  const back = <a className="script-back" href="#/script-writer"><ArrowLeft size={16} aria-hidden /> All scripts</a>;
  if (!script) return <div className="titles-page">{back}{failed ? <p className="notice notice--error" role="alert">{failed}</p> : <span className="skeleton drawer-skeleton" aria-label="Loading" />}</div>;
  return (
    <div className="titles-page script-page">
      {back}
      <header>
        <h2>{short(script.idea)}</h2>
        <p className="hint">{script.type === 'short' ? 'Shorts' : 'Long-form'} · {lengthText(script.seconds)} asked for{script.tone && ` · ${script.tone}`}{script.reference && <> · built like <a href={'https://www.youtube.com/watch?v=' + script.reference.id} target="_blank" rel="noreferrer">{script.reference.title ? `“${script.reference.title}”` : 'this video'}</a></>}</p>
        <div className="script-row">
          <button className="btn btn--ghost" onClick={() => onAgain(script)}><RotateCcw size={16} aria-hidden /> Use this idea again</button>
          <button className="btn btn--ghost" disabled={busy} onClick={remove}><Trash2 size={16} aria-hidden /> Delete</button>
        </div>
      </header>
      {notice && <p className="notice" role="status">{notice}</p>}
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {script.text === null ? (
        <>
          {script.job ? <AiJobStatus job={script.job} onEnd={(job) => { if (job.state === 'done') void load(); }} /> : <p className="notice">The question for this script is gone. Click “Use this idea again” to ask once more.</p>}
          {script.job && isOpen(script.job) && <p className="hint">You can leave this page meanwhile: the script will be here.</p>}
        </>
      ) : (
        <>
          <section className="script-edit" aria-label="The script">
            <ChangeBar text={text} picked={picked} open={script.change !== null && script.change.state !== 'failed'} busy={busy} onAsk={ask} />
            {script.change && <ChangeResult key={script.change.id} change={script.change} text={text} busy={busy} onEnd={load} onDrop={drop}
              onUse={(next, { change, value }) => attempt(() => save(next, change, value ?? ''))} />}
            <textarea ref={area} aria-label="Script" rows={24} value={text} readOnly={busy} maxLength={MAX_SCRIPT}
              onChange={(e) => { setText(e.target.value); setPicked([e.target.selectionStart, e.target.selectionEnd]); }} />
            <div className="script-row">
              <button className="btn btn--primary" disabled={!dirty || busy || !text.trim()} onClick={() => attempt(() => save(text, 'edited'))}>Save as a new version</button>
              <button className="btn btn--ghost" disabled={!dirty || busy} onClick={() => replace(base.text)}>Undo my changes</button>
              <span className="hint" role="status">{dirty ? 'Not saved yet' : `Version ${base.number}, saved`}</span>
            </div>
            <p className="hint">Not read aloud: lines that start with #, and anything in [brackets]. [pause] before a paragraph gives it a longer silence.</p>
          </section>
          <Claims text={text} disabled={busy} onShow={select} onChecked={replace} />
          <VoicePart text={text} asked={script.seconds} name={script.idea} />
          <Versions id={id} versions={script.versions} text={text} busy={busy} onRestore={(number) => attempt(async () => save((await api<{ text: string }>('GET', `${LIST}/${id}/versions/${number}`)).text, 'restored', String(number)))} />
        </>
      )}
    </div>
  );
}

/** What can be done with the part that is selected. */
function ChangeBar({ text, picked, open, busy, onAsk }: { text: string; picked: [number, number]; open: boolean; busy: boolean; onAsk: (change: Change, value: string) => void }) {
  const [form, setForm] = useState<'tone' | 'keyword' | null>(null);
  const [value, setValue] = useState('');
  const part = partOf(text, ...picked), none = typeof part === 'string', off = none || open || busy;
  const start = (change: 'tone' | 'keyword') => { setForm(form === change ? null : change); setValue(''); };
  return (
    <div className="script-bar">
      <p className="hint" role="status">{open ? 'One change at a time: use or drop the one below first.' : none ? (picked[0] === picked[1] ? 'Select a part of the script to change it with the AI.' : part) : `Selected: “${short(part.part.replace(/\s+/g, ' '), 90)}” (${time(voiceVersion(part.part).spokenSeconds)})`}</p>
      <div className="script-row" role="group" aria-label="Change the selected part">
        <button className="btn btn--ghost" disabled={off} onClick={() => onAsk('shorter', '')}>Shorter</button>
        <button className="btn btn--ghost" disabled={off} onClick={() => onAsk('hook', '')}>Stronger hook</button>
        <button className="btn btn--ghost" disabled={off} aria-expanded={form === 'tone'} onClick={() => start('tone')}>Change tone</button>
        <button className="btn btn--ghost" disabled={off} aria-expanded={form === 'keyword'} onClick={() => start('keyword')}>Add a keyword</button>
      </div>
      {form && !open && (
        <form className="script-row" onSubmit={(e) => { e.preventDefault(); if (!off && value.trim()) { onAsk(form, value.trim()); setForm(null); } }}>
          <input aria-label={form === 'tone' ? 'New tone' : 'Keyword'} list={form === 'tone' ? 'script-tones' : undefined} autoFocus maxLength={100} value={value} onChange={(e) => setValue(e.target.value)} placeholder={form === 'tone' ? 'Friendly, calm, funny…' : 'Words people search for'} />
          {form === 'tone' && <Tones />}
          <button className="btn btn--primary" disabled={off || !value.trim()}>{form === 'tone' ? 'Use this tone' : 'Add this keyword'}</button>
        </form>
      )}
    </div>
  );
}

/** The change that was asked for: how it is going, then old and new next to each other. */
function ChangeResult({ change: job, text, busy, onEnd, onUse, onDrop }: { change: NonNullable<Script['change']>; text: string; busy: boolean; onEnd: () => void; onUse: (next: string, answer: ScriptChangeAnswer) => void; onDrop: () => void }) {
  const answer = job.state === 'done' ? job.answer as ScriptChangeAnswer : null;
  const next = answer && putPart(text, answer.part, answer.text, answer.from);
  return (
    <section className="card script-change" aria-label="The changed part">
      {!answer ? <AiJobStatus job={job} onEnd={(j) => { if (j.state === 'done') onEnd(); }} /> : (
        <>
          <h3 className="section-title">{versionText({ how: answer.change, detail: answer.value ?? '' })}</h3>
          <div className="compare-text">
            <div><small>Now ({time(voiceVersion(answer.part).spokenSeconds)})</small><div className="compare-value">{answer.part}</div></div>
            <div><small>New ({time(voiceVersion(answer.text).spokenSeconds)})</small><div className="compare-value">{answer.text}</div></div>
          </div>
          {next === null && <p className="notice">You changed this part meanwhile, so it can't be put in by itself. Copy it instead.</p>}
        </>
      )}
      <div className="script-row">
        {answer && next !== null && <button className="btn btn--primary" disabled={busy} onClick={() => onUse(next, answer)}><Check size={16} aria-hidden /> Use the new one</button>}
        {answer && <CopyButton label="Copy" text={answer.text} />}
        <button className="btn btn--ghost" disabled={busy} onClick={onDrop}>{answer ? 'Keep the old one' : job.state === 'failed' ? 'Close' : 'Cancel'}</button>
      </div>
    </section>
  );
}

function Claims({ text, disabled, onShow, onChecked }: { text: string; disabled: boolean; onShow: (from: number, to: number) => void; onChecked: (text: string) => void }) {
  const list = claims(text);
  return (
    <section aria-label="Claims to check">
      <h3 className="section-title">{list.length ? `Check ${list.length === 1 ? 'this claim' : `these ${list.length} claims`} before you record` : 'No claim is marked'}</h3>
      <p className="hint">{list.length ? 'Not in what you gave as true. Look it up, then correct it, delete it, or take the mark away when it is right.' : 'Every number stands in what you gave as true, or you checked it.'} The AI can still overlook a claim without a number, so read the script once yourself.</p>
      {list.length > 0 && (
        <ul className="script-list">
          {list.map((c) => (
            <li key={c.at} className="card">
              <span>{c.sentence}</span>
              <span className="tool-actions">
                <button className="btn btn--ghost" onClick={() => onShow(c.at, c.end)}>Show</button>
                <button className="btn btn--ghost" disabled={disabled} onClick={() => onChecked(text.slice(0, c.end - CHECK.length).trimEnd() + text.slice(c.end))}><Check size={16} aria-hidden /> It's right</button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function VoicePart({ text, asked, name }: { text: string; asked: number; name: string }) {
  const voice = voiceVersion(text), open = claims(text).length;
  return (
    <section aria-label="Voice version">
      <h3 className="section-title">Voice version for ElevenLabs</h3>
      <dl className="facts">
        <div><dt>Length</dt><dd>{time(voice.seconds)} of {time(asked)}</dd></div>
        <div><dt>Words</dt><dd>{n(voice.words)}</dd></div>
        <div><dt>Break tags</dt><dd>{voice.breaks}</dd></div>
        <div><dt>Seconds they add</dt><dd>{voice.pauseSeconds} s</dd></div>
      </dl>
      <p className="hint">The length is an estimate at {WORDS_A_MINUTE} words a minute, plus the break tags.{open > 0 && ` ${open} claim${open === 1 ? ' is' : 's are'} not checked yet.`}</p>
      <div className="compare-value script-voice" tabIndex={0} role="region" aria-label="Text with break tags">{voice.text}</div>
      <div className="script-row">
        <CopyButton label="Copy the voice version" text={voice.text} />
        <button className="btn btn--ghost" onClick={() => saveBlob(new Blob([voice.text], { type: 'text/plain;charset=utf-8' }), pictureName(name.slice(0, 60), 'voice').replace(/png$/, 'txt'))}><Download size={16} aria-hidden /> Save as a file</button>
      </div>
    </section>
  );
}

const DIFFERENCE = { same: 'span', gone: 'del', new: 'ins' } as const;

function Versions({ id, versions, text, busy, onRestore }: { id: number; versions: Version[]; text: string; busy: boolean; onRestore: (number: number) => void }) {
  const [open, setOpen] = useState<{ number: number; text: string } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const compare = (number: number) => { setFailed(null); api<{ text: string }>('GET', `${LIST}/${id}/versions/${number}`).then((r) => setOpen({ number, text: r.text }), (e: Error) => setFailed(e.message)); };
  const parts: Difference[] = open ? compareScripts(open.text, text) : [];
  return (
    <section aria-label="Versions">
      <h3 className="section-title">Versions</h3>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      <ul className="script-list">
        {versions.map((v, i) => (
          <li key={v.number} className="card">
            <span><strong>{v.number}. {versionText(v)}</strong><small>{ago(v.madeAt)}{i === 0 && ' · the newest'}</small></span>
            <span className="tool-actions">
              <button className="btn btn--ghost" aria-expanded={open?.number === v.number} aria-label={`Compare version ${v.number} with the text now`} onClick={() => (open?.number === v.number ? setOpen(null) : compare(v.number))}>Compare</button>
              {i > 0 && <button className="btn btn--ghost" disabled={busy} aria-label={`Put version ${v.number} back`} onClick={() => onRestore(v.number)}>Put back</button>}
            </span>
            {open?.number === v.number && (
              <div className="script-diff">
                <p className="hint">{open.text === text ? 'The same as the text now.' : parts.every((p) => p.how === 'same') ? 'The same words as now; only line breaks changed, and with them the pauses.' : <>From version {v.number} to the text now: <del>taken out</del> <ins>added</ins></>}</p>
                <div className="compare-value">{parts.map((p, k) => { const Tag = DIFFERENCE[p.how]; return <Tag key={k}>{p.text}</Tag>; })}</div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
