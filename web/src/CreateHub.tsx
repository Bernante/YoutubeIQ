import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Compass, Dices, ExternalLink, FileText, Sparkles } from 'lucide-react';
import type { VideoType } from '../../server/ai-tools.ts';
import { MAX_OWN, type Start } from '../../server/blueprint-text.ts';
import type { Blueprint } from '../../server/blueprints.ts';
import type { Hub, HubItem, HubSection } from '../../server/create-hub.ts';
import { isOpen } from './AiJob.tsx';
import { api } from './api.ts';
import { BlueprintPage, openBlueprint } from './Blueprint.tsx';
import { madeFrom, nameOf } from './blueprint-text.ts';
import { blueprintLink } from './route.ts';
import { Switch } from './TitleGenerator.tsx';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';

const PAGE = 20;

/** What my next video could be about, by where it comes from; a click makes a plan of it. `blueprint`: the plan that is open. */
export function CreateHub({ blueprint, mayAsk }: { blueprint?: number; mayAsk: boolean }) {
  if (!mayAsk) return <p className="notice">The plans are written with the owner's own Claude plan, so only the owner can use this page.</p>;
  return blueprint ? <BlueprintPage key={blueprint} id={blueprint} /> : <Sections />;
}

function Sections() {
  const { data: hub, error } = useApi<Hub>('/api/ai/create');
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  function ask(start: Start & { type?: VideoType }) {
    if (asking) return;
    setAsking(true);
    setFailed(null);
    openBlueprint(start).catch((e: Error) => { setFailed(e.message); setAsking(false); });
  }
  const [first, rest] = [hub?.sections.filter((s) => s.id === 'topic-of-the-day') ?? [], hub?.sections.filter((s) => s.id !== 'topic-of-the-day') ?? []];
  const section = (s: HubSection) => <Section key={s.id} section={s} asking={asking} onAsk={ask} />;
  return (
    <div className="titles-page create-page">
      <p className="hint">Preview lets the AI, normally Claude on your laptop, plan the whole video: titles, hook, outline, description, tags and a thumbnail idea. It costs up to 5 YouTube units and no search. Nothing is published.</p>
      {failed && <p className="notice notice--error create-failed" role="alert">{failed}</p>}
      {first.map(section)}
      <OwnIdea topics={hub?.topics ?? []} usual={hub?.usual} asking={asking} onAsk={ask} />
      {error ? <p className="notice notice--error" role="alert">Couldn't load the topics: {error}</p> : !hub && <span className="skeleton drawer-skeleton" aria-label="Loading" />}
      {rest.map(section)}
      <Blueprints />
      {hub && hub.hidden.length > 0 && (
        <details className="ideas-rule">
          <summary>Not shown now: {hub.hidden.length} section{hub.hidden.length === 1 ? '' : 's'} without anything to show</summary>
          {hub.hidden.map(({ title, why }) => <p key={title} className="hint">{title}: {why}</p>)}
        </details>
      )}
    </div>
  );
}

type Asks = { asking: boolean; onAsk: (start: Start & { type?: VideoType }) => void };

function OwnIdea({ topics, usual = 'long', asking, onAsk }: { topics: string[]; usual?: VideoType } & Asks) {
  const [idea, setIdea] = useState(''), [picked, setType] = useState<VideoType | null>(null), type = picked ?? usual, typed = idea.trim();
  const send = (e: FormEvent) => { e.preventDefault(); if (typed) onAsk({ kind: 'own', text: typed, type }); };
  return (
    <form className="card titles-form" onSubmit={send} aria-label="Start From Your Idea">
      <h2>Start From Your Idea</h2>
      <label className="field">What is the video about?
        <textarea rows={2} maxLength={MAX_OWN} value={idea} onChange={(e) => setIdea(e.target.value)} placeholder="Connect an AI agent to my email" />
      </label>
      <div className="titles-switches">
        <Switch label="Kind of video" value={type} options={[['long', 'Long-form'], ['short', 'Shorts']]} onChange={setType} />
        <div className="drawer-row">
          {topics.length > 0 && <button type="button" className="btn btn--ghost" disabled={asking} title={`One of your topics: ${topics.join(', ')}`} onClick={() => onAsk({ kind: 'topic', type })}><Dices size={16} aria-hidden /> Surprise me</button>}
          <button className="btn btn--primary" disabled={!typed || asking}><Sparkles size={16} aria-hidden /> {asking ? 'Asking…' : 'Make a blueprint'}</button>
        </div>
      </div>
      <p className="hint">{topics.length ? `“Surprise me” takes your topics in turn: ${topics.join(', ')}.` : <>Pick topics on <a href="#/research/for-you">Research</a> to get “Surprise me” here.</>}</p>
    </form>
  );
}

function Section({ section: { id, title, source, items }, ...asks }: { section: HubSection } & Asks) {
  return (
    <section aria-label={title}>
      <div><h2 className="section-title">{title}</h2><p className="hint">{source}</p></div>
      <ul className={'create-cards' + (id === 'topic-of-the-day' ? ' create-cards--one' : '')}>{items.map((item) => <Card key={item.start.id ?? item.start.text} item={item} {...asks} />)}</ul>
    </section>
  );
}

function Card({ item: { start, title, detail, link, thumbnail, blueprint }, asking, onAsk }: { item: HubItem } & Asks) {
  return (
    <li>
      {thumbnail && <img src={thumbnail} alt="" loading="lazy" />}
      <strong title={title}>{title}</strong>
      <small>{detail}</small>
      <div className="drawer-row">
        {link && <a href={link} target="_blank" rel="noreferrer" aria-label={`Open on YouTube: ${title}`}><ExternalLink size={14} aria-hidden /> YouTube</a>}
        {blueprint ? <a className="btn btn--ghost" href={blueprintLink(blueprint)} aria-label={`Open the blueprint: ${title}`}>Open blueprint</a>
          : <button className="btn btn--primary" disabled={asking} aria-label={`Preview: ${title}`} onClick={() => onAsk(start)}>Preview</button>}
      </div>
    </li>
  );
}

function Blueprints() {
  const [list, setList] = useState<{ blueprints: Blueprint[]; more: boolean } | null>(null);
  const [lost, setLost] = useState<string | null>(null);
  const show = useRef(PAGE);
  const load = () => api<{ blueprints: Blueprint[]; more: boolean }>('GET', '/api/ai/blueprints?show=' + show.current).then((l) => { setList(l); setLost(null); }, (e: Error) => setLost(e.message));
  useEffect(() => { void load(); }, []);
  const state = (b: Blueprint) => (b.content ? '' : isOpen(b.job) ? ' · waits for the AI' : ' · not made');
  return (
    <section aria-label="Your blueprints">
      <h2 className="section-title">Your blueprints</h2>
      {lost && <p className="notice notice--error" role="alert">Couldn't load your blueprints: {lost} <button className="link-btn" onClick={() => void load()}>Try again</button></p>}
      {!list ? !lost && <span className="skeleton drawer-skeleton" aria-label="Loading" />
        : !list.blueprints.length ? <div className="empty"><Compass size={32} aria-hidden /><p>No blueprints yet. Every plan you make stays here, and you can edit it.</p></div>
        : <ul className="idea-list">{list.blueprints.map((b) => <li key={b.id}><a className="create-plan" href={blueprintLink(b.id)}><FileText size={16} aria-hidden /> <strong>{nameOf(b)}</strong></a><small>{madeFrom(b)} · {b.type === 'short' ? 'Shorts' : 'Long-form'} · {ago(b.madeAt)}{state(b)}</small></li>)}</ul>}
      {list?.more && <button className="btn btn--ghost" onClick={() => { show.current += PAGE; void load(); }}>Show older ones</button>}
    </section>
  );
}
