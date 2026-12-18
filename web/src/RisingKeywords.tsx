import { useEffect, useState } from 'react';
import { TrendingUp } from 'lucide-react';
import type { RisingQuery, RisingSource } from '../../server/rising.ts';
import { api } from './api.ts';
import { demandText, KeywordFilterRow } from './ForYouKeywords.tsx';
import { filterKeywords, NO_FILTERS, shownPercent } from './keyword-filters.ts';
import { level, type KeywordScore } from './Keywords.tsx';

type Row = {
  keyword: string; source: RisingSource | null; topic: string | null; words: number; score: KeywordScore | null;
  growth: number | null; collecting: boolean; since: string | null; needsSearch: boolean;
  vph: number | null; vphGrowth: number | null; history: { day: string; vph: number | null }[];
};
type Result = { keywords: Row[]; topics: { id: string; name: string; count: number }[]; latest: string | null };
type Metric = 'volume' | 'vph';
type SortId = 'keyword' | 'volume' | 'competition' | 'growth' | 'vph' | 'vphGrowth';

const COST = "Costs 100 YouTube units: uses 1 of today's 50 keyword searches (free if searched in the last 24 hours).";
const LANGUAGES: Record<RisingQuery['language'], string> = {
  all: 'All languages', en: 'English', ru: 'Russian', es: 'Spanish', pt: 'Portuguese', ar: 'Arabic', hi: 'Hindi',
  it: 'Italian', ja: 'Japanese', ko: 'Korean', tr: 'Turkish',
};
const link = (keyword: string) => '#/research/keywords?q=' + encodeURIComponent(keyword);
const day = (d: string) => new Date(d + 'T12:00:00Z').toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const tone = (x: number | null) => (!x ? '' : x > 0 ? 'gain' : 'loss');

/** What each sortable column sorts by; a missing number sorts last. */
const SORT_VALUE: Record<SortId, (r: Row) => number | string | null> = {
  keyword: (r) => r.keyword, volume: (r) => (r.score ? (r.score.rare ? 0 : r.score.demand) : null),
  competition: (r) => r.score?.competition ?? null, growth: (r) => r.growth, vph: (r) => r.vph, vphGrowth: (r) => r.vphGrowth,
};

/** VPH history: a small line of the daily views per hour. */
function Sparkline({ history }: { history: Row['history'] }) {
  const points = history.filter((h) => h.vph !== null) as { day: string; vph: number }[];
  if (points.length < 2) return <span className="hint">-</span>;
  const max = Math.max(...points.map((p) => p.vph), 1);
  const d = points.map((p, i) => `${(i / (points.length - 1)) * 80},${22 - (p.vph / max) * 20}`).join(' ');
  return <svg className="sparkline" width="80" height="24" role="img" aria-label={`Views per hour, ${points.length} days`}><polyline points={d} /></svg>;
}

/**
 * Keywords > Rising, laid out like vidIQ's (DECISIONS #25): All keywords from the trending charts or my niche, Volume
 * or VPH, a period, Language and Topic, vidIQ's filters, select boxes to save. The numbers are our own counts.
 */
export function RisingKeywords({ savedSet, onSave }: { savedSet: Set<string>; onSave: (keywords: string[]) => void }) {
  const [scope, setScope] = useState<RisingQuery['scope']>('all');
  const [metric, setMetric] = useState<Metric>('volume');
  const [period, setPeriod] = useState<RisingQuery['period']>('week');
  const [language, setLanguage] = useState<RisingQuery['language']>('en');
  const [topic, setTopic] = useState('');
  const [filters, setFilters] = useState(NO_FILTERS);
  const [sort, setSort] = useState<{ id: SortId; desc: boolean } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [data, setData] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setData(null);
    setError(null);
    setSelected(new Set());
    const q = new URLSearchParams({ scope, period, ...(scope === 'all' ? { language, ...(topic ? { topic } : {}) } : {}) });
    const ctrl = new AbortController();
    api<Result>('GET', '/api/keywords/rising?' + q, undefined, ctrl.signal)
      .then(setData, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [scope, period, language, topic]);

  const vph = metric === 'vph';
  const growthOf = (r: Row) => (vph ? r.vphGrowth : r.growth);
  const filtered = filterKeywords((data?.keywords ?? []).map((r) => ({ ...r, growth: growthOf(r) })), filters)
    .map((r) => data!.keywords.find((x) => x.keyword === r.keyword)!);
  const by = sort ?? { id: vph ? 'vph' as const : 'growth' as const, desc: true }; // vidIQ: growth, high to low
  const rows = [...filtered].sort((a, b) => {
    const [x, y] = [SORT_VALUE[by.id](a), SORT_VALUE[by.id](b)];
    if (x === null || y === null) return x === y ? 0 : x === null ? 1 : -1;
    const c = typeof x === 'string' ? x.localeCompare(y as string) : x - (y as number);
    return by.desc ? -c : c;
  });
  const head = (id: SortId, text: string, title?: string) => (
    <th title={title} aria-sort={by.id === id ? (by.desc ? 'descending' : 'ascending') : undefined}>
      <button className="th-sort" onClick={() => setSort({ id, desc: by.id === id ? !by.desc : id !== 'keyword' })}>{text}</button>
    </th>
  );
  const toggle = (keyword: string) => setSelected((s) => { const n = new Set(s); if (!n.delete(keyword)) n.add(keyword); return n; });
  const allPicked = rows.length > 0 && rows.every((r) => selected.has(r.keyword));
  const columns = vph ? 5 : 6;
  const csv = [
    vph ? ['Keyword', 'Views per hour', 'VPH growth %'] : ['Keyword', 'Demand (from views)', 'Competition', 'Volume growth', 'Number of words'],
    ...rows.map((r) => vph
      ? [r.keyword, String(r.vph ?? ''), String(r.vphGrowth ?? '')]
      : [r.keyword, String(SORT_VALUE.volume(r) ?? ''), String(r.score?.competition ?? ''), r.growth === null ? '' : shownPercent(r.growth), String(r.words)]),
  ];

  const growthCell = (r: Row, value: number | null, fraction: number | null) => (
    <td className={tone(value)}>
      {fraction !== null ? shownPercent(fraction)
        : r.needsSearch ? <a className="score-link" href={link(r.keyword)} title={'Not searched in the last 30 days, so its top 10 is unknown. ' + COST}>Search to start following</a>
        : r.collecting ? <span className="hint">collecting since {day(r.since!)}</span>
        : <span className="hint" title="No views gained in the period before, so there is nothing to compare with.">-</span>}
    </td>
  );

  return (
    <>
      <div className="chip-row chip-row--scroll" role="group" aria-label="Rising keywords">
        <select className="growth-select" aria-label="Keywords" value={scope} onChange={(e) => setScope(e.target.value as RisingQuery['scope'])}>
          <option value="all">All keywords</option>
          <option value="niche">Niche keywords</option>
        </select>
        <select className="growth-select" aria-label="Metric" value={metric} onChange={(e) => { setMetric(e.target.value as Metric); setSort(null); }}>
          <option value="volume">Volume</option>
          <option value="vph">VPH</option>
        </select>
        {!vph && (
          <select className="growth-select" aria-label="Period" value={period} onChange={(e) => setPeriod(e.target.value as RisingQuery['period'])}>
            <option value="day">Daily</option>
            <option value="week">Weekly</option>
            <option value="month" disabled title="Needs 60 days of counts; YouTube allows keeping 30">Monthly</option>
          </select>
        )}
        {scope === 'all' && (
          <>
            <select className="growth-select" aria-label="Language" value={language} onChange={(e) => { setLanguage(e.target.value as RisingQuery['language']); setTopic(''); }}>
              {Object.entries(LANGUAGES).map(([id, name]) => <option key={id} value={id}>Language: {name}</option>)}
            </select>
            <select className="growth-select" aria-label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
              <option value="">Topic: All</option>
              {data?.topics.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </>
        )}
      </div>
      <KeywordFilterRow filters={filters} onChange={setFilters} rows={rows.map((r) => ({ ...r, topic: r.topic ?? undefined }))} filename={`rising-keywords-${scope}.csv`} growth csv={csv} />
      {selected.size > 0 && (
        <div className="notice kw-status">
          <span>{selected.size} selected</span>
          <button className="btn btn--primary" onClick={() => { onSave([...selected].filter((k) => !savedSet.has(k))); setSelected(new Set()); }}>Save</button>
        </div>
      )}

      {error ? <p className="notice notice--error">{error}</p>
      : data?.keywords.length === 0 ? (
        <div className="empty">
          <TrendingUp size={32} aria-hidden />
          <strong>No keywords yet</strong>
          <p>{scope === 'all'
            ? 'All keywords come from tags shared by videos on YouTube\'s trending charts. They appear after tonight\'s count.'
            : 'Niche keywords are your Saved keywords, your For you ideas and every keyword searched in the last 30 days. Search or save a keyword to start.'}</p>
        </div>
      ) : (
        <table className="table table--kw">
          <thead>
            <tr>
              <th className="col-check"><input type="checkbox" aria-label="Select all" checked={allPicked}
                onChange={() => setSelected(allPicked ? new Set() : new Set(rows.map((r) => r.keyword)))} /></th>
              {head('keyword', 'Keyword')}
              {vph ? <>
                {head('vph', 'VPH', 'Views per hour of its videos over the last day.')}
                {head('vphGrowth', 'VPH growth', 'Views per hour now, against 7 days before.')}
                <th title="Views per hour, day by day.">VPH history</th>
              </> : <>
                {head('volume', 'Demand (from views)', 'Views per month of its top videos: our stand-in for search volume, which YouTube gives nobody.')}
                {head('competition', 'Competition')}
                {head('growth', 'Volume growth', 'Views its videos gained in the period, against the period before. Shown x 100, as vidIQ shows it.')}
                <th>Number of words</th>
              </>}
            </tr>
          </thead>
          <tbody>
            {!data ? Array.from({ length: 6 }, (_, i) => <tr key={i}><td colSpan={columns}><span className="skeleton skeleton--line" /></td></tr>)
              : rows.length === 0 ? <tr><td colSpan={columns} className="hint">No keywords match these filters.</td></tr>
              : rows.map((r) => (
                <tr key={r.keyword}>
                  <td className="col-check"><input type="checkbox" aria-label={'Select ' + r.keyword} checked={selected.has(r.keyword)} onChange={() => toggle(r.keyword)} /></td>
                  <td><a href={link(r.keyword)}>{r.keyword}</a>{r.topic && <span className="meta"> · {r.topic}</span>}</td>
                  {vph ? <>
                    <td>{r.vph === null ? '-' : r.vph.toLocaleString()}</td>
                    {growthCell(r, r.vphGrowth, r.vphGrowth === null ? null : r.vphGrowth / 100)}
                    <td><Sparkline history={r.history} /></td>
                  </> : <>
                    <td>{r.score ? demandText(r.score) : '-'}</td>
                    <td>{r.score ? level(r.score.competition) : '-'}</td>
                    {growthCell(r, r.growth, r.growth)}
                    <td>{r.words}</td>
                  </>}
                </tr>
              ))}
          </tbody>
        </table>
      )}
      <p className="hint kw-note">
        Our own measure, not search volume: YouTube shares search numbers with nobody. All keywords are tags shared by videos on
        YouTube's US trending charts; Niche keywords are your Saved keywords, For you ideas and keywords searched in the last 30 days.
        Every night youtubeIQ counts the views of each keyword's videos. Volume growth compares the views gained in the period with
        the period before and, like vidIQ, is shown multiplied by 100. Counts are kept 30 days (YouTube's rule), so Monthly can't be picked.
        {data?.latest && ` Last count ${day(data.latest)}.`}
      </p>
    </>
  );
}
