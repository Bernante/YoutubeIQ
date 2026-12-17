import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpDown, ExternalLink, TrendingUp } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { VideoDialog } from './VideoDialog.tsx';
import { AdChip, ago, length, n, ScoreBadge, Skeletons, type Video } from './video.tsx';

type Filters = { minViews: string; minScore: string; minVph: string; subs: string; len: string; from: string; to: string };
type Sort = 'match' | 'score' | 'views' | 'vph' | 'newest';
/** One search, then each result's channel is checked: 100 units + 1 to 4 per channel. */
export const OUTLIER_COST = 'Searches all of YouTube. Uses 1 of today\'s 50 searches and about 140 to 300 YouTube units; free again for 24 hours.';
type Data = { videos: Video[]; updatedAt: string | null; searchesLeft?: number };
export type Variant = 'videos' | 'shorts' | 'thumbnails';

export const SUBS: Record<string, [string, string]> = {
  any: ['Any size', ''], s: ['Under 10K', 'maxSubs=9999'], m: ['10K–100K', 'minSubs=10000&maxSubs=99999'],
  l: ['100K–1M', 'minSubs=100000&maxSubs=999999'], xl: ['1M+', 'minSubs=1000000'],
};
const LENGTHS: Record<string, [string, string]> = {
  any: ['Any length', ''], s: ['Under 4 min', 'maxSec=239'], m: ['4–20 min', 'minSec=240&maxSec=1200'], l: ['Over 20 min', 'minSec=1201'],
};
const SCORES: Record<string, string> = { '': 'Any score', 2: '2x and up', 5: '5x and up', 13: '13x and up' };
const SORTS: Record<Sort, string> = { match: 'Best match', score: 'Outlier score', views: 'Views', vph: 'Views/hour', newest: 'Newest' };
const SORT_KEY: Record<Sort, (v: Video) => number> = {
  match: (v) => -(v.match ?? 0), score: (v) => v.outlierScore ?? -1, views: (v) => v.views, vph: (v) => v.vph ?? -1, newest: (v) => Date.parse(v.publishedAt),
};
const START: Filters = { minViews: '', minScore: '', minVph: '', subs: 'any', len: 'any', from: '', to: '' };

function query(f: Filters, kind: 'video' | 'short') {
  const q = new URLSearchParams({ kind, minViews: f.minViews, minScore: f.minScore, minVph: f.minVph, from: f.from, to: f.to });
  return [q.toString(), SUBS[f.subs][1], LENGTHS[f.len][1]].filter(Boolean).join('&');
}

/** Pill chip that opens a small popover under it; closes on Escape, a click outside or Done. */
export function Chip({ label, value, children, onClear, align, done = true }: {
  label: string; value?: string; align?: 'right'; done?: boolean; children: ReactNode; onClear?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    addEventListener('mousedown', away);
    addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', away); removeEventListener('keydown', esc); };
  }, [open]);
  return (
    <div className="chip-wrap" ref={ref}>
      <button className={'chip' + (value ? ' on' : '')} aria-expanded={open} onClick={() => setOpen(!open)}>
        {value ? `${label}: ${value}` : label}
      </button>
      {open && (
        <div className={'popover' + (align ? ' popover--right' : '')} role="dialog" aria-label={label}>
          {children}
          {done && <div className="popover-actions">
            {onClear && <button className="btn btn--ghost" onClick={() => { onClear(); setOpen(false); }}>Clear</button>}
            <button className="btn btn--primary" onClick={() => setOpen(false)}>Done</button>
          </div>}
        </div>
      )}
    </div>
  );
}

/**
 * Videos, Shorts and Thumbnails tabs: outliers with pill filters, a sort chip and a card grid. With `q`: from all of
 * YouTube for that phrase; without: from the tracked channels.
 */
export function Outliers({ variant, q }: { variant: Variant; q?: string }) {
  const kind = variant === 'shorts' ? 'short' : 'video';
  const [filters, setFilters] = useState(START);
  const [sort, setSort] = useState<Sort>(q ? 'match' : 'score');
  const [exact, setExact] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Video | null>(null);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    // Wait until typing pauses; the old cards stay (dimmed) meanwhile so the page doesn't jump.
    const timer = setTimeout(() => api<Data>('GET', q
      ? `/api/outliers/search?${query(filters, kind)}&q=${encodeURIComponent(q)}${exact ? '&exact=1' : ''}`
      : '/api/outliers?' + query(filters, kind), undefined, ctrl.signal)
      .then((d) => { setData(d); setError(null); setLoading(false); if (q) quotaChanged(); }, (e: Error) => {
        if (e.name !== 'AbortError') { setError(e.message); setLoading(false); }
      }), 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [filters, kind, q, exact]);

  const videos = data && (sort === (q ? 'match' : 'score') ? data.videos : [...data.videos].sort((a, b) => SORT_KEY[sort](b) - SORT_KEY[sort](a)));
  const dates = [filters.from, filters.to].filter(Boolean).join(' to ');

  return (
    <>
      <div className={'chip-row' + (q ? ' chip-row--tight' : '')} role="group" aria-label="Filters">
        <Chip label="Views" value={filters.minViews && `${n(Number(filters.minViews))}+`} onClear={() => set({ minViews: '' })}>
          <label className="field">Minimum views
            <input type="number" min={0} inputMode="numeric" value={filters.minViews} onChange={(e) => set({ minViews: e.target.value })} placeholder="0" autoFocus />
          </label>
        </Chip>
        <Chip label="Outlier" value={filters.minScore && SCORES[filters.minScore]} onClear={() => set({ minScore: '' })}>
          <label className="field">Outlier score
            <select value={filters.minScore} onChange={(e) => set({ minScore: e.target.value })}>
              {Object.entries(SCORES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </Chip>
        <Chip label="Views/hour" value={filters.minVph && `${filters.minVph}+`} onClear={() => set({ minVph: '' })}>
          <label className="field">Minimum views per hour
            <input type="number" min={0} inputMode="numeric" value={filters.minVph} onChange={(e) => set({ minVph: e.target.value })} placeholder="0" autoFocus />
          </label>
        </Chip>
        <Chip label="Subscribers" value={filters.subs !== 'any' ? SUBS[filters.subs][0] : ''} onClear={() => set({ subs: 'any' })}>
          <label className="field">Channel size
            <select value={filters.subs} onChange={(e) => set({ subs: e.target.value })}>
              {Object.entries(SUBS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </label>
        </Chip>
        <Chip label="Published" value={dates} onClear={() => set({ from: '', to: '' })}>
          <label className="field">From <input type="date" value={filters.from} onChange={(e) => set({ from: e.target.value })} /></label>
          <label className="field">To <input type="date" value={filters.to} onChange={(e) => set({ to: e.target.value })} /></label>
        </Chip>
        {variant !== 'shorts' && (
          <Chip label="Video length" value={filters.len !== 'any' ? LENGTHS[filters.len][0] : ''} onClear={() => set({ len: 'any' })}>
            <label className="field">Length
              <select value={filters.len} onChange={(e) => set({ len: e.target.value })}>
                {Object.entries(LENGTHS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
          </Chip>
        )}
        {q && <button className={'chip' + (exact ? ' on' : '')} aria-pressed={exact} title="Only titles with exactly these words in this order" onClick={() => setExact(!exact)}>Exact match</button>}
        {JSON.stringify(filters) !== JSON.stringify(START) && <button className="link-btn" onClick={() => setFilters(START)}>Reset</button>}
        <span className="push" />
        <label className="chip chip--outline sort">
          <ArrowUpDown size={14} aria-hidden /> Sort:
          <select value={sort} onChange={(e) => setSort(e.target.value as Sort)} aria-label="Sort by">
            {Object.entries(SORTS).filter(([k]) => q || k !== 'match').map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>

      <p className="hint" role="status">
        {!q ? `From your tracked channels. Type a phrase in the search box above for more. ${OUTLIER_COST}`
          : data ? <>{videos!.length} results for "{q}" from all of YouTube • {data.searchesLeft} searches left today • <a href={'#/research/' + variant}>Show tracked channels</a></>
          : error ? null : `Searching YouTube for "${q}" and checking each channel's usual views. This takes about 15 seconds.`}
      </p>
      {error ? (
        <p className="notice notice--error">Couldn't load outliers: {error}</p>
      ) : !videos ? (
        <div className={'grid grid--' + variant} aria-busy><Skeletons count={variant === 'shorts' ? 5 : 8} className={'card-' + kind} /></div>
      ) : videos.length === 0 ? (
        <div className="empty"><TrendingUp size={32} aria-hidden />
          <p>{q || data!.updatedAt ? 'No videos match these filters.' : 'Outliers appear once tracked channels have videos (after the first hourly run).'}</p>
        </div>
      ) : (
        <ul className={'grid grid--' + variant + (loading ? ' is-loading' : '')} aria-busy={loading}>
          {videos.map((v) => <li key={v.id}><VideoCard video={v} variant={variant} onOpen={() => setOpen(v)} /></li>)}
        </ul>
      )}
      {data?.updatedAt && <p className="hint updated">Updated {new Date(data.updatedAt).toLocaleString()}</p>}
      {open && <VideoDialog video={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function VideoCard({ video: v, variant, onOpen }: { video: Video; variant: Variant; onOpen: () => void }) {
  return (
    <article className={'vcard vcard--' + (v.isShort ? 'short' : 'video')}>
      <span className="vcard-thumb">
        {v.thumbnail ? <img src={v.thumbnail} alt="" loading="lazy" /> : <span className="thumb" />}
        <span className="vcard-corner">
          {v.isShort && <span className="kind-chip">Short</span>}
          {v.likelyAd && <AdChip />}
        </span>
        {!v.isShort && <span className="vcard-len">{length(v.durationSec)}</span>}
        {variant === 'thumbnails' && <span className="vcard-overlay"><span className="pill-btn" title="Coming soon">Similar thumbnails</span></span>}
      </span>
      <span className="vcard-line">
        {!v.likelyAd && <ScoreBadge score={v.outlierScore} />}{/* ads get no score; their chip is on the thumbnail */}
        {v.isShort && <span className="vph-pill">{n(v.vph)} VPH</span>}
        <a className="round-btn" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" aria-label={`Open ${v.title} on YouTube`} title="Open on YouTube">
          <ExternalLink size={14} aria-hidden />
        </a>
      </span>
      <button className="vcard-title" onClick={onOpen}>{v.title}</button>
      {v.isShort ? <>
        <span className="meta">{v.channelTitle}</span>
        <span className="meta">{n(v.channelSubscribers)} subscribers</span>
        <span className="meta">{n(v.views)} views • {ago(v.publishedAt)}</span>
      </> : <>
        <span className="meta">{v.channelTitle} • {n(v.channelSubscribers)} subscribers</span>
        <span className="meta">{n(v.views)} views • {n(v.vph)} VPH • {ago(v.publishedAt)}</span>
      </>}
    </article>
  );
}
