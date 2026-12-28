import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react';
import { Bookmark, BookmarkCheck, ExternalLink, MessagesSquare, Pencil, Plus, RefreshCw, Reply, Trash2, X } from 'lucide-react';
import { answerOf, fillTemplate, hasPlaceholder, MAX_COMMENT, replyUnits } from '../../server/comment-text.ts';
import type { Inbox, InboxComment, Kept, Replied, ReplyTemplate, SavedList } from '../../server/comments.ts';
import type { MyVideos } from '../../server/optimize.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import { api, quotaChanged } from './api.ts';
import { CommentInsights } from './CommentInsights.tsx';
import { NO_FILTER, pickComments, templatesFor, type Filter } from './comment-list.ts';
import { ReplyDrafts } from './ReplyDrafts.tsx';
import { commentsLink, leaving, type CommentsView } from './route.ts';
import { shortNumber } from './score.ts';
import { useApi } from './use-api.ts';
import { ago, Skeletons } from './video.tsx';
import { n, Review, when } from './VideoDrawer.tsx';

const AT = '/api/comments';
const AT_ONCE = 50; // replies in one go: about a quarter of a day's units
type Channel = Inbox['channel'];
type Video = MyVideos['videos'][number];
/** What every part of the page needs. `mayAsk`: the AI is the owner's own Claude plan. */
export type Shared = { kept: Kept; onKept: (kept: Kept) => void; videos: Video[]; video?: string; mayAsk: boolean };

const titleOf = (videos: Video[], id: string | null) => videos.find((v) => v.id === id)?.title ?? 'a video not in your list';

/** What viewers wrote under my videos, and my answers. `video`: only that one's. `view`: the saved comments, my templates or the AI's insights instead. `unanswered`: with that filter on. */
export function Comments({ video, view, unanswered, mayAsk }: { video?: string; view?: CommentsView; unanswered?: true; mayAsk: boolean }) {
  const first = useApi<Kept>(AT + '/kept'), list = useApi<MyVideos>('/api/optimize/videos');
  const [changed, setChanged] = useState<Kept | null>(null);
  const kept = changed ?? first.data, videos = list.data?.videos ?? [];
  useEffect(() => { if (list.data) quotaChanged(); }, [list.data]);

  const count = (saved: Kept['saved'] | ReplyTemplate[] | undefined) => (saved ? ` ${saved.filter((s) => !video || s.videoId === video || s.videoId === null).length}` : '');
  const tabs: [CommentsView | undefined, string][] = [[undefined, 'Inbox'], ['insights', 'Insights'], ['saved', 'Saved' + count(kept?.saved)], ['templates', 'Templates' + count(kept?.templates)]];
  const shared = kept && { kept, onKept: setChanged, videos, video, mayAsk };
  return (
    <div className="optimize comments">
      <div className="optimize-bar">
        <div className="segmented" role="group" aria-label="Part of Comments">
          {tabs.map(([v, label]) => <a key={label} href={commentsLink({ kept: v, video })} className={view === v ? 'on' : ''} aria-current={view === v ? 'page' : undefined}>{label}</a>)}
        </div>
        <label className="chip chip--outline comments-video">Video:
          <select value={video ?? ''} onChange={(e) => { location.hash = commentsLink({ kept: view, video: e.target.value || undefined }); }} aria-label="Video">
            <option value="">All videos</option>
            {video && !videos.some((v) => v.id === video) && <option value={video}>{list.data ? titleOf(videos, video) : 'Loading…'}</option>}
            {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
          </select>
        </label>
      </div>
      {first.error ? <p className="notice notice--error" role="alert">Couldn't load your comments: {first.error}</p>
        : !shared ? <Loading />
        : view === 'templates' ? <Templates key={video} {...shared} />
        : view === 'saved' ? <Saved key={video} {...shared} />
        : view === 'insights' ? <CommentInsights key={video} {...shared} />
        : <InboxView key={`${video} ${unanswered}`} {...shared} unanswered={unanswered} />}
    </div>
  );
}

export const Loading = () => <ul className="comment-list" aria-busy><Skeletons count={4} className="comment-skeleton" li /></ul>;

export function Missing({ text }: { text: string }) {
  return <p className="notice"><strong>You can't reply yet.</strong> {text} Until then only public comments show here. <a href="#/channel-settings">Connect your channel</a></p>;
}

function InboxView({ unanswered, ...props }: Shared & { unanswered?: true }) {
  const [inbox, setInbox] = useState<Inbox | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const load = async (pageToken?: string, signal?: AbortSignal) => {
    setBusy(true);
    setFailed(null);
    const query = new URLSearchParams({ ...(props.video ? { video: props.video } : {}), ...(pageToken ? { pageToken } : {}) });
    try {
      const page = await api<Inbox>('GET', `${AT}?${query}`, undefined, signal);
      // A comment written meanwhile moves the others on, so one can come twice.
      setInbox((i) => (i && pageToken ? { ...page, comments: [...i.comments, ...page.comments.filter((c) => !i.comments.some((x) => x.id === c.id))] } : page));
    } catch (err) {
      if (signal?.aborted) return;
      setFailed((err as Error).message);
    }
    setBusy(false);
    quotaChanged();
  };
  useEffect(() => { const gone = new AbortController(); void load(undefined, gone.signal); return () => gone.abort(); }, []);

  const loaded = inbox?.comments.length ?? 0;
  return (
    <>
      {failed && <p className="notice notice--error" role="alert">Couldn't load the comments: {failed}</p>}
      {inbox?.missing && <Missing text={inbox.missing} />}
      {inbox?.notice && <p className="notice">{inbox.notice}</p>}
      {!inbox ? !failed && <Loading /> : (
        <CommentList {...props} start={unanswered ? { ...NO_FILTER, unanswered } : NO_FILTER} channel={inbox.channel} canReply={!inbox.missing} comments={inbox.comments} busy={busy}
          onReplies={(id, replies) => setInbox((i) => i && { ...i, comments: withReplies(i.comments, id, replies) })}
          empty={inbox.notice ?? (props.video ? 'No comments under this video yet.' : 'No comments on your channel yet.')}
          about={`of the ${n(loaded)} ${inbox.nextPageToken ? 'newest' : ''} comments match`}
          cost="Refresh costs 1 to 3 YouTube units."
          tools={<button className="btn btn--ghost" disabled={busy} onClick={() => load()}><RefreshCw size={16} aria-hidden /> Refresh</button>}>
          {inbox.nextPageToken && <button className="btn btn--ghost comments-more" disabled={busy} onClick={() => load(inbox.nextPageToken!)}>{busy ? 'Loading…' : 'Load 100 more (1 to 3 units)'}</button>}
        </CommentList>
      )}
    </>
  );
}

export const withReplies = <T extends InboxComment>(comments: T[], id: string, replies: InboxComment['replies']) => comments.map((c) => (c.id === id ? { ...c, replies, replyCount: replies.length } : c));

function Saved(props: Shared) {
  const { data, error } = useApi<SavedList>(AT + '/saved');
  const [replied, setReplied] = useState<[string, InboxComment['replies']][]>([]);
  useEffect(() => { if (data) quotaChanged(); }, [data]);
  if (error) return <p className="notice notice--error" role="alert">Couldn't load your saved comments: {error}</p>;
  if (!data) return <Loading />;
  const here = data.saved.filter((s) => props.kept.saved.some((k) => k.id === s.id) && (!props.video || s.videoId === props.video));
  const comments = replied.reduce((list, [id, replies]) => withReplies(list, id, replies), here.flatMap((s) => s.comment ?? []));
  const gone = here.filter((s) => !s.comment);
  return (
    <>
      {data.missing && <Missing text={data.missing} />}
      {data.notice && <p className="notice">{data.notice}</p>}
      {gone.map((s) => (
        <p key={s.id} className="notice drawer-row">
          <span>A comment you saved {ago(s.savedAt)} under "{titleOf(props.videos, s.videoId)}" can't be shown. It was deleted, or its video has no public comments any more.</span>
          <KeepButton {...props} id={s.id} videoId={s.videoId} />
        </p>
      ))}
      <CommentList {...props} channel={data.channel} canReply={!data.missing} comments={comments} busy={false} about={`of ${n(comments.length)} saved comments match`}
        cost="Opening this list costs 1 YouTube unit for every 50 saved comments and 1 for up to 50 new commenters, more when some are gone."
        onReplies={(id, replies) => setReplied((r) => [...r, [id, replies]])} empty={gone.length ? 'No other saved comments.' : 'No saved comments. Press Save under a comment in the inbox to find it here later.'} />
    </>
  );
}

type ListProps = Shared & {
  channel: Channel; canReply: boolean; comments: InboxComment[]; busy: boolean; onReplies: (id: string, replies: InboxComment['replies']) => void;
  empty: string; about: string; cost: string; tools?: ReactNode; children?: ReactNode; /** The filters it opens with. */ start?: Filter; /** More about a comment, under its text. */ extra?: (id: string) => ReactNode; /** Gets the comments with a reply half written. */ writingTo?: RefObject<string[]>;
};

export function CommentList({ channel, canReply, comments, busy, onReplies, empty, about, cost, tools, children, start = NO_FILTER, extra, writingTo, ...shared }: ListProps) {
  const [filter, setFilter] = useState(start);
  const [texts, setTexts] = useState<Record<string, string>>({}); // here, so a reply half written survives a filter
  const [open, setOpen] = useState<string[]>([]); // comments with their reply box open
  const [chosen, setChosen] = useState<string[]>([]);
  const [bulk, setBulk] = useState(false);
  const [done, setDone] = useState<string[]>([]); // answered just now: they stay in the list, with the word that it worked
  const writing = Object.values(texts).some((t) => t.trim());
  useEffect(() => { if (writingTo) writingTo.current = Object.keys(texts).filter((id) => texts[id].trim()); }, [texts]);
  const [bulkState, setBulkState] = useState<BulkState>('clean');
  useStay(writing || bulkState !== 'clean', bulkState === 'posting' ? 'Stop here? What was posted stays on YouTube, and the rest is not posted.' : 'Leave this page? The reply you are writing is lost.');

  const matches = pickComments(comments, filter, channel.id), shown = comments.filter((c) => matches.includes(c) || done.includes(c.id) || open.includes(c.id)); // what I am writing to stays too
  const free = (c: InboxComment) => canReply && answerOf(c, channel.id) !== 'own';
  const picked = shown.filter((c) => free(c) && chosen.includes(c.id)); // only what can be seen
  const set = (to: Partial<Filter>) => { setFilter({ ...filter, ...to }); setDone([]); };
  const pick = (id: string, on: boolean) => setChosen((ids) => (on ? [...ids, id] : ids.filter((x) => x !== id)));

  /** The click on Reply: one public reply. */
  async function send(comment: InboxComment, text: string): Promise<Replied> {
    try {
      const answer = await api<Replied>('POST', `${AT}/${encodeURIComponent(comment.id)}/reply`, { text, seen: comment.replies.map((r) => r.id) });
      onReplies(comment.id, answer.replies);
      return answer;
    } finally { quotaChanged(); }
  }

  if (!comments.length) return <><div className="empty"><MessagesSquare size={32} aria-hidden /><p>{empty}</p>{tools}</div>{children}</>;
  const filtered = JSON.stringify(filter) !== JSON.stringify(NO_FILTER);
  return (
    <>
      <div className="comment-filters" role="group" aria-label="Filters">
        <div className="chip-row chip-row--tight">
          <button className={'chip chip--outline' + (filter.unanswered ? ' on' : '')} aria-pressed={filter.unanswered} title="Without a reply from your channel" onClick={() => set({ unanswered: !filter.unanswered })}>Unanswered</button>
          <button className={'chip chip--outline' + (filter.questions ? ' on' : '')} aria-pressed={filter.questions} title="With a question mark, or an English sentence that starts like a question" onClick={() => set({ questions: !filter.questions })}>Questions</button>
          <label className="chip chip--outline">Replies:
            <select value={filter.replies} onChange={(e) => set({ replies: e.target.value as Filter['replies'] })} aria-label="Replies">
              <option value="any">Any</option><option value="with">Has replies</option><option value="without">No replies</option>
            </select>
          </label>
          {filtered && <button className="link-btn" onClick={() => set(NO_FILTER)}>Clear filters</button>}
          <span className="push">{tools}</span>
        </div>
        <div className="comment-fields">
          <label className="field">With one of these words<input value={filter.words} onChange={(e) => set({ words: e.target.value })} placeholder="n8n, free plan" /></label>
          <label className="field">Without these words<input value={filter.without} onChange={(e) => set({ without: e.target.value })} placeholder="first, nice video" /></label>
          <label className="field">Written by<input value={filter.author} onChange={(e) => set({ author: e.target.value })} placeholder="@name" /></label>
          <label className="field">At least this many subscribers<input type="number" min={0} value={filter.subscribers || ''} onChange={(e) => set({ subscribers: Math.max(0, Number(e.target.value) || 0) })} placeholder="0" /></label>
        </div>
        <p className="hint" role="status">
          {n(matches.length)} {about}. The words are looked for in the comment itself, not in its replies. {cost}
          {filter.subscribers > 0 && ' Commenters who hide their subscribers are left out.'}
        </p>
      </div>
      {canReply && (
        <div className="comment-bulk">
          <label><input type="checkbox" checked={picked.length > 0 && picked.length === Math.min(AT_ONCE, shown.filter(free).length)} onChange={(e) => setChosen(e.target.checked ? shown.filter(free).slice(0, AT_ONCE).map((c) => c.id) : [])} /> Select all shown{shown.filter(free).length > AT_ONCE && ` (the first ${AT_ONCE})`}</label>
          <button className="btn btn--primary" disabled={!picked.length || picked.length > AT_ONCE} onClick={() => setBulk(true)}><Reply size={16} aria-hidden /> {picked.length ? `Reply to ${picked.length} selected…` : 'Reply to selected…'}</button>
          {picked.length > AT_ONCE && <span className="hint">{AT_ONCE} at most in one go.</span>}
        </div>
      )}
      {bulk && <BulkReply comments={picked} channel={channel} templates={shared.kept.templates} send={send} onState={setBulkState} onPosted={(id) => pick(id, false)} onClose={() => { setBulk(false); setBulkState('clean'); }} />}
      {!shown.length ? <div className="empty"><MessagesSquare size={32} aria-hidden /><p>None of the loaded comments match these filters.</p></div> : (
        <ul className={'comment-list' + (busy ? ' is-loading' : '')} aria-busy={busy}>
          {shown.map((c) => (
            <CommentItem key={c.id} {...shared} comment={c} channel={channel} send={send} onReplies={onReplies} text={texts[c.id] ?? ''} onText={(text) => setTexts((t) => ({ ...t, [c.id]: text }))}
              canReply={free(c)} isOpen={open.includes(c.id)} onOpen={(on) => setOpen((ids) => (on ? [...ids, c.id] : ids.filter((x) => x !== c.id)))}
              onDone={() => setDone((ids) => [...ids, c.id])} extra={extra?.(c.id)} chosen={chosen.includes(c.id)} onChoose={(on) => pick(c.id, on)} />
          ))}
        </ul>
      )}
      {children}
    </>
  );
}

type BulkState = 'clean' | 'writing' | 'posting';

/** Asks before the page is left while `busy`. One at a time: `leaving` has room for one. */
export function useStay(busy: boolean, question: string) {
  useEffect(() => {
    if (!busy) return;
    const stay = (e: BeforeUnloadEvent) => e.preventDefault();
    addEventListener('beforeunload', stay);
    leaving.allowed = () => confirm(question);
    return () => { removeEventListener('beforeunload', stay); leaving.allowed = null; };
  }, [busy, question]);
}

const subscribersText = (s: InboxComment['subscribers']) => (typeof s === 'number' ? `${shortNumber(s)} subscriber${s === 1 ? '' : 's'}` : s === 'hidden' ? 'Subscribers hidden' : 'Subscribers not known');

type ItemProps = Shared & {
  comment: InboxComment; channel: Channel; canReply: boolean; send: (comment: InboxComment, text: string) => Promise<Replied>; onReplies: ListProps['onReplies'];
  text: string; onText: (text: string) => void; isOpen: boolean; onOpen: (on: boolean) => void; onDone: () => void; extra?: ReactNode; chosen: boolean; onChoose: (on: boolean) => void;
};

function CommentItem({ comment: c, channel, canReply, send, onReplies, text, onText, isOpen, onOpen, onDone, extra, chosen, onChoose, ...shared }: ItemProps) {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const answer = answerOf(c, channel.id), units = replyUnits(c.replyCount), templates = templatesFor(shared.kept.templates, [c.videoId]);

  async function work(run: () => Promise<void>) {
    setBusy(true);
    setFailed(null);
    setNote(null);
    try { await run(); } catch (err) { setFailed((err as Error).message); }
    setBusy(false);
  }
  const post = () => work(async () => {
    const got = await send(c, text);
    if (!got.posted && got.why === 'answered') return setNote('You already answered this comment, and the page did not show it, so nothing was posted. Your answer is above now. Press Reply again to post this one too.');
    onDone();
    onText('');
    onOpen(false);
    setNote(got.posted ? 'Your reply is on YouTube.' : 'This reply is already on YouTube, so it was not posted again.');
  });
  const showAll = () => work(async () => {
    try { onReplies(c.id, (await api<{ replies: InboxComment['replies'] }>('GET', `${AT}/${encodeURIComponent(c.id)}/replies`)).replies); } finally { quotaChanged(); }
  });

  return (
    <li className="comment">
      {canReply && <input type="checkbox" checked={chosen} onChange={(e) => onChoose(e.target.checked)} aria-label={`Select the comment of ${c.author}`} />}
      <div className="comment-body">
        <p className="comment-head">
          <Author comment={c} />
          {answer === 'own' ? <span className="score-chip">You</span> : <span className="score-chip score-chip--none" title="YouTube rounds this number">{subscribersText(c.subscribers)}</span>}
          <span className="hint" title={when(c.publishedAt)}>{ago(c.publishedAt)}{c.edited && ', edited'}{c.likes > 0 && ` · ${n(c.likes)} like${c.likes === 1 ? '' : 's'}`}</span>
        </p>
        <p className="comment-text">{c.text}</p>
        {extra}
        {!shared.video && c.videoId && <p className="hint">Under <a href={commentsLink({ video: c.videoId })}>{titleOf(shared.videos, c.videoId)}</a></p>}
        {c.replies.length > 0 && (
          <ul className="comment-replies" aria-label="Replies">
            {c.replies.map((r) => (
              <li key={r.id}>
                <p className="comment-head"><Author comment={r} />{r.authorChannelId === channel.id && <span className="score-chip">You</span>}<span className="hint" title={when(r.publishedAt)}>{ago(r.publishedAt)}{r.edited && ', edited'}</span></p>
                <p className="comment-text">{r.text}</p>
              </li>
            ))}
          </ul>
        )}
        {answer === 'unknown' && <p className="hint">YouTube sent {c.replies.length} of {n(c.replyCount)} replies, so an answer of yours may be among the others.</p>}
        <div className="comment-actions">
          {canReply && !isOpen && <button className="link-btn" onClick={() => { setNote(null); onOpen(true); }}>Reply</button>}
          {c.replyCount > c.replies.length && <button className="link-btn" disabled={busy} onClick={showAll}>Show all {n(c.replyCount)} replies ({Math.ceil(c.replyCount / 100)} unit{c.replyCount > 100 ? 's' : ''})</button>}
          {c.videoId && <KeepButton {...shared} id={c.id} videoId={c.videoId} />}
          {c.videoId && <a href={`https://www.youtube.com/watch?v=${encodeURIComponent(c.videoId)}&lc=${encodeURIComponent(c.id)}`} target="_blank" rel="noreferrer">Open on YouTube <ExternalLink size={12} aria-hidden /></a>}
        </div>
        {canReply && isOpen && (
          <div className="comment-reply">
            <label className="field">Your reply
              <textarea rows={3} autoFocus value={text} readOnly={busy} onChange={(e) => onText(e.target.value)} />
            </label>
            <div className="drawer-row">
              <button className="btn btn--primary" disabled={busy || !text.trim() || text.trim().length > MAX_COMMENT || hasPlaceholder(text)} onClick={post}><Reply size={16} aria-hidden /> {busy ? 'Posting…' : `Reply (${units} units)`}</button>
              <TemplatePick templates={templates} onPick={(t) => onText(fillTemplate(t.text, { user: c.author, channel: channel.title }))} />
              <button className="btn btn--ghost" disabled={busy} onClick={() => { onText(''); onOpen(false); }}>Cancel</button>
            </div>
            <TextProblem text={text} filled />
            {shared.mayAsk && <ReplyDrafts id={c.id} text={text} disabled={busy} onPick={onText} />}
            <p className="hint">Goes out in public on YouTube as {channel.title} as soon as you press Reply. Costs {units} of today's {n(DAILY_LIMIT)} YouTube units: 50 to post it, {units - 50} to look first whether you answered already.{answer === 'mine' && ' You already answered this comment.'}</p>
          </div>
        )}
        {note && <p className="notice" role="status">{note}</p>}
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      </div>
    </li>
  );
}

const Author = ({ comment: c }: { comment: Pick<InboxComment, 'author' | 'authorChannelId'> }) => (
  c.authorChannelId ? <a className="comment-author" href={'https://www.youtube.com/channel/' + encodeURIComponent(c.authorChannelId)} target="_blank" rel="noreferrer">{c.author}</a> : <span className="comment-author">{c.author || 'Somebody'}</span>
);

/** `filled`: this text goes out as it is, so no placeholder may be left. */
function TextProblem({ text, filled }: { text: string; filled?: boolean }) {
  const long = text.trim().length;
  if (long > MAX_COMMENT) return <p className="notice notice--error" role="alert">{n(long)} characters; YouTube takes {n(MAX_COMMENT)} at most.</p>;
  return filled && hasPlaceholder(text) ? <p className="notice" role="alert">This text still has {'{user-name}'}, {'{channel name}'} or a gap in [[brackets]] in it. Type what belongs there, then you can reply.</p> : null;
}

function TemplatePick({ templates, onPick }: { templates: ReplyTemplate[]; onPick: (template: ReplyTemplate) => void }) {
  if (!templates.length) return <a href={commentsLink({ kept: 'templates' })}>Make a template</a>;
  return (
    <label className="chip chip--outline comments-template">Template:
      <select value="" onChange={(e) => { const t = templates.find((x) => String(x.id) === e.target.value); if (t) onPick(t); }} aria-label="Use a template">
        <option value="">Choose one</option>
        {templates.map((t) => <option key={t.id} value={t.id}>{t.text.slice(0, 80)}</option>)}
      </select>
    </label>
  );
}

function KeepButton({ kept, onKept, id, videoId }: Shared & { id: string; videoId: string }) {
  const [failed, setFailed] = useState(false);
  const isSaved = kept.saved.some((s) => s.id === id);
  const toggle = () => (isSaved ? api<Kept>('DELETE', `${AT}/saved?id=${encodeURIComponent(id)}`) : api<Kept>('POST', AT + '/saved', { id, videoId })).then((k) => { setFailed(false); onKept(k); }, () => setFailed(true));
  return <button className="link-btn" aria-pressed={isSaved} onClick={toggle}>{isSaved ? <BookmarkCheck size={14} aria-hidden /> : <Bookmark size={14} aria-hidden />} {failed ? (isSaved ? 'Still saved, try again' : 'Not saved, try again') : isSaved ? 'Saved' : 'Save'}</button>;
}

type Sent = 'waiting' | 'posting' | 'posted' | 'same' | 'answered' | { error: string };
const SENT: Record<Exclude<Sent, object>, string> = {
  waiting: 'Not posted', posting: 'Posting…', posted: 'Posted', same: 'Was there already, not posted again', answered: 'Not posted: you already answered it, and the page did not show that',
};

/** One text for several comments: write it, look at every reply that would go out, confirm once. Posts one by one and stops at the first fault. */
function BulkReply({ comments, channel, templates, send, onState, onPosted, onClose }: {
  comments: InboxComment[]; channel: Channel; templates: ReplyTemplate[]; send: ItemProps['send']; onState: (state: BulkState) => void; onPosted: (id: string) => void; onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null), stop = useRef(false);
  const [to] = useState(comments); // the list I confirm stays as it is while replies come in
  const [text, setText] = useState('');
  const [checking, setChecking] = useState(false);
  const [sent, setSent] = useState<Record<string, Sent> | null>(null);
  const [busy, setBusy] = useState(false);
  const quota = useApi<{ used: number; limit: number }>('/api/quota').data;
  useEffect(() => { ref.current?.showModal(); return () => { stop.current = true; }; }, []);
  const state = busy ? 'posting' : text.trim() && !sent ? 'writing' : 'clean';
  useEffect(() => { onState(state); }, [state]);
  const mayClose = () => (busy ? false : sent || !text.trim() || confirm('Close without posting? Your text is lost.'));
  const close = () => { if (mayClose()) ref.current?.close(); };

  const replies = to.map((comment) => ({ comment, text: fillTemplate(text, { user: comment.author, channel: channel.title }).trim() }));
  const units = to.reduce((sum, c) => sum + replyUnits(c.replyCount), 0), left = quota && quota.limit - quota.used;
  const tooLong = replies.some((r) => r.text.length > MAX_COMMENT);

  async function postAll() {
    setBusy(true);
    stop.current = false;
    const mark = (id: string, state: Sent) => setSent((s) => ({ ...s, [id]: state }));
    setSent(Object.fromEntries(to.map((c) => [c.id, 'waiting'])));
    for (const r of replies) {
      if (stop.current) break;
      mark(r.comment.id, 'posting');
      try {
        const got = await send(r.comment, r.text);
        mark(r.comment.id, got.posted ? 'posted' : got.why);
        if (got.posted || got.why === 'same') onPosted(r.comment.id);
      } catch (err) {
        mark(r.comment.id, { error: (err as Error).message });
        break;
      }
    }
    setBusy(false);
  }

  const stateOf = (id: string) => { const s = sent?.[id]; return s && (typeof s === 'object' ? 'Not posted: ' + s.error : SENT[s]); };
  const posted = Object.values(sent ?? {}).filter((s) => s === 'posted').length;
  return (
    <dialog ref={ref} className="dialog drawer" aria-labelledby="bulk-title" onClose={() => (busy ? ref.current?.showModal() : onClose())} // a second Esc closes it whatever onCancel says
      onCancel={(e) => { if (!mayClose()) e.preventDefault(); }}>
      <div className="drawer-body">
        <header className="dialog-head">
          <h2 id="bulk-title">Reply to {to.length} comment{to.length === 1 ? '' : 's'}</h2>
          <button className="round-btn round-btn--32" onClick={close} disabled={busy} aria-label="Close"><X size={18} aria-hidden /></button>
        </header>
        {!checking ? (
          <Review title="What do you want to say?" actions={<button className="btn btn--primary" disabled={!text.trim() || tooLong} onClick={() => setChecking(true)}>Look at all {to.length} replies</button>}>
            <label className="field">Text for all of them<textarea rows={6} value={text} onChange={(e) => setText(e.target.value)} /></label>
            <TemplatePick templates={templatesFor(templates, to.map((c) => c.videoId))} onPick={(t) => setText(t.text)} />
            {tooLong && <p className="notice notice--error" role="alert">YouTube takes {n(MAX_COMMENT)} characters at most.</p>}
            <p className="hint">{'{user-name}'} becomes the name of each commenter, {'{channel name}'} becomes {channel.title}. Nothing is posted yet: next you see every reply as it would go out.</p>
          </Review>
        ) : (
          <Review title={sent ? (busy ? 'Posting…' : `${posted} of ${to.length} posted`) : `Post these ${to.length} replies?`} actions={sent
            ? (busy ? <button className="btn btn--ghost" onClick={() => { stop.current = true; }}>Stop after this one</button> : <button className="btn btn--primary" onClick={close}>Close</button>)
            : <>
              <button className="btn btn--primary" disabled={left !== null && units > left} onClick={postAll}>Post {to.length} on YouTube</button>
              <button className="btn btn--ghost" onClick={() => setChecking(false)}>Back to the text</button>
            </>}>
            {!sent && <p className="hint">They go out in public as {channel.title}, one by one, and stop at the first fault. Costs {n(units)} YouTube units{left !== null && `; ${n(left)} are left today`}.</p>}
            {!sent && left !== null && units > left && <p className="notice notice--error" role="alert">That is more than today's units. Select fewer comments, or wait until tomorrow.</p>}
            <ol className="bulk-list">
              {replies.map(({ comment: c, text: reply }) => (
                <li key={c.id}>
                  <small>{c.author} wrote</small><p className="comment-text comment-text--short">{c.text}</p>
                  <small>Your reply{answerOf(c, channel.id) === 'mine' && ' (you already answered this comment)'}</small><p className="compare-value">{reply}</p>
                  {sent && <p className={'hint' + (typeof sent[c.id] === 'object' ? ' counter--over' : '')} role="status">{stateOf(c.id)}</p>}
                </li>
              ))}
            </ol>
          </Review>
        )}
      </div>
    </dialog>
  );
}

function Templates({ kept, onKept, videos, video }: Shared) {
  const [editing, setEditing] = useState<number | 'new' | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const templates = video ? templatesFor(kept.templates, [video]) : kept.templates;
  const change = async (work: () => Promise<Kept>) => {
    setFailed(null);
    try { onKept(await work()); setEditing(null); } catch (err) { setFailed((err as Error).message); }
  };
  const form = (t: ReplyTemplate | null) => (
    <TemplateForm key={t?.id ?? 'new'} template={t} videos={videos} video={video} onCancel={() => setEditing(null)}
      onSave={(text, videoId) => change(() => api<Kept>('POST', AT + '/templates' + (t ? '/' + t.id : ''), { text, videoId }))} />
  );
  return (
    <>
      <p className="hint optimize-cost">Texts you use again and again. {'{user-name}'} becomes the commenter's name and {'{channel name}'} your channel's. Templates cost nothing and post nothing by themselves.</p>
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {editing === 'new' ? <div className="comment">{form(null)}</div> : <button className="btn btn--primary comments-new" onClick={() => setEditing('new')}><Plus size={16} aria-hidden /> New template</button>}
      {!templates.length && editing !== 'new' && <div className="empty"><MessagesSquare size={32} aria-hidden /><p>No templates{video ? ' for this video' : ''} yet.</p></div>}
      <ul className="comment-list">
        {templates.map((t) => (
          <li key={t.id} className="comment">
            {editing === t.id ? form(t) : (
              <div className="comment-body">
                <p className="comment-text">{t.text}</p>
                <p className="hint">{t.videoId ? `For "${titleOf(videos, t.videoId)}"` : 'For all videos'}</p>
                <div className="comment-actions">
                  <button className="link-btn" onClick={() => setEditing(t.id)}><Pencil size={14} aria-hidden /> Edit</button>
                  <button className="link-btn" onClick={() => { if (confirm('Remove this template?')) void change(() => api<Kept>('DELETE', `${AT}/templates/${t.id}`)); }}><Trash2 size={14} aria-hidden /> Remove</button>
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

function TemplateForm({ template, videos, video, onSave, onCancel }: { template: ReplyTemplate | null; videos: Video[]; video?: string; onSave: (text: string, videoId: string | null) => void; onCancel: () => void }) {
  const [text, setText] = useState(template?.text ?? '');
  const [videoId, setVideoId] = useState(template ? template.videoId : video ?? null);
  useStay(text !== (template?.text ?? ''), 'Leave this page? Your template is not saved yet.');
  return (
    <div className="comment-body">
      <label className="field">Text<textarea rows={4} autoFocus value={text} onChange={(e) => setText(e.target.value)} placeholder="Thanks {user-name}! ..." /></label>
      <label className="field">For
        <select value={videoId ?? ''} onChange={(e) => setVideoId(e.target.value || null)}>
          <option value="">All videos</option>
          {videoId && !videos.some((v) => v.id === videoId) && <option value={videoId}>{titleOf(videos, videoId)}</option>}
          {videos.map((v) => <option key={v.id} value={v.id}>{v.title}</option>)}
        </select>
      </label>
      <TextProblem text={text} />
      <div className="drawer-row comments-form-foot">
        <button className="btn btn--primary" disabled={!text.trim() || text.trim().length > MAX_COMMENT} onClick={() => onSave(text, videoId)}>Save template</button>
        <button className="btn btn--ghost" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}
