import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, FileText, Save, Sparkles, Trash2, Type } from 'lucide-react';
import type { Blueprint } from '../../server/blueprints.ts';
import { LIMITS, type Content, type Start } from '../../server/blueprint-text.ts';
import type { VideoType } from '../../server/ai-tools.ts';
import type { VideoDraft } from '../../server/drafts.ts';
import { scoreTitle } from '../../server/title-score.ts';
import { AiJobStatus } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { asText, madeFrom, nameOf } from './blueprint-text.ts';
import { blueprintLink, draftLink, ideaLink, leaving } from './route.ts';
import { ago } from './video.tsx';
import { Tags } from './VideoDrawer.tsx';
import { RiskNote } from './VideoHelp.tsx';
import { CopyButton } from './VideoTools.tsx';

const TEXTS: [key: 'hook' | 'outline' | 'description' | 'thumbnail', label: string, rows: number][] = [
  ['hook', 'Hook: the first words you say', 3], ['outline', 'Outline', 14], ['description', 'Description', 12], ['thumbnail', 'Thumbnail idea', 3],
];
const same = (a: Content | null, b: Content | null) => JSON.stringify(a) === JSON.stringify(b);

/** Asks for a blueprint, or finds the one I have of this start, and opens it, unless I went somewhere else meanwhile. Gives its ID. */
export async function openBlueprint(start: Start & { type?: VideoType }): Promise<number> {
  const here = location.hash, { blueprint } = await api<{ blueprint: number }>('POST', '/api/ai/blueprint', start);
  quotaChanged();
  if (location.hash === here) location.hash = blueprintLink(blueprint);
  return blueprint;
}

/** One plan of a video: every part can be edited and saved. */
export function BlueprintPage({ id }: { id: number }) {
  const [plan, setPlan] = useState<Blueprint | null>(null);
  const [edit, setEdit] = useState<Content | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<number | null>(null); // made of it just now
  const path = '/api/ai/blueprints/' + id;
  const isDirty = useRef(false), dirty = !same(plan?.content ?? null, edit);
  isDirty.current = dirty;

  const show = (b: Blueprint) => { setPlan(b); setEdit(b.content); };
  const load = () => api<Blueprint>('GET', path).then(show, (e: Error) => setFailed(e.message === 'not found' ? 'This blueprint is gone. It was deleted, or it belongs to another channel.' : e.message));
  useEffect(() => {
    void load();
    const stay = (e: BeforeUnloadEvent) => { if (isDirty.current) e.preventDefault(); };
    addEventListener('beforeunload', stay);
    leaving.allowed = () => !isDirty.current || confirm('Leave without saving? Your changes to this blueprint are lost.');
    return () => { removeEventListener('beforeunload', stay); leaving.allowed = null; };
  }, []);

  async function attempt(work: () => Promise<unknown>) {
    setBusy(true);
    setFailed(null);
    try { await work(); } catch (e) { setFailed((e as Error).message); } finally { setBusy(false); }
  }
  const save = () => attempt(async () => {
    const saved = await api<Blueprint>('POST', path, { content: edit, seen: plan!.version });
    setPlan(saved);
    setEdit((now) => (same(now, edit) ? saved.content : now)); // typed meanwhile: that stays
  });
  const remove = () => confirm('Delete this blueprint? It is not kept anywhere else.') && attempt(async () => {
    await api('DELETE', path);
    isDirty.current = false;
    leaving.allowed = null;
    location.hash = '#/create';
  });
  const toDraft = ({ title, description, tags }: Content) => attempt(async () => setDraft((await api<VideoDraft>('POST', '/api/drafts', { draft: { title, description, tags }, plannedAt: null })).id));
  const again = ({ kind, sourceId, about, type }: Blueprint) => attempt(async () => {
    const made = await openBlueprint({ kind, ...(sourceId ? { id: sourceId } : { text: about ?? '' }), type });
    if (made === id) throw new Error('This plan waits for your Google connection. Connect your channel again in Channel Settings.');
    await api('DELETE', path).catch(() => {}); // the new one is there; a failed one more in the list does no harm
  });
  const change = (part: Partial<Content>) => { setEdit((e) => e && { ...e, ...part }); setDraft(null); };

  const back = <a className="script-back" href="#/create"><ArrowLeft size={16} aria-hidden /> Create</a>;
  const problem = failed && <p className="notice notice--error" role="alert">{failed}</p>;
  if (!plan) return <div className="titles-page">{back}{problem || <span className="skeleton drawer-skeleton" aria-label="Loading" />}</div>;
  const start = edit && { idea: [edit.title, edit.outline].filter(Boolean).join('\n').slice(0, 1_000), type: plan.type, phrase: plan.kind === 'keyword' || plan.kind === 'search-term' ? plan.about ?? '' : '' };
  const stopped = !plan.content && (!plan.job || plan.job.state === 'failed');
  return (
    <div className="titles-page">
      {back}
      <div><h2 className="section-title create-name">{nameOf({ ...plan, content: edit })}</h2><p className="hint">{madeFrom(plan)} · {plan.type === 'short' ? 'Shorts' : 'Long-form'} · {ago(plan.madeAt)}</p></div>
      {plan.job && <AiJobStatus job={plan.job} onEnd={(job) => { if (job.state === 'done') void load(); else setPlan({ ...plan, job }); }} />}
      {!plan.content && !plan.job && <p className="notice">The question of this blueprint is gone, so no answer will come.</p>}
      {problem}
      {stopped && <div className="drawer-row create-row"><button className="btn btn--primary" disabled={busy} onClick={() => void again(plan)}><Sparkles size={16} aria-hidden /> Ask again</button></div>}
      {edit && (
        <form className="card titles-form" aria-label="Blueprint" onSubmit={(e) => { e.preventDefault(); if (dirty) void save(); }}>
          <label className="field">Title <input value={edit.title} maxLength={LIMITS.title} onChange={(e) => change({ title: e.target.value })} /></label>
          {edit.titles.length > 0 && (
            <div className="create-titles" role="group" aria-label="Pick a title">
              {edit.titles.map((title, i) => <button key={i} type="button" className="chip chip--outline" aria-pressed={title === edit.title} onClick={() => change({ title })}>{title} <span className="score-chip">{scoreTitle(title).score}</span></button>)}
            </div>
          )}
          {TEXTS.map(([key, label, rows]) => <label key={key} className="field">{label} <textarea rows={rows} maxLength={LIMITS[key]} value={edit[key]} onChange={(e) => change({ [key]: e.target.value })} /></label>)}
          <div className="field">Tags <Tags tags={edit.tags} canEdit onChange={(tags) => change({ tags })} /></div>
          <RiskNote details={edit} />
          <p className="hint">Written by the AI, which can be wrong: check every fact before you say it. The title scores are youtubeIQ's own checklist, not a forecast of views.</p>
          <div className="drawer-row create-row">
            <button className="btn btn--primary" disabled={!dirty || busy}><Save size={16} aria-hidden /> {dirty ? 'Save' : 'Saved'}</button>
            <CopyButton label="Copy all" text={asText(edit)} />
            {draft ? <a className="btn btn--ghost" href={draftLink(draft)}>Open the draft</a> : <button type="button" className="btn btn--ghost" disabled={busy || !edit.title.trim()} onClick={() => void toDraft(edit)}>Send to a draft</button>}
          </div>
        </form>
      )}
      {start && (
        <div className="drawer-row create-row">
          <a className="btn btn--ghost" href={ideaLink('script-writer', start)}><FileText size={16} aria-hidden /> Write a script</a>
          <a className="btn btn--ghost" href={ideaLink('title-generator', start)}><Type size={16} aria-hidden /> Get more titles</a>
        </div>
      )}
      <div className="drawer-row create-row"><button className="btn btn--ghost btn--danger" disabled={busy} onClick={() => void remove()}><Trash2 size={16} aria-hidden /> Delete</button></div>
    </div>
  );
}
