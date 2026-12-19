import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Settings2 } from 'lucide-react';
import { api, quotaChanged, type Me } from './api.ts';
import { demandText, ForYouStatus, KeywordFilterRow, ManageTopics, type ForYouList, type Idea } from './ForYouKeywords.tsx';
import { filterKeywords, NO_FILTERS } from './keyword-filters.ts';
import { RisingKeywords } from './RisingKeywords.tsx';
import { TopSearchTerms } from './TopSearchTerms.tsx';
import { ago, ComingSoon, n } from './video.tsx';
import { RankChecker, TagExtractor } from './VideoTools.tsx';

/** One keyword's scores (server/keywords.ts, docs/keywords-rea.md). */
export type KeywordScore = {
  keyword: string; words: number; source?: 'vidiq'; results: number | null; topViews: number | null;
  demand: number; volume: number; competition: number; overall: number; rare: boolean; updatedAt: string;
};
/** `more`: vidIQ's Free-plan line under its list; `notice`: vidIQ not connected, or past the daily credit limit. */
type SearchResult = { keyword: KeywordScore; ideas: Idea[]; searchesLeft: number; more?: string | null; notice?: string };
type Limit = { used: number; limit: number; left: number; resetsAt: string };

/** vidIQ's brackets: Very low 0-19, Low 20-39, Medium 40-59, High 60-79, Very high 80-100. */
export function level(score: number) {
  return score < 20 ? 'Very low' : score < 40 ? 'Low' : score < 60 ? 'Medium' : score < 80 ? 'High' : 'Very high';
}

const link = (keyword: string) => '#/research/keywords?q=' + encodeURIComponent(keyword);
const COST = 'Costs 100 YouTube units: uses 1 of today\'s 50 keyword searches (free if searched in the last 24 hours).';

/** Keywords tab: ideas for my channel until a topic is searched, then its scores and autocomplete ideas; and the team's saved keywords. */
export function Keywords({ q, role }: { q?: string; role: Me['role'] | null }) {
  // ?sub=top: the Top Search Terms tab (links from Research's top three).
  const [sub, setSub] = useState<'for-you' | 'top' | 'rising' | 'saved' | 'rank' | 'tags'>(() => (new URLSearchParams(location.hash.split('?')[1]).get('sub') === 'top' ? 'top' : 'for-you'));
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Idea[] | null>(null);
  const [limit, setLimit] = useState<Limit | null>(null);
  const [forYou, setForYou] = useState<ForYouList | null>(null);
  const [managing, setManaging] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);

  const loadSaved = () => api<{ keywords: Idea[] }>('GET', '/api/keywords/saved').then((d) => setSaved(d.keywords), () => setSaved([]));
  const loadLimit = () => api<Limit>('GET', '/api/keywords/limit').then(setLimit, () => {});
  useEffect(() => { loadSaved(); loadLimit(); }, []);
  useEffect(() => {
    if (!q) api<ForYouList>('GET', '/api/keywords/for-you').then(setForYou, (e: Error) => setError(`Couldn't load your ideas: ${e.message}`));
  }, [q]);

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

  /** Lists that are shown without a search: these have the filters. */
  const ideas = sub === 'for-you' && !q;
  const list = ideas ? forYou?.ideas : saved;
  const rows: Idea[] = ideas || sub === 'saved' ? filterKeywords(list ?? [], filters) : result ? [{ keyword: result.keyword.keyword, words: result.keyword.words, score: result.keyword }, ...result.ideas] : [];
  const loading = ideas || sub === 'saved' ? !list : !result && !error;
  const columns = ideas ? 8 : 7;
  const vidiq = sub === 'for-you' && result?.keyword.source === 'vidiq';

  return (
    <>
      <div className="subtabs">
        <button className={'subtab' + (sub === 'for-you' ? ' on' : '')} onClick={() => { setSub('for-you'); if (q) location.hash = '#/research/keywords'; }}>For you</button>
        <button className={'subtab' + (sub === 'top' ? ' on' : '')} onClick={() => setSub('top')}>Top Search Terms</button>
        <button className={'subtab' + (sub === 'rising' ? ' on' : '')} onClick={() => setSub('rising')}>Rising</button>
        <button className={'subtab' + (sub === 'saved' ? ' on' : '')} onClick={() => setSub('saved')}>Saved{saved?.length ? ` (${saved.length})` : ''}</button>
        <button className={'subtab' + (sub === 'rank' ? ' on' : '')} onClick={() => setSub('rank')}>Rank checker</button>
        <button className={'subtab' + (sub === 'tags' ? ' on' : '')} onClick={() => setSub('tags')}>Tag extractor</button>
        <span className="push" />
        {limit && <span className="hint" title={`Resets ${new Date(limit.resetsAt).toLocaleString()}`}>{limit.left} of {limit.limit} searches left today</span>}
        {ideas && role === 'owner' && <button className="subtab" onClick={() => setManaging(true)} disabled={!forYou}><Settings2 size={16} aria-hidden /> Manage</button>}
      </div>
      {managing && forYou && <ManageTopics list={forYou} onSaved={setForYou} onClose={() => setManaging(false)} />}
      {ideas && forYou && <ForYouStatus list={forYou} role={role} onChange={(next) => { setForYou(next); loadLimit(); }} />}
      {((ideas && forYou?.ideas.length) || (sub === 'saved' && saved?.length)) ? <KeywordFilterRow filters={filters} onChange={setFilters} rows={rows} filename={ideas ? 'keywords-for-you.csv' : 'saved-keywords.csv'} /> : null}

      {sub === 'for-you' && result?.notice && <p className="notice">{result.notice}</p>}
      {sub === 'for-you' && result && <Summary score={result.keyword} />}
      {error && sub !== 'rank' && sub !== 'tags' && <p className="notice notice--error">{error}</p>}

      {sub === 'rank' ? <RankChecker onSearched={loadLimit} />
      : sub === 'tags' ? <TagExtractor />
      : sub === 'rising' ? <RisingKeywords savedSet={savedSet} onSave={(list) => Promise.all(list.map((keyword) => api('POST', '/api/keywords/saved', { keyword })))
        .then(loadSaved, (e: Error) => setError(`Couldn't save: ${e.message}`))} />
      : sub === 'top' ? (
        <TopSearchTerms savedSet={savedSet} toggleSave={toggleSave} />
      ) : ideas && forYou && !forYou.ideas.length ? null // ForYouStatus shows the empty state
      : sub === 'saved' && saved?.length === 0 ? (
        <ComingSoon icon={Bookmark} title="No saved keywords yet" text="Use the bookmark on any keyword row to save it here. Saved keywords stay until you remove them." />
      ) : !error || sub === 'saved' ? (
        <table className={'table table--kw' + (ideas ? ' table--topics' : '')}>
          <thead>
            <tr>
              <th className="col-check" />
              <th>Keyword</th>
              {ideas && <th>Topic</th>}
              {vidiq ? <th>Search volume</th> : <th title="Views per month of the top 10 results: our stand-in for search volume, which YouTube gives nobody.">Demand (from views)</th>}
              <th>Competition</th>
              <th>Overall</th>
              <th>Number of words</th>
              <th aria-label="Actions" />
            </tr>
          </thead>
          <tbody>
            {loading ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={columns}><span className="skeleton skeleton--line" /></td></tr>)
              : rows.length === 0 ? <tr><td colSpan={columns} className="hint">No keywords match these filters.</td></tr>
              : rows.map((r) => (
                <tr key={r.keyword}>
                  <td className="col-check" />
                  <td><a href={link(r.keyword)}>{r.keyword}</a></td>
                  {ideas && <td>{r.topic}</td>}
                  {r.score ? (
                    <>
                      <td title={`Volume score ${r.score.volume} / 100`}>{demandText(r.score)}</td>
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
      {sub === 'for-you' && result?.more && <p className="kw-more">{result.more} <a className="btn" href="https://app.vidiq.com/plans" target="_blank" rel="noreferrer">Unlock With Boost</a></p>}

      {sub === 'for-you' && result && !vidiq && (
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
  if (score.source === 'vidiq') return (
    <div className="kw-summary">
      <div className="stat-tile"><span>Overall score</span><span className="meta">{level(score.overall)}</span><strong>{Math.round(score.overall)} <small>/ 100</small></strong></div>
      <div className="stat-tile"><span>Monthly searches</span><strong>{demandText(score)}</strong></div>
      <div className="stat-tile"><span>Competition</span><span className="meta">{level(score.competition)}</span><strong>{Math.round(score.competition)}</strong></div>
    </div>
  );
  return (
    <div className="kw-summary">
      <div className="stat-tile"><span>Overall score</span><strong>{Math.round(score.overall)} <small>/ 100</small></strong><span className="meta">{level(score.overall)}</span></div>
      <div className="stat-tile"><span>Demand (from views)</span><strong>{demandText(score)}</strong><span className="meta">{score.rare ? 'few autocomplete ideas' : 'views / month'} · volume {Math.round(score.volume)}</span></div>
      <div className="stat-tile"><span>Competition</span><strong>{score.competition}</strong><span className="meta">{level(score.competition)}</span></div>
      <div className="stat-tile"><span>Results</span><strong>{n(score.results ?? 0)}</strong><span className="meta">top 10: {n(score.topViews ?? 0)} views</span></div>
    </div>
  );
}
