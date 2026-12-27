import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ExternalLink, FileVideo, Plus, Sparkles, Trash2, Upload, X } from 'lucide-react';
import type { DraftList, UploadCheck, UploadFinish, VideoDraft } from '../../server/drafts.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import { scoreTitle } from '../../server/title-score.ts';
import { changedFields, checks, LIMITS, LONG_TITLE, problems, used, type Details, type Field } from '../../server/video-text.ts';
import { api, quotaChanged, type Me } from './api.ts';
import { draftLink, DRAFTS_LINK, leaving, videoLink } from './route.ts';
import { useApi } from './use-api.ts';
import { fromField, putToYouTube, sameFile, sendFile, toField, uploadUnits } from './upload.ts';
import type { NewPicture } from './video-edit.ts';
import { ago, Skeletons } from './video.tsx';
import { RiskNote } from './VideoHelp.tsx';
import { VideoReview } from './VideoReview.tsx';
import { Chapters, Checklist, Counter, n, Review, shown, Tags, Thumbnail, TitlePoints, when } from './VideoDrawer.tsx';

const LIST = '/api/drafts';
const LOOK_MS = 30_000, LOOKS = 40; // while YouTube processes a Short: 20 minutes, 1 unit a look
const TABS = ['Title', 'Thumbnail', 'Description', 'Tags', 'Chapters', 'Review', 'Time and file'] as const;
type Tab = (typeof TABS)[number];
const pictureOf = (d: VideoDraft) => (d.picture ? `${LIST}/${d.id}/picture?v=${d.version}` : null);
const megabytes = (bytes: number) => (bytes < 1e9 ? `${(bytes / 1e6).toFixed(1)} MB` : `${(bytes / 1e9).toFixed(2)} GB`);
const pause = (ms: number) => new Promise((done) => setTimeout(done, ms));

/** Videos planned here before they exist on YouTube. `open`: the one in the drawer. */
export function Drafts({ open }: { open?: number | 'new' }) {
  const [list, setList] = useState<DraftList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = () => api<DraftList>('GET', LIST).then((l) => { setList(l); setError(null); }, (e: Error) => setError(e.message));
  // Also after Back, which closes the drawer too.
  const closed = open === undefined;
  useEffect(() => { if (closed || !list) void load(); }, [closed]);

  const draft = typeof open === 'number' ? list?.drafts.find((d) => d.id === open) ?? null : null;
  const close = () => { location.hash = DRAFTS_LINK; };
  return (
    <div className="optimize">
      {open !== undefined && list && <DraftDrawer key={open} draft={draft} isNew={open === 'new'} list={list} onClose={close} />}
      <div className="optimize-bar">
        <div className="segmented" role="group" aria-label="Part of Optimize">
          <a href="#/optimize">Videos and Shorts</a>
          <a href={DRAFTS_LINK} className="on" aria-current="page">Drafts{list && ` ${list.drafts.length}`}</a>
        </div>
        <a className="btn btn--primary" href={draftLink('new')}><Plus size={16} aria-hidden /> New draft</a>
      </div>
      <p className="hint optimize-cost">Plan a video here, then upload its file. Drafts cost nothing, and nobody sees them on YouTube.</p>
      {error && <p className="notice notice--error" role="alert">Couldn't load your drafts: {error}</p>}
      {list?.missing && <p className="notice">You can plan, but not upload yet. {list.missing} <a href="#/channel-settings">Open Channel Settings</a></p>}
      {!list ? !error && <ul className="my-grid" aria-busy><Skeletons count={4} className="my-skeleton" li /></ul>
        : !list.drafts.length ? <div className="empty"><Sparkles size={32} aria-hidden /><p>No drafts. Start one for your next video.</p></div>
        : <ul className="my-grid">{list.drafts.map((d) => <DraftCard key={d.id} draft={d} />)}</ul>}
    </div>
  );
}

function DraftCard({ draft: d }: { draft: VideoDraft }) {
  const picture = pictureOf(d), state = d.upload ? (d.upload.videoId ? 'On YouTube, not finished' : 'Upload not finished') : d.idea ? 'Idea' : null;
  return (
    <li>
      <span className="top-thumb">
        <a href={draftLink(d.id)} aria-hidden tabIndex={-1}>{picture ? <img src={picture} alt="" loading="lazy" /> : <span className="draft-blank"><FileVideo size={32} aria-hidden /></span>}</a>
        {state && <span className="vcard-corner"><span className="kind-chip">{state}</span></span>}
      </span>
      {d.title && <span className="score-chip draft-score">Title {scoreTitle(d.title).score}</span>}
      <a href={draftLink(d.id)} className="my-title">{d.title || 'No title yet'}</a>
      <span className="my-line"><span>{d.plannedAt ? `Planned for ${when(d.plannedAt)}` : 'No time planned'}</span><span>Changed {ago(d.updatedAt)}</span></span>
    </li>
  );
}

type Busy = 'clean' | 'unsaved' | 'uploading';

export function DraftDrawer({ draft, isNew, list, onClose }: { draft: VideoDraft | null; isNew: boolean; list: DraftList; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const state = useRef<Busy>('clean');
  const leave = useRef(new AbortController());
  const mayClose = () => state.current === 'clean' || confirm(state.current === 'uploading'
    ? 'Stop the upload? What has arrived stays at YouTube for some time: open this draft again and choose the same file to continue.'
    : 'Close without saving? Your changes to this draft are lost.');
  useEffect(() => {
    ref.current?.showModal();
    leave.current = new AbortController();
    const stay = (e: BeforeUnloadEvent) => { if (state.current !== 'clean') e.preventDefault(); };
    addEventListener('beforeunload', stay);
    leaving.allowed = mayClose;
    return () => { removeEventListener('beforeunload', stay); leaving.allowed = null; leave.current.abort(); };
  }, []);
  const shut = () => { state.current = 'clean'; ref.current?.close(); };
  return (
    <dialog ref={ref} className="dialog drawer" aria-labelledby="drawer-title" onClose={() => { state.current = 'clean'; onClose(); }}
      onCancel={(e) => { if (e.target === ref.current && !mayClose()) e.preventDefault(); }}
      onMouseDown={(e) => { if (e.target === ref.current && mayClose()) shut(); }}>
      <div className="drawer-body">
        <header className="dialog-head">
          <h2 id="drawer-title">{isNew ? 'New draft' : draft?.idea ? 'Idea' : 'Draft'}</h2>
          <button className="round-btn round-btn--32" onClick={() => { if (mayClose()) shut(); }} aria-label="Close"><X size={18} aria-hidden /></button>
        </header>
        {!draft && !isNew ? <p className="notice">This draft is gone. It was removed, or its video is finished and in Optimize.</p>
          : draft?.upload ? <Uploading begun={draft} list={list} signal={() => leave.current.signal} onState={(s) => { state.current = s; }} onGone={shut} />
          : <DraftEditor draft={draft} list={list} signal={() => leave.current.signal} onState={(s) => { state.current = s; }} onGone={shut} />}
      </div>
    </dialog>
  );
}

type Inside = { list: DraftList; signal: () => AbortSignal; onState: (state: Busy) => void; onGone: () => void };

const EMPTY: Details = { title: '', description: '', tags: [] };

function DraftEditor({ draft, list, signal, onState, onGone }: Inside & { draft: VideoDraft | null }) {
  const [saved, setSaved] = useState(draft);
  const [text, setText] = useState<Details>(draft ? { title: draft.title, description: draft.description, tags: draft.tags } : EMPTY);
  const [time, setTime] = useState(toField(draft?.plannedAt ?? null));
  const [picture, setPicture] = useState<NewPicture | 'removed' | null>(null); // null: as it is saved
  const [file, setFile] = useState<File | null>(null);
  const [tab, setTab] = useState<Tab>('Title');
  const [phrase, setPhrase] = useState(''); // what the review compares it with
  const mayAsk = useApi<Me>('/api/me').data?.role === 'owner'; // the AI works on the owner's Claude plan
  const [goPublic, setGoPublic] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [begun, setBegun] = useState<VideoDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const canEdit = !busy;
  const changed = changedFields(saved ?? EMPTY, text).length > 0 || time !== toField(saved?.plannedAt ?? null);
  const unsaved = changed || picture !== null;
  const wrong = problems(text);
  useEffect(() => { if (!begun) onState(unsaved || busy ? 'unsaved' : 'clean'); }, [unsaved, busy, begun]);

  const change = (to: Partial<Details>) => { setNote(null); setText((t) => ({ ...t, ...to })); };

  async function work(run: () => Promise<void>) {
    setBusy(true);
    setFailed(null);
    try { await run(); } catch (err) { setFailed((err as Error).message); } finally { setBusy(false); quotaChanged(); }
  }

  /** Saves what changed and gives the draft as it is on our server now. */
  async function save(): Promise<VideoDraft> {
    let now = saved;
    if (changed || !now) {
      now = await api<VideoDraft>('POST', now ? `${LIST}/${now.id}` : LIST, { seen: now?.version, draft: text, plannedAt: fromField(time) });
      setSaved(now);
      setText({ title: now.title, description: now.description, tags: now.tags });
    }
    if (picture) {
      now = await api<VideoDraft>('POST', `${LIST}/${now.id}/picture`, { seen: now.version, ...(picture === 'removed' ? { remove: true } : { type: picture.type, base64: picture.base64 }) });
      setSaved(now);
      setPicture(null);
    }
    return now;
  }

  const review = () => work(async () => { const now = await save(); setGoPublic(now.plannedAt !== null && Date.parse(now.plannedAt) > Date.now()); setConfirming(true); });
  const start = () => work(async () => {
    const about = { name: file!.name, size: file!.size, type: /^video\//.test(file!.type) ? file!.type : 'application/octet-stream', modified: file!.lastModified };
    await api('POST', `${LIST}/${saved!.id}/upload`, { seen: saved!.version, file: about, goPublic: goPublic ? 'planned' : 'never' });
    setBegun({ ...saved!, upload: { file: about, startedAt: new Date().toISOString(), goesPublicAt: goPublic ? saved!.plannedAt : null, videoId: null } });
  });
  const remove = () => confirm('Delete this draft? It is not kept anywhere else.') && work(async () => {
    if (saved) await api('DELETE', `${LIST}/${saved.id}`);
    onGone();
  });

  if (begun) return <Uploading begun={begun} file={file!} list={list} signal={signal} onState={onState} onGone={onGone} />;
  if (confirming && saved && file) {
    const units = uploadUnits(list.price, saved, goPublic);
    const rows: [string, ReactNode][] = [
      ['File', `${file.name}, ${megabytes(file.size)}`], ['Title', saved.title], ['Description', shown(saved, 'description')], ['Tags', shown(saved, 'tags')],
      ['Thumbnail', saved.picture ? <img src={pictureOf(saved)!} alt="The thumbnail of this draft" /> : <em>None: YouTube picks one</em>],
    ];
    return (
      <Review title="Upload this video to your channel?" actions={<>
        <button className="btn btn--primary" disabled={busy} onClick={start}>{busy ? 'Starting…' : goPublic ? 'Upload and schedule' : 'Upload as private'}</button>
        <button className="btn btn--ghost" disabled={busy} onClick={() => { setConfirming(false); setFailed(null); }}>Back to editing</button>
      </>}>
        <fieldset className="draft-who" disabled={busy}>
          <legend>Who can see it</legend>
          <label><input type="radio" name="who" checked={!goPublic} onChange={() => setGoPublic(false)} /> <span><strong>Private</strong><small>Only you, until you change it.</small></span></label>
          {saved.plannedAt && Date.parse(saved.plannedAt) > Date.now()
            ? <label><input type="radio" name="who" checked={goPublic} onChange={() => setGoPublic(true)} /> <span><strong>Public on {when(saved.plannedAt)}</strong><small>Private until then. YouTube makes it public by itself at that time.</small></span></label>
            : <p className="hint">{saved.plannedAt ? 'The planned time has passed. Pick a new one under "Time and file" to schedule the video.' : 'To schedule it, pick a time under "Time and file".'}</p>}
        </fieldset>
        <dl className="draft-review">{rows.map(([name, value]) => <div key={name}><dt>{name}</dt><dd className="compare-value">{value}</dd></div>)}</dl>
        <p className="hint">
          Takes 1 of the {list.price.uploadsADay} uploads Google gives youtubeIQ a day, and {units} of today's {n(DAILY_LIMIT)} YouTube units: {list.price.start} to check the channel first
          {units > list.price.start && <>, {list.price.look} to look at the video afterwards</>}{goPublic && <>, {list.price.schedule} to schedule it</>}{saved.picture && <>, {list.price.thumbnail} for the thumbnail. A Short's thumbnail must wait until YouTube has processed the video: 1 more unit for each look, every 30 seconds</>}.
        </p>
        <p className="hint">Made for kids, language, category and the label for altered or AI-made content are not set here. Check them in YouTube Studio before the video goes public.</p>
        {goPublic && <p className="hint">Google hasn't verified youtubeIQ. Until 2 November 2026 YouTube kept videos from such apps private; it says that has ended, so the video can go public. Keep this page open until it says the video is scheduled. If the time comes before the upload is done, the video stays private.</p>}
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      </Review>
    );
  }

  const lists = checks(text, 0);
  const wrongIn = (field: Field) => wrong.filter((p) => p.field === field && text[field].length > 0).map((p) => <p key={p.text} className="notice notice--error" role="alert">{p.text}</p>);
  const why = list.missing ? 'The upload needs a wider Google permission.' : wrong.length ? wrong[0].text : !file ? 'Choose the video file under "Time and file".' : null;
  return (
    <>
      {list.missing && <p className="notice">You can plan, but not upload yet. {list.missing} <a href="#/channel-settings">Open Channel Settings</a></p>}
      <div className="segmented drawer-tabs" role="group" aria-label="Part of the draft">
        {TABS.filter((t) => t !== 'Review' || mayAsk).map((t) => <button key={t} className={tab === t ? 'on' : ''} aria-pressed={tab === t} onClick={() => setTab(t)}>{t}</button>)}
      </div>
      <div className="drawer-tab">
        {tab === 'Title' && (
          <>
            <label className="field">Title
              <textarea rows={2} value={text.title} readOnly={!canEdit} onChange={(e) => change({ title: e.target.value.replace(/\n/g, ' ') })} />
            </label>
            <Counter details={text} field="title" />
            {used(text, 'title') > LONG_TITLE && used(text, 'title') <= LIMITS.title && <p className="notice">Titles over {LONG_TITLE} characters are cut off in most places.</p>}
            {wrongIn('title')}
            <Checklist list={lists.title} />
            <RiskNote details={text} />
            {text.title.trim() && <TitlePoints title={text.title} />}
          </>
        )}
        {tab === 'Thumbnail' && (
          <>
            <Thumbnail now={picture === 'removed' || !saved ? null : pictureOf(saved)} chosen={picture === 'removed' ? null : picture} canEdit={canEdit} onChoose={(p) => { setNote(null); setPicture(p); }} />
            {canEdit && saved?.picture && picture === null && <div className="drawer-row"><button className="btn btn--ghost" onClick={() => setPicture('removed')}>Remove the saved thumbnail</button></div>}
          </>
        )}
        {tab === 'Description' && (
          <>
            <label className="field">Description
              <textarea rows={14} value={text.description} readOnly={!canEdit} onChange={(e) => change({ description: e.target.value })} />
            </label>
            <Counter details={text} field="description" />
            {wrongIn('description')}
            <Checklist list={lists.description} />
            <RiskNote details={text} />
          </>
        )}
        {tab === 'Tags' && (
          <>
            <Tags tags={text.tags} canEdit={canEdit} onChange={(tags) => change({ tags })} />
            <Counter details={text} field="tags" />
            {wrongIn('tags')}
            <Checklist list={lists.tags} />
            <RiskNote details={text} />
          </>
        )}
        {tab === 'Chapters' && <Chapters description={text.description} list={lists.chapters} onEdit={() => setTab('Description')} />}
        {mayAsk && saved && <VideoReview key={saved.id} subject={{ of: 'draft', id: String(saved.id), title: text.title, description: text.description, published: false, thumbnail: picture === 'removed' ? null : picture?.url ?? pictureOf(saved) }} hidden={tab !== 'Review'} phrase={phrase} onPhrase={setPhrase} file={file} onFile={setFile} />}
        {tab === 'Review' && !saved && <><p className="notice">Save the draft first, so its review has a place.</p><div className="drawer-row"><button className="btn btn--ghost" disabled={busy} onClick={() => work(async () => { await save(); setNote('Draft saved.'); })}>Save draft</button></div></>}
        {tab === 'Time and file' && (
          <>
            <label className="field">Planned time
              <input type="datetime-local" value={time} readOnly={!canEdit} min={toField(new Date().toISOString())} onChange={(e) => { setNote(null); setTime(e.target.value); }} />
            </label>
            <p className="hint">The time in Manila (Asia/Manila). It is only a plan: before the upload you choose whether the video goes public then or stays private.</p>
            {canEdit && <ChooseFile file={file} onChoose={setFile} label="Choose the video file" />}
            <p className="hint">The file goes straight from this browser to YouTube, up to 256 GB. It isn't kept in the draft: choose it when you are ready to upload.</p>
          </>
        )}
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      </div>
      <footer className="drawer-foot">
        {saved && <button className="btn btn--ghost" disabled={busy} onClick={remove}><Trash2 size={16} aria-hidden /> Delete</button>}
        <span className="hint" role="status">{note ?? (unsaved ? 'Not saved yet' : why ?? 'Ready to upload')}</span>
        <button className="btn btn--ghost" disabled={busy || (!unsaved && saved !== null)} onClick={() => work(async () => { await save(); setNote('Draft saved.'); })}>Save draft</button>
        <button className="btn btn--primary" disabled={busy || why !== null} title={why ?? undefined} onClick={review}><Upload size={16} aria-hidden /> Upload…</button>
      </footer>
    </>
  );
}

function ChooseFile({ file, onChoose, label }: { file: File | null; onChoose: (file: File) => void; label: string }) {
  return (
    <div className="drawer-row">
      <label className="btn btn--ghost file-btn"><FileVideo size={16} aria-hidden /> {label}
        <input type="file" accept="video/*,.mkv" onChange={(e) => { const chosen = e.target.files?.[0]; if (chosen) onChoose(chosen); e.target.value = ''; }} />
      </label>
      {file && <span>{file.name}, {megabytes(file.size)}</span>}
    </div>
  );
}

/** An upload that was confirmed: sends the file (`file`: at once), continues one that broke off, and finishes the video. */
function Uploading({ begun, file: first, list, signal, onState, onGone }: Inside & { begun: VideoDraft; file?: File }) {
  const about = begun.upload!;
  const [at, setAt] = useState<UploadCheck | UploadFinish | null>(null);
  const [sent, setSent] = useState<number | null>(null); // null: nothing is being sent
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [videoId, setVideoId] = useState(about.videoId);
  const [notice, setNotice] = useState<string | null>(null);

  const check = () => api<UploadCheck>('POST', `${LIST}/${begun.id}/upload/check`, {});
  const finish = async () => {
    const now = await api<UploadFinish>('POST', `${LIST}/${begun.id}/upload/finish`, {});
    setNotice(now.notice);
    setAt(now);
    return now;
  };

  /** Sends `file`, or without one only asks what has arrived, and then finishes the video: once, as each try costs units. */
  async function run(file: File | null) {
    const stop = signal();
    setBusy(true);
    setFailed(null);
    onState('uploading');
    try {
      const got = file ? await sendFile({ file, check, put: putToYouTube(file.size, about.file.type, stop, setSent), wait: pause, onProgress: setSent, signal: stop }) : await check();
      setSent(null);
      setAt(got);
      if (got.state !== 'arrived') return;
      setVideoId(got.videoId);
      if (!file && !videoId) return; // I only asked: finishing has its own button, with its price
      let now = await finish();
      if (now.state === 'processing') onState('clean'); // the rest can wait: leaving loses nothing
      for (let looks = 0; now.state === 'processing' && looks < LOOKS; looks++) {
        await pause(LOOK_MS);
        if (stop.aborted) return;
        now = await finish();
        quotaChanged();
      }
    } catch (err) {
      if (!stop.aborted) setFailed((err as Error).message);
    } finally {
      if (!stop.aborted) { setSent(null); setBusy(false); onState('clean'); }
      quotaChanged();
    }
  }
  const started = useRef(false);
  useEffect(() => { if (first && !started.current) { started.current = true; void run(first); } }, []);

  function go(file: File) {
    if (!sameFile(about.file, file)) return setFailed(`This is not the file the upload began with (${about.file.name}, ${megabytes(about.file.size)}). Choose that one, or stop this upload and start again.`);
    void run(file);
  }
  const act = (question: string, work: () => Promise<unknown>) => async () => {
    if (!confirm(question)) return;
    setFailed(null);
    try { await work(); } catch (err) { setFailed((err as Error).message); }
  };
  const stopUpload = act('Stop this upload for good? The draft stays, and you can change it and start again.', async () => {
    const answer = await api<{ stopped: boolean; videoId?: string }>('POST', `${LIST}/${begun.id}/upload/stop`, {});
    if (answer.stopped) return onGone();
    setVideoId(answer.videoId!);
    setNotice('The whole file had already arrived, so the video is on YouTube, as private.');
  });
  const remove = act('Remove this draft? The video stays on YouTube as it is there now.', async () => { await api('DELETE', `${LIST}/${begun.id}`); onGone(); });

  const title = <p className="drawer-video"><strong>{begun.title}</strong></p>;
  const links = videoId && (
    <p className="drawer-video"><a href={videoLink(videoId)}>Open in Optimize</a> · <a href={`https://studio.youtube.com/video/${videoId}/edit`} target="_blank" rel="noreferrer">Open in YouTube Studio <ExternalLink size={12} aria-hidden /></a></p>
  );
  const problem = <>{notice && <p className="notice">{notice}</p>}{failed && <p className="notice notice--error" role="alert">{failed}</p>}</>;

  if (at?.state === 'done') {
    return (
      <Review title={at.publishAt ? 'Uploaded and scheduled' : 'Uploaded'} actions={<button className="btn btn--primary" onClick={onGone}>Close</button>}>
        {title}
        <p className="notice notice--ok">{at.publishAt && Date.parse(at.publishAt) > Date.now() ? `The video is private and goes public on ${when(at.publishAt)}.` : notice ? 'The video is on YouTube.' : 'The video is on YouTube. It is private: only you can see it.'}</p>
        {problem}{links}
        <p className="hint">Check "made for kids" and the other settings in YouTube Studio before the video goes public. YouTube may still be processing the file.</p>
      </Review>
    );
  }
  if (at?.state === 'failed' || at?.state === 'none') {
    return (
      <Review title="This upload has ended" actions={<button className="btn btn--primary" onClick={onGone}>Back to the drafts</button>}>
        {title}
        <p className="notice notice--error" role="alert">{at.state === 'failed' ? at.error : 'It was stopped in another window. If the whole file had arrived by then, the video is on YouTube as private: look in YouTube Studio before you start again.'}</p>
        <p className="hint">Your draft is still there. Open it to start the upload again.</p>
      </Review>
    );
  }
  if (videoId) {
    const time = at?.state === 'processing' ? null : about.goesPublicAt; // `processing`: YouTube knows it already
    const left = [time && `make it public on ${when(time)}`, begun.picture && 'put the thumbnail on'].filter(Boolean).join(' and ');
    const units = left ? list.price.look + (time ? list.price.schedule : 0) + (begun.picture ? list.price.thumbnail : 0) : 0;
    return (
      <Review title="The file is on YouTube" actions={<>
        <button className="btn btn--primary" disabled={busy} onClick={() => run(null)}>{busy ? 'Working…' : 'Finish'}</button>
        <button className="btn btn--ghost" disabled={busy} onClick={remove}>Remove the draft</button>
      </>}>
        {title}
        <p className="notice" role="status">{at?.state === 'processing' ? `${at.publishAt ? `The video goes public on ${when(at.publishAt)}. ` : ''}Its thumbnail waits until YouTube has processed the video. This page looks every 30 seconds; you can also come back later and press Finish.` : left ? `Still to do: ${left}.` : 'Nothing is left to do.'}</p>
        {problem}{links}
        <p className="hint">Finish costs up to {units} of today's {n(DAILY_LIMIT)} YouTube units. What is done already is not done again.</p>
      </Review>
    );
  }
  const total = about.file.size, percent = sent === null ? null : Math.floor((sent / total) * 100);
  return (
    <Review title={busy ? 'Uploading to YouTube' : 'This upload is not finished'} actions={busy ? <span className="hint">Keep this page open. If it breaks off, you can continue later.</span>
      : <><button className="btn btn--ghost" onClick={() => run(null)}>Check what has arrived</button><button className="btn btn--ghost" onClick={stopUpload}>Stop this upload</button></>}>
      {title}
      <p className="hint">{about.file.name}, {megabytes(total)}, begun {when(about.startedAt)}. {about.goesPublicAt ? `It goes public on ${when(about.goesPublicAt)}, private until then.` : 'It stays private.'}</p>
      {busy && <><progress className="upload-bar" max={100} value={percent ?? undefined} aria-label="Upload" /><p role="status">{percent === null ? 'Asking YouTube…' : percent >= 100 ? 'YouTube is saving the file…' : `${percent}%, ${megabytes(sent!)} of ${megabytes(total)}`}</p></>}
      {problem}
      {!busy && <><p>{at?.state === 'sending' && `YouTube has ${megabytes(at.received)} of ${megabytes(total)}. `}Choose the same file again to continue where it stopped.</p><ChooseFile file={null} onChoose={go} label="Choose the same file" /></>}
      {!busy && list.missing && <p className="notice">{list.missing}</p>}
    </Review>
  );
}
