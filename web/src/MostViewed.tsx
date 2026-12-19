import { useEffect, useState, type FormEvent } from 'react';
import { ArrowUpDown, Eye, Flame, LayoutGrid, Rows3, Search, Zap } from 'lucide-react';
import { api, quotaChanged, type Me } from './api.ts';
import { Chip, PLANS, SUBS } from './Outliers.tsx';
import { VideoDialog } from './VideoDialog.tsx';
import { AdChip, ago, length, n, Skeletons, type Video } from './video.tsx';

type Filters = { category: 'all' | '28' | '24'; period: '48h' | '7d' | '30d'; kind: 'all' | 'short' | 'video'; subs: string; sort: 'vph' | 'views'; q: string };
/** `free`: vidIQ's Free plan, where Trending has no search, sort or filters. */
type List = { videos: Video[]; updatedAt: string | null; fallback?: boolean; source?: 'vidiq'; free?: boolean; notice?: string };
type View = 'cards' | 'compact';

/** A list, not an object: an object would put the number keys first. */
const CATEGORIES: [Filters['category'], string][] = [['all', 'All categories'], ['28', 'Science & Technology'], ['24', 'Entertainment']];
const PERIODS: Record<Filters['period'], string> = { '48h': 'Past 48 hours', '7d': 'Past 7 days', '30d': 'Past 30 days' };
const KINDS: Record<Filters['kind'], string> = { all: 'Any', short: 'Shorts', video: 'Long form' };
const SORTS: Record<Filters['sort'], string> = { vph: 'Views per hour', views: 'Views' };
/** vidIQ's fastest-growing videos, next to YouTube's US charts. */
const TRENDING = { video: 'Trending videos', short: 'Trending Shorts' };
const PAGE = 30;

/** Most Viewed, laid out like vidIQ's tool: search and view switch, filters, result count, cards 3 across. */
export function MostViewed({ role }: { role: Me['role'] | null }) {
  const [filters, setFilters] = useState<Filters>({ category: 'all', period: '7d', kind: 'all', subs: 'any', sort: 'vph', q: '' });
  const [trending, setTrending] = useState<keyof typeof TRENDING | null>(null);
  const [text, setText] = useState('');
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
    const query = [new URLSearchParams(trending ? { ...rest, kind: trending } : rest).toString(), SUBS[subs][1]].filter(Boolean).join('&');
    setLoading(true);
    // Wait until typing pauses; the old cards stay (dimmed) meanwhile so the page doesn't jump.
    const timer = setTimeout(() => api<List>('GET', (trending ? '/api/trending?' : '/api/most-viewed?') + query, undefined, ctrl.signal)
      .then((d) => { setData(d); setError(null); setLoading(false); setShown(PAGE); if (trending) quotaChanged(); }, (e: Error) => {
        if (e.name !== 'AbortError') { setError(e.message); setLoading(false); }
      }), 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [filters, version, trending]);

  const videos = data?.videos;
  const locked = trending !== null && !!data?.free;
  const show = (source: typeof trending, category: Filters['category'] = 'all') => { setTrending(source); setData(null); set({ category }); };

  return (
    <div className="most-viewed">
      <div className="mv-bar">
        <label className="mv-search">
          <Search size={18} aria-hidden />
          <input type="search" value={text} disabled={locked}
            onChange={(e) => { setText(e.target.value); if (!trending) set({ q: e.target.value }); }} // a Trending search costs vidIQ credits: only on Enter
            onKeyDown={(e) => { if (e.key === 'Enter') set({ q: text }); }}
            placeholder="Add a keyword you'd like to see trending videos for" aria-label="Filter by keyword" />
        </label>
        <div className="mv-views" role="group" aria-label="View">
          <button aria-pressed={view === 'cards'} onClick={() => setView('cards')} aria-label="Card view" title="Card view"><LayoutGrid size={18} aria-hidden /></button>
          <button aria-pressed={view === 'compact'} onClick={() => setView('compact')} aria-label="Compact view" title="Compact view"><Rows3 size={18} aria-hidden /></button>
        </div>
      </div>

      <div className="chip-row" role="group" aria-label="Category">
        {CATEGORIES.map(([c, label]) => (
          <button key={c} className={'chip' + (!trending && filters.category === c ? ' on' : '')} aria-pressed={!trending && filters.category === c} onClick={() => show(null, c)}>{label}</button>
        ))}
        {Object.entries(TRENDING).map(([k, label]) => (
          <button key={k} className={'chip' + (trending === k ? ' on' : '')} aria-pressed={trending === k} title="vidIQ's fastest-growing videos: 5 vidIQ credits, free again for 24 hours" onClick={() => show(k as keyof typeof TRENDING)}>{label}</button>
        ))}
        <span className="push" />
        {role === 'owner' && <NicheKeywords onSaved={() => setVersion((v) => v + 1)} />}
      </div>
      {locked ? (
        <div className="mv-unlock">
          <p><strong>Unlock filters & search</strong> Upgrade to search, sort, and filter Most Viewed videos</p>
          <a className="btn btn--primary" href={PLANS} target="_blank" rel="noreferrer">Upgrade Now</a>
        </div>
      ) : <div className="chip-row" role="group" aria-label="Filters">
        <Chip label="Period" value={PERIODS[filters.period]} onClear={() => set({ period: '7d' })}>
          <Select label="Published" options={PERIODS} value={filters.period} onChange={(period) => set({ period })} />
        </Chip>
        {!trending && <Chip label="Format" value={filters.kind === 'all' ? '' : KINDS[filters.kind]} onClear={() => set({ kind: 'all' })}>
          <Select label="Format" options={KINDS} value={filters.kind} onChange={(kind) => set({ kind })} />
        </Chip>}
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
      </div>}

      {data?.notice && <p className="notice" role="status">{data.notice}</p>}
      {data?.fallback && !error && (
        <p className="notice" role="status">YouTube gave no US chart for this category. This list is the chart of all categories filtered by your niche keywords, plus your tracked channels' videos in this category.</p>
      )}
      {videos && !error && <p className="hint mv-count" aria-live="polite">{videos.length.toLocaleString('en-US')} results</p>}

      {error ? (
        <p className="notice notice--error">Couldn't load Most Viewed: {error}</p>
      ) : !videos ? (
        <div className="mv-grid" aria-busy><Skeletons count={6} className="mv-skeleton" /></div>
      ) : videos.length === 0 ? (
        <div className="empty"><Flame size={32} aria-hidden />
          <p>{trending || data!.updatedAt ? 'No videos match these filters.' : 'The US charts appear after the next hourly run.'}</p>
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
