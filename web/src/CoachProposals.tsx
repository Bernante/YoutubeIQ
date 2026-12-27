import { useState, type ReactNode } from 'react';
import type { Chat } from '../../server/coach.ts';
import { isVideo, unitsOf, warnings, type Proposal, type Proposed } from '../../server/proposal-rules.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import type { Field } from '../../server/video-text.ts';
import { whenText } from './calendar.ts';
import { Dialog } from './Dialog.tsx';
import { calendarLink, competitorsLink, scriptLink, videoLink } from './route.ts';
import { shortNumber } from './score.ts';
import { Compare, n, NO_LANGUAGE, shown } from './VideoDrawer.tsx';

export type Decide = (ids: string[], what: 'accept' | 'reject' | 'reopen') => Promise<Chat | null>;

const cost = (units: number) => (units ? `Costs ${units} of today's ${n(DAILY_LIMIT)} YouTube units` : 'Costs nothing');

function nameOf(p: Proposal): string {
  if (isVideo(p)) return `New ${p.kind} for “${p.before.title}”`;
  return p.kind === 'calendar' ? `New in your calendar: “${p.to.title}”` : p.kind === 'competitor' ? `Track ${p.channel.title} as a competitor` : `Script: “${p.to.title}”`;
}

/** What is there now and what comes, next to each other. */
function BeforeAfter({ p }: { p: Proposal }) {
  if (p.kind === 'script') return <div className="compare-value" tabIndex={0} aria-label="The script">{p.to.text}</div>;
  const [now, next]: [ReactNode, ReactNode] = isVideo(p) ? [shown(p.before, p.kind as Field), shown({ ...p.before, ...p.to }, p.kind as Field)]
    : p.kind === 'calendar' ? [<em>Not planned</em>, [p.to.title, whenText(p.to.plannedAt), p.to.description].filter(Boolean).join('\n')]
    : [<em>Not tracked</em>, `${p.channel.title}${p.channel.subscribers === null ? '' : `, ${shortNumber(p.channel.subscribers)} subscribers`}. Its views, subscribers and videos are counted every day.`];
  const look = isVideo(p) && p.to.description !== undefined ? warnings(p.before.description, p.to.description) : [];
  return <><Compare left={['Now', now]} right={['New', next]} />{look.map((text) => <p key={text} className="notice">{text}</p>)}</>;
}

/** What the coach proposes with an answer. Accept opens the list of changes; only the click there makes them. */
export function Proposals({ proposed: { list, leftOut }, busy, onDecide }: { proposed: Proposed; busy: boolean; onDecide: Decide }) {
  const [asking, setAsking] = useState<Proposal[] | null>(null);
  if (!list.length && !leftOut.length) return null;
  const open = list.filter((p) => p.state === 'open' && p.kind !== 'script');

  async function openScript({ id }: Proposal) {
    const made = (await onDecide([id], 'accept'))?.turns.flatMap((t) => t.proposed.list).find((p) => p.id === id)?.made;
    if (made) location.hash = scriptLink(made);
  }
  const done = (p: Proposal) => (isVideo(p) ? <a href={videoLink(p.video)}>Published on YouTube</a> : p.kind === 'calendar' ? <a href={calendarLink({ draft: p.made! })}>In your calendar</a>
    : p.kind === 'competitor' ? <a href={competitorsLink({})}>Tracked</a> : <a className="btn btn--primary" href={scriptLink(p.made!)}>Open in Script Writer</a>);
  return (
    <section className="coach-proposals" aria-label="Proposals">
      {list.map((p) => (
        <article key={p.id} className="card coach-proposal">
          <h4>{nameOf(p)}</h4>
          <BeforeAfter p={p} />
          {p.why && <p>{p.why}</p>}
          {p.note && <p className="notice notice--error" role="alert">{p.note}</p>}
          <div className="drawer-row">
            {p.state === 'open' && <><span className="hint">{p.kind === 'script' ? 'It is kept in your scripts then' : cost(unitsOf([p]))}</span>
              {p.kind === 'script' ? <button className="btn btn--primary" disabled={busy} onClick={() => void openScript(p)}>Open in Script Writer</button>
                : <><button className="btn btn--ghost" disabled={busy} onClick={() => void onDecide([p.id], 'reject')}>Reject</button><button className="btn btn--primary" disabled={busy} onClick={() => setAsking([p])}>Accept…</button></>}</>}
            {p.state === 'busy' && <span className="hint" role="status">Another window is doing this. Load the page again to see how it went.</span>}
            {p.state === 'rejected' && <><span className="hint">Rejected</span><button className="link-btn" disabled={busy} onClick={() => void onDecide([p.id], 'reopen')}>Take back</button></>}
            {p.state === 'accepted' && done(p)}
          </div>
        </article>
      ))}
      {open.length > 1 && <div className="drawer-row"><span className="hint">{open.length} changes wait for you</span><button className="btn btn--primary" disabled={busy} onClick={() => setAsking(open)}>Look at all and accept…</button></div>}
      {leftOut.map((text, i) => <p key={i} className="hint">{text}</p>)}
      {asking && <Confirm list={asking} busy={busy} onAccept={(ids) => onDecide(ids, 'accept')} onClose={() => setAsking(null)} />}
    </section>
  );
}

/** The confirm step (DECISIONS #36): every change with old and new, and nothing happens before the click. */
function Confirm({ list, busy, onAccept, onClose }: { list: Proposal[]; busy: boolean; onAccept: (ids: string[]) => Promise<unknown>; onClose: () => void }) {
  const [without, setWithout] = useState<string[]>([]);
  const chosen = list.filter((p) => !without.includes(p.id)), many = list.length > 1, videos = chosen.filter(isVideo), several = new Set(videos.map((p) => p.video)).size > 1;
  return (
    <Dialog title={many ? 'Make these changes?' : 'Make this change?'} className="dialog--proposals" mayClose={() => !busy} onClose={onClose}>
      {(close) => <>
        {list.map((p) => (
          <div key={p.id}>
            {many ? <label><input type="checkbox" checked={!without.includes(p.id)} disabled={busy} onChange={(e) => setWithout(e.target.checked ? without.filter((x) => x !== p.id) : [...without, p.id])} /> {nameOf(p)}</label> : <p><strong>{nameOf(p)}</strong></p>}
            <BeforeAfter p={p} />
          </div>
        ))}
        {videos.some((p) => p.noLanguage) && <p className="notice">{several ? 'For at least one of these videos: ' : ''}{NO_LANGUAGE}</p>}
        <p className="hint">{cost(unitsOf(chosen))}.{videos.length > 0 && ' Videos change on YouTube at once, but not where somebody changed the same text meanwhile. The old version stays in History.'}</p>
        <div className="drawer-row">
          <button className="btn btn--ghost" disabled={busy} onClick={close}>Cancel</button>
          <button className="btn btn--primary" disabled={busy || !chosen.length} onClick={() => void onAccept(chosen.map((p) => p.id)).then(close)}>{busy ? 'Working…' : videos.length === chosen.length && videos.length ? 'Publish to YouTube' : many ? `Accept ${chosen.length} ${chosen.length === 1 ? 'change' : 'changes'}` : 'Accept'}</button>
        </div>
      </>}
    </Dialog>
  );
}
