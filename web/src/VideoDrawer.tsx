import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { Check as CheckIcon, ExternalLink, RotateCcw, Undo2, Upload, X } from 'lucide-react';
import type { Kept } from '../../server/comments.ts';
import { clock } from '../../server/transcript.ts';
import { scoreTitle } from '../../server/title-score.ts';
import type { OpenVideo, Published, PublishedThumbnail, VideoVersion } from '../../server/video-editor.ts';
import { changedFields, chaptersIn, checks, LIMITS, LONG_TITLE, problems, tidyTags, toPublish, used, type Check, type Details, type Field } from '../../server/video-text.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import { api, quotaChanged, type Me } from './api.ts';
import { commentsLink, leaving } from './route.ts';
import { TitleIdeas } from './TitleIdeas.tsx';
import { ChapterHelp, DescriptionHelp, RiskNote, TagHelp } from './VideoHelp.tsx';
import { useApi } from './use-api.ts';
import { changes, edit, rebase, restart, startEditing, undo, type Draft, type Editing, type NewPicture } from './video-edit.ts';
import { ago, length } from './video.tsx';
import { VideoReview } from './VideoReview.tsx';
import { ViewsChart } from './ViewsChart.tsx';

const TABS = ['Title', 'Thumbnail', 'Description', 'Tags', 'Chapters', 'Review', 'History', 'Overview'] as const;
type Tab = (typeof TABS)[number];
const NAMES: Record<Field | 'thumbnail', string> = { title: 'Title', thumbnail: 'Thumbnail', description: 'Description', tags: 'Tags' };
const MAX_MB = 3;
export const NO_LANGUAGE = 'This video has no spoken language set. With any change to its text, YouTube sets it to English. If it is in another language, set that in YouTube Studio first (Details, Show more, Video language).';

/** Whole numbers: near a limit, and for the own video, every one counts. */
export const n = (x: number) => x.toLocaleString('en-US');
export const when = (iso: string) => new Date(iso).toLocaleString(undefined, { timeZone: 'Asia/Manila', year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

type EditorState = 'clean' | 'unsaved' | 'publishing';

/** One of my videos: change its texts and thumbnail, see what it had before, and publish after a look at old and new. */
export function VideoDrawer({ id, onTitle, onClose }: { id: string; onTitle: (title: string) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const state = useRef<EditorState>('clean');
  const { data, error } = useApi<OpenVideo>('/api/optimize/videos/' + id);
  useEffect(() => { ref.current?.showModal(); }, []);
  useEffect(() => { if (data || error) quotaChanged(); }, [data, error]);
  useEffect(() => {
    const stay = (e: BeforeUnloadEvent) => { if (state.current !== 'clean') e.preventDefault(); };
    addEventListener('beforeunload', stay);
    leaving.allowed = mayClose;
    return () => { removeEventListener('beforeunload', stay); leaving.allowed = null; };
  }, []);
  /** Not while a change is on its way: closing would not stop it. */
  const mayClose = () => state.current === 'clean' || (state.current === 'unsaved' && confirm('Close without publishing? Your changes to this video are lost.'));
  const close = () => { if (mayClose()) ref.current?.close(); };

  return (
    <dialog ref={ref} className="dialog drawer" aria-labelledby="drawer-title" onClose={() => { state.current = 'clean'; onClose(); }}
      onCancel={(e) => { if (e.target === ref.current && !mayClose()) e.preventDefault(); }}
      onMouseDown={(e) => { if (e.target === ref.current) close(); }}>
      <div className="drawer-body">
        <header className="dialog-head">
          <h2 id="drawer-title">Video details</h2>
          <button className="round-btn round-btn--32" onClick={close} aria-label="Close"><X size={18} aria-hidden /></button>
        </header>
        {error ? <p className="notice notice--error" role="alert">Couldn't open this video: {error}</p>
          : !data ? <span className="skeleton drawer-skeleton" aria-label="Loading" />
          : <Editor video={data} onTitle={onTitle} onState={(now) => { state.current = now; }} />}
      </div>
    </dialog>
  );
}

function Editor({ video, onTitle, onState }: { video: OpenVideo; onTitle: (title: string) => void; onState: (now: EditorState) => void }) {
  const [opened, setOpened] = useState<Details>(video); // what YouTube has, as far as we know
  const [editing, setEditing] = useState<Editing>(() => startEditing(video));
  const [picture, setPicture] = useState({ url: video.picture, mark: video.pictureMark }); // the thumbnail YouTube has
  const [small, setSmall] = useState(false); // YouTube only gives a small copy of it
  const [tab, setTab] = useState<Tab>('Title');
  const [file, setFile] = useState<File | null>(null); // the video's file, for the review; it stays in this browser
  const [phrase, setPhrase] = useState(''); // the search phrase the title, description and tags aim for
  const mayAsk = useApi<Me>('/api/me').data?.role === 'owner'; // the AI works on the owner's Claude plan
  const [confirming, setConfirming] = useState(false);
  const [theirs, setTheirs] = useState<Details | null>(null); // what YouTube has by now, when somebody changed it
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const { draft } = editing;
  const changed = changes(opened, draft), wrong = problems(draft);
  const canEdit = !busy;
  const unsaved = changed.length > 0;
  const state = busy ? 'publishing' : unsaved ? 'unsaved' : 'clean';
  useEffect(() => { onState(state); }, [state]);

  const change = (to: Partial<Draft>, typed = false) => { setDone(null); setEditing((e) => edit(e, to, typed ? Date.now() : undefined)); };
  /** YouTube has `now`; the page goes on from there. */
  const saved = (now: Details) => { setOpened(now); onTitle(now.title); };

  async function publish() {
    setBusy(true);
    setFailed(null);
    let text = false;
    try {
      const wanted = toPublish(opened, draft);
      if (changedFields(opened, wanted).length) {
        const answer = await api<Published>('POST', `/api/optimize/videos/${video.id}/publish`, { opened, wanted });
        // The same text already there: an earlier try did arrive, only its answer got lost.
        if (!answer.published && changedFields(answer.now, wanted).length) return setTheirs(answer.now);
        saved(answer.now);
        setEditing((e) => edit(e, answer.now));
        text = true;
      }
      if (draft.picture) {
        const { type, base64, url } = draft.picture;
        const answer = await api<PublishedThumbnail>('POST', `/api/optimize/videos/${video.id}/thumbnail`, { type, base64, opened: picture.mark });
        if (!answer.published) {
          setPicture({ url: answer.picture, mark: answer.pictureMark });
          throw new Error('The thumbnail changed on YouTube since you opened this video. "Now" shows the one of now: publish again if you still want yours.');
        }
        setPicture({ url, mark: null }); // YouTube makes its own copy of it, which we have not seen
        setEditing((e) => (e.draft.picture === draft.picture ? edit(e, { picture: null }) : e));
      }
      setEditing((e) => restart(e.draft)); // from here on, Undo would take back what is on YouTube; History does that
      setConfirming(false);
      setDone(`Published on YouTube.${draft.picture ? ' YouTube can take some minutes to show the new thumbnail everywhere.' : ''}`);
    } catch (err) {
      setFailed((text ? 'The text is published, but the thumbnail is not. ' : '') + (err as Error).message);
    } finally {
      setBusy(false);
      quotaChanged();
    }
  }

  /** Goes on from what YouTube has now, with my changes on top of it or without them. */
  function settle(keepMine: boolean) {
    const next: Draft = keepMine ? rebase(opened, draft, theirs!) : { ...theirs!, picture: draft.picture };
    setEditing(restart(next));
    saved(theirs!);
    setTheirs(null);
    setConfirming(changes(theirs!, next).length > 0);
  }

  if (theirs) {
    return (
      <Review title="This video changed on YouTube" actions={<>
        <button className="btn btn--primary" onClick={() => settle(true)}>Keep my changes</button>
        <button className="btn btn--ghost" onClick={() => settle(false)}>Use YouTube's text</button>
      </>}>
        <p className="notice" role="alert">Somebody changed it since you opened it here, so nothing was published. With "Keep my changes" you see old and new again before anything goes out.</p>
        {changedFields(theirs, draft).map((f) => <Compare key={f} name={NAMES[f]} left={['On YouTube now', shown(theirs, f)]} right={['Yours', shown(draft, f)]} />)}
      </Review>
    );
  }
  if (confirming && unsaved) {
    const units = (changed.some((c) => c !== 'thumbnail') ? video.units.details : 0) + (draft.picture ? video.units.thumbnail : 0);
    return (
      <Review title="Publish these changes?" actions={<>
        <button className="btn btn--primary" disabled={busy} onClick={publish}>{busy ? 'Publishing…' : 'Publish to YouTube'}</button>
        <button className="btn btn--ghost" disabled={busy} onClick={() => { setConfirming(false); setFailed(null); }}>Back to editing</button>
      </>}>
        {changed.map((c) => (c === 'thumbnail'
          ? <Compare key={c} name={NAMES[c]} left={['Now', picture.url && <img src={picture.url} alt="The thumbnail it has now" onLoad={(e) => setSmall(e.currentTarget.naturalWidth < 1280)} />]} right={['New', <img src={draft.picture!.url} alt="The new thumbnail" />]} />
          : <Compare key={c} name={NAMES[c]} left={['Now', shown(opened, c)]} right={['New', shown(draft, c)]} />))}
        {draft.picture && small && <p className="notice">YouTube gives only a small copy of the thumbnail it has now, so History can't put it back in full size. Keep your own file of it.</p>}
        {!video.language && changed.some((c) => c !== 'thumbnail') && <p className="notice">{NO_LANGUAGE}</p>}
        <p className="hint">Costs {units} of today's {n(DAILY_LIMIT)} YouTube units: 50 for the {units > video.units.details ? 'text, 50 for the thumbnail and 1 before each' : 'change and 1'} to look at the video first. The old version stays in History.</p>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      </Review>
    );
  }

  const lists = checks(draft, video.durationSec);
  const wrongIn = (field: Field) => wrong.filter((p) => p.field === field).map((p) => <p key={p.text} className="notice notice--error" role="alert">{p.text}</p>);
  const touched: Partial<Record<Tab, boolean>> = { Title: changed.includes('title'), Thumbnail: changed.includes('thumbnail'), Description: changed.includes('description'), Tags: changed.includes('tags') };
  return (
    <>
      <p className="drawer-video"><strong>{opened.title}</strong> <a href={'https://www.youtube.com/watch?v=' + video.id} target="_blank" rel="noreferrer">Open on YouTube <ExternalLink size={12} aria-hidden /></a></p>
      {video.missing && <p className="notice">You can't publish yet. {video.missing} <a href="#/channel-settings">Open Channel Settings</a></p>}
      <div className="segmented drawer-tabs" role="group" aria-label="Part of the video">
        {TABS.filter((t) => t !== 'Review' || mayAsk).map((t) => <button key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}{touched[t] && <span className="drawer-dot" role="img" aria-label="changed" />}</button>)}
      </div>
      <div className="drawer-tab">
        {tab === 'Title' && (
          <>
            <label className="field">Title
              <textarea rows={2} value={draft.title} readOnly={!canEdit} onChange={(e) => change({ title: e.target.value.replace(/\n/g, ' ') }, true)} />
            </label>
            <Counter details={draft} field="title" />
            {used(draft, 'title') > LONG_TITLE && used(draft, 'title') <= LIMITS.title && <p className="notice">Titles over {LONG_TITLE} characters are cut off in most places.</p>}
            {wrongIn('title')}
            <Checklist list={lists.title} />
            <RiskNote details={draft} />
            <TitlePoints title={draft.title} phrase={phrase} />
          </>
        )}
        {mayAsk && <TitleIdeas id={video.id} hidden={tab !== 'Title'} draft={draft} phrase={phrase} onPhrase={setPhrase} canEdit={canEdit} onPick={(title) => change({ title })} />}
        {tab === 'Thumbnail' && <Thumbnail now={picture.url} chosen={draft.picture} canEdit={canEdit} onChoose={(p) => change({ picture: p })} />}
        {tab === 'Description' && (
          <>
            <label className="field">Description
              <textarea rows={14} value={draft.description} readOnly={!canEdit} onChange={(e) => change({ description: e.target.value }, true)} />
            </label>
            <Counter details={draft} field="description" />
            {wrongIn('description')}
            <Checklist list={lists.description} />
            <RiskNote details={draft} />
          </>
        )}
        {tab === 'Tags' && (
          <>
            <Tags tags={draft.tags} canEdit={canEdit} onChange={(tags) => change({ tags })} />
            <Counter details={draft} field="tags" />
            {wrongIn('tags')}
            <Checklist list={lists.tags} />
            <RiskNote details={draft} />
          </>
        )}
        {tab === 'Chapters' && <Chapters description={draft.description} list={lists.chapters} onEdit={() => setTab('Description')} />}
        {mayAsk && (
          <>
            <DescriptionHelp id={video.id} hidden={tab !== 'Description'} draft={draft} canEdit={canEdit} phrase={phrase} onPhrase={setPhrase} onPick={(description) => change({ description })} />
            <TagHelp id={video.id} hidden={tab !== 'Tags'} draft={draft} canEdit={canEdit} phrase={phrase} onPhrase={setPhrase} onPick={(tags) => change({ tags })} />
            <ChapterHelp id={video.id} hidden={tab !== 'Chapters'} draft={draft} canEdit={canEdit} durationSec={video.durationSec} onPick={(description) => change({ description })} />
            <VideoReview subject={{ of: 'video', id: video.id, title: draft.title, description: draft.description, published: video.visibility === 'public', thumbnail: draft.picture?.url ?? null }} hidden={tab !== 'Review'} phrase={phrase} onPhrase={setPhrase} file={file} onFile={setFile} />
          </>
        )}
        {tab === 'History' && <History id={video.id} canEdit={canEdit} onPutBack={(back) => { change(back); setTab('picture' in back ? 'Thumbnail' : 'Title'); }} />}
        {tab === 'Overview' && <Overview video={video} />}
      </div>
      <footer className="drawer-foot">
        <button className="btn btn--ghost" disabled={!editing.past.length} onClick={() => setEditing(undo)}><Undo2 size={16} aria-hidden /> Undo</button>
        <button className="btn btn--ghost" disabled={!unsaved} onClick={() => change({ title: opened.title, description: opened.description, tags: opened.tags, picture: null })}><RotateCcw size={16} aria-hidden /> Reset</button>
        <span className="hint" role="status">{done ?? (wrong.length && unsaved ? wrong[0].text : unsaved ? `Changed: ${changed.map((c) => NAMES[c].toLowerCase()).join(', ')}` : 'No changes yet')}</span>
        <button className="btn btn--primary" disabled={!unsaved || wrong.length > 0 || video.missing !== null} onClick={() => { setFailed(null); setConfirming(true); }}>Publish changes</button>
      </footer>
    </>
  );
}

export const shown = (details: Details, field: Field) => (field === 'tags' ? details.tags.join(', ') : details[field]) || <em>Empty</em>;

export function Review({ title, actions, children }: { title: string; actions: ReactNode; children: ReactNode }) {
  const head = useRef<HTMLHeadingElement>(null);
  useEffect(() => { head.current?.focus(); }, [title]);
  return (
    <>
      <div className="drawer-tab">
        <h3 className="section-title" ref={head} tabIndex={-1}>{title}</h3>
        {children}
      </div>
      <footer className="drawer-foot">{actions}</footer>
    </>
  );
}

/** Old and new next to each other. */
export function Compare({ name, left, right }: { name?: string; left: [string, ReactNode]; right: [string, ReactNode] }) {
  return (
    <section className="compare-text" aria-label={name}>
      {name && <h4>{name}</h4>}
      {[left, right].map(([label, text]) => <div key={label}><small>{label}</small><div className="compare-value">{text}</div></div>)}
    </section>
  );
}

export function Counter({ details, field }: { details: Details; field: Field }) {
  const now = used(details, field), max = LIMITS[field];
  const state = now > max ? ' counter--over' : field === 'title' && now > LONG_TITLE ? ' counter--long' : '';
  return <p className={'hint counter' + state}>{n(now)} / {n(max)} characters{field === 'tags' && ', counted as YouTube does: with the gaps, and quotes around tags of more than one word'}</p>;
}

export function Checklist({ list }: { list: Check[] }) {
  return (
    <ul className="checklist" aria-label="Checklist">
      {list.map((c) => <li key={c.text} className={c.ok ? 'ok' : ''}>{c.ok ? <CheckIcon size={16} aria-label="Done:" /> : <X size={16} aria-label="Not yet:" />}<span>{c.text}</span></li>)}
    </ul>
  );
}

export function TitlePoints({ title, phrase = '' }: { title: string; phrase?: string }) {
  const { score, rules } = scoreTitle(title.trim(), phrase.trim());
  return (
    <>
      <span className="score-chip">Title {score}</span>
      <ul className="score-rules">{rules.map((r) => <li key={r.rule}><strong>{r.points} of {r.of}</strong> {r.why}</li>)}</ul>
      <p className="hint">youtubeIQ's own checklist, not a forecast of views.</p>
    </>
  );
}

export function Thumbnail({ now, chosen, canEdit, onChoose }: { now: string | null; chosen: NewPicture | null; canEdit: boolean; onChoose: (picture: NewPicture | null) => void }) {
  const [error, setError] = useState<string | null>(null);
  const [size, setSize] = useState<{ of: string; w: number; h: number } | null>(null);
  async function choose(file: File | undefined) {
    if (!file) return;
    setError(null);
    if (!/^image\/(jpeg|png)$/.test(file.type)) return setError('A thumbnail must be a JPG or PNG picture.');
    if (file.size > MAX_MB * 1_000_000) return setError(`This picture is bigger than ${MAX_MB} MB. Save it smaller and try again.`);
    try { onChoose(await readFile(file)); } catch { setError('This file could not be read.'); }
  }
  const measured = chosen && size?.of === chosen.url ? size : null;
  return (
    <>
      <div className="drawer-thumbs">
        <figure>{now ? <img src={now} alt="The thumbnail it has now" /> : <span className="hint">No thumbnail</span>}<figcaption className="hint">Now</figcaption></figure>
        {chosen && (
          <figure>
            <img src={chosen.url} alt="The new thumbnail" onLoad={(e) => setSize({ of: chosen.url, w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => { onChoose(null); setError('This file is not a picture that can be shown.'); }} />
            <figcaption className="hint">New{measured && `, ${measured.w} x ${measured.h}`}</figcaption>
          </figure>
        )}
      </div>
      {measured && measured.w < 1280 && <p className="notice">YouTube advises 1280 x 720 or more; this one is smaller.</p>}
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      {canEdit && (
        <div className="drawer-row">
          <label className="btn btn--ghost file-btn"><Upload size={16} aria-hidden /> Choose a picture
            <input type="file" accept="image/jpeg,image/png" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = ''; }} />
          </label>
          {chosen && <button className="btn btn--ghost" onClick={() => onChoose(null)}>Remove</button>}
        </div>
      )}
      <p className="hint">JPG or PNG up to {MAX_MB} MB, best 1280 x 720. It goes to YouTube only after you confirm.</p>
    </>
  );
}

const readFile = (file: Blob) => new Promise<NewPicture>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => { const url = String(reader.result); resolve({ type: file.type, base64: url.slice(url.indexOf(',') + 1), url }); };
  reader.onerror = () => reject(reader.error);
  reader.readAsDataURL(file);
});

export function Tags({ tags, canEdit, onChange }: { tags: string[]; canEdit: boolean; onChange: (tags: string[]) => void }) {
  const [text, setText] = useState('');
  const add = () => {
    const more = tidyTags([...tags, ...text.split(/[,\n]/)]);
    if (more.length > tags.length) onChange(more);
    setText('');
  };
  const onKey = (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } };
  return (
    <>
      <ul className="tag-list" aria-label="Tags">
        {tags.map((t) => <li key={t} className="pill tag-pill">{t}{canEdit && <button className="chip-x" aria-label={`Remove ${t}`} onClick={() => onChange(tags.filter((x) => x !== t))}><X size={14} aria-hidden /></button>}</li>)}
        {!tags.length && <li className="hint">No tags</li>}
      </ul>
      {canEdit && <label className="field">Add tags<input value={text} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} onBlur={add} placeholder="Type a tag and press Enter, or paste several with commas" /></label>}
    </>
  );
}

export function Chapters({ description, list, onEdit }: { description: string; list: Check[]; onEdit: () => void }) {
  const found = chaptersIn(description);
  return (
    <>
      {found.length ? <ol className="chapter-list">{found.map((c, i) => <li key={i}><strong>{clock(c.at)}</strong> {c.title}</li>)}</ol> : <p className="hint">No chapters in the description.</p>}
      <Checklist list={list} />
      <p className="hint">Chapters are lines in the description that start with a time, such as "0:00 Intro". YouTube shows them on videos, not on Shorts. <button className="link-btn" onClick={onEdit}>Open the description</button></p>
    </>
  );
}

function History({ id, canEdit, onPutBack }: { id: string; canEdit: boolean; onPutBack: (back: Partial<Draft>) => void }) {
  const at = `/api/optimize/videos/${id}/history`;
  const { data, error } = useApi<{ versions: VideoVersion[] }>(at);
  const [failed, setFailed] = useState<string | null>(null);
  const old = (v: VideoVersion) => `${at}/${v.id}/picture`;
  async function putBack(v: VideoVersion) {
    if (v.kind === 'details') return onPutBack({ title: v.title, description: v.description, tags: v.tags });
    try {
      const res = await fetch(old(v));
      if (!res.ok) throw new Error();
      onPutBack({ picture: await readFile(await res.blob()) });
    } catch { setFailed('This thumbnail could not be read just now. Try again.'); }
  }
  if (error) return <p className="notice notice--error" role="alert">Couldn't load the history: {error}</p>;
  if (!data) return <span className="skeleton drawer-skeleton" aria-label="Loading" />;
  return (
    <>
      <p className="hint">What this video had before each change published here. Changes made in YouTube Studio are not in this list. {canEdit && '"Put back" only fills in the old version; it goes to YouTube when you publish.'}</p>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {!data.versions.length && <p className="notice">Nothing was published from youtubeIQ yet.</p>}
      <ul className="versions">
        {data.versions.map((v) => (
          <li key={v.id}>
            <div className="drawer-row">
              <span><strong>Until {when(v.replacedAt)}</strong><small>Replaced: {v.changed.map((c) => NAMES[c].toLowerCase()).join(', ')}</small></span>
              {canEdit && <button className="btn btn--ghost" onClick={() => putBack(v)} aria-label={`Put back the version until ${when(v.replacedAt)}`}>Put back</button>}
            </div>
            {v.changed.map((c) => (c === 'thumbnail' ? <img key={c} src={old(v)} alt="The old thumbnail" loading="lazy" /> : <div key={c} className="compare-value">{shown(v, c)}</div>))}
          </li>
        ))}
      </ul>
    </>
  );
}

const VISIBILITY = { public: 'Public', unlisted: 'Unlisted', private: 'Private', scheduled: 'Scheduled' };

function Overview({ video: v }: { video: OpenVideo }) {
  // Not found: a video our hourly checks don't follow, such as a private one. Then there is no chart.
  const { data } = useApi<{ snapshots: { takenAt: string; views: number }[] }>('/api/videos/' + v.id);
  const kept = useApi<Kept>('/api/comments/kept').data;
  const ofThis = (list: { videoId: string | null }[]) => list.filter((x) => x.videoId === v.id).length;
  const facts: [string, string][] = [
    ['Views', n(v.views)], ['Likes', v.likes === null ? 'Hidden' : n(v.likes)], ['Comments', v.comments === null ? 'Turned off' : n(v.comments)],
    ['Length', length(v.durationSec)], ['Who can see it', VISIBILITY[v.visibility] + (v.publishAt ? `, public ${when(v.publishAt)}` : '')],
    [v.visibility === 'public' ? 'Published' : 'Uploaded', `${when(v.publishedAt)} (${ago(v.publishedAt)})`],
  ];
  return (
    <>
      <dl className="facts">{facts.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      <p className="hint"><a href={commentsLink({ video: v.id })}>Read and answer its comments</a>{kept && <> · <a href={commentsLink({ kept: 'saved', video: v.id })}>{ofThis(kept.saved)} saved</a> · <a href={commentsLink({ kept: 'templates', video: v.id })}>{ofThis(kept.templates)} templates for it</a></>}</p>
      {data && <><h3 className="section-title">Views, from youtubeIQ's own checks</h3><ViewsChart snapshots={data.snapshots} /></>}
    </>
  );
}
