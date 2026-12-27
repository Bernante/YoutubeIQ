import { ChevronRight, Copy, Folder, FolderPlus, History, MessageSquarePlus, Pencil, Search, Share2, Trash2, WandSparkles, X } from 'lucide-react';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import type { Project } from '../../server/coach-shelf.ts';
import type { Chat, ChatRow } from '../../server/coach.ts';
import { api } from './api.ts';
import { SkillsDialog } from './CoachSkills.tsx';
import { chatLink, newChatLink } from './route.ts';
import { ago } from './video.tsx';

const PAGE = 30, MAX_NAME = 80;
type Page = { chats: ChatRow[]; more: boolean };

/** A window over the page. `children` gets how to close it. */
export function Dialog({ title, className = 'dialog--small', mayClose, onClose, children }: { title: string; className?: string; mayClose?: () => boolean; onClose: () => void; children: (close: () => void) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const close = () => { if (!mayClose || mayClose()) ref.current?.close(); };
  return (
    <dialog ref={ref} className={'dialog coach-dialog ' + className} aria-label={title} onClose={onClose} onCancel={(e) => { if (mayClose && !mayClose()) e.preventDefault(); }}>
      <header className="dialog-head"><h2>{title}</h2><button className="round-btn round-btn--32" onClick={close} aria-label="Close"><X size={18} aria-hidden /></button></header>
      {children(() => ref.current?.close())}
    </dialog>
  );
}

/** Asks for a name; `onSave` throws when the server says no. */
function NameDialog({ title, name, onSave, onClose }: { title: string; name: string; onSave: (name: string) => Promise<unknown>; onClose: () => void }) {
  const [value, setValue] = useState(name), [error, setError] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const save = async (e: FormEvent, close: () => void) => {
    e.preventDefault();
    setBusy(true);
    try { await onSave(value); close(); } catch (err) { setError((err as Error).message); setBusy(false); }
  };
  return (
    <Dialog title={title} onClose={onClose}>{(close) => (
      <form onSubmit={(e) => void save(e, close)}>
        <label className="field">Name<input value={value} maxLength={MAX_NAME} autoFocus onChange={(e) => setValue(e.target.value)} /></label>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="drawer-row"><button type="button" className="btn btn--ghost" onClick={close}>Cancel</button><button className="btn btn--primary" disabled={busy || !value.trim()}>Save</button></div>
      </form>)}
    </Dialog>
  );
}

const loadProjects = () => api<{ projects: Project[] }>('GET', '/api/ai/chat-projects').then((r) => r.projects);

/** Over an open chat: its name, its project and its public link. */
export function ChatHead({ chat, onChange }: { chat: Chat; onChange: () => void }) {
  const [projects, setProjects] = useState<Project[]>([]), [open, setOpen] = useState<'name' | 'share' | null>(null), [error, setError] = useState<string | null>(null);
  useEffect(() => { loadProjects().then(setProjects, () => {}); }, [chat.projectId]);
  const change = (body: object) => api('POST', `/api/ai/chats/${chat.id}/details`, body).then(() => { setError(null); onChange(); });
  return (
    <header className="coach-head">
      <h2>{chat.title}</h2>
      <div className="coach-head-tools">
        <label className="chip chip--outline"><Folder size={14} aria-hidden /><select value={chat.projectId ?? ''} aria-label="Project of this chat" onFocus={() => loadProjects().then(setProjects, () => {})}
          onChange={(e) => change({ project: e.target.value ? Number(e.target.value) : null }).catch((err: Error) => setError(err.message))}>
          <option value="">No project</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select></label>
        <button className="chip chip--outline" onClick={() => setOpen('name')}><Pencil size={14} aria-hidden /> Rename</button>
        <button className={'chip chip--outline' + (chat.share ? ' on' : '')} onClick={() => setOpen('share')}><Share2 size={14} aria-hidden /> {chat.share ? 'Shared' : 'Share'}</button>
      </div>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {open === 'name' && <NameDialog title="Rename this chat" name={chat.title} onSave={(title) => change({ title })} onClose={() => setOpen(null)} />}
      {open === 'share' && <ShareDialog chat={chat} onChange={onChange} onClose={() => setOpen(null)} />}
    </header>
  );
}

function ShareDialog({ chat, onChange, onClose }: { chat: Chat; onChange: () => void; onClose: () => void }) {
  const { share, privateAnswers } = chat, link = share && `${location.origin}/shared/${share.token}`;
  const [withPrivate, setPrivate] = useState(share?.private ?? false), [busy, setBusy] = useState(false), [said, setSaid] = useState<string | null>(null), [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  async function send(method: 'POST' | 'DELETE', done: string) {
    setBusy(true);
    setSaid(null);
    try { await api(method, `/api/ai/chats/${chat.id}/share`, method === 'POST' ? { private: withPrivate } : undefined); setError(null); setSaid(done); onChange(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const copy = () => { field.current!.select(); navigator.clipboard.writeText(link!).then(() => setSaid('The link is copied.'), () => setSaid('Press Ctrl + C to copy the link.')); };
  const outdated = share && (share.newer > 0 || (privateAnswers > 0 && withPrivate !== share.private));
  return (
    <Dialog title="Share this chat" onClose={onClose}>{() => (
      <>
        <p>{share ? 'Anybody with this link can read this chat, without an account.' : 'This makes a link to a page anybody can read without an account.'} It shows your questions, the videos and channels you picked, and the answers, as they are now. It does not show your files, your other chats or anything else of youtubeIQ.</p>
        {privateAnswers > 0 && (
          <div className="notice coach-private">
            <p><strong>{privateAnswers === 1 ? 'One answer here holds' : `${privateAnswers} answers here hold`} private numbers of your channel</strong> that only your Google connection gives, such as watch time or search terms. Without your yes the link leaves {privateAnswers === 1 ? 'that question and answer' : 'those questions and answers'} out.</p>
            <label><input type="checkbox" checked={withPrivate} disabled={busy} onChange={(e) => setPrivate(e.target.checked)} /> Show my private numbers to everybody with the link</label>
          </div>
        )}
        {link && <div className="coach-link"><input ref={field} readOnly value={link} aria-label="Public link" onFocus={(e) => e.target.select()} /><button className="btn btn--primary" onClick={copy}><Copy size={16} aria-hidden /> Copy</button></div>}
        {share && share.newer > 0 && <p className="hint">{share.newer === 1 ? 'Your newest question is' : `Your ${share.newer} newest questions are`} not on that page yet.</p>}
        {said && <p className="hint" role="status">{said}</p>}
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="drawer-row">
          {share ? <button className="btn btn--ghost btn--danger" disabled={busy} onClick={() => void send('DELETE', 'The link is switched off. It shows nothing any more.')}>Switch off</button> : null}
          {link && <a className="btn btn--ghost" href={link} target="_blank" rel="noreferrer">Open</a>}
          {(!share || outdated) && <button className="btn btn--primary" disabled={busy} onClick={() => void send('POST', share ? 'The page is up to date.' : 'The link is ready.')}>{share ? 'Update the page' : 'Make a link'}</button>}
        </div>
      </>)}
    </Dialog>
  );
}

/** Chats of one place in the list, with older ones on a click. */
function ChatList({ query, open, changes, empty, onRemove, onError }: { query: string; open?: number; changes: number; empty: string; onRemove: (c: ChatRow) => void; onError: (message: string | null) => void }) {
  const [list, setList] = useState<Page | null>(null), [show, setShow] = useState(PAGE);
  useEffect(() => {
    const ctrl = new AbortController();
    api<Page>('GET', `/api/ai/chats?show=${show}&${query}`, undefined, ctrl.signal).then((l) => { setList(l); onError(null); }, (e: Error) => { if (e.name !== 'AbortError') onError(e.message); });
    return () => ctrl.abort();
  }, [query, open, changes, show]);
  if (!list) return null;
  if (!list.chats.length) return <p className="hint">{empty}</p>;
  return (
    <>
      <ul>{list.chats.map((c) => (
        <li key={c.id} className={c.id === open ? 'is-open' : ''}>
          <a href={chatLink(c.id)} aria-current={c.id === open ? 'page' : undefined}><span>{c.title}</span><small>{ago(c.usedAt)}{c.shared && ', shared'}</small></a>
          <button aria-label={`Delete the chat: ${c.title}`} title="Delete" onClick={() => onRemove(c)}><Trash2 size={16} aria-hidden /></button>
        </li>))}</ul>
      {list.more && <button className="btn btn--ghost" onClick={() => setShow(show + PAGE)}>Show older ones</button>}
    </>
  );
}

/** My chats: search, projects, and the recent ones in none. */
export function Chats({ open, changes, onChange }: { open?: number; changes: number; onChange: () => void }) {
  const [projects, setProjects] = useState<Project[] | null>(null), [unfolded, setUnfolded] = useState<number[]>([]), [error, setError] = useState<string | null>(null);
  const [typed, setTyped] = useState(''), [q, setQ] = useState(''), [naming, setNaming] = useState<Project | 'new' | null>(null), [skills, setSkills] = useState(false);
  useEffect(() => { loadProjects().then(setProjects, (e: Error) => setError(e.message)); }, [open, changes]);
  useEffect(() => { const timer = setTimeout(() => setQ(typed.trim()), 250); return () => clearTimeout(timer); }, [typed]);
  const act = (work: Promise<unknown>) => work.then(onChange, (e: Error) => setError(e.message));

  function remove({ id, title, shared }: ChatRow) {
    if (!confirm(`Delete the chat “${title}”${shared ? ', with its public link' : ''}? This can't be undone.`)) return;
    void act(api('DELETE', '/api/ai/chats/' + id).then(() => { if (id === open) location.hash = '#/chat'; }));
  }
  function removeProject({ id, name, chats }: Project) {
    if (confirm(`Delete the project “${name}”? ${chats ? 'Its chats stay, under Recents.' : ''}`)) void act(api('DELETE', '/api/ai/chat-projects/' + id));
  }
  const place = { open, changes, onRemove: remove, onError: setError };
  return (
    <aside className="coach-chats" aria-label="Your chats">
      <div className="coach-chats-head"><a className="link-btn" href={newChatLink()}><MessageSquarePlus size={16} aria-hidden /> New chat</a><button className="link-btn" onClick={() => setSkills(true)}><WandSparkles size={16} aria-hidden /> My skills</button></div>
      <label className="coach-search"><Search size={16} aria-hidden /><input type="search" value={typed} maxLength={100} placeholder="Search your chats" aria-label="Search your chats" onChange={(e) => setTyped(e.target.value)} /></label>
      {error && <p className="notice notice--error" role="alert">{error} <button className="link-btn" onClick={onChange}>Try again</button></p>}
      {q ? <section aria-label="Found"><h2>Found</h2><ChatList key={q} {...place} query={'q=' + encodeURIComponent(q)} empty={`No chat with “${q}” in its name, a question or an answer.`} /></section> : (
        <>
          <section aria-label="Projects">
            <div className="coach-chats-head"><h2><Folder size={16} aria-hidden /> Projects</h2><button className="round-btn round-btn--32" aria-label="New project" title="New project" onClick={() => setNaming('new')}><FolderPlus size={16} aria-hidden /></button></div>
            {projects && !projects.length && <p className="hint">A project keeps chats about one thing together.</p>}
            {projects && projects.length > 0 && <ul>{projects.map((p) => {
              const isOpen = unfolded.includes(p.id);
              return (
                <li key={p.id} className="coach-project">
                  <div>
                    <button className="coach-fold" aria-expanded={isOpen} onClick={() => setUnfolded(isOpen ? unfolded.filter((x) => x !== p.id) : [...unfolded, p.id])}><ChevronRight size={16} aria-hidden /><span>{p.name}</span><small>{p.chats}</small></button>
                    <button aria-label={`Rename the project: ${p.name}`} title="Rename" onClick={() => setNaming(p)}><Pencil size={16} aria-hidden /></button>
                    <button aria-label={`Delete the project: ${p.name}`} title="Delete" onClick={() => removeProject(p)}><Trash2 size={16} aria-hidden /></button>
                  </div>
                  {isOpen && <div className="coach-inside"><a className="link-btn" href={newChatLink(p.id)}><MessageSquarePlus size={14} aria-hidden /> New chat here</a><ChatList {...place} query={'project=' + p.id} empty="No chats here yet." /></div>}
                </li>
              );
            })}</ul>}
          </section>
          <section aria-label="Recents"><h2><History size={16} aria-hidden /> Recents</h2><ChatList {...place} query="project=0" empty="No chats yet. Your questions stay here, answers and files for 30 days." /></section>
        </>
      )}
      {naming && <NameDialog title={naming === 'new' ? 'New project' : 'Rename the project'} name={naming === 'new' ? '' : naming.name} onClose={() => setNaming(null)}
        onSave={(name) => api('POST', '/api/ai/chat-projects' + (naming === 'new' ? '' : '/' + naming.id), { name }).then(onChange)} />}
      {skills && <SkillsDialog onClose={() => setSkills(false)} />}
    </aside>
  );
}
