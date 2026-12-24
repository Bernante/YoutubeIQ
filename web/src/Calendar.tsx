import { useEffect, useRef, useState, type DragEvent, type FormEvent, type ReactNode, type RefObject } from 'react';
import { CalendarClock, ChevronLeft, ChevronRight, FileVideo, Lightbulb, Plus, Star, X } from 'lucide-react';
import type { BestTime } from '../../server/best-time.ts';
import type { DraftList, VideoDraft } from '../../server/drafts.ts';
import type { MyVideos } from '../../server/optimize.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import type { Rescheduled } from '../../server/video-editor.ts';
import { api, quotaChanged, type Me } from './api.ts';
import { outcome, verdict } from './best-time-text.ts';
import { at, board, clockText, dayOf, dayText, dropTime, inMonth, monthDays, onDay, STAGES, step, timeOf, tooSoon, toItems, weekDays, whenText, type Item, type Stage, type View } from './calendar.ts';
import { DraftDrawer } from './Drafts.tsx';
import { calendarLink } from './route.ts';
import { useApi } from './use-api.ts';
import { VideoDrawer } from './VideoDrawer.tsx';

const NAMES: Record<Stage, string> = { idea: 'Idea', draft: 'Draft', scheduled: 'Scheduled', published: 'Published' };
const EMPTY: Record<Stage, string> = { idea: 'No ideas yet.', draft: 'No drafts.', scheduled: 'Nothing is scheduled on YouTube.', published: 'Nothing published yet.' };
const IN_A_CELL = 3;
const UNITS = 51; // 1 to look at the video first, 50 to change its time
const PHONE = '(max-width: 720px)';
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);

function usePhone(): boolean {
  const [phone, setPhone] = useState(() => matchMedia(PHONE).matches);
  useEffect(() => {
    const query = matchMedia(PHONE), change = () => setPhone(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  return phone;
}

type Props = { role: Me['role'] | null; view?: View; day?: string; video?: string; draft?: number | 'new' };

/** Posted and scheduled videos from YouTube with my own ideas and drafts, by day or by stage. `video`, `draft`: the one open in its drawer. */
export function Calendar({ role, view = 'month', day: picked, video: openVideo, draft: openDraft }: Props) {
  const [videos, setVideos] = useState<MyVideos | null>(null);
  const [drafts, setDrafts] = useState<DraftList | null>(null);
  const [failed, setFailed] = useState<{ videos?: string; drafts?: string }>({});
  const [show, setShow] = useState<Stage | 'all'>('all');
  const [problem, setProblem] = useState<string | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [dragged, setDragged] = useState<string | null>(null); // its key, for the looks
  const held = useRef<Item | null>(null); // read by the events, which can come before the page is drawn again
  const [over, setOver] = useState<string | null>(null);
  const [moving, setMoving] = useState<{ item: Item; to: string | null } | null>(null);
  const [adding, setAdding] = useState(false);
  const phone = usePhone();
  const { data: best, error: noBest } = useApi<BestTime>('/api/best-time');

  const loadDrafts = () => api<DraftList>('GET', '/api/drafts').then((d) => { setDrafts(d); setFailed((f) => ({ ...f, drafts: undefined })); }, (e: Error) => setFailed((f) => ({ ...f, drafts: e.message })));
  const loadVideos = () => api<MyVideos>('GET', '/api/optimize/videos').then((v) => { setVideos(v); setFailed((f) => ({ ...f, videos: undefined })); }, (e: Error) => setFailed((f) => ({ ...f, videos: e.message }))).finally(quotaChanged);
  // Again when a drawer closes: what it showed may have changed.
  const open = openVideo !== undefined || openDraft !== undefined;
  useEffect(() => { if (!open || !drafts) { void loadDrafts(); void loadVideos(); } }, [open]);

  const today = dayOf(new Date()), day = picked ?? today;
  const link = (to: Parameters<typeof calendarLink>[0]) => calendarLink({ view, day: picked, ...to });
  const go = (to: Parameters<typeof calendarLink>[0]) => { location.hash = link(to); };
  const { items: all, hidden } = toItems(videos?.videos ?? [], drafts?.drafts ?? []);
  const items = show === 'all' ? all : all.filter((i) => i.stage === show);
  const loose = items.filter((i) => !i.at && i.draft);
  const owner = role === 'owner';

  /** Saves a draft with another time or stage. */
  async function plan(draft: VideoDraft, to: { plannedAt?: string | null; idea?: boolean }, done: string): Promise<boolean> {
    setBusy(true);
    setProblem(null);
    setSaid(null);
    try {
      const saved = await api<VideoDraft>('POST', `/api/drafts/${draft.id}`, { seen: draft.version, draft, plannedAt: draft.plannedAt, ...to });
      setDrafts((l) => l && { ...l, drafts: l.drafts.map((d) => (d.id === saved.id ? saved : d)) });
      setSaid(done);
      return true;
    } catch (err) {
      await loadDrafts(); // changed in another window: show it as it is now
      setProblem((err as Error).message);
      return false;
    } finally { setBusy(false); }
  }

  /** Between Idea and Draft on the board. */
  const turn = (item: Item) => { if (item.draft && !busy) void plan(item.draft, { idea: !item.draft.idea }, `"${item.title}" is ${item.draft.idea ? 'a draft now' : 'an idea again'}.`); };
  const planFor = (item: Item & { draft: VideoDraft }, to: string | null) => plan(item.draft, { plannedAt: to }, to ? `"${item.title}" is planned for ${whenText(to)}.` : `"${item.title}" has no planned time any more.`);

  /** A card was dropped: a plan moves at once, a video on YouTube only after I confirm. */
  function drop(item: Item, onto: string, hour: number | null) {
    setProblem(null);
    setSaid(null);
    const to = dropTime(item, onto, hour, new Date());
    if (!to) return;
    if ('error' in to) return setProblem(to.error);
    if (item.draft) return void planFor(item, to.at);
    setMoving({ item, to: to.at });
  }

  const letGo = () => { held.current = null; setDragged(null); setOver(null); };
  /** Makes an element take cards; `id` is only for its highlight. */
  const target = (id: string, take: (item: Item) => void, takes: (item: Item) => boolean = () => true) => (!owner ? {} : {
    'data-over': over === id ? '' : undefined,
    onDragOver: (e: DragEvent) => { if (held.current && takes(held.current) && !busy) { e.preventDefault(); if (over !== id) setOver(id); } },
    onDragLeave: (e: DragEvent) => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null); },
    onDrop: (e: DragEvent) => { e.preventDefault(); const item = held.current; letGo(); if (item) take(item); },
  });
  const onDate = (date: string, hour: number | null = null) => target(date + (hour ?? ''), (item) => drop(item, date, hour));

  const card = (item: Item, look: 'line' | 'card', more?: ReactNode) => (
    <Entry key={item.key} item={item} peak={best && planned(item) ? verdict(best, item.at) : null} look={look} href={link(item.draft ? { draft: item.draft.id } : { video: item.video.id })} faded={dragged === item.key}
      drag={owner && !busy && !item.fixed && !phone ? { draggable: true, onDragStart: (e) => { e.dataTransfer.setData('text/plain', item.title); e.dataTransfer.effectAllowed = 'move'; held.current = item; setDragged(item.key); }, onDragEnd: letGo } : null}
      onMove={owner && !item.fixed ? () => { if (busy) return; setProblem(null); setSaid(null); setMoving({ item, to: item.at }); } : null}>{more}</Entry>
  );
  const dayHead = (date: string, format: Intl.DateTimeFormatOptions) => <a className="cal-day" href={link({ view: 'day', day: date })} aria-label={dayText(date, { weekday: 'long', month: 'long', day: 'numeric' })} aria-current={date === today ? 'date' : undefined}>{dayText(date, format)}</a>;

  const days = view === 'month' ? monthDays(day) : view === 'week' ? weekDays(day) : [day];
  const title = view === 'month' ? dayText(day, { month: 'long', year: 'numeric' }) : view === 'week' ? `${dayText(days[0], { month: 'short', day: 'numeric' })} to ${dayText(days[6], { month: 'short', day: 'numeric', year: 'numeric' })}` : dayText(day, { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
  const loading = (!videos && !failed.videos) || (!drafts && !failed.drafts);

  return (
    <div className="calendar">
      {openVideo && <VideoDrawer key={openVideo} id={openVideo} role={role} onTitle={() => {}} onClose={() => go({})} />}
      {openDraft !== undefined && drafts && role && <DraftDrawer key={openDraft} draft={drafts.drafts.find((d) => d.id === openDraft) ?? null} isNew={openDraft === 'new'} role={role} list={drafts} onClose={() => go({})} />}
      {moving && <MoveDialog {...moving} best={best} onClose={() => setMoving(null)} onPlan={planFor}
        onVideo={(id, publishAt, done) => { setVideos((l) => l && { ...l, videos: l.videos.map((v) => (v.id === id ? { ...v, publishAt } : v)) }); if (done) setSaid(done); }} onLost={loadVideos} />}
      {adding && <IdeaDialog onClose={() => setAdding(false)} onAdded={(d) => { setDrafts((l) => l && { ...l, drafts: [d, ...l.drafts] }); setProblem(null); setSaid(`"${d.title}" is on your list of ideas.`); }} />}

      <div className="cal-bar">
        {view !== 'board' && (
          <div className="cal-when">
            <a className="round-btn round-btn--32" href={link({ day: step(view, day, -1) })} aria-label={`Previous ${view}`}><ChevronLeft size={18} aria-hidden /></a>
            <a className="round-btn round-btn--32" href={link({ day: step(view, day, 1) })} aria-label={`Next ${view}`}><ChevronRight size={18} aria-hidden /></a>
            <h2>{title}</h2>
            <a className="btn btn--ghost" href={calendarLink({ view })}>Today</a>
            <input type="month" value={day.slice(0, 7)} aria-label="Go to a month" onChange={(e) => { if (/^\d{4}-(0\d|1[0-2])$/.test(e.target.value)) go({ day: e.target.value + '-01' }); }} />
          </div>
        )}
        <div className="cal-tools">
          {view !== 'board' && (
            <label className="chip chip--outline">
              <select value={view} onChange={(e) => go({ view: e.target.value as View })} aria-label="Show a month, a week or a day"><option value="month">Month</option><option value="week">Week</option><option value="day">Day</option></select>
            </label>
          )}
          <label className="chip chip--outline">
            <select value={show} onChange={(e) => setShow(e.target.value as Stage | 'all')} aria-label="Status"><option value="all">All</option>{STAGES.map((s) => <option key={s} value={s}>{NAMES[s]}</option>)}</select>
          </label>
          <div className="segmented" role="group" aria-label="Calendar or board">
            <button className={view === 'board' ? '' : 'on'} aria-pressed={view !== 'board'} onClick={() => { if (view === 'board') go({ view: 'month' }); }}>Calendar</button>
            <button className={view === 'board' ? 'on' : ''} aria-pressed={view === 'board'} onClick={() => go({ view: 'board' })}>Board</button>
          </div>
          {role === 'owner' && <><button className="btn btn--ghost" onClick={() => setAdding(true)}><Lightbulb size={16} aria-hidden /> New idea</button><a className="btn btn--primary" href={link({ draft: 'new' })}><Plus size={16} aria-hidden /> New video</a></>}
        </div>
      </div>

      <p className="hint">
        Times are in Manila (Asia/Manila). Published and scheduled videos come from YouTube, ideas and drafts are yours.
        {role === 'owner' && (phone ? ' Use the clock on a card to change its time.' : ' Drag a card to another day, or use its clock.')}
        {hidden > 0 && <> {hidden} private {hidden === 1 ? 'video has' : 'videos have'} no time, so {hidden === 1 ? 'it is' : 'they are'} only in <a href="#/optimize">Optimize</a>.</>}
      </p>
      <p className="hint">
        {best ? <>{outcome(best)} <a href="#/best-time">Best Time to Post</a></> : noBest && `Planned times can't be marked as peak or not just now: ${noBest}`}
      </p>
      <div role="status">{said && <p className="notice notice--ok">{said}</p>}</div>
      {problem && <p className="notice notice--error" role="alert">{problem}</p>}
      {failed.videos && <p className="notice notice--error" role="alert">Couldn't load your videos: {failed.videos}</p>}
      {failed.drafts && <p className="notice notice--error" role="alert">Couldn't load your ideas and drafts: {failed.drafts}</p>}
      {videos?.missing && <p className="notice">{videos.missing} {role === 'owner' && <a href="#/channel-settings">Open Channel Settings</a>}</p>}

      {loading ? <span className="skeleton cal-skeleton" aria-label="Loading" /> : view === 'board' ? (
        <div className="cal-board">
          {STAGES.filter((s) => show === 'all' || show === s).map((stage) => {
            const cards = board(items, stage), own = stage === 'idea' || stage === 'draft';
            return (
              <section key={stage} aria-label={NAMES[stage]} {...(own ? target(stage, turn, (i) => i.draft !== undefined && i.stage !== stage) : {})}>
                <h3><span className={'cal-dot cal-dot--' + stage} aria-hidden /> {NAMES[stage]} <span className="hint">{cards.length}</span></h3>
                {!cards.length && <p className="hint">{stage === 'scheduled' && (videos?.missing || failed.videos) ? "youtubeIQ can't see scheduled videos just now." : stage === 'published' && failed.videos ? 'Not loaded.' : EMPTY[stage]}</p>}
                <ul>{cards.map((i) => card(i, 'card', i.draft && !i.fixed && owner && <button className="link-btn" onClick={() => turn(i)}>{i.draft.idea ? 'Make it a draft' : 'Back to ideas'}</button>))}</ul>
              </section>
            );
          })}
        </div>
      ) : (
        <>
          {loose.length > 0 && (
            <section className="cal-loose" aria-label="Without a day" {...target('loose', (i) => { if (i.draft) void planFor(i, null); }, (i) => i.draft !== undefined && i.at !== null)}>
              <h3>Without a day <span className="hint">{loose.length}</span></h3>
              <ul>{loose.map((i) => card(i, 'line'))}</ul>
            </section>
          )}
          {phone ? <DayList days={days} month={view === 'month' ? day : null} today={today} items={items} head={(d) => dayHead(d, { weekday: 'long', month: 'short', day: 'numeric' })} card={(i) => card(i, 'card')} />
            : view === 'day' ? (
              <ol className="cal-hours">
                {HOURS.map((hour) => <li key={hour} {...onDate(day, hour)}><time>{clockText(at(day, `${String(hour).padStart(2, '0')}:00`))}</time><ul>{onDay(items, day).filter((i) => Number(timeOf(i.at!).slice(0, 2)) === hour).map((i) => card(i, 'line'))}</ul></li>)}
              </ol>
            ) : (
              <div className={'cal-grid cal-grid--' + view}>
                {days.slice(0, 7).map((d) => <div key={d} className="cal-weekday">{dayText(d, { weekday: 'short' })}</div>)}
                {days.map((d) => {
                  const here = onDay(items, d), some = view === 'week' || here.length <= IN_A_CELL ? here : here.slice(0, IN_A_CELL - 1);
                  return (
                    <div key={d} className={'cal-cell' + (view === 'month' && !inMonth(d, day) ? ' cal-cell--other' : '')} {...onDate(d)}>
                      {dayHead(d, view === 'week' || d.endsWith('-01') ? { month: 'short', day: 'numeric' } : { day: 'numeric' })}
                      <ul>{some.map((i) => card(i, view === 'week' ? 'card' : 'line'))}</ul>
                      {some.length < here.length && <a className="cal-more" href={link({ view: 'day', day: d })}>{here.length - some.length} more</a>}
                    </div>
                  );
                })}
              </div>
            )}
        </>
      )}
    </div>
  );
}

/** On a phone: the days under each other; of a month only the days that have something. */
function DayList({ days, month, today, items, head, card }: { days: string[]; month: string | null; today: string; items: Item[]; head: (day: string) => ReactNode; card: (item: Item) => ReactNode }) {
  const shown = days.map((day) => ({ day, here: onDay(items, day) })).filter(({ day, here }) => !month || (inMonth(day, month) && (here.length > 0 || day === today)));
  if (!shown.length) return <div className="empty"><CalendarClock size={32} aria-hidden /><p>Nothing in this month.</p></div>;
  return <ol className="cal-list">{shown.map(({ day, here }) => <li key={day}>{head(day)}{here.length ? <ul>{here.map(card)}</ul> : <p className="hint">Nothing on this day.</p>}</li>)}</ol>;
}

type Drag = { draggable: true; onDragStart: (e: DragEvent) => void; onDragEnd: () => void };

/** Not out yet, and with a time. */
const planned = (i: Item): i is Item & { at: string } => i.stage !== 'published' && i.at !== null && Date.parse(i.at) > Date.now();

function Entry({ item: i, peak, look, href, faded, drag, onMove, children }: { item: Item; peak: ReturnType<typeof verdict> | null; look: 'line' | 'card'; href: string; faded: boolean; drag: Drag | null; onMove: (() => void) | null; children?: ReactNode }) {
  const about = [NAMES[i.stage], i.note, peak?.short].filter(Boolean).join(', ');
  const star = peak?.mark === 'peak' && <Star className="cal-peak" size={12} fill="currentColor" aria-hidden />;
  return (
    <li className={`cal-entry cal-entry--${look}${faded ? ' is-loading' : ''}`} title={look === 'line' ? `${i.title} (${about})` : undefined} {...drag}>
      {look === 'card' && <a href={href} className={'cal-picture' + (i.picture ? '' : ' cal-picture--none')} draggable={false} aria-hidden tabIndex={-1}>{i.picture ? <img src={i.picture} alt="" loading="lazy" draggable={false} /> : <FileVideo size={24} aria-hidden />}</a>}
      <span className={'cal-dot cal-dot--' + i.stage} role="img" aria-label={about} />
      <a href={href} className="cal-title" draggable={false}>{look === 'line' && i.at && <time dateTime={i.at}>{clockText(i.at)}</time>} {i.title}</a>
      {look === 'line' && star}
      {onMove && <button className="cal-move" onClick={onMove} aria-label={`Change the time of ${i.title}`} title="Change the time"><CalendarClock size={16} aria-hidden /></button>}
      {look === 'card' && <span className="cal-about hint">{star} {about}{i.at ? ` · ${whenText(i.at)}` : i.draft && ' · No day yet'}{children}</span>}
    </li>
  );
}

/** Close it through `dialog`, so the browser gives the focus back; then `onClose` follows. */
function SmallDialog({ dialog: ref, title, busy, onClose, children }: { dialog: RefObject<HTMLDialogElement | null>; title: string; busy: boolean; onClose: () => void; children: ReactNode }) {
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="small-title" onClose={onClose} onCancel={(e) => { if (busy) e.preventDefault(); }}>
      <header className="dialog-head">
        <h2 id="small-title">{title}</h2>
        <button className="round-btn round-btn--32" disabled={busy} onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      </header>
      {children}
    </dialog>
  );
}

function IdeaDialog({ onClose, onAdded }: { onClose: () => void; onAdded: (draft: VideoDraft) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [title, setTitle] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  async function add(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFailed(null);
    try {
      onAdded(await api<VideoDraft>('POST', '/api/drafts', { draft: { title, description: '', tags: [] }, plannedAt: null, idea: true }));
      dialog.current?.close();
    } catch (err) { setFailed((err as Error).message); setBusy(false); }
  }
  return (
    <SmallDialog dialog={dialog} title="New idea" busy={busy} onClose={onClose}>
      <form className="cal-form" onSubmit={add}>
        <label className="field">What is the video about?<input value={title} onChange={(e) => setTitle(e.target.value)} autoFocus /></label>
        <p className="hint">Only here, not on YouTube. Give it a day whenever you like, and make it a draft when you start on it.</p>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
        <button className="btn btn--primary" disabled={busy || !title.trim()}>{busy ? 'Adding…' : 'Add the idea'}</button>
      </form>
    </SmallDialog>
  );
}

type Moving = {
  item: Item; to: string | null; best: BestTime | null; onClose: () => void;
  onPlan: (item: Item & { draft: VideoDraft }, to: string | null) => Promise<boolean>;
  /** YouTube has this time for the video now; `done`: because I moved it. */
  onVideo: (id: string, publishAt: string, done?: string) => void;
  onLost: () => void;
};

/** Another time for one card. For a video on YouTube this is the confirm step: old and new, and nothing happens before the click. */
function MoveDialog({ item, to, best, onClose, onPlan, onVideo, onLost }: Moving) {
  const dialog = useRef<HTMLDialogElement>(null), close = () => dialog.current?.close();
  const [day, setDay] = useState(to ? dayOf(to) : '');
  const [time, setTime] = useState(to ? timeOf(to) : '12:00');
  const [now, setNow] = useState(item.at); // the time YouTube has, as far as we know
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const wanted = day && time ? at(day, time) : null;
  const soon = wanted !== null && tooSoon(wanted, new Date());
  const same = wanted !== null && now !== null && Date.parse(wanted) === Date.parse(now);

  async function save(e: FormEvent) {
    e.preventDefault();
    if (!wanted) return;
    setBusy(true);
    setFailed(null);
    if (item.draft) {
      await onPlan(item, wanted); // the page says how it went
      return close();
    }
    try {
      const answer = await api<Rescheduled>('POST', `/api/optimize/videos/${item.video.id}/schedule`, { opened: now, publishAt: wanted });
      if (answer.moved) {
        onVideo(item.video.id, answer.publishAt, `YouTube makes "${item.title}" public on ${whenText(answer.publishAt)} now. Before it was ${whenText(now!)}.`);
        return close();
      }
      onVideo(item.video.id, answer.publishAt);
      setNow(answer.publishAt);
      setFailed(`Somebody gave this video another time on YouTube meanwhile: ${whenText(answer.publishAt)}. Nothing was changed. Press the button again if you still want yours.`);
    } catch (err) {
      setFailed((err as Error).message);
      onLost(); // our server may know more by now
    } finally {
      setBusy(false);
      quotaChanged();
    }
  }
  return (
    <SmallDialog dialog={dialog} title={item.video ? 'Move this video on YouTube?' : 'Planned time'} busy={busy} onClose={onClose}>
      <form className="cal-form" onSubmit={save}>
        <strong>{item.title}</strong>
        <div className="cal-fields">
          <label className="field">Day<input type="date" required value={day} min={dayOf(new Date())} max="9999-12-31" disabled={busy} onChange={(e) => setDay(e.target.value)} /></label>
          <label className="field">Time in Manila<input type="time" required value={time} disabled={busy} onChange={(e) => setTime(e.target.value)} /></label>
        </div>
        {item.video ? (
          <>
            <dl className="cal-compare"><div><dt>Goes public now</dt><dd>{now && whenText(now)}</dd></div><div><dt>New</dt><dd>{wanted ? whenText(wanted) : 'Choose a day and time'}</dd></div></dl>
            <p className="hint">The video stays private until the new time. Costs {UNITS} of today's {DAILY_LIMIT.toLocaleString('en-US')} YouTube units: 1 to look at the video first and 50 to change it.</p>
          </>
        ) : <p className="hint">Only a plan: nothing happens on YouTube.</p>}
        {best && wanted && !soon && <p className="hint" role="status">{verdict(best, wanted).long}</p>}
        {soon && !same && <p className="notice">Choose a time at least 5 minutes from now.</p>}
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
        <div className="drawer-row">
          <button className="btn btn--primary" disabled={busy || !wanted || soon || same}>{item.video ? (busy ? 'Moving…' : 'Move it on YouTube') : busy ? 'Saving…' : 'Save'}</button>
          {item.draft && item.at && <button type="button" className="btn btn--ghost" disabled={busy} onClick={async () => { setBusy(true); await onPlan(item, null); close(); }}>Remove the time</button>}
        </div>
      </form>
    </SmallDialog>
  );
}
