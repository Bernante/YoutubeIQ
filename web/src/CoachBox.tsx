import { ArrowUp, AtSign, Brain, FileText, Image, Mic, Paperclip, Square, X, Zap } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { ChatFile } from '../../server/coach-files.ts';
import { MAX_ASK, MAX_FILES, MAX_PICKS, type Mode } from '../../server/coach-rules.ts';
import type { Pick, PickOption } from '../../server/coach.ts';
import { api } from './api.ts';
import { atWord, MODE_TEXT, STARTERS } from './coach-text.ts';
import { ACCEPT, readFile } from './read-file.ts';
import { canDictate, useDictation } from './use-dictation.ts';

/** Where I type a question: with videos and channels (@), files, or my voice. */
export function Box({ isNew, blocked, busy, onAsk, onStop }: { isNew: boolean; blocked: boolean; busy: boolean; onAsk: (text: string, mode: Mode, picks: Pick[], files: number[]) => Promise<boolean>; onStop: (() => void) | null }) {
  const [text, setText] = useState(''), [mode, setMode] = useState<Mode>('regular'), [picks, setPicks] = useState<Pick[]>([]);
  const [word, setWord] = useState<{ from: number; to: number; q: string } | null>(null);
  const [files, setFiles] = useState<ChatFile[]>([]), [reading, setReading] = useState(0), [problem, setProblem] = useState<string | null>(null);
  const field = useRef<HTMLTextAreaElement>(null), picker = useRef<HTMLInputElement>(null);
  const voice = useDictation((said) => setText((t) => (t + (t && !/\s$/.test(t) ? ' ' : '') + said).slice(0, MAX_ASK)));
  const typed = text.trim(), can = Boolean(typed) && !busy && !onStop && !reading && !voice.on;
  const send = (e?: FormEvent) => { e?.preventDefault(); if (!can) return;
    void onAsk(typed, mode, picks, files.map((f) => f.id)).then((ok) => { if (ok) { setText(''); setPicks([]); setFiles([]); setWord(null); setProblem(null); } });
  };
  /** Reads files here and sends what is in them, one after the other. */
  async function attach(chosen: File[]) {
    const room = MAX_FILES - files.length;
    setProblem(chosen.length > room ? `At most ${MAX_FILES} files with one question.` : null);
    setReading((n) => n + 1);
    for (const file of chosen.slice(0, room)) {
      try {
        const added = await api<ChatFile>('POST', '/api/ai/chat-files', await readFile(file));
        setFiles((had) => [...had, added]);
      } catch (e) { setProblem(`${file.name}: ${(e as Error).message}`); }
    }
    setReading((n) => n - 1);
  }
  function drop(id: number) {
    setFiles((had) => had.filter((f) => f.id !== id));
    api('DELETE', '/api/ai/chat-files/' + id).catch(() => {}); // else it goes by itself the next day
  }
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
    if (now) return void onAsk(text, mode, picks, files.map((f) => f.id));
    change(text, text.length);
    field.current?.focus();
  }
  return (
    <div className="coach-foot">
      <form className="coach-box" onSubmit={send} onKeyDown={(e) => { if (e.key === 'Escape' && word) { setWord(null); field.current?.focus(); } }} aria-label="Ask the coach">
        {word && <Options q={word.q} onPick={pick} onClose={() => setWord(null)} />}
        {picks.length > 0 && <p className="coach-picks">{picks.map((p) => <button key={p.id} type="button" className="chip" aria-label={`Remove ${p.title}`} onClick={() => setPicks((had) => had.filter((x) => x.id !== p.id))}>@{p.title} <X size={14} aria-hidden /></button>)}</p>}
        {(files.length > 0 || reading > 0) && <p className="coach-picks">{files.map((f) => <button key={f.id} type="button" className="chip" aria-label={`Remove ${f.name}`} title={f.cut ? 'Only the beginning of this file is read: it is very long' : undefined} onClick={() => drop(f.id)}>
          {f.kind === 'picture' ? <Image size={14} aria-hidden /> : <FileText size={14} aria-hidden />} {f.name}{f.cut && ' (beginning)'} <X size={14} aria-hidden /></button>)}{reading > 0 && <span className="hint" role="status">Reading the file…</span>}</p>}
        <textarea ref={field} rows={2} maxLength={MAX_ASK} value={text} aria-label="Your question" placeholder="Ask about your channel. Type @ to pick a video or channel." onKeyDown={keys}
          onChange={(e) => change(e.target.value, e.target.selectionStart)} />
        {voice.on && <p className="hint" role="status">Listening… {voice.hearing || 'Click the microphone again when you are done.'}</p>}
        <input ref={picker} type="file" multiple hidden accept={ACCEPT} onChange={(e) => { void attach([...e.target.files!]); e.target.value = ''; }} />
        <div className="coach-row">
          <button type="button" className="coach-round" aria-label="Attach files" title="Attach text, PDF, Word, Excel or pictures, up to 20 MB each" disabled={files.length >= MAX_FILES || reading > 0} onClick={() => picker.current!.click()}><Paperclip size={18} aria-hidden /></button>
          <button type="button" className="coach-round" aria-label="Pick a video or channel" title="Pick a video or channel" disabled={picks.length >= MAX_PICKS} onClick={openList}><AtSign size={18} aria-hidden /></button>
          <div className="coach-modes" role="group" aria-label="How the coach thinks">
            {(['regular', 'deep'] as const).map((m) => <button key={m} type="button" aria-pressed={mode === m} title={MODE_TEXT[m].hint} onClick={() => setMode(m)}>{m === 'deep' ? <Brain size={16} aria-hidden /> : <Zap size={16} aria-hidden />} {MODE_TEXT[m].name}</button>)}
          </div>
          {canDictate && <button type="button" className="coach-round coach-mic" aria-pressed={voice.on} aria-label="Dictate" title="Dictate. Your browser turns speech into text, in most browsers on its maker's servers" onClick={voice.on ? voice.stop : voice.start}><Mic size={18} aria-hidden /></button>}
          {onStop ? <button key="stop" type="button" className="coach-round coach-round--main" aria-label="Stop" title="Stop" disabled={busy} onClick={onStop}><Square size={14} fill="currentColor" aria-hidden /></button>
            : <button key="send" className="coach-round coach-round--main" aria-label="Send" title="Send" disabled={!can}><ArrowUp size={18} aria-hidden /></button>}
        </div>
      </form>
      {(problem ?? voice.error) && <p className="notice notice--error" role="alert">{problem ?? voice.error}</p>}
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
