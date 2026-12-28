import { useEffect, useRef, useState, type FormEvent } from 'react';
import { FileText, Heart, Lightbulb, Sparkles, Type, X } from 'lucide-react';
import type { JobView } from '../../server/ai-jobs.ts';
import type { VideoType } from '../../server/ai-tools.ts';
import { ASKED_IDEAS, DAILY_IDEAS, MAX_OWN, PREDICTION_RULE, PREDICTION_TEXT } from '../../server/idea-rules.ts';
import type { createIdeas, Idea, IdeaRun, IdeaState } from '../../server/ideas.ts';
import { SEARCH_LIMIT } from '../../server/quota.ts';
import { AiJobStatus } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { runTitle, similarText, sourceText } from './idea-text.ts';
import { ideaLink } from './route.ts';
import { Switch } from './TitleGenerator.tsx';
import { ago } from './video.tsx';

type List = Awaited<ReturnType<ReturnType<typeof createIdeas>['list']>>;
const IDEAS = '/api/ai/ideas', PAGE = 50;
const TABS: [IdeaState, string][] = [['new', 'New today'], ['saved', 'Saved'], ['dismissed', 'Dismissed']];
const DONE: Record<IdeaState, string> = { saved: 'Saved', dismissed: 'Dismissed. The next ideas stay away from it', new: 'Back under New today' };

/** Ideas for my next videos: made every night, or for what I type. */
export function DailyIdeas({ mayAsk }: { mayAsk: boolean }) {
  return mayAsk ? <Ideas /> : <p className="notice">The ideas are written with the owner's own Claude plan, so only the owner can use this page.</p>;
}

function Ideas() {
  const [tab, setTab] = useState<IdeaState>('new');
  const [list, setList] = useState<List | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [marking, setMarking] = useState(false);
  const [moved, setMoved] = useState<{ idea: Idea; to: IdeaState } | null>(null);
  const [own, setOwn] = useState(''), [type, setType] = useState<VideoType>('long');
  const show = useRef(PAGE), reads = useRef(0), current = useRef(tab);

  function load() {
    const read = ++reads.current; // only the newest answer counts
    return api<List>('GET', `${IDEAS}?state=${current.current}&show=${show.current}`).then((l) => { if (read === reads.current) { setList(l); setLost(null); } }, (e: Error) => { if (read === reads.current) setLost(e.message); });
  }
  useEffect(() => { void load(); }, []);
  function open(next: IdeaState) {
    if (next === current.current) return;
    current.current = next;
    show.current = PAGE;
    setTab(next);
    setList(null);
    setMoved(null);
    void load();
  }

  async function ask(body: { own?: string; type?: VideoType; like?: number }) {
    if (asking) return;
    setAsking(true);
    setFailed(null);
    setNotice(null);
    try {
      const { notice } = await api<{ notice: string | null }>('POST', IDEAS, body);
      setNotice(notice);
      if (current.current !== 'new') open('new'); // where they will appear
      else await load();
    } catch (err) {
      setFailed((err as Error).message);
    } finally {
      setAsking(false);
      quotaChanged();
    }
  }
  /** `undo`: takes back what the notice says. */
  function mark(idea: Idea, to: IdeaState, undo = false) {
    setMarking(true);
    setFailed(null);
    api('POST', `${IDEAS}/${idea.id}`, { state: to }).then(() => { setMoved(undo ? null : { idea, to }); return load(); }).catch((e: Error) => setFailed(e.message)).finally(() => setMarking(false));
  }

  const card = (idea: Idea) => <Card key={idea.id} idea={idea} busy={marking} asking={asking} onMark={(to) => mark(idea, to)} onLike={() => void ask({ like: idea.id })} />;
  const run = (r: IdeaRun) => <Run key={r.id} run={r} card={card} onDone={load} />;
  const now = list?.runs.filter((r) => !r.earlier) ?? [], earlier = list?.runs.filter((r) => r.earlier) ?? [];
  const typed = own.trim(), send = (e: FormEvent) => { e.preventDefault(); if (typed) void ask({ own: typed, type }); };

  return (
    <div className="titles-page">
      <form className="card titles-form" onSubmit={send} aria-label="Your own idea">
        <h2>Start from your own idea</h2>
        <label className="field">An idea or a niche
          <textarea rows={2} maxLength={MAX_OWN} value={own} onChange={(e) => setOwn(e.target.value)} placeholder="AI agents for teachers" />
        </label>
        <div className="titles-switches">
          <Switch label="Kind of video" value={type} options={[['long', 'Long-form'], ['short', 'Shorts']]} onChange={setType} />
          <button className="btn btn--primary" disabled={!typed || asking}><Sparkles size={16} aria-hidden /> {asking ? 'Asking…' : `Get up to ${ASKED_IDEAS} directions`}</button>
        </div>
        <p className="hint">Written by the AI, normally Claude on your laptop. Uses 1 of today's {SEARCH_LIMIT} searches and up to about 250 YouTube units, to see how videos on it do; free again within 24 hours.</p>
      </form>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      <section aria-label="Ideas">
        <div className="titles-switches">
          <div className="segmented" role="group" aria-label="Which ideas">
            {TABS.map(([key, label]) => <button key={key} type="button" className={tab === key ? 'on' : ''} aria-pressed={tab === key} onClick={() => open(key)}>{label}{list && list.counts[key] > 0 && ` (${list.counts[key]})`}</button>)}
          </div>
          {tab === 'new' && list && !list.askedToday && <button className="btn btn--ghost" disabled={asking} onClick={() => void ask({})}><Sparkles size={16} aria-hidden /> {asking ? 'Asking…' : "Get today's ideas now"}</button>}
        </div>
        <p className="hint">The ideas go by your <a href="#/analysis">channel analysis</a>: correct it there when they don't fit your channel.</p>
        <details className="ideas-rule">
          <summary>How the view prediction works</summary>
          {PREDICTION_RULE.map((line) => <p key={line} className="hint">{line}</p>)}
        </details>
        {moved && <p className="notice" role="status">{DONE[moved.to]}: “{moved.idea.title}” <button className="link-btn" disabled={marking} onClick={() => mark(moved.idea, moved.idea.state, true)}>Undo</button></p>}
        {lost && <p className="notice notice--error" role="alert">Couldn't load your ideas: {lost} <button className="link-btn" onClick={() => void load()}>Try again</button></p>}
        {!list ? !lost && <span className="skeleton drawer-skeleton" aria-label="Loading" />
          : tab !== 'new' ? (
            <>
              {list.ideas.length ? <ul className="idea-list">{list.ideas.map(card)}</ul>
                : <div className="empty"><Lightbulb size={32} aria-hidden /><p>{tab === 'saved' ? 'Nothing saved yet. The heart on an idea keeps it here for good.' : 'Nothing dismissed. The ideas you dismiss tell the AI what to leave out.'}</p></div>}
              {list.more && <button className="btn btn--ghost" onClick={() => { show.current += PAGE; void load(); }}>Show older ones</button>}
            </>
          ) : (
            <>
              {now.length ? now.map(run) : <div className="empty"><Lightbulb size={32} aria-hidden /><p>No ideas yet. Every night the AI looks for up to {DAILY_IDEAS}, from your topics, keywords, best videos and what does well on the channels you follow.</p></div>}
              {earlier.length > 0 && <details className="ideas-earlier"><summary>Earlier ideas you haven't decided about ({earlier.reduce((sum, r) => sum + r.ideas.length, 0)})</summary>{earlier.map(run)}</details>}
              {list.counts.new > 0 && <p className="hint">An idea you neither save nor dismiss goes after 30 days. The AI can be wrong: check an idea before you make the video.</p>}
            </>
          )}
      </section>
    </div>
  );
}

function Run({ run, card, onDone }: { run: IdeaRun; card: (idea: Idea) => React.ReactNode; onDone: () => void }) {
  const [job, setJob] = useState(run.job);
  useEffect(() => setJob(run.job), [run]);
  const ended = (ended: JobView) => { if (ended.state === 'done') onDone(); else setJob(ended); };
  return (
    <section className="ideas-run" aria-label={runTitle(run)}>
      <h2 className="section-title">{runTitle(run)} <small>{ago(run.madeAt)}</small></h2>
      {job && <AiJobStatus job={job} onEnd={ended} />}
      {!job && run.found === 0 && <p className="notice">The AI found nothing good enough in your sources this time. Follow more channels or pick other topics to give it more.</p>}
      {!job && run.found > 0 && !run.ideas.length && <p className="hint">You have decided about all {run.found === 1 ? 'of it' : run.found}: see Saved and Dismissed.</p>}
      {run.ideas.length > 0 && <ul className="idea-list">{run.ideas.map(card)}</ul>}
    </section>
  );
}

function Card({ idea, busy, asking, onMark, onLike }: { idea: Idea; busy: boolean; asking: boolean; onMark: (to: IdeaState) => void; onLike: () => void }) {
  const { title, angle, why, type, phrase, sources, prediction, state } = idea, about = { idea: [title, angle].filter(Boolean).join('\n'), type, phrase };
  const saved = state === 'saved', dismissed = state === 'dismissed';
  return (
    <li className={saved ? 'is-picked' : ''}>
      <p className="titles-title"><strong>{title}</strong><span className={'score-chip ideas-prediction' + (prediction ? ` ideas-prediction--${prediction}` : ' score-chip--none')} title={similarText(idea)}>{prediction ? `Views: ${PREDICTION_TEXT[prediction]}` : 'No prediction'}</span></p>
      {angle && <p className="ideas-angle">{angle}</p>}
      {why && <small>Why: {why}</small>}
      <small>From {sources.map(sourceText).map(({ text, link }, i) => <span key={i}>{i > 0 && '; '}{link ? <a href={link} target="_blank" rel="noreferrer">{text}</a> : text}</span>)}.</small>
      <small>{type === 'short' ? 'Shorts' : 'Long-form'} · {similarText(idea)}</small>
      <div className="drawer-row">
        <button className="link-btn titles-like" aria-pressed={saved} aria-label={`Save: ${title}`} disabled={busy} onClick={() => onMark(saved ? 'new' : 'saved')}><Heart size={16} aria-hidden fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Saved' : 'Save'}</button>
        <button className="link-btn titles-like" aria-pressed={dismissed} aria-label={`Dismiss: ${title}`} disabled={busy} onClick={() => onMark(dismissed ? 'new' : 'dismissed')}><X size={16} aria-hidden /> {dismissed ? 'Take back' : 'Dismiss'}</button>
        <button className="link-btn titles-like" aria-label={`More like this: ${title}`} disabled={asking} onClick={onLike}><Sparkles size={16} aria-hidden /> More like this</button>
        <a className="titles-like" href={ideaLink('title-generator', about)} aria-label={`Get titles: ${title}`}><Type size={16} aria-hidden /> Get titles</a>
        <a className="titles-like" href={ideaLink('script-writer', about)} aria-label={`Write a script: ${title}`}><FileText size={16} aria-hidden /> Write a script</a>
      </div>
    </li>
  );
}
