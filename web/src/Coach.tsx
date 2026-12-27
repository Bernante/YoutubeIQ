import { ArrowUp, AtSign, Brain, Check, Copy, History, MessageSquarePlus, RefreshCw, Square, Trash2, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { Chat, ChatRow, Pick, PickOption, Turn } from '../../server/coach.ts';
import { MAX_ASK, MAX_PICKS, type Mode } from '../../server/coach-rules.ts';
import { aiText, isSlow } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { answerText, atWord, blocks, MODE_TEXT, STARTERS, stepText } from './coach-text.ts';
import { chatLink } from './route.ts';
import { ago } from './video.tsx';

const PAGE = 30;
const POLL_MS = 2_500, SLOW_MS = 20_000;

/** New Chat: the coach answers questions about my channel from what our server looks up. */
export function Coach({ chat, mayAsk }: { chat?: number; mayAsk: boolean }) {
  if (!mayAsk) return <p className="notice">The coach answers with the owner's own Claude plan, so only the owner can use this page.</p>;
  return (
    <div className="coach">
      <Conversation key={chat ?? 'new'} id={chat} />
      <Chats open={chat} />
    </div>
  );
}

function Conversation({ id }: { id?: number }) {
  const [chat, setChat] = useState<Chat | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lost, setLost] = useState(false), [busy, setBusy] = useState(false), [looks, setLooks] = useState(0);
  const lastTurn = useRef<HTMLDivElement>(null);
  const last = chat?.turns.at(-1), open = last?.state === 'thinking', path = '/api/ai/chats/' + id;

  useEffect(() => { if (id) api<Chat>('GET', path).then(setChat, (e: Error) => setError(e.message)); }, [id]);
  // While it thinks, every look also lets our server make the next step.
  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      api<Chat>('GET', path).then((c) => { setLost(false); setChat(c); }, () => setLost(true)).finally(() => setLooks((n) => n + 1));
    }, lost || isSlow(last!.job) ? SLOW_MS : POLL_MS);
    return () => clearTimeout(timer);
  }, [open, looks, last?.id, last?.askedAt]);
  useEffect(() => { lastTurn.current?.scrollIntoView({ block: 'start' }); }, [last?.id, last?.state]); // a long answer is read from its beginning

  /** Changes the chat on the server and shows what came of it. True: it worked. */
  async function send(to: string, body: object): Promise<boolean> {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      const next = await api<Chat>('POST', to, body);
      if (id) setChat(next); else location.hash = chatLink(next.id);
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally { setBusy(false); }
  }
  const ask = (text: string, mode: Mode, picks: Pick[]) => send(id ? path : '/api/ai/chats', { text, mode, picks: picks.map((p) => ({ kind: p.kind, id: p.id })) });
  const turns = chat?.turns ?? [];
  return (
    <section className={'coach-main' + (id ? '' : ' coach-main--new')} aria-label="Chat">
      {id && !chat && !error && <span className="skeleton drawer-skeleton" aria-label="Loading" />}
      {turns.length > 0 && <div className="coach-turns" role="log" aria-label="Questions and answers">{turns.map((t, i) => (
        <div key={t.id} ref={i === turns.length - 1 ? lastTurn : undefined}>
          <TurnView turn={t} last={i === turns.length - 1} busy={busy} lost={lost}
            onAgain={() => void send(path + '/again', {})} onSearch={(allowed) => void send(path + '/searches', { allowed }).then(quotaChanged)} />
        </div>
      ))}</div>}
      {!id && <h2 className="coach-start">Where should we start?</h2>}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {(!id || chat) && <Box isNew={!id} blocked={last?.state === 'asks'} busy={busy} onAsk={ask} onStop={open || last?.state === 'asks' ? () => void send(path + '/stop', {}) : null} />}
    </section>
  );
}

function TurnView({ turn: t, last, busy, lost, onAgain, onSearch }: { turn: Turn; last: boolean; busy: boolean; lost: boolean; onAgain: () => void; onSearch: (allowed: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  const copy = () => navigator.clipboard.writeText(answerText(t.answer!)).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2_000); });
  const finished = t.state !== 'thinking' && t.state !== 'asks';
  return (
    <article className="coach-turn">
      <div className="coach-question">
        {t.picks.length > 0 && <p className="coach-picks">{t.picks.map((p) => <span key={p.id} className="chip">@{p.title ?? `a ${p.kind} from before`}</span>)}</p>}
        <p>{t.question}</p>
      </div>
      {t.state === 'thinking' && <p className="coach-status" role="status"><span className="coach-pulse" aria-hidden />{lost ? "Can't reach youtubeIQ. Trying again…" : stepText(t, t.job && aiText(t.job))}</p>}
      {t.answer && <div className="coach-answer">{blocks(t.answer.parts).map((b, i) => (Array.isArray(b) ? <ul key={i}>{b.map((p, j) => <li key={j}>{p.text}<Sources from={p.from} turn={t} /></li>)}</ul>
        : b.kind === 'heading' ? <h3 key={i}>{b.text}</h3> : <p key={i}>{b.text}<Sources from={b.from} turn={t} /></p>))}</div>}
      {t.answer && t.answer.left > 0 && <p className="hint">{t.answer.left === 1 ? 'One sentence was' : `${t.answer.left} sentences were`} left out: a number in it was in nothing the coach looked up.</p>}
      {t.state === 'failed' && <p className="notice notice--error" role="alert">{t.error}</p>}
      {t.state === 'stopped' && <p className="hint">Stopped.</p>}
      {t.state === 'gone' && <p className="hint">This answer is gone: YouTube's numbers are kept for 30 days, and those of your Analytics only as long as your channel is connected.{last && ' Ask again for today\'s.'}</p>}
      {t.state === 'done' && !t.answer && t.error && <p className="hint">{t.error}</p>}
      {t.used.length > 0 && (
        <div className="coach-used" aria-label="Looked up">
          <span>Looked up:</span>
          <ol>{t.used.map((u) => <li key={u.n}><a href={u.page} title={u.ok ? undefined : 'It gave nothing just now'}>{u.n}. {u.title}{!u.ok && ' (nothing)'}</a></li>)}</ol>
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

function Box({ isNew, blocked, busy, onAsk, onStop }: { isNew: boolean; blocked: boolean; busy: boolean; onAsk: (text: string, mode: Mode, picks: Pick[]) => Promise<boolean>; onStop: (() => void) | null }) {
  const [text, setText] = useState(''), [mode, setMode] = useState<Mode>('regular'), [picks, setPicks] = useState<Pick[]>([]);
  const [word, setWord] = useState<{ from: number; to: number; q: string } | null>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const typed = text.trim(), can = Boolean(typed) && !busy && !onStop;
  const send = (e?: FormEvent) => { e?.preventDefault(); if (can) void onAsk(typed, mode, picks).then((ok) => { if (ok) { setText(''); setPicks([]); setWord(null); } }); };
  function change(value: string, at: number) { setText(value); setWord(picks.length < MAX_PICKS ? atWord(value, at) : null); }
  /** Puts an @ where the cursor is, so the list opens. */
  function openList() {
    const f = field.current!, at = f.selectionStart, gap = at > 0 && !/\s/.test(text[at - 1]) ? ' ' : '';
    const value = text.slice(0, at) + gap + '@' + text.slice(at);
    change(value, at + gap.length + 1);
    f.focus();
    requestAnimationFrame(() => f.setSelectionRange(at + gap.length + 1, at + gap.length + 1));
  }
  function pick(o: PickOption) {
    setPicks((had) => (had.some((p) => p.id === o.id) ? had : [...had, { kind: o.kind, id: o.id, title: o.title }]));
    if (word) setText((t) => t.slice(0, word.from) + t.slice(word.to));
    setWord(null);
    field.current?.focus();
  }
  const keys = (e: KeyboardEvent) => {
    const first = word && field.current!.form!.querySelector<HTMLButtonElement>('.coach-options li button');
    if (e.key === 'ArrowDown' && first) { e.preventDefault(); first.focus(); }
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (first) first.click(); else send(); }
  };
  function begin({ text, send: now }: (typeof STARTERS)[number]) {
    if (now) return void onAsk(text, mode, picks);
    change(text, text.length);
    field.current?.focus();
  }
  return (
    <div className="coach-foot">
      <form className="coach-box" onSubmit={send} onKeyDown={(e) => { if (e.key === 'Escape' && word) { setWord(null); field.current?.focus(); } }} aria-label="Ask the coach">
        {word && <Options q={word.q} onPick={pick} onClose={() => setWord(null)} />}
        {picks.length > 0 && <p className="coach-picks">{picks.map((p) => <button key={p.id} type="button" className="chip" aria-label={`Remove ${p.title}`} onClick={() => setPicks((had) => had.filter((x) => x.id !== p.id))}>@{p.title} <X size={14} aria-hidden /></button>)}</p>}
        <textarea ref={field} rows={2} maxLength={MAX_ASK} value={text} aria-label="Your question" placeholder="Ask about your channel. Type @ to pick a video or channel." onKeyDown={keys}
          onChange={(e) => change(e.target.value, e.target.selectionStart)} />
        <div className="coach-row">
          <button type="button" className="coach-round" aria-label="Pick a video or channel" title="Pick a video or channel" disabled={picks.length >= MAX_PICKS} onClick={openList}><AtSign size={18} aria-hidden /></button>
          <div className="coach-modes" role="group" aria-label="How the coach thinks">
            {(['regular', 'deep'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} title={MODE_TEXT[m].hint} onClick={() => setMode(m)}>{m === 'deep' ? <Brain size={16} aria-hidden /> : <Zap size={16} aria-hidden />} {MODE_TEXT[m].name}</button>)}
          </div>
          {onStop ? <button key="stop" type="button" className="coach-round coach-round--main" aria-label="Stop" title="Stop" disabled={busy} onClick={onStop}><Square size={14} fill="currentColor" aria-hidden /></button>
            : <button key="send" className="coach-round coach-round--main" aria-label="Send" title="Send" disabled={!can}><ArrowUp size={18} aria-hidden /></button>}
        </div>
      </form>
      {blocked && <p className="hint">Say above whether it may search, or stop it.</p>}
      {isNew && <ul className="coach-starters">{STARTERS.map((s) => <li key={s.name}><button disabled={busy} onClick={() => begin(s)}><s.icon size={16} aria-hidden /><strong>{s.name}</strong><span>{s.text}</span></button></li>)}</ul>}
      {isNew && <p className="hint">{MODE_TEXT[mode].hint} The answer comes from the AI, normally Claude on your laptop, and what youtubeIQ looks up. It changes nothing on YouTube, and asks before it spends a search.</p>}
    </div>
  );
}

/** The list behind @. */
function Options({ q, onPick, onClose }: { q: string; onPick: (o: PickOption) => void; onClose: () => void }) {
  const [found, setFound] = useState<PickOption[] | null>(null), [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const ctrl = new AbortController(), timer = setTimeout(() => {
      api<{ options: PickOption[] }>('GET', '/api/ai/chats/picks?q=' + encodeURIComponent(q), undefined, ctrl.signal).then((r) => { setFound(r.options); setError(null); }, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    }, 200);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [q]);
  return (
    <div className="coach-options" role="group" aria-label="Videos and channels">
      <div className="coach-options-head"><small>{q ? `Matches for “${q}”` : 'Pick a video or channel'}</small><button type="button" className="link-btn" onClick={onClose}>Close</button></div>
      {error ? <p className="notice notice--error" role="alert">Couldn't load the list: {error}</p> : !found ? <span className="skeleton" aria-label="Loading" /> : !found.length ? <p className="hint">Nothing with these words among your videos, competitors and their videos.</p>
        : <ul>{found.map((o) => <li key={o.kind + o.id}><button type="button" onClick={() => onPick(o)}><strong>{o.title}</strong><small>{o.detail}</small></button></li>)}</ul>}
    </div>
  );
}

function Chats({ open }: { open?: number }) {
  const [list, setList] = useState<{ chats: ChatRow[]; more: boolean } | null>(null), [error, setError] = useState<string | null>(null);
  const show = useRef(PAGE);
  const load = () => api<{ chats: ChatRow[]; more: boolean }>('GET', '/api/ai/chats?show=' + show.current).then((l) => { setList(l); setError(null); }, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, [open]);
  async function remove({ id, title }: ChatRow) {
    if (!confirm(`Delete the chat “${title}”? This can't be undone.`)) return;
    try {
      await api('DELETE', '/api/ai/chats/' + id);
      if (id === open) location.hash = '#/chat';
      void load();
    } catch (e) { setError((e as Error).message); }
  }
  return (
    <aside className="coach-chats" aria-label="Your chats">
      <div className="coach-chats-head"><h2><History size={16} aria-hidden /> Your chats</h2>{open && <a className="link-btn" href="#/chat"><MessageSquarePlus size={14} aria-hidden /> New chat</a>}</div>
      {error && <p className="notice notice--error" role="alert">{error} <button className="link-btn" onClick={() => void load()}>Try again</button></p>}
      {list && !list.chats.length && <p className="hint">No chats yet. Your questions stay here, answers for 30 days.</p>}
      {list && list.chats.length > 0 && <ul>{list.chats.map((c) => (
        <li key={c.id} className={c.id === open ? 'is-open' : ''}>
          <a href={chatLink(c.id)} aria-current={c.id === open ? 'page' : undefined}><span>{c.title}</span><small>{ago(c.usedAt)}</small></a>
          <button aria-label={`Delete the chat: ${c.title}`} title="Delete" onClick={() => void remove(c)}><Trash2 size={16} aria-hidden /></button>
        </li>))}</ul>}
      {list?.more && <button className="btn btn--ghost" onClick={() => { show.current += PAGE; void load(); }}>Show older ones</button>}
    </aside>
  );
}
