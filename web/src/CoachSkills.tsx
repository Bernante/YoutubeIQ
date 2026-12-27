import { Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { MAX_SKILLS_ON, SKILL } from '../../server/coach-rules.ts';
import type { Skill, SkillText, SkillVersion } from '../../server/coach-skills.ts';
import { api } from './api.ts';
import { Dialog } from './CoachChats.tsx';
import { ago } from './video.tsx';

const PATH = '/api/ai/chat-skills', EMPTY: SkillText = { name: '', description: '', instructions: '' };
const same = (a: SkillText, b: SkillText) => a.name === b.name && a.description === b.description && a.instructions === b.instructions;

/** My own skills: how the coach should do something, my way. */
export function SkillsDialog({ onClose }: { onClose: () => void }) {
  const [skills, setSkills] = useState<Skill[] | null>(null), [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Skill | 'new' | null>(null), [text, setText] = useState<SkillText>(EMPTY), [busy, setBusy] = useState(false);
  const load = () => api<{ skills: Skill[] }>('GET', PATH).then((r) => { setSkills(r.skills); setError(null); }, (e: Error) => setError(e.message));
  useEffect(() => { void load(); }, []);
  const changed = editing !== null && !same(text, editing === 'new' ? EMPTY : editing);
  const mayLeave = () => !changed || confirm('Close without saving what you wrote?');
  const edit = (s: Skill | 'new') => { setEditing(s); setText(s === 'new' ? EMPTY : { name: s.name, description: s.description, instructions: s.instructions }); setError(null); };
  async function act(work: () => Promise<unknown>) {
    setBusy(true);
    try { await work(); await load(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }
  const save = (e: FormEvent) => {
    e.preventDefault();
    void act(async () => { await api('POST', editing === 'new' ? PATH : `${PATH}/${(editing as Skill).id}`, { ...text, ...(editing === 'new' ? {} : { seen: (editing as Skill).version }) }); setEditing(null); });
  };
  const input = (key: keyof SkillText) => ({ value: text[key], maxLength: SKILL[key], onChange: (e: { target: { value: string } }) => setText({ ...text, [key]: e.target.value }) });
  const count = (key: keyof SkillText) => <small>{text[key].length.toLocaleString('en-US')} of {SKILL[key].toLocaleString('en-US')} characters</small>;
  return (
    <Dialog title={editing === null ? 'My skills' : editing === 'new' ? 'New skill' : 'Edit skill'} className="" mayClose={mayLeave} onClose={onClose}>{() => (editing === null ? (
      <>
        <p className="hint">A skill tells the coach how you want something done, such as titles in your style or your steps for an audit. It uses one when the question fits its description. Up to {MAX_SKILLS_ON} can be on.</p>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        {!skills && !error && <span className="skeleton drawer-skeleton" aria-label="Loading" />}
        {skills && skills.length > 0 && <ul className="coach-skills">{skills.map((s) => (
          <li key={s.id}>
            <label><input type="checkbox" role="switch" checked={s.on} disabled={busy} aria-label={`Use the skill ${s.name}`} onChange={() => void act(() => api('POST', `${PATH}/${s.id}`, { on: !s.on }))} /></label>
            <div><strong>{s.name}</strong><small>{s.description}</small></div>
            <button className="round-btn round-btn--32" aria-label={`Edit the skill ${s.name}`} title="Edit" onClick={() => edit(s)}><Pencil size={16} aria-hidden /></button>
            <button className="round-btn round-btn--32" aria-label={`Delete the skill ${s.name}`} title="Delete" disabled={busy} onClick={() => { if (confirm(`Delete the skill “${s.name}” with its earlier versions? This can't be undone.`)) void act(() => api('DELETE', `${PATH}/${s.id}`)); }}><Trash2 size={16} aria-hidden /></button>
          </li>))}</ul>}
        {skills && !skills.length && <p>You have no skills yet.</p>}
        <div className="drawer-row"><button className="btn btn--primary" onClick={() => edit('new')}><Plus size={16} aria-hidden /> New skill</button></div>
      </>
    ) : (
      <form className="coach-skill" onSubmit={save}>
        <label className="field">Name<input {...input('name')} autoFocus placeholder="Titles my way" />{count('name')}</label>
        <label className="field">When to use it<input {...input('description')} placeholder="When I ask for titles or a new title" />{count('description')}</label>
        <label className="field">Instructions<textarea rows={12} {...input('instructions')} placeholder="Give five titles. Start with the most surprising word. Never use a question." />{count('instructions')}</label>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <div className="drawer-row"><button type="button" className="btn btn--ghost" onClick={() => { if (mayLeave()) setEditing(null); }}>Back</button>
          <button className="btn btn--primary" disabled={busy || !changed || !text.name.trim() || !text.description.trim() || !text.instructions.trim()}>Save</button></div>
        {editing !== 'new' && editing.version > 1 && <Versions id={editing.id} onUse={setText} />}
      </form>
    ))}</Dialog>
  );
}

/** What the skill said before; using one again fills the form, and saving makes it the newest. */
function Versions({ id, onUse }: { id: number; onUse: (text: SkillText) => void }) {
  const [versions, setVersions] = useState<SkillVersion[] | null>(null), [error, setError] = useState<string | null>(null);
  const load = () => { if (!versions) api<{ versions: SkillVersion[] }>('GET', `${PATH}/${id}/versions`).then((r) => { setVersions(r.versions); setError(null); }, (e: Error) => setError(e.message)); };
  return (
    <details className="coach-versions" onToggle={load}>
      <summary>Previous versions</summary>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {versions?.map(({ version, changedAt, ...text }) => (
        <details key={version}><summary>Version {version}, {ago(changedAt)}</summary><p><strong>{text.name}</strong><br />{text.description}</p><pre>{text.instructions}</pre>
          <button type="button" className="btn btn--ghost" onClick={() => onUse(text)}>Put this in the form</button></details>))}
    </details>
  );
}
