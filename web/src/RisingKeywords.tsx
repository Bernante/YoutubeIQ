import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, TrendingUp } from 'lucide-react';
import type { RisingSource as Source } from '../../server/rising.ts';
import { api } from './api.ts';
import { demandText } from './ForYouKeywords.tsx';
import { level, type KeywordScore } from './Keywords.tsx';

type Row = {
  keyword: string; source: Source; topic: string | null; words: number; score: KeywordScore | null;
  growth: number | null; collecting: boolean; since: string | null; needsSearch: boolean;
};
type Result = { keywords: Row[]; latest: string | null };

const SOURCES: [Source | null, string][] = [[null, 'All'], ['saved', 'Saved'], ['for-you', 'For you topic'], ['searched', 'Searched']];
const COST = "Costs 100 YouTube units: uses 1 of today's 50 keyword searches (free if searched in the last 24 hours).";
const link = (keyword: string) => '#/research/keywords?q=' + encodeURIComponent(keyword);
const day = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const percent = (x: number) => (x > 0 ? '+' : '') + x.toLocaleString(undefined, { maximumFractionDigits: 1 }) + '%';

/** Keywords > Rising (ticket 14): our own measure, the 7-day growth of views on each followed keyword's top 10 videos. */
export function RisingKeywords({ savedSet, toggleSave }: { savedSet: Set<string>; toggleSave: (keyword: string) => void }) {
  const [source, setSource] = useState<Source | null>(null);
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    const ctrl = new AbortController();
    api<Result>('GET', '/api/keywords/rising' + (source ? '?source=' + source : ''), undefined, ctrl.signal)
      .then(setData, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [source]);

  return (
    <>
      <div className="chip-row">
        {SOURCES.map(([s, label]) => <button key={label} className={'chip' + (s === source ? ' on' : '')} onClick={() => setSource(s)}>{label}</button>)}
      </div>
      {error ? <p className="notice notice--error">{error}</p>
      : data?.keywords.length === 0 ? (
        <div className="empty">
          <TrendingUp size={32} aria-hidden />
          <strong>No keywords to follow yet</strong>
          <p>Rising follows your Saved keywords, your For you ideas and every keyword searched in the last 30 days. Search or save a keyword to start.</p>
        </div>
      ) : (
        <table className="table table--kw">
          <thead>
            <tr>
              <th className="col-check" />
              <th>Keyword</th>
              <th title="Views per month of the top 10 results: our stand-in for search volume, which YouTube gives nobody.">Demand (from views)</th>
              <th>Competition</th>
              <th title="Views the top 10 videos gained in the last 7 days, against the 7 days before.">Volume growth %</th>
              <th>Number of words</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {!data ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={7}><span className="skeleton skeleton--line" /></td></tr>)
              : data.keywords.map((r) => (
                <tr key={r.keyword}>
                  <td className="col-check" />
                  <td><a href={link(r.keyword)}>{r.keyword}</a>{r.topic && <span className="meta"> · {r.topic}</span>}</td>
                  <td>{r.score ? demandText(r.score) : '-'}</td>
                  <td>{r.score ? level(r.score.competition) : '-'}</td>
                  <td className={r.growth === null || r.growth === 0 ? '' : r.growth > 0 ? 'gain' : 'loss'}>
                    {r.growth !== null ? percent(r.growth)
                      : r.needsSearch ? <a className="score-link" href={link(r.keyword)} title={"Not searched in the last 30 days, so its top 10 is unknown. " + COST}>Search to start following</a>
                      : r.collecting ? <span className="hint">{r.since ? `collecting since ${day(r.since)}` : 'first count tonight'}</span>
                      : <span className="hint" title="The 7 days before gained no views, so there is nothing to compare with.">-</span>}
                  </td>
                  <td>{r.words}</td>
                  <td>
                    <button className="icon-btn" onClick={() => toggleSave(r.keyword)} aria-pressed={savedSet.has(r.keyword)}
                      title={savedSet.has(r.keyword) ? 'Remove from Saved' : 'Save'} aria-label={(savedSet.has(r.keyword) ? 'Unsave ' : 'Save ') + r.keyword}>
                      {savedSet.has(r.keyword) ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
                    </button>
                  </td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
      <p className="hint kw-note">
        Our own measure, not search volume: YouTube shares search numbers with nobody. Every night youtubeIQ counts the views of
        each keyword's top 10 videos. Volume growth = views gained in the last 7 days against the 7 days before. A keyword needs
        14 days of counts before it gets a number. Counts and top 10s are kept 30 days (YouTube's rule), so there is no monthly
        view, and a Saved keyword not searched for 30 days needs a new search to be followed again.
        {data?.latest && ` Last count ${day(data.latest)}.`}
      </p>
    </>
  );
}
