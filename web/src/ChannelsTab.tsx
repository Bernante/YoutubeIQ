import { useEffect, useState } from 'react';
import { ArrowUpDown, Check, LayoutGrid, Rocket } from 'lucide-react';
import { api, quotaChanged } from './api.ts';
import { TrackButton, trackChannel } from './ChannelCards.tsx';
import { ranked } from './leaderboard.ts';
import { Chip, LockedChips, NumberInput, PLANS, Upsell } from './Outliers.tsx';
import { shortNumber } from './score.ts';
import { Skeletons } from './video.tsx';

type Found = {
  id: string; title: string; thumbnail: string | null; subscribers: number | null; views: number | null; tracked: boolean;
  viewsGrowth7d?: number | null; viewsGrowth30d?: number | null; subsGrowth7d?: number | null; subsGrowth30d?: number | null;
};
/** `open`: the first cards anyone sees; the rest are blurred on vidIQ's Free plan (`free`), which also locks filters and sorts. */
type Data = { channels: Found[]; source?: 'vidiq'; free?: boolean; open?: number; notice?: string };

/** vidIQ's filter row, in its order. */
const CHIPS = ['Views', 'Subscribers', 'Published', 'Type', 'Language', 'Faceless', 'Avg. Views', 'Country: 4 selected',
  'View Growth (7d)', 'View Growth (30d)', 'Sub Growth (30d)', 'Sub Growth (7d)'];
/** The "at least" filters of a paid plan: label, the tool's input. */
const MINIMUMS = [['Views', 'viewCountMin'], ['Subscribers', 'subscriberCountMin'], ['Avg. Views', 'avgViewsMin'], ['View Growth (7d)', 'viewsGrowth7dMin'],
  ['View Growth (30d)', 'viewsGrowth30dMin'], ['Sub Growth (30d)', 'subsGrowth30dMin'], ['Sub Growth (7d)', 'subsGrowth7dMin']] as const;
const CHOICES: [label: string, name: string, options: Record<string, string>][] = [
  ['Type', 'type', { '': 'Any', long: 'Long form', short: 'Shorts', mixed: 'Mixed' }],
  ['Faceless', 'faceless', { '': 'Any', true: 'Faceless', false: 'Not faceless' }],
  ['Country', 'country', { '': 'US, UK, Canada, Australia', US: 'United States', GB: 'United Kingdom', CA: 'Canada', AU: 'Australia', IN: 'India', PH: 'Philippines', DE: 'Germany', FR: 'France', ES: 'Spain', MX: 'Mexico', BR: 'Brazil', JP: 'Japan' }],
  ['Language', 'language', { '': 'English', es: 'Spanish', pt: 'Portuguese', de: 'German', fr: 'French', it: 'Italian', hi: 'Hindi', ja: 'Japanese', ko: 'Korean' }],
];
const low = (x: number | null | undefined) => x ?? -Infinity;
const SORTS: Record<string, [string, ((c: Found) => number) | null]> = {
  match: ['Best match', null], views: ['Highest views', (c) => low(c.views)], views7: ['Highest view growth (7d)', (c) => low(c.viewsGrowth7d)],
  views30: ['Highest view growth (30d)', (c) => low(c.viewsGrowth30d)], subs: ['Highest subscribers', (c) => low(c.subscribers)],
  fewest: ['Lowest subscribers', (c) => -(c.subscribers ?? Infinity)], subs7: ['Highest sub growth (7d)', (c) => low(c.subsGrowth7d)],
  subs30: ['Highest sub growth (30d)', (c) => low(c.subsGrowth30d)],
};

/** Research > Channels, laid out like vidIQ's: channels for a phrase (`q`) or my channel's topics. A new list costs 5 vidIQ credits, free again for 24 hours. */
export function ChannelsTab({ q, canTrack }: { q?: string; canTrack: boolean }) {
  const [breakout, setBreakout] = useState(false);
  const [filters, setFilters] = useState<Record<string, string>>({});
  const [sort, setSort] = useState('match');
  const [data, setData] = useState<Data | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trackNote, setTrackNote] = useState<string | null>(null);
  const vidiq = data?.source === 'vidiq', locked = !!data?.free;

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    const params = new URLSearchParams(Object.entries({ q: q ?? '', breakout: breakout ? '1' : '', ...filters }).filter(([, v]) => v));
    api<Data>('GET', '/api/channels/discover?' + params, undefined, ctrl.signal)
      .then((d) => { setData(d); setError(null); setLoading(false); quotaChanged(); }, (e: Error) => {
        if (e.name !== 'AbortError') { setError(e.message); setLoading(false); }
      });
    return () => ctrl.abort();
  }, [q, breakout, filters]);

  async function track(c: Found) {
    setTrackNote(null);
    try {
      const { vidiq: refusal } = await trackChannel(c.id);
      setData((d) => d && { ...d, channels: d.channels.map((x) => (x.id === c.id ? { ...x, tracked: true } : x)) });
      setTrackNote(refusal ?? null);
    } catch (err) {
      setTrackNote(`Couldn't track ${c.title}: ${(err as Error).message}`);
    } finally {
      quotaChanged();
    }
  }

  const set = (name: string) => (value: string) => setFilters((f) => ((f[name] ?? '') === value ? f : { ...f, [name]: value }));
  /** On Free only Best match is open: another sort opens vidIQ's plans, as there. */
  const pickSort = (s: string) => { if (locked && s !== 'match') window.open(PLANS, '_blank', 'noopener'); else setSort(s); };
  const key = SORTS[sort][1];
  const channels = data && (key ? ranked(data.channels, key) : data.channels);
  const open = locked ? data!.open! : Infinity;
  const card = (c: Found) => <ChannelCard key={c.id} channel={c} track={canTrack ? () => track(c) : undefined} />;

  return (
    <>
      <div className="subtabs" role="group" aria-label="Channels">
        <button className={'subtab' + (breakout ? '' : ' on')} aria-pressed={!breakout} onClick={() => setBreakout(false)}><LayoutGrid size={14} aria-hidden />All</button>
        <button className={'subtab' + (breakout ? ' on' : '')} aria-pressed={breakout} disabled={!!data && !vidiq} onClick={() => setBreakout(true)}><Rocket size={14} aria-hidden />Breakout</button>
      </div>
      <div className="filter-bar">
        {locked ? <LockedChips chips={CHIPS} /> : !vidiq ? <span className="chip-row" /> : (
          <div className="chip-row chip-row--tight" role="group" aria-label="Filters">
            {MINIMUMS.map(([label, name]) => (
              <Chip key={name} label={label} value={filters[name] && `${shortNumber(Number(filters[name]))}${name.includes('Growth') ? '%' : ''}+`} onClear={() => set(name)('')}>
                <label className="field">At least <NumberInput value={filters[name] ?? ''} onCommit={set(name)} /></label>
              </Chip>
            ))}
            <Chip label="Published" value={filters.publishedAfter} onClear={() => set('publishedAfter')('')}>
              <label className="field">Channel started after <input type="date" value={filters.publishedAfter ?? ''} onChange={(e) => set('publishedAfter')(e.target.value)} /></label>
            </Chip>
            {CHOICES.map(([label, name, options]) => (
              <Chip key={name} label={label} value={filters[name] && options[filters[name]]} onClear={() => set(name)('')}>
                <label className="field">{label}
                  <select value={filters[name] ?? ''} onChange={(e) => set(name)(e.target.value)}>
                    {Object.entries(options).map(([k, text]) => <option key={k} value={k}>{text}</option>)}
                  </select>
                </label>
              </Chip>
            ))}
          </div>
        )}
        <label className="chip chip--outline sort">
          <ArrowUpDown size={14} aria-hidden /> Sort
          <select value={sort} onChange={(e) => pickSort(e.target.value)} aria-label="Sort by">
            {Object.entries(SORTS).map(([k, [label]]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
      </div>
      {data?.notice && <p className="hint" role="status">{data.notice}</p>}
      {trackNote && <p className="notice notice--error" role="alert">{trackNote}</p>}
      {error ? <p className="notice notice--error" role="alert">Couldn't load channels: {error}</p>
        : !channels ? <ul className="grid grid--channels" aria-busy><Skeletons count={9} className="card-channel" li /></ul>
        : channels.length === 0 ? <p className="hint">No channels to show.</p>
        : (
          <div aria-busy={loading}>
            <ul className={'grid grid--channels' + (loading ? ' is-loading' : '')}>{channels.slice(0, open).map(card)}</ul>
            {channels.length > open && (
              <div className="locked-channels">
                <ul className="grid grid--channels is-blurred" inert>{channels.slice(open).map(card)}</ul>
                <div className="upsell"><Upsell title="Get Unlimited Outlier Channels" text="Discover winning creators and track them as competitors." /></div>
              </div>
            )}
          </div>
        )}
    </>
  );
}

function ChannelCard({ channel: c, track }: { channel: Found; track?: () => Promise<void> }) {
  return (
    <li className="ccard">
      {c.thumbnail ? <img src={c.thumbnail} alt="" width={56} height={56} loading="lazy" /> : <span className="avatar avatar--56" />}
      <span className="ccard-text">
        <a className="ccard-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">{c.title}</a>
        <span className="meta">{c.subscribers === null ? 'Hidden' : shortNumber(c.subscribers)} subscribers{c.views !== null && <> · {shortNumber(c.views)} views</>}</span>
      </span>
      {c.tracked ? <span className="track-pill track-pill--on"><Check size={12} aria-hidden /> Tracked</span> : track && <TrackButton title={c.title} track={track} />}
    </li>
  );
}
