import { useState } from 'react';
import { Check, Download } from 'lucide-react';
import type { Milestones as Data } from '../../server/milestones.ts';
import type { Me } from './api.ts';
import { useApi } from './use-api.ts';
import { longDay, n, noun, savePicture, type Win } from './win.ts';

type Tier = Data['partner']['tiers'][number];
type Kind = Data['kinds'][number];
const FIRST = 4; // reached milestones shown at once
const Out = ({ href, children }: { href: string; children: string }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>;

/** Milestones: how far my channel is from YouTube's Partner Program, and what it has reached so far. */
export function Milestones({ role }: { role: Me['role'] | null }) {
  const { data, error } = useApi<Data>('/api/milestones');
  if (error) return <p className="notice notice--error" role="alert">Couldn't load the milestones: {error}</p>;
  if (!data) return <span className="skeleton audit-skeleton" aria-label="Loading" />;
  return (
    <div className="audit miles">
      <Partner partner={data.partner} role={role} />
      <Reached channel={data.channel.title} kinds={data.kinds} />
    </div>
  );
}

export function Bar({ share, label }: { share: number; label: string }) {
  const percent = Math.min(100, Math.max(0, 100 * share));
  return <span className="audit-bar" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(percent)}><span style={{ width: `${percent}%` }} /></span>;
}

function Need({ need }: { need: Tier['needs'][number] }) {
  const { name, now, limit, next, reached, note } = need;
  return (
    <li>
      <span className="audit-line"><strong>{name}</strong><span>{now === null ? '–' : n(now)} of {n(limit)}</span></span>
      {now !== null && <Bar share={now / limit} label={name} />}
      <span className={reached ? 'miles-reached' : undefined}>{reached ? <><Check size={14} aria-hidden /> Reached</> : note}</span>
      {next && <span className="hint">From {longDay(next.from)} on it takes {n(next.limit)} to join.</span>}
    </li>
  );
}

function Partner({ partner, role }: { partner: Data['partner']; role: Me['role'] | null }) {
  const { tiers, counted, connected, checked, sources } = partner;
  return (
    <section className="card">
      <div className="card-head"><h2>YouTube Partner Program</h2><Out href="https://studio.youtube.com">Open YouTube Studio</Out></div>
      <p className="hint">YouTube Studio is the official count: open Earn in its menu. The numbers here are youtubeIQ's reading of YouTube's reports and can be higher.</p>
      {!connected && role === 'owner' && <p className="notice miles-connect">Watch hours and Shorts views need your Google connection. <a href="#/channel-settings">Open Channel Settings</a></p>}
      <div className="miles-tiers">
        {tiers.map(({ key, name, gives, needs }) => {
          const required = needs.filter((x) => x.key === 'subscribers' || x.key === 'uploads'), either = needs.filter((x) => !required.includes(x));
          return (
            <div key={key}>
              <h3>{name}</h3>
              <p className="hint">{gives}</p>
              <ul className="audit-categories">{required.map((x) => <Need key={x.key} need={x} />)}</ul>
              <p className="miles-or">and one of these two</p>
              <ul className="audit-categories">{either.map((x) => <Need key={x.key} need={x} />)}</ul>
            </div>
          );
        })}
      </div>
      <h3>What counts</h3>
      <ul className="miles-rules hint">
        <li>Watch hours: long videos and kept streams that are public now. Private, unlisted and deleted videos, Shorts, and views from ads don't count.</li>
        <li>Shorts views: engaged views in the Shorts feed, of Shorts that are public now.</li>
        <li>YouTube also leaves out playbacks it finds low in quality. Its reports don't show those, so the count in Studio can be lower.</li>
        {counted && <li>Hours from {longDay(counted.start)}, Shorts views from {longDay(counted.startShorts)}, both to {longDay(counted.end)}, the last day YouTube Analytics has counted. Older days drop out every day, and the dates above allow for that.</li>}
        <li>A date is what the pace of the last 28 days leads to. It is not a promise.</li>
        <li>Reaching the numbers lets you apply. YouTube then reviews the channel, and also asks for no active strikes, 2-Step Verification and an AdSense account.</li>
      </ul>
      <p className="hint miles-sources">Limits read on YouTube's own pages on {longDay(checked)}: {sources.map((s, i) => <span key={s.url}>{i > 0 && ', '}<Out href={s.url}>{s.title}</Out></span>)}.</p>
    </section>
  );
}

function Reached({ channel, kinds }: { channel: string; kinds: Kind[] }) {
  const [said, setSaid] = useState<{ text: string; failed?: true } | null>(null);
  const share = (win: Win) => savePicture(win).then(
    () => setSaid({ text: `The picture "${n(win.at)} ${noun(win.kind, win.at)}" was saved on this device. Nothing was posted.` }),
    (err: Error) => setSaid({ text: `The picture was not made: ${err.message}`, failed: true }),
  );
  return (
    <section className="card">
      <div className="card-head"><h2>Milestones</h2></div>
      <p className="hint">Uploads, likes and comments are those of your public videos. A day is when YouTube Analytics' total of the whole channel got there, in its Pacific time, or our own daily count; for uploads it is Manila's day, going by the videos that are public now. "Share this win" saves a picture; nothing is posted.</p>
      <p className={said?.failed ? 'miles-said loss' : 'miles-said'} role="status">{said?.text}</p>
      <div className="miles-kinds">{kinds.map((kind) => <KindCard key={kind.key} kind={kind} onShare={(m) => share({ channel, kind: kind.key, ...m })} />)}</div>
    </section>
  );
}

function KindCard({ kind: { key, name, count, previous, next, reached, note }, onShare }: { kind: Kind; onShare: (milestone: Kind['reached'][number]) => void }) {
  const [all, setAll] = useState(false);
  return (
    <div className="miles-kind">
      <h3>{name}</h3>
      <strong className="miles-count">{count === null ? '–' : n(count)}</strong>
      {next !== null && count !== null && (
        <>
          <Bar share={(count - previous) / (next - previous)} label={`${name}: from ${n(previous)} to ${n(next)}`} />
          <span className="audit-line hint"><span>{n(previous)}</span><span>Next: {n(next)}</span></span>
        </>
      )}
      <ul>
        {(all ? reached : reached.slice(0, FIRST)).map((m) => (
          <li key={m.at}>
            <span><strong>{n(m.at)} {noun(key, m.at)}</strong><small>{m.on ? longDay(m.on) : 'Reached, day not known'}</small></span>
            <button className="btn btn--ghost" onClick={() => onShare(m)} aria-label={`Share this win: ${n(m.at)} ${noun(key, m.at)}`}><Download size={14} aria-hidden /> Share this win</button>
          </li>
        ))}
      </ul>
      {!all && reached.length > FIRST && <button className="btn btn--ghost" onClick={() => setAll(true)}>Show all {reached.length}</button>}
      {reached.length === 0 && count !== null && <p className="hint">None reached yet.</p>}
      {note && <p className="hint">{note}</p>}
    </div>
  );
}
