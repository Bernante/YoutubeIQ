import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Search } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { TopSearchTerms } from './TopSearchTerms.tsx';
import { ago, ComingSoon, n } from './video.tsx';
import { RankChecker, TagExtractor } from './VideoTools.tsx';

/** One keyword's scores (server/keywords.ts, docs/keywords-rea.md). */
export type KeywordScore = {
  keyword: string; words: number; results: number; topViews: number;
  demand: number; volume: number; competition: number; overall: number; rare?: boolean; updatedAt: string;
};
type Idea = { keyword: string; words: number; score: KeywordScore | null };
type SearchResult = { keyword: KeywordScore; ideas: Idea[]; searchesLeft: number };
type Limit = { used: number; limit: number; left: number; resetsAt: string };

/** vidIQ's brackets: Very low 0-19, Low 20-39, Medium 40-59, High 60-79, Very high 80-100. */
export function level(score: number) {
  return score < 20 ? 'Very low' : score < 40 ? 'Low' : score < 60 ? 'Medium' : score < 80 ? 'High' : 'Very high';
}

const link = (keyword: string) => '#/research/keywords?q=' + encodeURIComponent(keyword);
const COST = 'Costs 100 YouTube units: uses 1 of today\'s 50 keyword searches (free if searched in the last 24 hours).';

/** Keywords tab: the searched keyword's scores, its YouTube autocomplete ideas, and the team's saved keywords. */
export function Keywords({ q }: { q?: string }) {
  // ?sub=top: where Google sends me back after "Connect my channel".
  const [sub, setSub] = useState<'for-you' | 'top' | 'saved' | 'rank' | 'tags'>(() => (new URLSearchParams(location.hash.split('?')[1]).get('sub') === 'top' ? 'top' : 'for-you'));
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Idea[] | null>(null);
  const [limit, setLimit] = useState<Limit | null>(null);

  const loadSaved = () => api<{ keywords: Idea[] }>('GET', '/api/keywords/saved').then((d) => setSaved(d.keywords), () => setSaved([]));
  const loadLimit = () => api<Limit>('GET', '/api/keywords/limit').then(setLimit, () => {});
  useEffect(() => { loadSaved(); loadLimit(); }, []);

  useEffect(() => {
    setResult(null);
    setError(null);
    if (!q) return;
    setSub('for-you');
    const ctrl = new AbortController();
    api<SearchResult>('GET', '/api/keywords?q=' + encodeURIComponent(q), undefined, ctrl.signal)
      .then((d) => { setResult(d); quotaChanged(); loadLimit(); loadSaved(); },
        (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [q]);

  const savedSet = new Set(saved?.map((s) => s.keyword));
  const toggleSave = (keyword: string) =>
    (savedSet.has(keyword)
      ? api('DELETE', '/api/keywords/saved?keyword=' + encodeURIComponent(keyword))
      : api('POST', '/api/keywords/saved', { keyword }))
      .then(loadSaved, (e: Error) => setError(`Couldn't save "${keyword}": ${e.message}`));

  const rows: Idea[] = sub === 'saved' ? saved ?? [] : result ? [{ keyword: result.keyword.keyword, words: result.keyword.words, score: result.keyword }, ...result.ideas] : [];
  const loading = sub === 'saved' ? saved === null : Boolean(q) && !result && !error;

  return (
    <>
      <div className="subtabs">
        <button className={'subtab' + (sub === 'for-you' ? ' on' : '')} onClick={() => setSub('for-you')}>For you</button>
        <button className={'subtab' + (sub === 'top' ? ' on' : '')} onClick={() => setSub('top')}>Top Search Terms</button>
        <button className="subtab" disabled title="Needs real search volume over time: later">Rising</button>
        <button className={'subtab' + (sub === 'saved' ? ' on' : '')} onClick={() => setSub('saved')}>Saved{saved?.length ? ` (${saved.length})` : ''}</button>
        <button className={'subtab' + (sub === 'rank' ? ' on' : '')} onClick={() => setSub('rank')}>Rank checker</button>
        <button className={'subtab' + (sub === 'tags' ? ' on' : '')} onClick={() => setSub('tags')}>Tag extractor</button>
        <span className="push" />
        {limit && <span className="hint" title={`Resets ${new Date(limit.resetsAt).toLocaleString()}`}>{limit.left} of {limit.limit} searches left today</span>}
      </div>

      {sub === 'for-you' && result && <Summary score={result.keyword} />}
      {error && sub !== 'rank' && sub !== 'tags' && <p className="notice notice--error">{error}</p>}

      {sub === 'rank' ? <RankChecker onSearched={loadLimit} />
      : sub === 'tags' ? <TagExtractor />
      : sub === 'top' ? (
        <TopSearchTerms savedSet={savedSet} toggleSave={toggleSave} />
      ) : sub === 'for-you' && !q ? (
        <ComingSoon icon={Search} title="Search a topic" text={'Type a topic in the search box above. You get its scores and YouTube\'s autocomplete ideas. ' + COST} />
      ) : sub === 'saved' && saved?.length === 0 ? (
        <ComingSoon icon={Bookmark} title="No saved keywords yet" text="Use the bookmark on any keyword row to save it here. Saved keywords stay until you remove them." />
      ) : !error || sub === 'saved' ? (
        <table className="table table--kw">
          <thead>
            <tr>
              <th className="col-check" />
              <th>Keyword</th>
              <th title="Views per month of the top 10 results: our stand-in for search volume, which YouTube gives nobody.">Demand (from views)</th>
              <th>Competition</th>
              <th>Overall</th>
              <th>Number of words</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {loading ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={7}><span className="skeleton skeleton--line" /></td></tr>)
              : rows.map((r) => (
                <tr key={r.keyword}>
                  <td className="col-check" />
                  <td><a href={link(r.keyword)}>{r.keyword}</a></td>
                  {r.score ? (
                    <>
                      <td title={`Volume score ${r.score.volume} / 100`}>{r.score.rare ? 'Rarely searched' : n(r.score.demand)}</td>
                      <td title={`${r.score.competition} / 100`}>{level(r.score.competition)}</td>
                      <td><strong>{Math.round(r.score.overall)}</strong></td>
                    </>
                  ) : (
                    <td colSpan={3}><a className="score-link" href={link(r.keyword)} title={COST}>Get scores · 100 units</a></td>
                  )}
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
      ) : null}

      {sub === 'for-you' && result && (
        <p className="hint kw-note">
          Scores updated {ago(result.keyword.updatedAt)} (kept 24 hours, so searching again costs nothing).
          Overall = 0.6 × volume + 0.4 × (100 − competition), vidIQ's own formula.
          Volume = 100 × ln(demand) ÷ ln(5,000,000), capped at 100. There is no real search volume: YouTube shares it with nobody,
          so demand is the views per month of the top 10 results.
          A keyword with fewer than 10 YouTube autocomplete ideas counts as rarely searched (volume 0).
          Competition rises with the monthly views of results that have the keyword in their title. It is our estimate, fitted to vidIQ's numbers.
        </p>
      )}
    </>
  );
}

/** Score tiles for the searched keyword, as on vidIQ's keyword page. */
function Summary({ score }: { score: KeywordScore }) {
  return (
    <div className="kw-summary">
      <div className="stat-tile"><span>Overall score</span><strong>{Math.round(score.overall)} <small>/ 100</small></strong><span className="meta">{level(score.overall)}</span></div>
      <div className="stat-tile"><span>Demand (from views)</span><strong>{score.rare ? 'Rarely searched' : n(score.demand)}</strong><span className="meta">{score.rare ? 'few YouTube autocomplete ideas' : 'views / month'} · volume {Math.round(score.volume)}</span></div>
      <div className="stat-tile"><span>Competition</span><strong>{score.competition}</strong><span className="meta">{level(score.competition)}</span></div>
      <div className="stat-tile"><span>Results</span><strong>{n(score.results)}</strong><span className="meta">top 10: {n(score.topViews)} views</span></div>
    </div>
  );
}
