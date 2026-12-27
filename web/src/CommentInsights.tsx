import { useEffect, useRef, useState } from 'react';
import { RefreshCw, ScanText, Sparkles } from 'lucide-react';
import type { Insights, InsightsPage, LabelledComment } from '../../server/comment-insights.ts';
import { MOODS, SCAN_SIZES, TOPICS, type Mood, type Topic } from '../../server/comment-text.ts';
import { AiJobStatus } from './AiJob.tsx';
import { api, quotaChanged } from './api.ts';
import { behind, notable, samePick, shares, titleOfPick, type Pick } from './comment-insights.ts';
import { CommentList, Loading, Missing, withReplies, type Shared } from './Comments.tsx';
import { shortNumber } from './score.ts';
import { ago } from './video.tsx';
import { n } from './VideoDrawer.tsx';

const AT = '/api/ai/comment-scans';
const moods = Object.keys(MOODS) as Mood[], topics = Object.keys(TOPICS) as Topic[];
const comments = (count: number) => `${n(count)} comment${count === 1 ? '' : 's'}`;

/** What the AI makes of the comments under all my videos or one: a scan starts only on the click, which says how many it reads. */
export function CommentInsights(props: Shared) {
  const { video, videos, mayAsk } = props;
  const [page, setPage] = useState<InsightsPage | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [most, setMost] = useState<number>(SCAN_SIZES[1]);
  const load = () => api<InsightsPage>('GET', AT + (video ? '?video=' + video : '')).then((p) => { setPage(p); setFailed(null); }, (e: Error) => setFailed(`Couldn't load the insights: ${e.message}`)).finally(quotaChanged);
  useEffect(() => { if (mayAsk) void load(); }, []);
  if (!mayAsk) return <p className="notice">The comments are read by the owner's own Claude plan, so only the owner can use this page.</p>;

  const all = videos.find((v) => v.id === video)?.comments ?? null; // YouTube's count, with the replies
  const reads = all !== null && all < most ? all : most, open = page?.open;
  // The comments, the videos they are under, and for the result the comments again and who wrote them.
  const fifties = Math.ceil(reads / 50), units = Math.ceil(reads / 100) + 2 * fifties + (video ? 2 : fifties);
  async function scan() {
    setAsking(true);
    setFailed(null);
    try {
      const started = await api<InsightsPage>('POST', AT, { most, ...(video ? { video } : {}) });
      if (started.open) setPage((p) => ({ ...started, scan: p?.scan ?? null })); else await load(); // answered already
    } catch (err) { setFailed((err as Error).message); }
    setAsking(false);
    quotaChanged();
  }
  return (
    <div className="insights">
      <section className="card insights-scan" aria-label="Scan">
        <div className="drawer-row">
          <button className="btn btn--primary" disabled={!page || asking || Boolean(open) || all === 0} onClick={() => void scan()}><Sparkles size={16} aria-hidden /> {asking ? 'Reading…' : open ? 'Scan is on its way' : `Scan up to ${comments(reads)}`}</button>
          <label className="chip chip--outline">Newest:
            <select value={most} onChange={(e) => setMost(Number(e.target.value))} aria-label="How many comments a scan reads">{SCAN_SIZES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
          </label>
        </div>
        <p className="hint">
          Reads the newest {n(reads)} public comments {video ? 'under this video' : 'on your channel'} at most, without replies and your own ones: up to {units} YouTube units with showing the result, and one question to the AI. {all === 0 ? 'This video has no comments yet.' : 'Nothing starts by itself, and nothing is posted.'}
        </p>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
        {page?.failed && <p className="notice notice--error" role="alert">The last scan failed: {page.failed}</p>}
        {open && (open.job ? <AiJobStatus key={open.job.id} job={open.job} onEnd={() => void load()} /> : <p className="notice" role="status">The comments are being read. <button className="link-btn" onClick={() => void load()}>Look again</button></p>)}
        {open && <p className="hint">{comments(open.read)} went to the AI. You can leave this page: the result will be here.</p>}
      </section>
      {page?.scan ? <Result {...props} scan={page.scan} reload={load} />
        : !page ? !failed && <Loading />
        : !open && <div className="empty"><ScanText size={32} aria-hidden /><p>No scan yet. One tells you the mood, what viewers want, who writes and which comments are worth an answer.</p></div>}
    </div>
  );
}

function Result({ scan, reload, ...shared }: Shared & { scan: Insights; reload: () => Promise<void> }) {
  const [list, setList] = useState(scan.comments), me = scan.channel.id;
  const first: Pick = behind(scan.comments, { kind: 'picks' }, me).length ? { kind: 'picks' } : { kind: 'all' };
  // What was behind the label at the click: a comment I answer or correct doesn't jump away under my hands.
  const [shown, setShown] = useState<{ pick: Pick; ids: string[] }>({ pick: first, ids: behind(scan.comments, first, me).map((c) => c.id) });
  const [failed, setFailed] = useState<string | null>(null);
  const writing = useRef<string[]>([]);
  // Refresh or a new scan: the list below stays open, and so does a comment I am writing to, even when the new scan doesn't have it.
  useEffect(() => {
    const kept = list.filter((c) => writing.current.includes(c.id)), next = [...scan.comments, ...kept.filter((c) => !scan.comments.some((x) => x.id === c.id))];
    setList(next);
    setShown(({ pick }) => ({ pick, ids: [...new Set([...behind(next, pick, me).map((c) => c.id), ...kept.map((c) => c.id)])] }));
  }, [scan]);
  const open = (pick: Pick) => setShown({ pick, ids: behind(list, pick, me).map((c) => c.id) });
  const change = (id: string, to: Partial<LabelledComment>) => setList((all) => all.map((c) => (c.id === id ? { ...c, ...to } : c)));

  async function correct(c: LabelledComment, to: { mood?: Mood; topic?: Topic }) {
    const label = { mood: c.mood, topic: c.topic, ...to };
    setFailed(null);
    change(c.id, { ...label, mine: true, ...(label.topic === 'spam' ? { pick: null, why: '' } : {}) });
    try { await api('POST', '/api/ai/comment-labels', { id: c.id, ...label }); } catch (err) {
      change(c.id, { mood: c.mood, topic: c.topic, pick: c.pick, why: c.why, mine: c.mine }); // not all of it: a reply may be there by now
      setFailed(`Your label was not saved: ${(err as Error).message}`);
    }
  }

  const row = (name: string, { count, percent }: { count: number; percent: number }, pick: Pick, tone: string) => (
    <li key={name}><button className={'insight-row insight-row--' + tone} aria-pressed={samePick(pick, shown.pick)} disabled={!count} onClick={() => open(pick)}>
      <span>{name}</span><span className="insight-bar" aria-hidden><span style={{ width: `${percent}%` }} /></span><strong>{n(count)}</strong><small>{percent}%</small>
    </button></li>
  );
  const people = notable(list), views: Pick[] = [{ kind: 'picks' }, { kind: 'questions' }, { kind: 'all' }];
  const byId = new Map(list.map((c) => [c.id, c]));
  return (
    <>
      <p className="hint insights-about">
        {comments(scan.read)} scanned {ago(scan.madeAt)}.{scan.unlabelled > 0 && ` The AI gave ${n(scan.unlabelled)} of them no label.`}{scan.gone > 0 && ` ${n(scan.gone)} ${scan.gone === 1 ? 'is' : 'are'} not on YouTube any more.`} The labels are the AI's opinion, not numbers from YouTube; correct a wrong one under its comment. Kept for 30 days.
      </p>
      {!list.length ? <div className="empty"><ScanText size={32} aria-hidden /><p>None of the scanned comments are on YouTube any more. Scan again.</p></div> : (
        <>
          <div className="insight-cards">
            <section className="card" aria-label="Mood"><h2 className="section-title">Mood</h2><ul>{shares(moods, list.map((c) => c.mood)).map((s) => row(MOODS[s.key], s, { kind: 'mood', mood: s.key }, s.key))}</ul></section>
            <section className="card" aria-label="Topics"><h2 className="section-title">Topics</h2><ul>{shares(topics, list.map((c) => c.topic)).map((s) => row(TOPICS[s.key], s, { kind: 'topic', topic: s.key }, 'topic'))}</ul></section>
            <section className="card" aria-label="Notable commenters"><h2 className="section-title">Notable commenters</h2>
              {people.length ? <ul>{people.map((p) => {
                const pick: Pick = { kind: 'by', author: p.author, name: p.name };
                return <li key={p.author}><button className="insight-row insight-row--person" aria-pressed={samePick(pick, shown.pick)} onClick={() => open(pick)}><span>{p.name}</span><small>{p.subscribers === null ? 'Subscribers not known' : `${shortNumber(p.subscribers)} subscribers`} · {comments(p.comments)}</small></button></li>;
              })}</ul> : <p className="hint">Nobody with 1,000 subscribers or 3 comments here.</p>}
            </section>
          </div>
          <div className="chip-row insight-views" role="group" aria-label="Which comments">
            {views.map((pick) => <button key={pick.kind} className={'chip chip--outline' + (samePick(pick, shown.pick) ? ' on' : '')} aria-pressed={samePick(pick, shown.pick)} onClick={() => open(pick)}>{titleOfPick(pick)} {n(behind(list, pick, me).length)}</button>)}
          </div>
          <h2 className="section-title" aria-live="polite">{titleOfPick(shown.pick)}: {comments(shown.ids.length)}</h2>
          {scan.missing && <Missing text={scan.missing} />}
          {scan.notice && <p className="notice">{scan.notice}</p>}
          {failed && <p className="notice notice--error" role="alert">{failed}</p>}
          <CommentList {...shared} channel={scan.channel} canReply={!scan.missing} comments={shown.ids.flatMap((id) => byId.get(id) ?? [])} busy={false} writingTo={writing}
            onReplies={(id, replies) => setList((all) => withReplies(all, id, replies))} about={`of ${comments(shown.ids.length)} match`} cost="Opening the insights costs 1 YouTube unit for every 50 comments and 1 for up to 50 new commenters."
            empty={shown.pick.kind === 'questions' ? 'No unanswered questions among the scanned comments.' : shown.pick.kind === 'picks' ? 'No top picks: nothing scanned stands out, or you answered them all.' : 'No comments here.'}
            tools={<button className="btn btn--ghost" onClick={() => void reload()}><RefreshCw size={16} aria-hidden /> Refresh</button>}
            extra={(id) => { const c = byId.get(id)!; return <Labels comment={c} onChange={(to) => void correct(c, to)} />; }} />
        </>
      )}
    </>
  );
}

/** What the AI said of a comment, to correct in place. */
function Labels({ comment: c, onChange }: { comment: LabelledComment; onChange: (to: { mood?: Mood; topic?: Topic }) => void }) {
  return (
    <div className="comment-labels">
      {c.pick !== null && <p><span className="score-chip">Top pick {c.pick}</span> {c.why}</p>}
      <span>
        <label className={'chip chip--outline insight-mood insight-mood--' + c.mood}><select value={c.mood} onChange={(e) => onChange({ mood: e.target.value as Mood })} aria-label={`Mood of the comment of ${c.author}`}>{moods.map((m) => <option key={m} value={m}>{MOODS[m]}</option>)}</select></label>
        <label className="chip chip--outline"><select value={c.topic} onChange={(e) => onChange({ topic: e.target.value as Topic })} aria-label={`Topic of the comment of ${c.author}`}>{topics.map((x) => <option key={x} value={x}>{TOPICS[x]}</option>)}</select></label>
        {c.mine && <small className="hint">Your label. It stays, also after the next scan.</small>}
      </span>
    </div>
  );
}
