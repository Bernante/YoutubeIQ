import { useEffect, useState } from 'react';
import { Bookmark, BookmarkCheck, Settings2 } from 'lucide-react';
import { BulkKeywords } from './BulkKeywords.tsx';
import { api, quotaChanged, SEARCH_COST, type Me } from './api.ts';
import { DEMAND, demandText, ForYouStatus, KeywordFilterRow, ManageTopics, type ForYouList, type Idea } from './ForYouKeywords.tsx';
import { DEMAND_LABEL, filterKeywords, NO_FILTERS } from './keyword-filters.ts';
import { KeywordTrend } from './KeywordTrend.tsx';
import { RisingKeywords } from './RisingKeywords.tsx';
import { keywordLink as link } from './route.ts';
import { TopSearchTerms } from './TopSearchTerms.tsx';
import { ago, ComingSoon, n } from './video.tsx';
import { RankChecker, TagExtractor } from './VideoTools.tsx';

/** One keyword's scores (server/keywords.ts, docs/keywords-rea.md). */
export type KeywordScore = {
  keyword: string; words: number; results: number; topViews: number;
  demand: number; volume: number; competition: number; overall: number; rare: boolean; updatedAt: string;
};
type SearchResult = { keyword: KeywordScore };
/** The lists under a searched keyword, all from YouTube's autocomplete; `incomplete`: some answers did not come. */
const LISTS = { related: 'Related', matching: 'Matching terms', questions: 'Questions' };
type ListName = keyof typeof LISTS;
type IdeaList = { rows: Idea[]; incomplete: boolean };
const RELATED = 'Our own measure, 0 to 100: half for the words it shares with your keyword, half for its place in YouTube\'s autocomplete.';

/** Brackets: Very low 0-19, Low 20-39, Medium 40-59, High 60-79, Very high 80-100. */
export function level(score: number) {
  return score < 20 ? 'Very low' : score < 40 ? 'Low' : score < 60 ? 'Medium' : score < 80 ? 'High' : 'Very high';
}

/** Keywords tab: ideas for my channel until a topic is searched, then its scores and autocomplete ideas; several keywords (`terms`) side by side; and the team's saved keywords. */
export function Keywords({ q, terms, role }: { q?: string; terms?: string[]; role: Me['role'] | null }) {
  // ?sub=top: the Top Search Terms tab (links from Research's top three).
  const [sub, setSub] = useState<'for-you' | 'top' | 'rising' | 'saved' | 'rank' | 'tags'>(() => (new URLSearchParams(location.hash.split('?')[1]).get('sub') === 'top' ? 'top' : 'for-you'));
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Idea[] | null>(null);
  const [kind, setKind] = useState<ListName>('related');
  const [list, setList] = useState<IdeaList | null>(null);
  const [listError, setListError] = useState<string | null>(null);
  const [forYou, setForYou] = useState<ForYouList | null>(null);
  const [managing, setManaging] = useState(false);
  const [filters, setFilters] = useState(NO_FILTERS);

  const loadSaved = () => api<{ keywords: Idea[] }>('GET', '/api/keywords/saved').then((d) => setSaved(d.keywords), () => setSaved([]));
  useEffect(() => { loadSaved(); }, []);
  useEffect(() => {
    if (!q && !terms) api<ForYouList>('GET', '/api/keywords/for-you').then(setForYou, (e: Error) => setError(`Couldn't load your ideas: ${e.message}`));
  }, [q, !terms]);
  useEffect(() => { if (terms) { setSub('for-you'); setError(null); } }, [terms]);

  useEffect(() => {
    setResult(null);
    setError(null);
    setFilters(NO_FILTERS);
    if (!q) return;
    setSub('for-you');
    const ctrl = new AbortController();
    api<SearchResult>('GET', '/api/keywords?q=' + encodeURIComponent(q), undefined, ctrl.signal)
      .then((d) => { setResult(d); quotaChanged(); loadSaved(); },
        (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [q]);

  useEffect(() => {
    setList(null);
    setListError(null);
    if (!q) return;
    const ctrl = new AbortController();
    api<IdeaList>('GET', `/api/keywords/list?tab=${kind}&q=${encodeURIComponent(q)}`, undefined, ctrl.signal)
      .then(setList, (e: Error) => { if (e.name !== 'AbortError') setListError(`Couldn't load ${LISTS[kind].toLowerCase()}: ${e.message}`); });
    return () => ctrl.abort();
  }, [q, kind]);

  const savedSet = new Set(saved?.map((s) => s.keyword));
  const toggleSave = (keyword: string) =>
    (savedSet.has(keyword)
      ? api('DELETE', '/api/keywords/saved?keyword=' + encodeURIComponent(keyword))
      : api('POST', '/api/keywords/saved', { keyword }))
      .then(loadSaved, (e: Error) => setError(`Couldn't save "${keyword}": ${e.message}`));

  const saveButton = (keyword: string) => (
    <button className="icon-btn" onClick={() => toggleSave(keyword)} aria-pressed={savedSet.has(keyword)}
      title={savedSet.has(keyword) ? 'Remove from Saved' : 'Save'} aria-label={(savedSet.has(keyword) ? 'Unsave ' : 'Save ') + keyword}>
      {savedSet.has(keyword) ? <BookmarkCheck size={16} aria-hidden /> : <Bookmark size={16} aria-hidden />}
    </button>
  );

  const bulk = sub === 'for-you' && !!terms;
  const ideas = sub === 'for-you' && !q && !terms;
  /** A searched keyword: always the first row, whatever the filters; its ideas are free, so they show even without its score. */
  const searched = sub === 'for-you' && !!q;
  const related = searched && kind === 'related';
  const found = list?.rows.slice(1) ?? [];
  const kept = ideas ? forYou?.ideas : saved;
  const loading = searched ? !result && !error : !kept;
  const self: Idea | null = !searched || loading ? null
    : { ...(list?.rows[0] ?? { keyword: q, words: q.trim().split(/\s+/).length, score: null }), ...(result && { keyword: result.keyword.keyword, score: result.keyword }) };
  const rows: Idea[] = self ? [self, ...filterKeywords(found, filters)] : searched ? [] : filterKeywords(kept ?? [], filters);
  const columns = ideas || related ? 8 : 7;

  return (
    <>
      <div className="subtabs">
        <button className={'subtab' + (sub === 'for-you' ? ' on' : '')} onClick={() => { setSub('for-you'); if (q || terms) location.hash = '#/research/keywords'; }}>For you</button>
        <button className={'subtab' + (sub === 'top' ? ' on' : '')} onClick={() => setSub('top')}>Top Search Terms</button>
        <button className={'subtab' + (sub === 'rising' ? ' on' : '')} onClick={() => setSub('rising')}>Rising</button>
        <button className={'subtab' + (sub === 'saved' ? ' on' : '')} onClick={() => setSub('saved')}>Saved{saved?.length ? ` (${saved.length})` : ''}</button>
        <button className={'subtab' + (sub === 'rank' ? ' on' : '')} onClick={() => setSub('rank')}>Rank checker</button>
        <button className={'subtab' + (sub === 'tags' ? ' on' : '')} onClick={() => setSub('tags')}>Tag extractor</button>
        <span className="push" />
        {ideas && role === 'owner' && <button className="subtab" onClick={() => setManaging(true)} disabled={!forYou}><Settings2 size={16} aria-hidden /> Manage</button>}
      </div>
      {managing && forYou && <ManageTopics list={forYou} onSaved={setForYou} onClose={() => setManaging(false)} />}
      {ideas && forYou && <ForYouStatus list={forYou} role={role} onChange={setForYou} />}
      {((ideas && forYou?.ideas.length) || (sub === 'saved' && saved?.length)) ? <KeywordFilterRow filters={filters} onChange={setFilters} rows={rows} filename={ideas ? 'keywords-for-you.csv' : 'saved-keywords.csv'} /> : null}

      {searched && result && <Summary score={result.keyword} />}
      {searched && !loading && <KeywordTrend key={q} keyword={q} />}
      {self && (
        <>
          <div className="subtabs" role="group" aria-label="Keyword ideas">
            {(Object.keys(LISTS) as ListName[]).map((k) => <button key={k} className={'subtab' + (k === kind ? ' on' : '')} aria-pressed={k === kind} onClick={() => setKind(k)}>{LISTS[k]}</button>)}
          </div>
          <KeywordFilterRow filters={filters} onChange={setFilters} rows={list ? rows : [] /* nothing to copy yet */} filename={`${kind}-${self.keyword.replace(/[^\p{L}\p{M}\p{N}]+/gu, '-')}.csv`} />
          {list?.incomplete && <p className="hint" role="status">YouTube's autocomplete did not answer every time, so some ideas are missing. Reload the page to try again.</p>}
          {listError && <p className="notice notice--error">{listError}</p>}
        </>
      )}
      {error && sub !== 'rank' && sub !== 'tags' && <p className="notice notice--error">{error}</p>}

      {bulk ? <BulkKeywords terms={terms} saveButton={saveButton} onScored={loadSaved} />
      : sub === 'rank' ? <RankChecker />
      : sub === 'tags' ? <TagExtractor />
      : sub === 'rising' ? <RisingKeywords savedSet={savedSet} onSave={(list) => Promise.all(list.map((keyword) => api('POST', '/api/keywords/saved', { keyword })))
        .then(loadSaved, (e: Error) => setError(`Couldn't save: ${e.message}`))} />
      : sub === 'top' ? (
        <TopSearchTerms savedSet={savedSet} toggleSave={toggleSave} />
      ) : ideas && forYou && !forYou.ideas.length ? null // ForYouStatus shows the empty state
      : sub === 'saved' && saved?.length === 0 ? (
        <ComingSoon icon={Bookmark} title="No saved keywords yet" text="Use the bookmark on any keyword row to save it here. Saved keywords stay until you remove them." />
      ) : searched || !error || sub === 'saved' ? (
        <table className={'table table--kw' + (ideas ? ' table--topics' : related ? ' table--related' : '')}>
          <thead>
            <tr>
              <th className="col-check" />
              <th>Keyword</th>
              {ideas && <th>Topic</th>}
              {related && <th title={RELATED}>Related score</th>}
              <th title={DEMAND}>{DEMAND_LABEL}</th>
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
                  {related && <td>{r.related ?? '-'}</td>}
                  {r.score ? <ScoreCells score={r.score} /> : r === self ? <td colSpan={3} className="hint">No score yet</td> : (
                    <td colSpan={3}><a className="score-link" href={link(r.keyword)} title={SEARCH_COST}>Get scores · 1 search</a></td>
                  )}
                  <td>{r.words}</td>
                  <td>{saveButton(r.keyword)}</td>
                </tr>
              ))}
            {self && list && rows.length === 1 && <tr><td colSpan={columns} className="hint">{found.length ? 'No ideas match these filters. A score filter hides ideas without scores.' : list.incomplete ? 'No ideas came back.' : "YouTube's autocomplete has no ideas for this list."}</td></tr>}
            {self && !list && !listError && <tr><td colSpan={columns}><span className="skeleton skeleton--line" /></td></tr>}
          </tbody>
        </table>
      ) : null}
      {related && self && <p className="hint kw-note">Related score: {RELATED}</p>}
      {searched && result && (
        <p className="hint kw-note">
          Scores updated {ago(result.keyword.updatedAt)} (kept 24 hours, so searching again costs nothing). <ScoreNote />
        </p>
      )}
    </>
  );
}

/** A scored keyword's cells: demand, competition, overall. */
export const ScoreCells = ({ score }: { score: KeywordScore }) => (
  <>
    <td title={`Demand score ${score.volume} / 100`}>{demandText(score)}</td>
    <td title={`${score.competition} / 100`}>{level(score.competition)}</td>
    <td><strong>{Math.round(score.overall)}</strong></td>
  </>
);

/** How the scores are made. */
export const ScoreNote = () => (
  <>
    All scores are our own estimates.
    Overall = 0.6 × demand score + 0.4 × (100 − competition).
    Demand is the views per month of the top 10 results, not a number of searches: YouTube shares that with nobody. Its score is
    100 × ln(demand) ÷ ln(5,000,000), capped at 100.
    A keyword with fewer than 10 YouTube autocomplete ideas counts as rarely searched (demand score 0).
    Competition rises with the monthly views of results that have the keyword in their title.
  </>
);

/** Score tiles for the searched keyword. */
function Summary({ score }: { score: KeywordScore }) {
  return (
    <div className="kw-summary">
      <div className="stat-tile"><span>Overall score</span><strong>{Math.round(score.overall)} <small>/ 100</small></strong><span className="meta">{level(score.overall)}</span></div>
      <div className="stat-tile"><span title={DEMAND}>{DEMAND_LABEL}</span><strong>{demandText(score)}</strong><span className="meta">{score.rare ? 'few autocomplete ideas' : 'top 10 results'} · score {Math.round(score.volume)}</span></div>
      <div className="stat-tile"><span>Competition</span><strong>{score.competition}</strong><span className="meta">{level(score.competition)}</span></div>
      <div className="stat-tile"><span>Results</span><strong>{n(score.results)}</strong><span className="meta">top 10: {n(score.topViews)} views</span></div>
    </div>
  );
}
