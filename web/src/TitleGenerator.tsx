import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Heart, RotateCcw, Sparkles, Type } from 'lucide-react';
import type { JobView } from '../../server/ai-jobs.ts';
import type { VideoDraft } from '../../server/drafts.ts';
import { DAILY_LIMIT, SEARCH_LIMIT } from '../../server/quota.ts';
import type { TitleRun } from '../../server/title-runs.ts';
import { scoreTitle } from '../../server/title-score.ts';
import { AiJobStatus } from './AiJob.tsx';
import { api, quotaChanged, type Channel, type ChannelList } from './api.ts';
import { draftLink, type StartIdea } from './route.ts';
import { lostPoints } from './title-ideas.ts';
import { earlier, formOf, MAX_CHANNELS, MAX_IDEA, videoIn, type RunForm } from './title-runs.ts';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';
import { PhraseField } from './VideoHelp.tsx';
import { CopyButton } from './VideoTools.tsx';

const RUNS = '/api/ai/title-runs', PAGE = 50;
const EMPTY: RunForm = { from: 'idea', idea: '', video: '', type: 'long', phrase: '', channels: [] };
const n = (x: number) => x.toLocaleString('en-US');
const short = (text: string) => (text.length > 120 ? text.slice(0, 120).trimEnd() + '…' : text); // a script is long

/** Titles for an idea, a script or somebody's video, in the style of my channel; every run stays in the list below the form. `remix`: the video to start from; `start`: the idea. */
export function TitleGenerator({ remix, start, mayAsk }: { remix?: string; start?: StartIdea; mayAsk: boolean }) {
  return mayAsk ? <Generator remix={remix} start={start} /> : <p className="notice">The titles are written with the owner's own Claude plan, so only the owner can use this page.</p>;
}

function Generator({ remix, start }: { remix?: string; start?: StartIdea }) {
  const [form, setForm] = useState<RunForm>(remix ? { ...EMPTY, from: 'video', video: 'https://www.youtube.com/watch?v=' + remix } : { ...EMPTY, ...start });
  const [runs, setRuns] = useState<TitleRun[] | null>(null);
  const [lost, setLost] = useState<string | null>(null); // why the earlier runs could not be read
  const [more, setMore] = useState(false);
  const [asking, setAsking] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const channels = useApi<ChannelList>('/api/channels');
  const others = channels.data?.channels.filter((c) => !c.isMine) ?? [];
  const top = useRef<HTMLFormElement>(null);

  const show = useRef(PAGE), reads = useRef(0);
  function load() {
    const read = ++reads.current; // only the newest answer counts
    return api<{ runs: TitleRun[]; more: boolean }>('GET', `${RUNS}?show=${show.current}`).then((r) => {
      if (read !== reads.current) return;
      setRuns(r.runs);
      setMore(r.more);
      setLost(null);
    }, (e: Error) => { if (read === reads.current) setLost(e.message); });
  }
  useEffect(() => { void load(); }, []);

  const change = (part: Partial<RunForm>) => setForm({ ...form, ...part });
  const known = earlier(runs ?? [], form), isRemix = form.from === 'video', video = isRemix ? videoIn(form.video) : null;
  const long = form.idea.trim().length > MAX_IDEA, ready = (runs !== null || lost !== null) && !asking && !known.open && !long && (isRemix ? video !== null : form.idea.trim() !== '');

  async function ask(e: FormEvent) {
    e.preventDefault();
    if (!ready) return;
    setAsking(true);
    setFailed(null);
    setNotice(null);
    try {
      const { type, phrase, channels: picked } = form, { favourites, previousTitles } = known;
      const asked = await api<{ notice: string | null }>('POST', '/api/ai/titles', { idea: form.idea.trim(), ...(video ? { remix: video } : {}), type, phrase: phrase.trim(), channels: picked, favourites, previousTitles });
      setNotice(asked.notice);
      await load();
    } catch (err) {
      setFailed((err as Error).message);
    } finally {
      setAsking(false);
      quotaChanged();
    }
  }

  function again(run: TitleRun) {
    setForm(formOf(run, channels.data ? others.map((c) => c.id) : run.channels));
    top.current?.scrollIntoView();
    top.current?.focus({ preventScroll: true });
  }

  return (
    <div className="titles-page">
      <form ref={top} tabIndex={-1} className="card titles-form" onSubmit={ask} aria-label="New titles">
        <h2>Get titles for your next video</h2>
        <div className="titles-switches">
          <Switch label="Start from" value={form.from} options={[['idea', 'Idea or script'], ['video', 'Remix a video']]} onChange={(from) => change({ from })} />
          <Switch label="Kind of video" value={form.type} options={[['long', 'Long-form'], ['short', 'Shorts']]} onChange={(type) => change({ type })} />
        </div>
        {isRemix && (
          <div className="titles-remix">
            <label className="field">Video to remix
              <input value={form.video} onChange={(e) => change({ video: e.target.value })} placeholder="https://www.youtube.com/watch?v=…" />
            </label>
            {video && <img src={`https://i.ytimg.com/vi/${video}/mqdefault.jpg`} alt="Thumbnail of the video to remix" />}
            {form.video.trim() && !video && <p className="hint">Paste a YouTube video link or its 11-character ID.</p>}
          </div>
        )}
        <label className="field">{isRemix ? 'What will be different in yours? (optional)' : 'Your idea, topic or script'}
          <textarea rows={isRemix ? 2 : 5} value={form.idea} onChange={(e) => change({ idea: e.target.value })} placeholder={isRemix ? 'For beginners, with free tools only' : 'Type an idea, or paste your script'} />
        </label>
        {form.idea.length > MAX_IDEA / 2 && <p className={'hint counter' + (long ? ' counter--over' : '')} role={long ? 'alert' : undefined}>{n(form.idea.trim().length)} of {n(MAX_IDEA)} characters{long && ': paste a shorter part'}</p>}
        <PhraseField phrase={form.phrase} onPhrase={(phrase) => change({ phrase })} />
        <References channels={others} error={channels.error} loaded={channels.data !== null} picked={form.channels} onPick={(picked) => change({ channels: picked })} />
        {known.favourites.length > 0 && <p className="hint">The next titles follow your {known.favourites.length === 1 ? 'favourite' : `${known.favourites.length} favourites`}: {known.favourites.map((t) => `“${t}”`).join(', ')}</p>}
        <button className="btn btn--primary" disabled={!ready}><Sparkles size={16} aria-hidden /> {asking ? 'Asking…' : known.favourites.length ? 'Get more like my favourites' : known.previousTitles.length ? 'Get 10 other titles' : 'Get 10 titles'}</button>
        {known.open && <p className="hint">You already asked for this: the titles will appear below. You can ask for another idea meanwhile.</p>}
        <p className="hint">Written by the AI, normally Claude on your laptop. The first time costs up to 1 of today's {SEARCH_LIMIT} searches and about 250 of {n(DAILY_LIMIT)} YouTube units, to find titles that did well on the topic; again within 24 hours about 5 units.</p>
        {failed && <p className="notice notice--error" role="alert">{failed}</p>}
        {notice && <p className="notice" role="status">{notice}</p>}
      </form>
      <section aria-label="Your titles">
        <h2 className="section-title">Your titles</h2>
        {lost && <p className="notice notice--error" role="alert">Couldn't load your earlier titles: {lost} <button className="link-btn" onClick={() => void load()}>Try again</button></p>}
        {!runs ? !lost && <span className="skeleton drawer-skeleton" aria-label="Loading" />
          : !runs.length ? <div className="empty"><Type size={32} aria-hidden /><p>No titles yet. Every run stays here, with your favourites.</p></div>
          : (
            <>
              <p className="hint">The scores are youtubeIQ's own checklist, not a forecast of views. Read a title before you use it: the AI can promise more than your video shows.</p>
              {runs.map((run, i) => (
                <Run key={run.id} run={run} first={i === 0} channels={others} onAgain={() => again(run)} onDone={load}
                  onChange={(next) => setRuns((all) => all && all.map((r) => (r.id === run.id ? next(r) : r)))} />
              ))}
              {more && <button className="btn btn--ghost" onClick={() => { show.current += PAGE; void load(); }}>Show older ones</button>}
            </>
          )}
      </section>
    </div>
  );
}

export function Switch<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: [T, string][]; onChange: (value: T) => void }) {
  return (
    <div className="segmented" role="group" aria-label={label}>
      {options.map(([key, text]) => <button key={key} type="button" className={value === key ? 'on' : ''} aria-pressed={value === key} onClick={() => onChange(key)}>{text}</button>)}
    </div>
  );
}

function References({ channels, error, loaded, picked, onPick }: { channels: Channel[]; error: string | null; loaded: boolean; picked: string[]; onPick: (ids: string[]) => void }) {
  return (
    <details className="titles-references">
      <summary>Reference channels for style (optional){picked.length > 0 && `: ${picked.length} of ${MAX_CHANNELS}`}</summary>
      {error ? <p className="notice notice--error">Couldn't load the channels you follow: {error}</p>
        : loaded && !channels.length ? <p className="hint">You follow no channels yet. <a href="#/competitors">Track some on Competitors</a> to learn from their best titles.</p>
        : (
          <>
            <p className="hint">The AI learns from how their best titles are built: those with at least twice the channel's usual views. It never copies one.</p>
            <ul className="tag-list">
              {channels.map((c) => {
                const on = picked.includes(c.id);
                return <li key={c.id}><button type="button" className={'chip chip--outline' + (on ? ' on' : '')} aria-pressed={on} disabled={!on && picked.length >= MAX_CHANNELS} onClick={() => onPick(on ? picked.filter((id) => id !== c.id) : [...picked, c.id])}>{c.title}</button></li>;
              })}
            </ul>
          </>
        )}
    </details>
  );
}

/** One run with its titles. `onDone`: its answer is there, so the list must be read again. */
function Run({ run, first, channels, onAgain, onDone, onChange }: { run: TitleRun; first: boolean; channels: Channel[]; onAgain: () => void; onDone: () => void; onChange: (next: (run: TitleRun) => TitleRun) => void }) {
  const [open, setOpen] = useState(first || run.job !== null);
  const [drafts, setDrafts] = useState<Record<string, number>>({}); // by title: the draft made of it just now
  const [sending, setSending] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const styles = run.channels.map((id) => channels.find((c) => c.id === id)?.title ?? 'a channel you no longer follow');

  function ended(job: JobView) {
    if (job.state === 'done') onDone();
    else onChange((r) => ({ ...r, job }));
  }
  const attempt = (work: Promise<unknown>) => { setFailed(null); work.catch((e: Error) => setFailed(e.message)); };
  const favour = (title: string, on: boolean) => attempt(api('POST', `${RUNS}/${run.id}/favourites`, { title, on })
    .then(() => onChange((r) => ({ ...r, favourites: r.favourites.filter((t) => t !== title).concat(on ? title : []) }))));
  function toDraft(title: string) {
    setSending(true); // a double click would make two
    attempt(api<VideoDraft>('POST', '/api/drafts', { draft: { title, description: '', tags: [] }, plannedAt: null }).then((d) => setDrafts((all) => ({ ...all, [title]: d.id }))).finally(() => setSending(false)));
  }

  return (
    <details className="card titles-run" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        <strong>{run.remix ? `Remix of ${run.remix.title ? `“${run.remix.title}”` : 'a video'}` : short(run.idea ?? '')}</strong>
        <small>{ago(run.madeAt)} · {run.type === 'short' ? 'Shorts' : 'Long-form'}{run.titles && ` · ${run.titles.length} titles`}{run.favourites.length > 0 && ` · ${run.favourites.length} favourite${run.favourites.length === 1 ? '' : 's'}`}</small>
      </summary>
      <div className="titles-about">
        {run.remix && <p className="hint">{run.idea && <>Different in yours: {short(run.idea)} </>}<a href={'https://www.youtube.com/watch?v=' + run.remix.id} target="_blank" rel="noreferrer">Open the video on YouTube</a></p>}
        {run.phrase && <p className="hint">Search phrase: {run.phrase}</p>}
        {styles.length > 0 && <p className="hint">In the style of {styles.join(', ')}</p>}
        <button className="btn btn--ghost" onClick={onAgain}><RotateCcw size={16} aria-hidden /> Use this again</button>
      </div>
      {run.job && <AiJobStatus job={run.job} onEnd={ended} />}
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {run.titles && (
        <ul className="idea-list" aria-label="Titles">
          {run.titles.map(({ title, why }) => {
            const { score, rules } = scoreTitle(title, run.phrase ?? undefined), liked = run.favourites.includes(title), draft = drafts[title];
            return (
              <li key={title} className={liked ? 'is-picked' : ''}>
                <p className="titles-title"><strong>{title}</strong><span className="score-chip">Title {score}</span></p>
                <small>{why}{lostPoints(rules)}</small>
                <div className="drawer-row">
                  <button className="link-btn titles-like" aria-pressed={liked} aria-label={`Favourite: ${title}`} onClick={() => favour(title, !liked)}><Heart size={16} aria-hidden fill={liked ? 'currentColor' : 'none'} /> Favourite</button>
                  <CopyButton className="link-btn titles-like" label="Copy" text={title} />
                  {draft ? <a href={draftLink(draft)}>Open the draft</a> : <button className="link-btn" disabled={sending} aria-label={`Send to a draft: ${title}`} onClick={() => toDraft(title)}>Send to a draft</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {run.titles && run.titles.length < 10 && <p className="hint">Fewer than 10: copies of titles that exist already were left out.</p>}
    </details>
  );
}
