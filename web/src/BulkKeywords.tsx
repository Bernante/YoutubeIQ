import { useEffect, useState, type ReactNode } from 'react';
import { api, quotaChanged } from './api.ts';
import { bestOf, bulkCsv, costText, demandOf, type BulkRow } from './bulk-keywords.ts';
import { CopyExport, DEMAND, demandText } from './ForYouKeywords.tsx';
import { DEMAND_LABEL } from './keyword-filters.ts';
import { level, ScoreCells, ScoreNote, type KeywordScore } from './Keywords.tsx';
import { keywordLink } from './route.ts';

type Bulk = { rows: BulkRow[]; searches: { left: number; resetsAt: string } };

/** Several keywords: what scoring them costs, then their scores as a list or side by side. `saveButton`: a keyword's bookmark. */
export function BulkKeywords({ terms, saveButton, onScored }: { terms: string[]; saveButton: (keyword: string) => ReactNode; onScored: () => void }) {
  const [view, setView] = useState<'results' | 'compare'>('results');
  const [data, setData] = useState<Bulk | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const path = '/api/keywords/bulk?' + new URLSearchParams(terms.map((k) => ['terms', k]));

  useEffect(() => {
    setData(null);
    setError(null);
    const ctrl = new AbortController();
    api<Bulk>('GET', path, undefined, ctrl.signal).then((d) => {
      // One keyword that costs nothing: straight to its own page, with its ideas.
      if (d.rows.length === 1 && d.rows[0].free) location.replace(keywordLink(d.rows[0].keyword));
      else setData(d);
    }, (e: Error) => { if (e.name !== 'AbortError') setError(`Couldn't load your keywords: ${e.message}`); });
    return () => ctrl.abort();
  }, [path]);

  const rows = data?.rows ?? [];
  const missing = rows.filter((r) => !r.score);
  const cost = missing.filter((r) => !r.free).length;
  const left = data?.searches.left ?? 0;
  const spends = Math.min(cost, left);

  async function getScores() {
    if (rows.length === 1) { location.hash = keywordLink(rows[0].keyword); return; }
    setBusy(true);
    setError(null);
    /** Puts new answers into the list on screen, which may have changed since the click. */
    const merge = (d: Bulk) => setData((now) => {
      const fresh = new Map(d.rows.map((r) => [r.keyword, r]));
      return now && { rows: now.rows.map((r) => fresh.get(r.keyword) ?? r), searches: d.searches };
    });
    try {
      // Only the ones without a score: never more than the cost shown.
      merge(await api<Bulk>('POST', '/api/keywords/bulk', { keywords: missing.map((r) => r.keyword) }));
    } catch (err) {
      setError(`Not every keyword was scored: ${(err as Error).message}`);
      await api<Bulk>('GET', path).then(merge, () => {}); // the finished ones are kept on the server
    }
    setBusy(false);
    quotaChanged();
    onScored();
  }

  const multiple = terms.length > 1;
  return (
    <>
      <div className="subtabs bulk-tools">
        {multiple && (
          <div className="subtabs-group" role="group" aria-label="View">
            <button className={'subtab' + (view === 'results' ? ' on' : '')} aria-pressed={view === 'results'} onClick={() => setView('results')}>Results</button>
            <button className={'subtab' + (view === 'compare' ? ' on' : '')} aria-pressed={view === 'compare'} onClick={() => setView('compare')}>Compare</button>
          </div>
        )}
        <span className="push" />
        <CopyExport keywords={rows.map((r) => r.keyword)} csv={bulkCsv(rows)} filename="bulk-keywords.csv" />
      </div>
      {missing.length > 0 && (
        <div className="notice kw-status kw-outdated" role="status">
          <span>{busy ? `Scoring ${missing.length === 1 ? 'one keyword' : `${missing.length} keywords, one after the other`}…` : costText(rows, left)}
            {!busy && cost > left && ` Searches reset ${new Date(data!.searches.resetsAt).toLocaleString()}.`}</span>
          {(left > 0 || cost < missing.length || !multiple) && (
            <button className="btn btn--primary" onClick={getScores} disabled={busy}>
              {!left && !multiple ? 'Show its ideas · free' : `Get scores · ${spends ? `${spends} search${spends === 1 ? '' : 'es'}` : 'free'}`}
            </button>
          )}
        </div>
      )}
      {error && <p className="notice notice--error kw-status">{error}</p>}
      {!data ? (!error && terms.map((k) => <span key={k} className="skeleton skeleton--line bulk-skeleton" />))
        : view === 'compare' && multiple ? <Compare rows={rows} saveButton={saveButton} />
        : (
          <table className="table table--kw">
            <thead>
              <tr>
                <th className="col-check" />
                <th>Keyword</th>
                <th title={DEMAND}>{DEMAND_LABEL}</th>
                <th>Competition</th>
                <th>Overall</th>
                <th>Number of words</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.keyword}>
                  <td className="col-check" />
                  <td>{r.score ? <a href={keywordLink(r.keyword)}>{r.keyword}</a> : r.keyword /* its page would spend a search */}</td>
                  {r.score ? <ScoreCells score={r.score} /> : <td colSpan={3} className="hint">{r.error ?? 'No score yet'}</td>}
                  <td>{r.words}</td>
                  <td>{saveButton(r.keyword)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      {missing.length < rows.length && <p className="hint kw-note">Scores are kept 24 hours, so searching these again costs nothing. <ScoreNote /></p>}
    </>
  );
}

/** The keywords side by side, one column each, with the best of each number marked. */
function Compare({ rows, saveButton }: { rows: BulkRow[]; saveButton: (keyword: string) => ReactNode }) {
  const best = bestOf(rows);
  const line = (label: string, text: (s: KeywordScore) => ReactNode, isBest: (s: KeywordScore) => boolean, title?: string) => (
    <tr>
      <th scope="row" title={title}>{label}</th>
      {rows.map(({ keyword, score }) => <td key={keyword}>{score ? <>{text(score)}{isBest(score) && <span className="badge">Best</span>}</> : <span className="hint">No score</span>}</td>)}
    </tr>
  );
  return (
    <div className="compare-scroll" tabIndex={0} role="region" aria-label="Keywords side by side">
      <table className="table table--compare">
        <thead>
          <tr>
            <th scope="col">Keyword</th>
            {rows.map((r) => <th key={r.keyword} scope="col"><span className="compare-head">{r.keyword}{saveButton(r.keyword)}</span></th>)}
          </tr>
        </thead>
        <tbody>
          {line(DEMAND_LABEL, demandText, (s) => demandOf(s) === best?.demand, DEMAND)}
          {line('Competition', (s) => `${Math.round(s.competition)} · ${level(s.competition)}`, (s) => s.competition === best?.competition)}
          {line('Overall', (s) => <strong>{Math.round(s.overall)}</strong>, (s) => s.overall === best?.overall)}
          <tr><th scope="row">Number of words</th>{rows.map((r) => <td key={r.keyword}>{r.words}</td>)}</tr>
        </tbody>
      </table>
    </div>
  );
}
