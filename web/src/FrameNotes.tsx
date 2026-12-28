import { useEffect, useRef, useState, type FormEvent, type ReactNode, type RefObject } from 'react';
import { ArrowLeft, Columns2, MessageSquareText, Pencil, Plus, Trash2 } from 'lucide-react';
import { MAX_NAME, MAX_NOTE, MAX_REVIEWS, MAX_VERSIONS, secondText, SHARE_DAYS } from '../../server/frame-note-rules.ts';
import type { FrameNote, FrameReview, FrameReviewRow } from '../../server/frame-notes.ts';
import type { MyVideos } from '../../server/optimize.ts';
import { api, quotaChanged } from './api.ts';
import { FrameDrawing } from './FrameDrawing.tsx';
import { DRAFTS_LINK, leaving, reviewLink } from './route.ts';
import { Switch } from './TitleGenerator.tsx';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';
import { YouTubePlayer, type Controls } from './YouTubePlayer.tsx';

const AT = '/api/reviews';
const day = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'Asia/Manila', year: 'numeric', month: 'long', day: 'numeric' });

/** Reviews of a video: notes and drawings at a time, versions, and a link for others. */
export const FrameNotes = ({ review }: { review?: number }) => (review ? <OneReview key={review} id={review} /> : <AllReviews />);

/** One of my videos, or a link. A private one is on YouTube, but its player shows it to nobody. */
function VideoField({ value, onChange }: { value: string; onChange: (video: string, title?: string) => void }) {
  const videos = useApi<MyVideos>('/api/optimize/videos').data?.videos ?? [];
  return (
    <>
      {videos.length > 0 && <label className="field">One of my videos
        <select value={videos.some((v) => v.id === value) ? value : ''} onChange={(e) => onChange(e.target.value, videos.find((v) => v.id === e.target.value)?.title)}>
          <option value="">Choose a video</option>
          {videos.map((v) => { const hidden = v.visibility === 'private' || v.visibility === 'scheduled'; return <option key={v.id} value={v.id} disabled={hidden}>{v.title}{hidden ? ' (private: set it to Unlisted first)' : v.visibility === 'unlisted' ? ' (unlisted)' : ''}</option>; })}
        </select>
      </label>}
      <label className="field">{videos.length > 0 ? 'Or a YouTube link' : 'YouTube link'}<input value={value} onChange={(e) => onChange(e.target.value)} placeholder="https://youtu.be/…" /></label>
      <p className="hint">The video plays from YouTube: youtubeIQ's free database is too small for video files. For a video that is not out yet, upload it in <a href={DRAFTS_LINK}>Drafts</a> and set it to <strong>Unlisted</strong> in YouTube Studio. Checking it uses 1 of today's YouTube units.</p>
    </>
  );
}

function AllReviews() {
  const { data, error } = useApi<{ reviews: FrameReviewRow[] }>(AT);
  const [name, setName] = useState(''), [video, setVideo] = useState(''), [busy, setBusy] = useState(false), [failed, setFailed] = useState<string | null>(null);
  const given = useRef(''); // the name the chosen video gave, so another choice may replace it
  async function start(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailed(null);
    try { location.hash = reviewLink((await api<FrameReview>('POST', AT, { name, video })).id); } catch (err) { setFailed((err as Error).message); setBusy(false); } finally { quotaChanged(); }
  }
  const full = data !== null && data.reviews.length >= MAX_REVIEWS;
  return (
    <div className="titles-page">
      <form className="card titles-form" onSubmit={(e) => void start(e)} aria-label="New review">
        <h2>New review</h2>
        <VideoField value={video} onChange={(v, title) => { setVideo(v); if (title && (!name || name === given.current)) { given.current = title.slice(0, MAX_NAME); setName(given.current); } }} />
        <label className="field">Name<input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} placeholder="Skills video, first cut" /></label>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
        <button className="btn btn--primary" disabled={busy || full || !name.trim() || !video.trim()}><Plus size={16} aria-hidden /> {busy ? 'Starting…' : 'Start the review'}</button>
        {full && <p className="hint">You have {MAX_REVIEWS} reviews, the most there can be. Delete one to start another.</p>}
      </form>
      <section aria-label="My reviews">
        <h2 className="section-title">My reviews</h2>
        {error && <p className="notice notice--error" role="alert">Couldn't load your reviews: {error}</p>}
        {!data ? !error && <span className="skeleton drawer-skeleton" aria-label="Loading" />
          : !data.reviews.length ? <div className="empty"><MessageSquareText size={32} aria-hidden /><p>No reviews yet. Start one above.</p></div>
            : <ul className="idea-list">{data.reviews.map((r) => (
              <li key={r.id} className="note-review">
                <img src={`https://i.ytimg.com/vi/${r.videoId}/mqdefault.jpg`} alt="" loading="lazy" />
                <div>
                  <p className="titles-title"><a href={reviewLink(r.id)}><strong>{r.name}</strong></a>{r.shared && <span className="score-chip score-chip--none">Shared</span>}</p>
                  <small>{r.notes ? `${r.open} open of ${r.notes} ${r.notes === 1 ? 'note' : 'notes'}` : 'No notes yet'} · {r.versions} {r.versions === 1 ? 'version' : 'versions'} · changed {ago(r.changedAt)}</small>
                </div>
              </li>
            ))}</ul>}
      </section>
    </div>
  );
}

type Act = (method: 'POST' | 'DELETE', path: string, body?: unknown) => Promise<boolean>;

function OneReview({ id }: { id: number }) {
  const path = `${AT}/${id}`, first = useApi<FrameReview>(path);
  const [changed, setChanged] = useState<FrameReview | null>(null), review = changed ?? first.data;
  const [failed, setFailed] = useState<string | null>(null), [busy, setBusy] = useState(false);
  const [left, setLeft] = useState<number | null>(null), [right, setRight] = useState<number | null>(null); // the versions shown; right: only side by side
  const [open, setOpen] = useState<'name' | 'version' | 'delete' | 'share' | null>(null);
  const player = useRef<Controls>(null), other = useRef<Controls>(null);

  /** Changes the review and shows it as it is then. False: it was refused, and the page says why. */
  const act: Act = async (method, at, body) => {
    setBusy(true);
    setFailed(null);
    try { setChanged(await api<FrameReview>(method, path + at, body)); return true; } catch (err) { setFailed((err as Error).message); return false; } finally { setBusy(false); }
  };
  const back = <a className="link-btn" href="#/reviews"><ArrowLeft size={16} aria-hidden /> All reviews</a>;
  if (!review) return <div className="titles-page"><div>{back}</div>{first.error ? <p className="notice notice--error" role="alert">{first.error === 'not found' ? 'This review is gone.' : first.error}</p> : <span className="skeleton drawer-skeleton" aria-label="Loading" />}</div>;

  const { versions } = review, a = versions.find((v) => v.id === left) ?? versions.at(-1)!, b = right === null ? null : versions.find((v) => v.id === right) ?? null;
  const toggle = (what: typeof open) => setOpen(open === what ? null : what);
  const pick = (value: number, set: (v: number) => void, label: string) => <label className="field">{label}<select value={value} onChange={(e) => set(Number(e.target.value))}>{versions.map((v) => <option key={v.id} value={v.id}>Version {v.number}, added {day(v.madeAt)}</option>)}</select></label>;
  const notes = (version: number, controls: RefObject<Controls | null>) => <Notes key={'notes-' + version} review={review} version={version} controls={controls} busy={busy} act={act} />;
  return (
    <div className={'titles-page' + (b ? ' note-wide' : '')}>
      <div>{back}</div>
      <section aria-label={review.name}>
        <h2 className="note-name">{review.name}</h2>
        <div className="note-tools">
          <button className="btn btn--ghost" aria-expanded={open === 'share'} onClick={() => toggle('share')}>{review.share ? 'Shared' : 'Share'}</button>
          <button className="btn btn--ghost" aria-expanded={open === 'version'} disabled={versions.length >= MAX_VERSIONS} onClick={() => toggle('version')}><Plus size={16} aria-hidden /> New version</button>
          {versions.length > 1 && <button className="btn btn--ghost" aria-pressed={b !== null} onClick={() => { if (b) return setRight(null); setLeft(versions.filter((v) => v.id !== a.id).at(-1)!.id); setRight(a.id); }}><Columns2 size={16} aria-hidden /> {b ? 'One version' : 'Side by side'}</button>}
          <button className="btn btn--ghost" aria-expanded={open === 'name'} onClick={() => toggle('name')}><Pencil size={16} aria-hidden /> Rename</button>
          <button className="btn btn--ghost btn--danger" aria-expanded={open === 'delete'} onClick={() => toggle('delete')}><Trash2 size={16} aria-hidden /> Delete</button>
        </div>
        {open === 'share' && <Share review={review} busy={busy} act={act} />}
        {open === 'version' && <NewVersion busy={busy} onAdd={async (video) => { const did = await act('POST', '/versions', { video }); quotaChanged(); if (did) { setLeft(null); setRight(null); setOpen(null); } }} />}
        {open === 'name' && <Rename name={review.name} busy={busy} onSave={async (name) => { if (await act('POST', '', { name })) setOpen(null); }} />}
        {open === 'delete' && <p className="notice" role="alert">Delete this review with its notes and drawings? The video stays on YouTube.{' '}
          <button className="link-btn" disabled={busy} onClick={() => { setBusy(true); api('DELETE', path).then(() => { location.hash = '#/reviews'; }, (e: Error) => { setFailed(e.message); setBusy(false); }); }}>Yes, delete the review</button>{' '}
          {versions.length > 1 && <button className="link-btn" disabled={busy} onClick={() => void act('DELETE', '/versions/' + a.id).then((did) => { if (did) { setLeft(null); setRight(null); setOpen(null); } })}>Only version {a.number}</button>}{' '}
          <button className="link-btn" onClick={() => setOpen(null)}>Keep it</button></p>}
      </section>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {b ? (
        <section aria-label="Side by side">
          <div className="note-tools">
            <button className="btn btn--primary" onClick={() => { player.current?.play(); other.current?.play(); }}>Play both</button>
            <button className="btn btn--ghost" onClick={() => { player.current?.pause(); other.current?.pause(); }}>Pause both</button>
            <button className="btn btn--ghost" onClick={() => { const at = player.current?.time() ?? 0; player.current?.go(at); other.current?.go(at); }}>Right one to the same time</button>
          </div>
          <div className="note-sides">
            <div>{pick(a.id, setLeft, 'Left')}<YouTubePlayer videoId={a.videoId} title={`Version ${a.number}`} controls={player} />{notes(a.id, player)}</div>
            <div>{pick(b.id, setRight, 'Right, without sound')}<YouTubePlayer key={b.id} videoId={b.videoId} title={`Version ${b.number}`} muted controls={other} />{notes(b.id, other)}</div>
          </div>
        </section>
      ) : (
        <>
          <section aria-label="Video">
            {versions.length > 1 && pick(a.id, setLeft, 'Version')}
            <YouTubePlayer videoId={a.videoId} title={`Version ${a.number}`} controls={player} />
          </section>
          <NewNote key={'new-' + a.id} version={a.id} controls={player} busy={busy} act={act} />
          {notes(a.id, player)}
        </>
      )}
    </div>
  );
}

function NewNote({ version, controls, busy, act }: { version: number; controls: RefObject<Controls | null>; busy: boolean; act: Act }) {
  const [at, setAt] = useState(0), [text, setText] = useState(''), [drawn, setDrawn] = useState<{ picture: string; at: number } | null>(null);
  const [drawing, setDrawing] = useState(false), [file, setFile] = useState<File | null>(null);
  useEffect(() => { const timer = setInterval(() => setAt(controls.current?.time() ?? 0), 250); return () => clearInterval(timer); }, []);
  useEffect(() => {
    if (!text.trim() && !drawn) return;
    const stay = () => confirm('Leave without the note you are writing?');
    leaving.allowed = stay;
    return () => { if (leaving.allowed === stay) leaving.allowed = null; };
  }, [text, drawn]);
  const time = drawn?.at ?? at;
  async function add(e: FormEvent) {
    e.preventDefault();
    if (await act('POST', '/notes', { version, at: time, text, ...(drawn ? { picture: drawn.picture } : {}) })) { setText(''); setDrawn(null); }
  }
  return (
    <>
    <form className="card titles-form" onSubmit={(e) => void add(e)} aria-label="New note">
      <label className="field">Note at {secondText(time)}
        <textarea rows={3} value={text} maxLength={MAX_NOTE} onFocus={() => controls.current?.pause()} onChange={(e) => setText(e.target.value)} placeholder="Stop the video where you want to say something, and write it here" />
      </label>
      {drawn && <div className="note-drawn"><img src={'data:image/jpeg;base64,' + drawn.picture} alt="Your drawing" /><button type="button" className="link-btn" onClick={() => setDrawn(null)}>Take the drawing out</button></div>}
      <div className="note-tools">
        <button className="btn btn--primary" disabled={busy || !text.trim()}>{busy ? 'Saving…' : 'Add the note'}</button>
        {!drawn && <button type="button" className="btn btn--ghost" onClick={() => { controls.current?.pause(); setDrawing(true); }}><Pencil size={16} aria-hidden /> Draw on the picture</button>}
      </div>
    </form>
    {drawing && <FrameDrawing at={Math.round(at * 10) / 10} file={file} onFile={setFile} onSave={(picture, at) => setDrawn({ picture, at })} onClose={() => setDrawing(false)} />}
    </>
  );
}

function Notes({ review, version, controls, busy, act }: { review: FrameReview; version: number; controls: RefObject<Controls | null>; busy: boolean; act: Act }) {
  const [show, setShow] = useState<'all' | 'open'>('all'), [editing, setEditing] = useState<number | null>(null);
  const all = review.notes.filter((n) => n.version === version), open = all.filter((n) => !n.done), shown = show === 'open' ? open : all;
  if (!all.length) return <p className="hint">No notes at this version yet.</p>;
  return (
    <section aria-label="Notes">
      <div className="titles-switches"><h3 className="section-title">Notes</h3><Switch label="Show" value={show} options={[['all', `All (${all.length})`], ['open', `Open (${open.length})`]]} onChange={setShow} /></div>
      {!shown.length && <p className="hint">All notes are done.</p>}
      <ol className="idea-list">{shown.map((n) => (
        <li key={n.id} className={n.done ? 'note-done' : ''}>
          <div className="titles-title">
            <button className="score-chip note-time" onClick={() => controls.current?.go(n.at)} aria-label={`Go to ${secondText(n.at)}`}>{secondText(n.at)}</button>
            <label className="note-check"><input type="checkbox" checked={n.done} disabled={busy} onChange={() => void act('POST', '/notes/' + n.id, { done: !n.done })} /> Done</label>
          </div>
          {editing === n.id ? <EditNote note={n} busy={busy} onCancel={() => setEditing(null)} onSave={async (text) => { if (await act('POST', '/notes/' + n.id, { text })) setEditing(null); }} /> : <p className="report-wish">{n.text}</p>}
          {n.picture && <img className="note-picture" src={`${AT}/${review.id}/notes/${n.id}/picture`} alt={`Drawing on the picture at ${secondText(n.at)}`} loading="lazy" />}
          <div className="drawer-row">
            <small>{n.author === null ? 'Me' : `${n.author}, with the link`}</small>
            {n.author === null && editing !== n.id && <button className="link-btn" onClick={() => setEditing(n.id)}>Edit</button>}
            <button className="link-btn" disabled={busy} onClick={() => { if (confirm('Delete this note?')) void act('DELETE', '/notes/' + n.id); }}>Delete</button>
          </div>
        </li>
      ))}</ol>
    </section>
  );
}

function EditNote({ note, busy, onSave, onCancel }: { note: FrameNote; busy: boolean; onSave: (text: string) => void; onCancel: () => void }) {
  const [text, setText] = useState(note.text);
  return (
    <>
      <label className="field">Note<textarea rows={3} value={text} maxLength={MAX_NOTE} onChange={(e) => setText(e.target.value)} autoFocus /></label>
      <div className="drawer-row"><button className="btn btn--primary" disabled={busy || !text.trim()} onClick={() => onSave(text)}>Save</button><button className="btn btn--ghost" onClick={onCancel}>Cancel</button></div>
    </>
  );
}

/** A form of one field under the title. */
const Small = ({ label, onSubmit, children }: { label: string; onSubmit: () => void; children: ReactNode }) => <form className="card titles-form" aria-label={label} onSubmit={(e) => { e.preventDefault(); onSubmit(); }}>{children}</form>;

function Rename({ name: old, busy, onSave }: { name: string; busy: boolean; onSave: (name: string) => void }) {
  const [name, setName] = useState(old);
  return <Small label="Rename" onSubmit={() => onSave(name)}><label className="field">Name<input value={name} maxLength={MAX_NAME} onChange={(e) => setName(e.target.value)} autoFocus /></label><button className="btn btn--primary" disabled={busy || !name.trim()}>Save</button></Small>;
}

function NewVersion({ busy, onAdd }: { busy: boolean; onAdd: (video: string) => void }) {
  const [video, setVideo] = useState('');
  return <Small label="New version" onSubmit={() => onAdd(video)}><VideoField value={video} onChange={setVideo} /><button className="btn btn--primary" disabled={busy || !video.trim()}>{busy ? 'Adding…' : 'Add the version'}</button></Small>;
}

const LASTS = (days: (typeof SHARE_DAYS)[number]) => (days === null ? 'until I switch it off' : `for ${days} days`);

function Share({ review: { share }, busy, act }: { review: FrameReview; busy: boolean; act: Act }) {
  const [days, setDays] = useState<(typeof SHARE_DAYS)[number]>(7), [said, setSaid] = useState('');
  const field = useRef<HTMLInputElement>(null), link = share && location.origin + share.path;
  const copy = () => { field.current!.select(); navigator.clipboard.writeText(link!).then(() => setSaid('The link is copied.'), () => setSaid('Press Ctrl + C to copy the link.')); };
  const lasts = <label className="field">{share ? 'From now on it works' : 'It works'}<select value={String(days)} onChange={(e) => setDays(e.target.value === 'null' ? null : Number(e.target.value) as 7 | 30)}>{SHARE_DAYS.map((d) => <option key={String(d)} value={String(d)}>{LASTS(d)}</option>)}</select></label>;
  return (
    <Small label="Share" onSubmit={() => void act('POST', '/share', { days })}>
      <p className="hint">Everybody with the link can watch all versions, read all notes and drawings, and write notes, without an account. That includes an unlisted video. Nothing else of youtubeIQ is shown.</p>
      {link && <>
        <label className="field">Link<input ref={field} readOnly value={link} onFocus={(e) => e.target.select()} /></label>
        <p className="hint">{share.until ? `It works until ${new Date(share.until).toLocaleString('en-US', { timeZone: 'Asia/Manila', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit' })}.` : 'It works until you switch it off.'} <span role="status">{said}</span></p>
      </>}
      {lasts}
      <div className="note-tools">
        {link && <button type="button" className="btn btn--primary" onClick={copy}>Copy the link</button>}
        <button className={'btn ' + (link ? 'btn--ghost' : 'btn--primary')} disabled={busy}>{link ? 'Change how long' : 'Make the link'}</button>
        {link && <button type="button" className="btn btn--ghost btn--danger" disabled={busy} onClick={() => void act('DELETE', '/share')}>Switch it off</button>}
      </div>
    </Small>
  );
}
