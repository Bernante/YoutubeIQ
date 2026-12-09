import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Link2 } from 'lucide-react';
import { DEFAULT_PERIOD, PERIODS } from '../../server/analytics-periods.ts';
import { api, type Me } from './api.ts';
import { ago, n } from './video.tsx';

type Term = { term: string; views: number; minutes: number };
type Result = { connected: false; reconnect?: true } | { connected: true; days: number; terms: Term[]; updatedAt: string };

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

  const disconnect = () => api('DELETE', '/api/analytics/connection').then(() => setData({ connected: false }), (e: Error) => setError(e.message));
  const owner = me?.role === 'owner';

  if (error) return <p className="notice notice--error">{error}</p>;
  if (data && !data.connected) {
    return (
      <div className="empty">
        <Link2 size={32} aria-hidden />
        <strong>{data.reconnect ? 'Reconnect your channel' : 'Connect your channel first'}</strong>
        <p>{data.reconnect
          ? 'Google no longer accepts the saved sign-in (it was removed or expired). Connect again to see your search terms.'
          : 'Sign in with the Google account that owns your YouTube channel. youtubeIQ only asks to read YouTube Analytics. Free: no YouTube units.'}</p>
        {owner ? <a className="btn btn--primary" href="/api/analytics/connect">{data.reconnect ? 'Reconnect' : 'Connect my channel'}</a>
          : me && <p className="hint">Only the owner can connect the channel.</p>}
      </div>
    );
  }

  return (
    <>
      <div className="chip-row">
        {PERIODS.map((d) => <button key={d} className={'chip' + (d === days ? ' on' : '')} onClick={() => setDays(d)}>Last {d} days</button>)}
        <span className="push" />
        {owner && data?.connected && <button className="chip chip--outline" onClick={disconnect} title="Forget the channel here and end youtubeIQ's access at Google">Disconnect</button>}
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
      {data?.connected && <p className="hint kw-note">From YouTube Analytics: searches on YouTube that led to views of your videos. Updated {ago(data.updatedAt)}, kept 6 hours. Clicking a keyword gets its scores: 100 YouTube units, 1 of today's 50 keyword searches.</p>}
    </>
  );
}
