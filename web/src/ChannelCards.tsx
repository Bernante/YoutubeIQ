import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowUpDown, Check, Plus, X } from 'lucide-react';
import { BREAKOUT } from '../../server/breakout.ts';
import { api, quotaChanged, SEARCH_COST } from './api.ts';
import { AGES, countries, countryName, filterChannels, NO_CHANNEL_FILTERS, SIZES, type ChannelFilters } from './channel-filters.ts';
import { ranked } from './leaderboard.ts';
import { Chip } from './Outliers.tsx';
import { channelsLink } from './route.ts';
import { shortNumber } from './score.ts';
import { ScoreBadge, Skeletons } from './video.tsx';

type FoundChannel = {
  id: string; title: string; thumbnail: string | null; subscribers: number | null; views: number; videoCount: number; avgViews: number | null; country: string | null; createdAt: string; tracked: boolean;
  /** Only for tracked channels: they come from our own daily counts. */
  viewsGrowth7d: number | null; viewsGrowth30d: number | null; subsGrowth7d: number | null; subsGrowth30d: number | null;
  /** Suggestions only: what of it came up in which of my searches, and which of my topics those are about. */
  why?: { videos: number; searches: string[]; topics: string[] };
  /** Breakout only: its strongest video of the searches. */
  best?: { id: string; title: string; outlierScore: number };
};
/** `searches`: Breakout only, how many searches of the last 24 hours it read. `dismissed`: suggestions only, how many I don't want to see. */
type Found = { channels: FoundChannel[]; topics?: string[]; searches?: number; dismissed?: number };

const SORTS: Record<string, [string, ((c: FoundChannel) => number | null) | null]> = {
  match: ['', null], subs: ['Most subscribers', (c) => c.subscribers], fewest: ['Fewest subscribers', (c) => (c.subscribers === null ? null : -c.subscribers)],
  views: ['Most views', (c) => c.views], avg: ['Highest average views', (c) => c.avgViews],
};

/** Research > Channels: channels for a phrase (`q`), else for my own topics; or the breakout channels. */
export function ChannelsTab({ q, breakout = false, canTrack }: { q?: string; breakout?: boolean; canTrack: boolean }) {
  const path = breakout ? BREAKOUT_PATH : '/api/channels/discover?q=' + encodeURIComponent(q ?? '');
  return (
    <>
      <nav className="subtabs" aria-label="Channels">
        <a className={'subtab' + (breakout ? '' : ' on')} href={channelsLink(q, false)} aria-current={breakout ? undefined : 'page'} title={SEARCH_COST}>All</a>
        <a className={'subtab' + (breakout ? ' on' : '')} href={channelsLink(q, true)} aria-current={breakout ? 'page' : undefined} title="Free: it reads the searches you already made">Breakout</a>
      </nav>
      {breakout && <p className="hint channels-rule">{RULE}</p>}
      <ChannelResults key={path} path={path} canTrack={canTrack} filterable order={breakout ? 'Strongest video' : undefined}
        hint={(d) => (breakout ? `${d.channels.length} breakout channels` : q ? `${d.channels.length} channels for "${q}"` : d.topics?.length ? `Channels for your topics: ${d.topics.join(', ')}` : '')}
        empty={(d) => (breakout ? <NoBreakout searches={d.searches ?? 0} q={q} />
          : q ? 'YouTube found no channels for this.' : 'Search for a channel name or topic above, or set your topics under Keywords > For you > Manage to see channels here.')} />
    </>
  );
}

const BREAKOUT_PATH = '/api/channels/breakout';
const RULE = `A breakout channel has under ${shortNumber(BREAKOUT.underSubscribers)} subscribers and a video with at least ${BREAKOUT.score}x its channel's usual views, among the videos found by the last 24 hours' outlier searches (Videos, Shorts, Similar and AI titles). Your own channel is left out. This list is free.`;

function NoBreakout({ searches, q }: { searches: number; q?: string }) {
  const videos = <a href={'#/research/videos' + (q ? '?q=' + encodeURIComponent(q) : '')} title={q && SEARCH_COST}>{q ? `Search videos for "${q}" (1 search)` : 'Open Videos'}</a>;
  return searches ? <>No breakout channel in the {searches === 1 ? 'one search' : `${searches} searches`} of the last 24 hours. Try another phrase: {videos}</>
    : <>Search a phrase on Videos or Shorts first: breakout channels come from those results. {videos}</>;
}

/** Channels from one of our lists; `track` adds one to my competitors, `load` reads the list again. */
function useChannels(path: string, onTracked?: () => void) {
  const [found, setFound] = useState<Found | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [trackError, setTrackError] = useState<string | null>(null);
  const asked = useRef(0);
  const load = (signal?: AbortSignal, nth = ++asked.current) => api<Found>('GET', path, undefined, signal)
    .then((d) => { if (nth !== asked.current) return; /* a later one is on its way */ setFound(d); setError(null); quotaChanged(); }, (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
  useEffect(() => {
    const ctrl = new AbortController();
    setFound(null);
    setError(null);
    load(ctrl.signal);
    return () => ctrl.abort();
  }, [path]);

  async function track(c: FoundChannel) {
    setTrackError(null);
    try {
      await api('POST', '/api/channels', { input: c.id });
      setFound((f) => f && { ...f, channels: f.channels.map((x) => (x.id === c.id ? { ...x, tracked: true } : x)) });
      onTracked?.();
    } catch (err) {
      setTrackError(`Couldn't track ${c.title}: ${(err as Error).message}`);
    } finally {
      quotaChanged();
    }
  }
  return {
    found, track, load, error: error && <p className="notice notice--error" role="alert">Couldn't load channels: {error}</p>,
    trackError: trackError && <p className="notice notice--error" role="alert">{trackError}</p>,
  };
}

/** Channels from one of our lists as cards with a Track button; `filterable`: with the filter chips; `order`: what the list's own order is. */
export function ChannelResults({ path, canTrack, onTracked, filterable, order = 'Best match', hint, empty }: {
  path: string; canTrack: boolean; onTracked?: () => void; filterable?: boolean; order?: string; hint: (found: Found) => string; empty: (found: Found) => ReactNode;
}) {
  const { found, track, error, trackError } = useChannels(path, onTracked);
  const [sort, setSort] = useState('match');
  const [filters, setFilters] = useState(NO_CHANNEL_FILTERS);

  if (error) return error;
  if (found?.channels.length === 0) return <p className="hint" role="status">{empty(found)}</p>;
  const key = SORTS[sort][1];
  const kept = found && filterChannels(found.channels, filters, Date.now());
  const channels = kept && (key ? ranked(kept, key) : kept);
  const status = (
    <span className="hint" role="status">
      {found ? hint(found) : 'Loading channels…'}{found && kept!.length < found.channels.length && ` • ${kept!.length} of ${found.channels.length} match your filters`}
    </span>
  );
  const sorter = (
    <label className="chip chip--outline sort">
      <ArrowUpDown size={14} aria-hidden /> Sort
      <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort by">
        {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label || order}</option>)}
      </select>
    </label>
  );
  return (
    <>
      {filterable ? <><div className="filter-bar"><FilterChips filters={filters} onChange={setFilters} channels={found?.channels ?? []} />{sorter}</div>{status}</>
        : <div className="chip-row">{status}<span className="push" />{sorter}</div>}
      {trackError}
      {channels?.length === 0 ? <p className="hint">No channels match these filters.</p> : (
        <ul className="grid grid--channels" aria-busy={!channels}>
          {!channels ? <Skeletons count={6} className="card-channel" li /> : channels.map((c) => (
            <ChannelCard key={c.id} channel={c} track={canTrack ? () => track(c) : undefined} />
          ))}
        </ul>
      )}
    </>
  );
}

const MIN_VIEWS = [10_000, 100_000, 1_000_000, 10_000_000, 100_000_000];
const MIN_AVG_VIEWS = [1_000, 10_000, 100_000, 1_000_000];
const andUp = (steps: number[]): [string, string][] => steps.map((x) => [String(x), `${shortNumber(x)} and up`]);
const labels = (ranges: typeof SIZES): [string, string][] => Object.entries(ranges).map(([k, [label]]) => [k, label]);

function FilterChips({ filters: f, onChange, channels }: { filters: ChannelFilters; onChange: (f: ChannelFilters) => void; channels: FoundChannel[] }) {
  const set = (patch: Partial<ChannelFilters>) => onChange({ ...f, ...patch });
  return (
    <div className="chip-row chip-row--tight" role="group" aria-label="Filters">
      <PickChip label="Subscribers" options={labels(SIZES)} value={f.subs} onPick={(subs) => set({ subs })} />
      <PickChip label="Views" options={andUp(MIN_VIEWS)} value={String(f.minViews || '')} onPick={(x) => set({ minViews: Number(x) })} />
      <PickChip label="Avg. views" options={andUp(MIN_AVG_VIEWS)} value={String(f.minAvgViews || '')} onPick={(x) => set({ minAvgViews: Number(x) })} />
      <PickChip label="Country" options={countries(channels)} value={f.country} onPick={(country) => set({ country })} />
      <PickChip label="Channel age" options={labels(AGES)} value={f.age} onPick={(age) => set({ age })} />
      {Object.values(f).some(Boolean) && <button className="link-btn" onClick={() => onChange(NO_CHANNEL_FILTERS)}>Reset</button>}
    </div>
  );
}

/** A filter chip with one list to pick from; '' is "Any". */
function PickChip({ label, options, value, onPick }: { label: string; options: [value: string, label: string][]; value: string; onPick: (value: string) => void }) {
  return (
    <Chip label={label} value={options.find(([k]) => k === value)?.[1]} onClear={() => onPick('')}>
      <label className="field">{label}
        <select value={value} onChange={(e) => onPick(e.target.value)}>
          <option value="">Any</option>
          {options.map(([k, text]) => <option key={k} value={k}>{text}</option>)}
        </select>
      </label>
    </Chip>
  );
}

const ROW = 12;
/** For You: the strongest breakout channels in one sideways-scrolling row. */
export function BreakoutRow({ canTrack }: { canTrack: boolean }) {
  const { found, track, error, trackError } = useChannels(BREAKOUT_PATH);
  return (
    <section>
      <div className="section-head"><h2 className="label">Breakout channels for you</h2><a href={channelsLink(undefined, true)}>Show all</a></div>
      {trackError}
      {error || (found?.channels.length === 0 ? <p className="hint"><NoBreakout searches={found.searches ?? 0} /></p> : (
        <ul className="row-scroll" aria-busy={!found}>
          {!found ? <Skeletons count={3} className="card-channel" li /> : found.channels.slice(0, ROW).map((c) => (
            <ChannelCard key={c.id} channel={c} track={canTrack ? () => track(c) : undefined} />
          ))}
        </ul>
      ))}
    </section>
  );
}

const signed = (pct: number) => (pct > 0 ? '+' : '') + pct + '%';
/** "Views +7% in 7 days, +12% in 30 days"; null without counts from that long ago. */
function growth(label: string, week: number | null, month: number | null): string | null {
  const parts = [week !== null && `${signed(week)} in 7 days`, month !== null && `${signed(month)} in 30 days`].filter(Boolean);
  return parts.length ? `${label} ${parts.join(', ')}` : null;
}

/** Why a channel is suggested: "2 videos in your searches “ai agents”, “claude code” · your topic: AI agents". */
export function whyText({ videos, searches, topics }: NonNullable<FoundChannel['why']>): string {
  const named = searches.slice(0, 3).map((s) => `“${s}”`).join(', ') + (searches.length > 3 ? ` and ${searches.length - 3} more` : '');
  return `${videos} ${videos === 1 ? 'video' : 'videos'} in your ${searches.length === 1 ? 'search' : 'searches'} ${named}` + (topics.length ? ` · your ${topics.length === 1 ? 'topic' : 'topics'}: ${topics.join(', ')}` : '');
}

const DISMISSED_PATH = '/api/channels/suggested/dismissed';
/** Channels worth tracking next, each with the reason; the owner can track or dismiss them. */
export function Suggestions({ canTrack, onTracked }: { canTrack: boolean; onTracked: () => void }) {
  const { found, track, load, error, trackError } = useChannels('/api/channels/suggested', onTracked);
  const [last, setLast] = useState<FoundChannel | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  /** Dismisses `c`, or brings one or all back; the server then has the next suggestions. */
  async function change(method: 'POST' | 'DELETE', c: FoundChannel | null) {
    setFailed(null);
    try {
      await api(method, DISMISSED_PATH + (method === 'DELETE' && c ? '?id=' + c.id : ''), method === 'POST' ? { id: c!.id } : undefined);
      setLast(method === 'POST' ? c : null);
      await load();
    } catch (err) {
      setFailed((err as Error).message);
    }
  }
  return (
    <>
      {last && <p className="notice" role="status">{last.title} is no longer suggested. <button className="link-btn" onClick={() => change('DELETE', last)}>Undo</button></p>}
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {trackError}
      {error || (
        <>
          <p className="hint" role="status">{!found ? 'Loading channels…' : found.channels.length ? 'Seen at least twice in your searches of the last 30 days. This list costs no search.'
            : 'Nothing to suggest yet. A channel is suggested once it came up twice in your searches of the last 30 days, so search a keyword or run For you first.'}</p>
          <ul className="grid grid--channels" aria-busy={!found}>
            {!found ? <Skeletons count={6} className="card-channel" li /> : found.channels.map((c) => (
              <ChannelCard key={c.id} channel={c} track={canTrack ? () => track(c) : undefined} dismiss={canTrack ? () => change('POST', c) : undefined} />
            ))}
          </ul>
          {canTrack && !!found?.dismissed && <p className="hint">{found.dismissed} dismissed. <button className="link-btn" onClick={() => change('DELETE', null)}>Bring {found.dismissed === 1 ? 'it' : 'all'} back</button></p>}
        </>
      )}
    </>
  );
}

function ChannelCard({ channel: c, track, dismiss }: { channel: FoundChannel; track?: () => Promise<void>; dismiss?: () => void }) {
  const grown = [growth('Views', c.viewsGrowth7d, c.viewsGrowth30d), growth('Subscribers', c.subsGrowth7d, c.subsGrowth30d)].filter((x) => x !== null);
  return (
    <li className="ccard">
      {c.thumbnail ? <img src={c.thumbnail} alt="" width={56} height={56} loading="lazy" referrerPolicy="no-referrer" /> : <span className="avatar avatar--56" />}
      <span className="ccard-text">
        <a className="ccard-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">{c.title}</a>
        <span className="meta">{c.subscribers === null ? 'Hidden' : shortNumber(c.subscribers)} subscribers · {shortNumber(c.views)} views</span>
        <span className="meta">{shortNumber(c.videoCount)} videos{c.avgViews !== null && ` · ${shortNumber(c.avgViews)} avg. views`}</span>
        <span className="meta">{c.country && countryName(c.country) + ' · '}since {new Date(c.createdAt).toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}</span>
        {grown.map((text) => <span key={text} className="meta">{text}</span>)}
        {c.why && <span className="block ccard-why">{whyText(c.why)}</span>}
        {c.best && <span className="ccard-best"><ScoreBadge score={c.best.outlierScore} /><a href={`https://www.youtube.com/watch?v=${c.best.id}`} target="_blank" rel="noreferrer" title={c.best.title}>{c.best.title}</a></span>}
      </span>
      {c.tracked ? <span className="track-pill track-pill--on"><Check size={12} aria-hidden /> Tracked</span> : track && <TrackButton title={c.title} track={track} />}
      {!c.tracked && dismiss && <button className="ccard-dismiss" onClick={dismiss} aria-label={`Don't suggest ${c.title}`} title="Don't suggest this channel"><X size={16} aria-hidden /></button>}
    </li>
  );
}

export function TrackButton({ title, track }: { title: string; track: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  async function click() {
    setBusy(true);
    await track();
    setBusy(false);
  }
  return (
    <button className="track-pill" disabled={busy} onClick={click} aria-label={'Track ' + title} title="Add as competitor">
      <Plus size={12} aria-hidden /> {busy ? 'Adding…' : 'Track'}
    </button>
  );
}
