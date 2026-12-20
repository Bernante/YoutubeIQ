import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpDown, ExternalLink, Gem, Lock, Rocket, TrendingUp, X } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { VideoDialog } from './VideoDialog.tsx';
import { shortNumber, vphText } from './score.ts';
import { AdChip, ago, length, n, ScoreBadge, Skeletons, type Video } from './video.tsx';

type Filters = { minViews: string; minScore: string; minVph: string; subs: string; len: string; from: string; to: string };
type Sort = 'match' | 'score' | 'views' | 'vph' | 'newest';
export const OUTLIER_COST = "vidIQ's results: a new search costs 5 vidIQ credits; free again for 24 hours.";
/** `open`: the first cards anyone sees; the rest are blurred on vidIQ's Free plan (`free`), which also locks filters and sorts. */
type Data = { videos: Video[]; updatedAt: string | null; searchesLeft?: number; source?: 'vidiq'; free?: boolean; open?: number; notice?: string };
export const PLANS = 'https://app.vidiq.com/plans';
export type Variant = 'videos' | 'shorts' | 'thumbnails';

export const SUBS: Record<string, [string, string]> = {
  any: ['Any size', ''], s: ['Under 10K', 'maxSubs=9999'], m: ['10K–100K', 'minSubs=10000&maxSubs=99999'],
  l: ['100K–1M', 'minSubs=100000&maxSubs=999999'], xl: ['1M+', 'minSubs=1000000'],
};
const LENGTHS: Record<string, [string, string]> = {
  any: ['Any length', ''], s: ['Under 4 min', 'maxSec=239'], m: ['4–20 min', 'minSec=240&maxSec=1200'], l: ['Over 20 min', 'minSec=1201'],
};
const SCORES: Record<string, string> = { '': 'Any score', 2: '2x and up', 5: '5x and up', 13: '13x and up' };
const SORTS: Record<Sort, string> = { match: 'Best match', newest: 'Most recent', views: 'Highest views', score: 'Highest outlier score', vph: 'Highest VPH' };
const SORT_KEY: Record<Sort, (v: Video) => number> = {
  match: (v) => -(v.match ?? 0), score: (v) => v.outlierScore ?? -1, views: (v) => v.views, vph: (v) => v.vph ?? -1, newest: (v) => Date.parse(v.publishedAt),
};
const START: Filters = { minViews: '', minScore: '', minVph: '', subs: 'any', len: 'any', from: '', to: '' };

function query(f: Filters, kind: 'video' | 'short') {
  const q = new URLSearchParams({ kind, minViews: f.minViews, minScore: f.minScore, minVph: f.minVph, from: f.from, to: f.to });
  return [q.toString(), SUBS[f.subs][1], LENGTHS[f.len][1]].filter(Boolean).join('&');
}

/** Pill chip that opens a small popover under it; closes on Escape, a click outside or Done. */
export function Chip({ label, value, children, onClear, align, icon, done = true }: {
  label: string; value?: string; align?: 'right'; done?: boolean; icon?: ReactNode; children: ReactNode; onClear?: () => void;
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
        {value ? `${label}: ${value}` : label}{icon}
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

/** A number that counts once typing is done (Enter, or leaving the field): each new filter can cost vidIQ credits. */
export function NumberInput({ value, onCommit }: { value: string; onCommit: (value: string) => void }) {
  return <input type="number" min={0} inputMode="numeric" defaultValue={value} placeholder="0" autoFocus
    onBlur={(e) => onCommit(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onCommit(e.currentTarget.value); }} />;
}

/** The filters of each tab, in vidIQ's order. */
const lockedChips = (variant: Variant) => ['Gems', 'Views', 'Outlier', 'Views/hour', 'Subscribers', 'Published', ...(variant === 'videos' ? ['AI label'] : []), 'Country: 4 selected',
  ...(variant === 'thumbnails' ? [] : ['Exact Match']), ...(variant === 'shorts' ? [] : ['Video Length'])];

/** vidIQ's filter row on the Free plan: every chip has a lock and opens "Unlock Advanced Filters". */
export function LockedChips({ chips }: { chips: string[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="chip-row chip-row--locked" role="group" aria-label="Filters">
      {chips.map((c) => (
        <button key={c} className="chip" aria-haspopup="dialog" onClick={() => setOpen(true)}>{c === 'Gems' && <Gem size={14} aria-hidden />}{c}<Lock size={14} aria-label="(locked)" /></button>
      ))}
      {open && <UnlockDialog onClose={() => setOpen(false)} />}
    </div>
  );
}

function UnlockDialog({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} className="dialog dialog--small unlock" aria-labelledby="unlock-title" onClose={onClose} onClick={(e) => { if (e.target === ref.current) ref.current.close(); }}>
      <button className="round-btn round-btn--32" onClick={() => ref.current?.close()} aria-label="Close"><X size={18} aria-hidden /></button>
      <Rocket size={40} aria-hidden />
      <h2 id="unlock-title">Unlock Advanced Filters</h2>
      <p>Use advanced filters to find winning video ideas, titles, and thumbnails tailored to you.</p>
      <UnlockButton />
    </dialog>
  );
}

/** vidIQ's offer over the blurred cards. */
export const Upsell = ({ title, text }: { title: string; text: string }) => (
  <>
    <span className="upsell-icon"><Rocket size={22} aria-hidden /></span>
    <h3>{title}</h3>
    <p>{text}</p>
    <UnlockButton />
  </>
);

const UnlockButton = () => <a className="btn btn--primary" href={PLANS} target="_blank" rel="noreferrer"><Rocket size={16} aria-hidden /> Unlock with Boost</a>;

/**
 * Videos, Shorts and Thumbnails tabs, laid out like vidIQ's: outliers for a phrase (`q`) or my channel's topics, or the
 * look-alikes of one video's thumbnail (`similar`). Without a vidIQ connection: youtubeIQ's own search or tracked channels.
 */
export function Outliers({ variant, q, similar }: { variant: Variant; q?: string; similar?: string }) {
  const kind = variant === 'shorts' ? 'short' : 'video';
  const [filters, setFilters] = useState(START);
  const [sort, setSort] = useState<Sort>('match');
  const [exact, setExact] = useState(false);
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Video | null>(null);
  const set = (patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch }));
  const vidiq = data?.source === 'vidiq', locked = !!data?.free;
  const serverSort = vidiq && !similar && sort !== 'match' ? sort : ''; // vidIQ sorts all its results, not only the ones shown
  /** On Free only Best match is open: another sort opens vidIQ's plans, as there. */
  const pickSort = (s: Sort) => { if (locked && s !== 'match') window.open(PLANS, '_blank', 'noopener'); else setSort(s); };

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    // Wait until typing pauses; the old cards stay (dimmed) meanwhile so the page doesn't jump.
    const search = [query(filters, kind), q && 'q=' + encodeURIComponent(q), exact && 'exact=1', variant === 'thumbnails' && 'by=thumbnail', serverSort && 'sort=' + serverSort];
    const timer = setTimeout(() => api<Data>('GET', similar ? '/api/outliers/similar?video=' + encodeURIComponent(similar)
      : '/api/outliers/search?' + search.filter(Boolean).join('&'), undefined, ctrl.signal)
      .then((d) => { setData(d); setError(null); setLoading(false); quotaChanged(); }, (e: Error) => {
        if (e.name !== 'AbortError') { setError(e.message); setLoading(false); }
      }), 300);
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [filters, kind, q, exact, variant, similar, serverSort]);

  const videos = data && (sort === 'match' ? data.videos : [...data.videos].sort((a, b) => SORT_KEY[sort](b) - SORT_KEY[sort](a)));
  const dates = [filters.from, filters.to].filter(Boolean).join(' to ');

  return (
    <>
      {similar && <h2 className="similar-title">Similar Thumbnails</h2>}
      <div className="filter-bar">
      {similar || (!data && !error) ? <span className="chip-row" /> : locked ? <LockedChips chips={lockedChips(variant)} /> : <div className="chip-row chip-row--tight" role="group" aria-label="Filters">
        <Chip label="Views" value={filters.minViews && `${n(Number(filters.minViews))}+`} onClear={() => set({ minViews: '' })}>
          <label className="field">Minimum views
            <NumberInput value={filters.minViews} onCommit={(minViews) => set({ minViews })} />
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
            <NumberInput value={filters.minVph} onCommit={(minVph) => set({ minVph })} />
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
          <Chip label="Video Length" value={filters.len !== 'any' ? LENGTHS[filters.len][0] : ''} onClear={() => set({ len: 'any' })}>
            <label className="field">Length
              <select value={filters.len} onChange={(e) => set({ len: e.target.value })}>
                {Object.entries(LENGTHS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </label>
          </Chip>
        )}
        {q && variant !== 'thumbnails' && <button className={'chip' + (exact ? ' on' : '')} aria-pressed={exact} title="Only titles with exactly these words in this order" onClick={() => setExact(!exact)}>Exact Match</button>}
        {JSON.stringify(filters) !== JSON.stringify(START) && <button className="link-btn" onClick={() => setFilters(START)}>Reset</button>}
        </div>}
        <label className="chip chip--outline sort">
          <ArrowUpDown size={14} aria-hidden /> Sort
          <select value={sort} onChange={(e) => pickSort(e.target.value as Sort)} aria-label="Sort by">
            {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>

      {data?.notice && <p className="hint" role="status">
        {data.notice}{!vidiq && !similar && (q ? <> • {videos!.length} results for "{q}" • {data.searchesLeft} searches left today • <a href={'#/research/' + variant}>Show tracked channels</a></> : ' • From your tracked channels.')}
      </p>}
      {error ? (
        <p className="notice notice--error">Couldn't load outliers: {error}</p>
      ) : !videos ? (
        <div className={'grid grid--' + variant} aria-busy><Skeletons count={variant === 'shorts' ? 5 : 8} className={'card-' + kind} /></div>
      ) : videos.length === 0 ? (
        <div className="empty"><TrendingUp size={32} aria-hidden />
          <p>{vidiq || similar || q || data!.updatedAt ? 'No videos match these filters.' : 'Outliers appear once tracked channels have videos (after the first hourly run).'}</p>
        </div>
      ) : (
        <ul className={'grid grid--' + variant + (loading ? ' is-loading' : '')} aria-busy={loading}>
          {videos.map((v, i) => {
            const blurred = locked && i >= (data!.open ?? Infinity);
            return <li key={v.id} className={blurred ? 'is-blurred' : undefined} inert={blurred}><VideoCard video={v} onOpen={() => setOpen(v)} /></li>;
          })}
          {locked && data!.open! < videos.length && (
            <li className="upsell">
              <Upsell title="Get Unlimited Outlier Videos" text="Discover winning video ideas, titles, and thumbnails that drive more views." />
            </li>
          )}
        </ul>
      )}
      {data?.updatedAt && <p className="hint updated">Updated {new Date(data.updatedAt).toLocaleString()}</p>}
      {open && <VideoDialog video={open} onClose={() => setOpen(null)} />}
    </>
  );
}

function VideoCard({ video: v, onOpen }: { video: Video; onOpen: () => void }) {
  const vph = vphText(v.vph);
  return (
    <article className={'vcard vcard--' + (v.isShort ? 'short' : 'video')}>
      <span className="vcard-thumb">
        {v.thumbnail ? <img src={v.thumbnail} alt="" loading="lazy" /> : <span className="thumb" />}
        <span className="vcard-corner">
          {v.isShort && <span className="kind-chip">Short</span>}
          {v.likelyAd && <AdChip />}
        </span>
        {!v.isShort && <span className="vcard-len">{length(v.durationSec)}</span>}
        {!v.isShort && <span className="vcard-overlay"><a className="pill-btn" href={'#/research/thumbnails?similar=' + v.id} title="5 vidIQ credits; free again for 24 hours">Similar thumbnails</a></span>}
      </span>
      <span className="vcard-line">
        {!v.likelyAd && <ScoreBadge score={v.outlierScore} />}{/* ads get no score; their chip is on the thumbnail */}
        {vph && <span className="vph-pill">{vph}</span>}
        <a className="round-btn" href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" aria-label={`Open ${v.title} on YouTube`} title="Open on YouTube">
          <ExternalLink size={14} aria-hidden />
        </a>
      </span>
      <button className="vcard-title" onClick={onOpen}>{v.title}</button>
      <span className="meta vcard-channel"><span>{v.channelTitle}</span>{v.channelSubscribers !== null && <> • <span>{shortNumber(v.channelSubscribers)} subscribers</span></>}</span>
      <span className="meta">{shortNumber(v.views)} views • {ago(v.publishedAt)}</span>
    </article>
  );
}
