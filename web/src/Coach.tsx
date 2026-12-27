import { Check, Copy, FileText, Image, RefreshCw } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Chat, Pick, Turn } from '../../server/coach.ts';
import type { Mode } from '../../server/coach-rules.ts';
import { aiText, isSlow } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { answerText, blocks, stepText } from './coach-text.ts';
import { Box } from './CoachBox.tsx';
import { Proposals, type Decide } from './CoachProposals.tsx';
import { ChatHead, Chats } from './CoachChats.tsx';
import { chatLink } from './route.ts';

const POLL_MS = 2_500, SLOW_MS = 20_000;

/** New Chat: the coach answers questions about my channel from what our server looks up. */
export function Coach({ chat, project, mayAsk }: { chat?: number; project?: number; mayAsk: boolean }) {
  const [changes, setChanges] = useState(0); // of names, projects and links: the list shows them too
  if (!mayAsk) return <p className="notice">The coach answers with the owner's own Claude plan, so only the owner can use this page.</p>;
  return (
    <div className="coach">
      <Conversation key={chat ?? `new in ${project}`} id={chat} project={project} changes={changes} onChange={() => setChanges((n) => n + 1)} />
      <Chats open={chat} changes={changes} onChange={() => setChanges((n) => n + 1)} />
    </div>
  );
}

function Conversation({ id, project, changes, onChange }: { id?: number; project?: number; changes: number; onChange: () => void }) {
  const [chat, setChat] = useState<Chat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(false), [busy, setBusy] = useState(false), [looks, setLooks] = useState(0);
  const lastTurn = useRef<HTMLDivElement>(null);
  const last = chat?.turns.at(-1), open = last?.state === 'thinking', path = '/api/ai/chats/' + id;

  useEffect(() => { if (id) api<Chat>('GET', path).then(setChat, (e: Error) => setError(e.message)); }, [id, changes]);
  // While it thinks, every look also lets our server make the next step.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      api<Chat>('GET', path).then((c) => { setLost(false); setChat(c); }, () => setLost(true)).finally(() => setLooks((n) => n + 1));
    }, lost || isSlow(last!.job) ? SLOW_MS : POLL_MS);
    return () => clearTimeout(timer);
  }, [open, looks, last?.id, last?.askedAt]);
  useEffect(() => { lastTurn.current?.scrollIntoView({ block: 'start' }); }, [last?.id, last?.state]); // a long answer is read from its beginning

  /** Changes the chat on the server and shows what came of it. Null: it didn't work. */
  async function send(to: string, body: object): Promise<Chat | null> {
    if (busy) return null;
    setBusy(true);
    setError(null);
    try {
      const next = await api<Chat>('POST', to, body);
      if (id) setChat(next); else location.hash = chatLink(next.id);
      return next;
    } catch (e) {
      setError((e as Error).message);
      return null;
    } finally { setBusy(false); }
  }
  const ask = (text: string, mode: Mode, picks: Pick[], files: number[]) => send(id ? path : '/api/ai/chats', { text, mode, picks: picks.map((p) => ({ kind: p.kind, id: p.id })), files, ...(id ? {} : { project }) }).then(Boolean);
  const turns = chat?.turns ?? [];
  return (
    <section className={'coach-main' + (id ? '' : ' coach-main--new')} aria-label="Chat">
      {id && !chat && !error && <span className="skeleton drawer-skeleton" aria-label="Loading" />}
      {chat && <ChatHead chat={chat} onChange={onChange} />}
      {turns.length > 0 && <div className="coach-turns" role="log" aria-label="Questions and answers">{turns.map((t, i) => (
        <div key={t.id} ref={i === turns.length - 1 ? lastTurn : undefined}>
          <TurnView turn={t} last={i === turns.length - 1} busy={busy} lost={lost}
            onAgain={() => void send(path + '/again', {})} onDecide={(ids, what) => send(path + '/proposals', { turn: t.id, ids, what }).finally(quotaChanged)}
            onSearch={(allowed) => void send(path + '/searches', { allowed }).then(quotaChanged)} />
        </div>
      ))}</div>}
      {!id && <h2 className="coach-start">Where should we start?</h2>}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {(!id || chat) && <Box isNew={!id} blocked={last?.state === 'asks'} busy={busy} onAsk={ask} onStop={open || last?.state === 'asks' ? () => void send(path + '/stop', {}) : null} />}
    </section>
  );
}

function TurnView({ turn: t, last, busy, lost, onAgain, onDecide, onSearch }: { turn: Turn; last: boolean; busy: boolean; lost: boolean; onAgain: () => void; onDecide: Decide; onSearch: (allowed: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(answerText(t.answer!)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2_000); });
  const finished = t.state !== 'thinking' && t.state !== 'asks';
  return (
    <article className="coach-turn">
      <div className="coach-question">
        {t.picks.length > 0 && <p className="coach-picks">{t.picks.map((p) => <span key={p.id} className="chip">@{p.title ?? `a ${p.kind} from before`}</span>)}</p>}
        {t.files.length > 0 && <p className="coach-picks">{t.files.map((f) => <span key={f.id} className="chip" title={f.kept ? undefined : 'Files are kept for 30 days'}>{f.kind === 'picture' ? <Image size={14} aria-hidden /> : <FileText size={14} aria-hidden />} {f.name}{!f.kept && ' (deleted)'}</span>)}</p>}
        <p>{t.question}</p>
      </div>
      {t.state === 'thinking' && <p className="coach-status" role="status"><span className="coach-pulse" aria-hidden />{lost ? "Can't reach youtubeIQ. Trying again…" : stepText(t, t.job && aiText(t.job))}</p>}
      {t.answer && <div className="coach-answer">{blocks(t.answer.parts).map((b, i) => (Array.isArray(b) ? <ul key={i}>{b.map((p, j) => <li key={j}>{p.text}<Sources from={p.from} turn={t} /></li>)}</ul>
        : b.kind === 'heading' ? <h3 key={i}>{b.text}</h3> : <p key={i}>{b.text}<Sources from={b.from} turn={t} /></p>))}</div>}
      {t.answer && t.answer.left > 0 && <p className="hint">{t.answer.left === 1 ? 'One sentence was' : `${t.answer.left} sentences were`} left out: a number in it was in nothing the coach looked up.</p>}
      {t.answer?.seen && <p className="hint">{t.answer.seen === 1 ? 'One sentence has a number' : `${t.answer.seen} sentences have numbers`} the coach read from your picture. youtubeIQ can't check those: look at the picture yourself.</p>}
      <Proposals proposed={t.proposed} busy={busy} onDecide={onDecide} />
      {t.state === 'failed' && <p className="notice notice--error" role="alert">{t.error}</p>}
      {t.state === 'stopped' && <p className="hint">Stopped.</p>}
      {t.state === 'gone' && <p className="hint">This answer is gone: YouTube's numbers are kept for 30 days, and those of your Analytics only as long as your channel is connected.{last && ' Ask again for today\'s.'}</p>}
      {t.state === 'done' && !t.answer && t.error && <p className="hint">{t.error}</p>}
      {t.used.length > 0 && (
        <div className="coach-used" aria-label="Looked up">
          <span>Looked up:</span>
          <ol>{t.used.map((u) => <li key={u.n}>{u.page ? <a href={u.page} title={u.ok ? undefined : 'It gave nothing just now'}>{u.n}. {u.title}{!u.ok && ' (nothing)'}</a> : <span>{u.n}. {u.title}{!u.ok && ' (deleted)'}</span>}</li>)}</ol>
        </div>
      )}
      {t.state === 'asks' && (
        <div className="card coach-ask" role="group" aria-label="Searches to allow">
          <p><strong>May the coach search YouTube?</strong> It uses {t.wants.length} of today's {t.searchesLeft} searches left:</p>
          <ul>{t.wants.map((w) => <li key={w}>{w}</li>)}</ul>
          <div className="drawer-row"><button className="btn btn--ghost" disabled={busy} onClick={() => onSearch(false)}>Go on without</button><button className="btn btn--primary" disabled={busy || !t.searchesLeft} onClick={() => onSearch(true)}>Search</button></div>
        </div>
      )}
      {finished && (t.answer || last) && (
        <div className="coach-tools">
          {t.answer && <button className="link-btn" onClick={() => void copy()}>{copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? 'Copied' : 'Copy'}</button>}
          {last && <button className="link-btn" disabled={busy} onClick={onAgain}><RefreshCw size={14} aria-hidden /> {t.answer ? 'Answer again' : 'Try again'}</button>}
        </div>
      )}
    </article>
  );
}

const Sources = ({ from, turn }: { from: number[]; turn: Turn }): ReactNode => (from.length > 0 && <sup title={from.map((n) => turn.used[n - 1]?.title).join(', ')}>{from.join(', ')}</sup>);
