import { useEffect, useState } from 'react';
import type { WorkerStatus } from '../../server/ai-jobs.ts';
import { api, type Me } from './api.ts';
import { ChannelConnection } from './ChannelSettings.tsx';
import { ManageTopics, type ForYouList } from './ForYouKeywords.tsx';
import { useApi } from './use-api.ts';
import { ago } from './video.tsx';

const fmt = (n: number) => n.toLocaleString('en-US');

/** Account Settings: who is signed in, the team, my channel, its topics and today's limits. */
export function AccountSettings({ me }: { me: Me | null }) {
  if (!me) return <p className="hint">Loading…</p>;
  return (
    <div className="settings">
      <section className="card">
        <div className="card-head"><h2>Signed in</h2></div>
        <p className="setting-line"><strong>{me.email ?? 'No sign-in needed here'}</strong><span className="role">{me.role === 'owner' ? 'Owner' : 'Member'}</span></p>
        <p className="hint">{me.role === 'owner' ? 'You see your own channel. Who may sign in, and the AI on your laptop, are yours to manage.' : 'You see your own channel, and everything about it is yours to change. The owner manages who may sign in, and the AI.'}</p>
      </section>
      {me.role === 'owner' && <Team />}
      <ChannelConnection />
      {me.channel && <Topics />}
      {me.role === 'owner' && <LaptopAi />}
      <Limits />
    </div>
  );
}

function Team() {
  const { data, error } = useApi<{ owners: string[]; members: string[] }>('/api/team');
  const people = data && [...data.owners.map((email) => ({ email, role: 'Owner' })), ...data.members.map((email) => ({ email, role: 'Member' }))];
  return (
    <section className="card">
      <div className="card-head"><h2>Team</h2></div>
      {error ? <p className="notice notice--error">{error}</p> : !people ? <p className="hint">Loading…</p>
        : people.length > 0 && <ul className="list">{people.map((p) => <li key={p.email} className="setting-line"><span>{p.email}</span><span className="role">{p.role}</span></li>)}</ul>}
      {people && <p className="hint">{people.length ? 'These accounts can sign in to the live site.' : 'No accounts are listed here: this copy of youtubeIQ has no sign-in.'} The list is OWNER_EMAIL and ALLOWED_EMAILS in Vercel's settings.</p>}
    </section>
  );
}

function Topics() {
  const [list, setList] = useState<ForYouList | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  useEffect(() => { api<ForYouList>('GET', '/api/keywords/for-you').then(setList, (e: Error) => setError(e.message)); }, []);
  return (
    <section className="card">
      <div className="card-head"><h2>Topics</h2>{list && <button className="btn btn--ghost" onClick={() => setManaging(true)}>Manage</button>}</div>
      {error ? <p className="notice notice--error">{error}</p> : !list ? <p className="hint">Loading…</p> : (
        <>
          {list.topics.length > 0 && <ul className="tag-list">{list.topics.map((t) => <li key={t} className="topic">{t}</li>)}</ul>}
          <p className="hint">{!list.topics.length ? 'No topics yet.' : list.custom ? 'Your own topics.' : 'Detected from your channel.'} Keyword ideas and channel suggestions come from them.</p>
        </>
      )}
      {managing && list && <ManageTopics list={list} onSaved={setList} onClose={() => setManaging(false)} />}
    </section>
  );
}

/** Whether the AI worker on the owner's laptop is running (`npm run ai-worker`). */
function LaptopAi() {
  const { data, error } = useApi<WorkerStatus>('/api/ai/worker');
  return (
    <section className="card">
      <div className="card-head"><h2>AI on your laptop</h2>{data && <span className="role">{data.on ? 'On' : 'Off'}</span>}</div>
      {error ? <p className="notice notice--error">{error}</p> : !data ? <p className="hint">Loading…</p> : (
        <p className="hint">
          {data.on ? 'Claude on your laptop answers the AI tools, on your own Claude plan.'
            : `Your laptop's AI is off${data.seenAt ? ` (last seen ${ago(data.seenAt)})` : ''}. Questions wait until it is on again.`}
        </p>
      )}
    </section>
  );
}

type Limit = { used: number; limit: number; resetsAt: string };

function Limits() {
  const searches = useApi<Limit>('/api/keywords/limit'), units = useApi<Limit>('/api/quota');
  const error = searches.error ?? units.error;
  return (
    <section className="card">
      <div className="card-head"><h2>Daily limits</h2></div>
      {error && <p className="notice notice--error">{error}</p>}
      {([['YouTube searches', searches.data], ['Everything else from YouTube (units)', units.data]] as const).map(([label, d]) => d && (
        <label key={label} className="limit"><span>{label}<strong>{fmt(d.used)} of {fmt(d.limit)} used</strong></span><progress value={d.used} max={d.limit} /></label>
      ))}
      {searches.data && <p className="hint">Google's free limits, shared by everybody who signs in here. They reset {new Date(searches.data.resetsAt).toLocaleString()}.</p>}
    </section>
  );
}
