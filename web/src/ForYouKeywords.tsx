import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Download, Gem, Search, X } from 'lucide-react';
import type { JobView } from '../../server/ai-jobs.ts';
import { toCsv } from '../../server/csv.ts';
import { SEARCH_LIMIT } from '../../server/searches.ts';
import { AiJobStatus, isOpen } from './AiJob.tsx';
import { api, quotaChanged, type Me } from './api.ts';
import { DEMAND_LABEL, NO_FILTERS, type KeywordFilters } from './keyword-filters.ts';
import type { KeywordScore } from './Keywords.tsx';
import { Chip } from './Outliers.tsx';
import { n } from './video.tsx';
import { CopyButton } from './VideoTools.tsx';

export type Idea = { keyword: string; words: number; score: KeywordScore | null; topic?: string; related?: number | null };
export type ForYouList = { topics: string[]; custom: boolean; ideas: Idea[]; updatedAt: string | null; searchesUsed: number; outdated: boolean; job: JobView | null };
type RunResult = ForYouList & { status: 'ok' | 'error' | 'skipped'; detail: string | null };

const MAX_TOPICS = 5;
const RUN_COST = `Uses up to 10 of today's ${SEARCH_LIMIT} searches. Keywords searched in the last 24 hours are free.`;

export const DEMAND = "Views per month of the keyword's top 10 results. Not a number of searches: YouTube shares that with nobody.";
export const demandText = (s: KeywordScore) => (s.rare ? 'Rarely searched' : n(s.demand));

/** The For you list's topics, what it cost today, and "Run now" while it is empty or its topics have changed. */
export function ForYouStatus({ list, role, onChange }: { list: ForYouList; role: Me['role'] | null; onChange: (list: ForYouList) => void }) {
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  /** `again`: the AI failed to find the topics, so ask it once more. */
  async function run(again = false) {
    setRunning(true);
    setNotice(null);
    try {
      if (again) await api('POST', '/api/ai/topics', {});
      const { status, detail, ...next } = await api<RunResult>('POST', '/api/keywords/for-you/run', {});
      onChange(next);
      setNotice(next.job && status !== 'skipped' ? null : detail ?? (status === 'ok' && !next.ideas.length ? 'YouTube has no ideas for these topics. Try other topics with Manage.' : null));
    } catch (err) {
      setNotice((err as Error).message);
    } finally {
      setRunning(false);
      quotaChanged();
    }
  }
  /** The AI's topics are there: score their ideas. */
  const jobEnded = (job: JobView) => {
    if (job.state === 'done') run();
    else onChange({ ...list, job }); // failed: "Run now" asks again
  };
  const asking = isOpen(list.job);
  const runNow = role === 'owner' && !asking && (
    <>
      <button className="btn btn--primary" onClick={() => run(list.job?.state === 'failed')} disabled={running}>{running ? 'Finding ideas…' : 'Run now'}</button>
      <span className="hint">{running ? 'This takes about 20 seconds.' : RUN_COST}</span>
    </>
  );
  return (
    <>
      {notice && <p className="notice kw-status" role="status">{notice}</p>}
      {list.job && role === 'owner' && <AiJobStatus job={list.job} onEnd={jobEnded} />}
      {!list.ideas.length ? (
        <div className="empty">
          <Search size={32} aria-hidden />
          <strong>{running ? 'Finding and scoring keyword ideas…' : asking ? "The AI looks for your channel's topics first" : "Ideas appear after tonight's run"}</strong>
          <p>{list.custom ? `Keyword ideas for your topics: ${list.topics.join(', ')}.` : 'It finds 5 topics of your channel and scores 2 keyword ideas for each.'}</p>
          {runNow}
        </div>
      ) : (
        <>
          {list.outdated && <div className="notice kw-status kw-outdated"><span>Your topics changed. Their ideas appear after tonight's run.</span>{runNow}</div>}
          <p className="hint">
            {list.custom ? 'Your topics' : 'Topics detected from your channel'}: {list.topics.join(', ')} • Updated {new Date(list.updatedAt!).toLocaleString()} • For you used {list.searchesUsed} of today's {SEARCH_LIMIT} searches
          </p>
        </>
      )}
    </>
  );
}

/** Manage: my own topics replace the detected ones until I reset them. */
export function ManageTopics({ list, onSaved, onClose }: { list: ForYouList; onSaved: (list: ForYouList) => void; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [topics, setTopics] = useState(() => Array.from({ length: MAX_TOPICS }, (_, i) => list.topics[i] ?? ''));
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  useEffect(() => { ref.current?.showModal(); }, []);
  async function save(next: string[]) {
    setSaving(true);
    try {
      onSaved(await api<ForYouList>('POST', '/api/settings/topics', { topics: next }));
      ref.current?.close();
    } catch (err) {
      setError((err as Error).message);
      setSaving(false);
    }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); save(topics); };
  return (
    <dialog ref={ref} className="dialog dialog--small" aria-labelledby="topics-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <header className="dialog-head">
        <h2 id="topics-title">Manage topics</h2>
        <button className="round-btn round-btn--32" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      </header>
      <p className="hint">Keyword ideas come from these topics. {list.custom ? 'These are your own.' : 'These were detected from your channel.'} Saving is free.</p>
      <form className="topics-form" onSubmit={submit}>
        {topics.map((topic, i) => (
          <label key={i} className="field">Topic {i + 1}
            <input value={topic} maxLength={60} onChange={(e) => { setTopics(topics.map((x, j) => (j === i ? e.target.value : x))); setError(null); }} />
          </label>
        ))}
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <span className="popover-actions">
          {list.custom && <button type="button" className="btn btn--ghost" disabled={saving} onClick={() => save([])}>Reset to detected topics</button>}
          <button className="btn btn--primary" disabled={saving || !topics.some((x) => x.trim())}>Save</button>
        </span>
      </form>
    </dialog>
  );
}

const DEMANDS: Record<number, string> = { 0: 'Any', 1_000: '1K and up', 10_000: '10K and up', 100_000: '100K and up', 1_000_000: '1M and up' };
const COMPETITIONS: Record<number, string> = { 0: 'Any', 19.99: 'Very low', 39.99: 'Low or less', 59.99: 'Medium or less', 79.99: 'High or less' };
const WORDS: Record<number, string> = { 0: 'Any', 2: '2 or fewer', 3: '3 or fewer', 4: '4 or fewer' };
const GROWTHS: Record<number, string> = { 0: 'Any', 25: '25% and up', 50: '50% and up', 100: '100% and up' };

function NumberSelect({ label, options, value, onChange }: { label: string; options: Record<number, string>; value: number; onChange: (value: number) => void }) {
  return (
    <label className="field">{label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))}>
        {Object.entries(options).sort(([a], [b]) => Number(a) - Number(b)).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
      </select>
    </label>
  );
}

/** Copy (one keyword a line) and Export (`csv`, header first) of a keyword list. */
export function CopyExport({ keywords, csv, filename }: { keywords: string[]; csv: string[][]; filename: string }) {
  function exportCsv() {
    const url = URL.createObjectURL(new Blob([toCsv(csv)], { type: 'text/csv' }));
    Object.assign(document.createElement('a'), { href: url, download: filename }).click();
    URL.revokeObjectURL(url);
  }
  return (
    <>
      <CopyButton label="Copy" text={keywords.join('\n')} className="chip chip--outline" disabled={!keywords.length} />
      <button className="chip chip--outline" onClick={exportCsv} disabled={!keywords.length}><Download size={14} aria-hidden /> Export</button>
    </>
  );
}

/**
 * The filter row: Gems, demand, Competition, More filters, Copy (one keyword a line), Export. For Rising: `lead` (its pickers) before Gems,
 * `afterGems` (Language, Topic), `growth` in More filters, and its own `csv` rows (header first).
 */
export function KeywordFilterRow({ filters, onChange, rows, filename, growth, csv, lead, afterGems }: {
  filters: KeywordFilters; onChange: (f: KeywordFilters) => void; rows: Idea[]; filename: string; growth?: boolean; csv?: string[][];
  lead?: ReactNode; afterGems?: ReactNode;
}) {
  const set = (patch: Partial<KeywordFilters>) => onChange({ ...filters, ...patch });
  const related = rows.some((r) => r.related !== undefined); // the Related list
  return (
    <div className={'chip-row' + (lead ? ' chip-row--scroll' : '')} role="group" aria-label="Filters">
      {lead}
      <button className={'chip' + (filters.gems ? ' on' : '')} aria-pressed={filters.gems} onClick={() => set({ gems: !filters.gems })}
        title="100,000 or more views per month with low or very low competition"><Gem size={14} aria-hidden /> Gems</button>
      {afterGems}
      <Chip label={DEMAND_LABEL} value={filters.minDemand ? DEMANDS[filters.minDemand] : ''} onClear={() => set({ minDemand: 0 })}>
        <NumberSelect label="Views per month of the top 10 results" options={DEMANDS} value={filters.minDemand} onChange={(minDemand) => set({ minDemand })} />
      </Chip>
      <Chip label="Competition" value={filters.maxCompetition ? COMPETITIONS[filters.maxCompetition] : ''} onClear={() => set({ maxCompetition: 0 })}>
        <NumberSelect label="Competition" options={COMPETITIONS} value={filters.maxCompetition} onChange={(maxCompetition) => set({ maxCompetition })} />
      </Chip>
      <Chip label="More filters" value={[filters.maxWords ? `${WORDS[filters.maxWords]} words` : '', filters.minGrowth ? `growth ${GROWTHS[filters.minGrowth]}` : ''].filter(Boolean).join(', ')}
        onClear={() => set({ maxWords: 0, minGrowth: 0 })}>
        <NumberSelect label="Number of words" options={WORDS} value={filters.maxWords} onChange={(maxWords) => set({ maxWords })} />
        {growth && <NumberSelect label="Views growth" options={GROWTHS} value={filters.minGrowth} onChange={(minGrowth) => set({ minGrowth })} />}
      </Chip>
      {JSON.stringify(filters) !== JSON.stringify(NO_FILTERS) && <button className="link-btn" onClick={() => onChange(NO_FILTERS)}>Reset</button>}
      <span className="push" />
      <CopyExport keywords={rows.map((r) => r.keyword)} filename={filename} csv={csv ?? [
        ['Keyword', related ? 'Related score' : 'Topic', DEMAND_LABEL, 'Competition', 'Overall', 'Number of words'],
        ...rows.map((r) => [r.keyword, related ? String(r.related ?? '') : r.topic ?? '', r.score ? String(r.score.rare ? 0 : r.score.demand) : '', String(r.score?.competition ?? ''), String(r.score?.overall ?? ''), String(r.words)]),
      ]} />
    </div>
  );
}
