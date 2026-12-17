import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpDown, Eye, Flame, LayoutGrid, Rows3, Search, Zap } from 'lucide-react';
import { api, type Me } from './api.ts';
import { Chip, SUBS } from './Outliers.tsx';
import { VideoDialog } from './VideoDialog.tsx';
import { AdChip, ago, length, n, Skeletons, type Video } from './video.tsx';

type Filters = { category: 'all' | '28' | '24'; period: '48h' | '7d' | '30d'; kind: 'all' | 'short' | 'video'; subs: string; sort: 'vph' | 'views'; q: string };
type List = { videos: Video[]; updatedAt: string | null; fallback: boolean };
type View = 'cards' | 'compact';

const CATEGORIES: Record<Filters['category'], string> = { all: 'All categories', 28: 'Science & Technology', 24: 'Entertainment' };
const PERIODS: Record<Filters['period'], string> = { '48h': 'Past 48 hours', '7d': 'Past 7 days', '30d': 'Past 30 days' };
const KINDS: Record<Filters['kind'], string> = { all: 'Any', short: 'Shorts', video: 'Long form' };
const SORTS: Record<Filters['sort'], string> = { vph: 'Views per hour', views: 'Views' };
const PAGE = 30;

/** Most Viewed, laid out like vidIQ's tool: search and view switch, filters, result count, cards 3 across. */
export function MostViewed({ role }: { role: Me['role'] | null }) {
  const [filters, setFilters] = useState<Filters>({ category: 'all', period: '7d', kind: 'all', subs: 'any', sort: 'vph', q: '' });
  const [view, setView] = useState<View>('cards');
  const [data, setData] = useState<List | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState<Video | null>(null);
  const [version, setVersion] = useState(0); // bumps when the niche keywords change, so the list reloads
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const ctrl = new AbortController();
    const { subs, ...rest } = filters;
    const query = [new URLSearchParams(rest).toString(), SUBS[subs][1]].filter(Boolean).join('&');
    setLoading(true);
    // Wait until typing pauses; the old cards stay (dimmed) meanwhile so the page doesn't jump.
    const timer = setTimeout(() => api<List>('GET', '/api/most-viewed?' + query, undefined, ctrl.signal)
      .then((d) => { setData(d); setError(null); setLoading(false); setShown(PAGE); }, (e: Error) => {
        if (e.name !== 'AbortError') { setError(e.message); setLoading(false); }
      }), 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [filters, version]);

  const videos = data?.videos;

  return (
    <div className="most-viewed">
      <div className="mv-bar">
        <label className="mv-search">
          <Search size={18} aria-hidden />
          <input type="search" value={filters.q} onChange={(e) => set({ q: e.target.value })}
            placeholder="Add a keyword you'd like to see trending videos for" aria-label="Filter by keyword" />
        </label>
        <div className="mv-views" role="group" aria-label="View">
          <button aria-pressed={view === 'cards'} onClick={() => setView('cards')} aria-label="Card view" title="Card view"><LayoutGrid size={18} aria-hidden /></button>
          <button aria-pressed={view === 'compact'} onClick={() => setView('compact')} aria-label="Compact view" title="Compact view"><Rows3 size={18} aria-hidden /></button>
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="Category">
        {(Object.keys(CATEGORIES).sort((a, b) => Number(b === 'all') - Number(a === 'all') || Number(b) - Number(a)) as Filters['category'][]).map((c) => (
          <button key={c} className={'chip' + (filters.category === c ? ' on' : '')} aria-pressed={filters.category === c} onClick={() => set({ category: c })}>{CATEGORIES[c]}</button>
        ))}
        <span className="push" />
        {role === 'owner' && <NicheKeywords onSaved={() => setVersion((v) => v + 1)} />}
      </div>
      <div className="chip-row" role="group" aria-label="Filters">
        <Chip label="Period" value={PERIODS[filters.period]} onClear={() => set({ period: '7d' })}>
          <Select label="Published" options={PERIODS} value={filters.period} onChange={(period) => set({ period })} />
        </Chip>
        <Chip label="Format" value={filters.kind === 'all' ? '' : KINDS[filters.kind]} onClear={() => set({ kind: 'all' })}>
          <Select label="Format" options={KINDS} value={filters.kind} onChange={(kind) => set({ kind })} />
        </Chip>
        <Chip label="Channel subscribers" value={filters.subs === 'any' ? '' : SUBS[filters.subs][0]} onClear={() => set({ subs: 'any' })}>
          <Select label="Channel size" options={Object.fromEntries(Object.entries(SUBS).map(([k, [label]]) => [k, label]))}
            value={filters.subs} onChange={(subs) => set({ subs })} />
        </Chip>
        <span className="push" />
        <label className="chip chip--outline sort">
          <ArrowUpDown size={14} aria-hidden /> Sort by:
          <select value={filters.sort} onChange={(e) => set({ sort: e.target.value as Filters['sort'] })} aria-label="Sort by">
            {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>

      {data?.fallback && !error && (
        <p className="notice" role="status">YouTube has no US chart for {CATEGORIES[filters.category]} right now. These are videos from the chart of all categories that match your niche keywords.</p>
      )}
      {videos && !error && <p className="hint mv-count" aria-live="polite">{videos.length.toLocaleString('en-US')} results</p>}

      {error ? (
        <p className="notice notice--error">Couldn't load Most Viewed: {error}</p>
      ) : !videos ? (
        <div className="mv-grid" aria-busy><Skeletons count={6} className="mv-skeleton" /></div>
      ) : videos.length === 0 ? (
        <div className="empty"><Flame size={32} aria-hidden />
          <p>{data!.updatedAt ? 'No videos match these filters.' : 'The US charts appear after the next hourly run.'}</p>
        </div>
      ) : (
        <ul className={(view === 'cards' ? 'mv-grid' : 'mv-list') + (loading ? ' is-loading' : '')} aria-busy={loading}>
          {videos.slice(0, shown).map((v) => <li key={v.id}><MostViewedCard video={v} compact={view === 'compact'} onOpen={() => setOpen(v)} /></li>)}
        </ul>
      )}
      {videos && !error && videos.length > shown && <button className="btn btn--ghost mv-more" onClick={() => setShown(shown + PAGE)}>Load more</button>}
      {data?.updatedAt && <p className="hint updated">Updated {new Date(data.updatedAt).toLocaleString()} • US charts from YouTube plus your tracked channels</p>}
      {open && <VideoDialog video={open} onClose={() => setOpen(null)} />}
    </div>
  );
}

function Select<T extends string>({ label, options, value, onChange }: { label: string; options: Record<T, string>; value: T; onChange: (value: T) => void }) {
  return (
    <label className="field">{label}
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {Object.entries<string>(options).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
      </select>
    </label>
  );
}

function MostViewedCard({ video: v, compact, onOpen }: { video: Video; compact: boolean; onOpen: () => void }) {
  return (
    <article className={'mv-card' + (compact ? ' mv-card--compact' : '')}>
      <span className="mv-thumb">
        {v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" />}
        <span className="vcard-corner">
          {v.tracked && <span className="kind-chip">Tracked</span>}
          {v.isShort && <span className="kind-chip">Short</span>}
          {v.likelyAd && <AdChip />}
        </span>
        {!compact && <span className="mv-stats">
          <span title="Views"><Eye size={14} aria-hidden /> {n(v.views)}</span>
          <span title="Views per hour"><Zap size={14} aria-hidden /> {n(v.vph)} VPH</span>
        </span>}
        {v.durationSec > 0 && <span className="vcard-len">{length(v.durationSec)}</span>}
      </span>
      <span className="mv-text">
        <button className="mv-title" onClick={onOpen}>{v.title}</button>
        <span className="meta">{v.channelTitle} • {ago(v.publishedAt)}</span>
        {compact && <span className="meta">{n(v.views)} views • {n(v.vph)} VPH</span>}
      </span>
    </article>
  );
}

/** The owner's niche keywords: they pick the videos when YouTube has no chart for a category. */
function NicheKeywords({ onSaved }: { onSaved: () => void }) {
  const [text, setText] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    api<{ keywords: string[] }>('GET', '/api/settings/niche-keywords').then((r) => setText(r.keywords.join('\n')), (e: Error) => setNotice(e.message));
  }, []);
  async function save(e: FormEvent) {
    e.preventDefault();
    try {
      const { keywords } = await api<{ keywords: string[] }>('POST', '/api/settings/niche-keywords', { keywords: text!.split(/[\n,]/) });
      setText(keywords.join('\n'));
      setNotice('Saved.');
      onSaved();
    } catch (err) {
      setNotice((err as Error).message);
    }
  }
  return (
    <Chip label="Niche keywords" align="right" done={false}>
      <form className="field" onSubmit={save}>
        <label htmlFor="niche">One per line. Used when YouTube has no chart for a category.</label>
        <textarea id="niche" rows={8} value={text ?? ''} disabled={text === null} onChange={(e) => { setText(e.target.value); setNotice(null); }} />
        {notice && <span role="status">{notice}</span>}
        <span className="popover-actions"><button className="btn btn--primary" disabled={text === null}>Save</button></span>
      </form>
    </Chip>
  );
}
