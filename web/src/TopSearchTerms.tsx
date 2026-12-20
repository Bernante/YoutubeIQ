import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Link2 } from 'lucide-react';
import { DEFAULT_PERIOD, PERIODS } from '../../server/analytics-periods.ts';
import { api, type Me } from './api.ts';
import { ago, n } from './video.tsx';

type Term = { term: string; views: number; minutes: number };
type Result = { connected: false; reconnect?: true } | { connected: true; days: number; terms: Term[]; updatedAt?: string; source?: 'vidiq'; more?: string | null; notice?: string };

const COST = "Costs 100 YouTube units: uses 1 of today's 50 keyword searches (free if searched in the last 24 hours).";
const link = (keyword: string) => '#/research/keywords?q=' + encodeURIComponent(keyword);

/** Top Search Terms: YouTube searches that brought viewers to my channel (YouTube Analytics, ticket 13). */
export function TopSearchTerms({ savedSet, toggleSave }: { savedSet: Set<string>; toggleSave: (keyword: string) => void }) {
  const [days, setDays] = useState<number>(DEFAULT_PERIOD);
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => { api<Me>('GET', '/api/me').then(setMe, () => {}); }, []);
  useEffect(() => {
    setData(null);
    setError(null);
    const ctrl = new AbortController();
    api<Result>('GET', '/api/keywords/top-search-terms?days=' + days, undefined, ctrl.signal)
      .then(setData, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [days]);

  const owner = me?.role === 'owner';

  if (error) return <p className="notice notice--error">{error}</p>;
  if (data && !data.connected) {
    // vidIQ's gate for a page that needs the channel (vidiq-data 10): the channel is connected once, in Channel Settings.
    return (
      <div className="empty">
        <Link2 size={32} aria-hidden />
        <strong>This channel isn't connected to vidIQ</strong>
        {data.reconnect && <p>Google no longer accepts the saved sign-in (it was removed or expired). Re-authenticate to see your search terms.</p>}
        {owner ? <a className="btn btn--primary" href="#/channel-settings">Connect your YouTube channel</a>
          : me && <p className="hint">Only the owner can connect the channel.</p>}
        <a className="hint" href="#/channel-settings">Or switch to a connected channel</a>
      </div>
    );
  }

  return (
    <>
      <div className="chip-row">
        {PERIODS.map((d) => <button key={d} className={'chip' + (d === days ? ' on' : '')} onClick={() => setDays(d)}>Last {d} days</button>)}
      </div>
      {data?.connected && data.terms.length === 0 ? (
        <div className="empty"><strong>No search traffic in this period</strong><p>Nobody found your videos through YouTube search in the last {days} days. Try a longer period.</p></div>
      ) : (
        <table className="table table--kw">
          <thead>
            <tr><th className="col-check" /><th>Keyword</th><th>Views</th><th>Watch time</th><th aria-label="Actions" /></tr>
          </thead>
          <tbody>
            {!data ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={5}><span className="skeleton skeleton--line" /></td></tr>)
              : data.terms.map((t) => (
                <tr key={t.term}>
                  <td className="col-check" />
                  <td><a href={link(t.term)} title={"Get this keyword's scores. " + COST}>{t.term}</a></td>
                  <td>{n(t.views)}</td>
                  <td>{n(Math.round(t.minutes))} min</td>
                  <td>
                    <button className="icon-btn" onClick={() => toggleSave(t.term)} aria-pressed={savedSet.has(t.term)}
                      title={savedSet.has(t.term) ? 'Remove from Saved' : 'Save'} aria-label={(savedSet.has(t.term) ? 'Unsave ' : 'Save ') + t.term}>
                      {savedSet.has(t.term) ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
      {data?.connected && data.more && <p className="kw-more">{data.more} <a className="btn" href="https://app.vidiq.com/plans" target="_blank" rel="noreferrer">Unlock With Boost</a></p>}
      {data?.connected && <p className="hint kw-note">From YouTube Analytics: searches on YouTube that led to views of your videos. {data.updatedAt ? `Updated ${ago(data.updatedAt)}, kept 6 hours.` : 'Read through vidIQ (5 credits), kept a day.'}{data.notice && ` ${data.notice}.`} Clicking a keyword gets its scores: 100 YouTube units, 1 of today's 50 keyword searches.</p>}
    </>
  );
}
