import { useEffect, useState } from 'react';
import { ArrowUpDown, Search, Users } from 'lucide-react';
import { api, type ChannelList, type Me } from './api.ts';
import { DEFAULT_PERIOD } from '../../server/analytics-periods.ts';
import { ChannelSearch, SEARCH_COST } from './ChannelCards.tsx';
import { demandText, type ForYouList } from './ForYouKeywords.tsx';
import { Keywords } from './Keywords.tsx';
import { Outliers } from './Outliers.tsx';
import { TABS, type Tab } from './route.ts';
import { VideoDialog } from './VideoDialog.tsx';
import { ago, ComingSoon, n, ScoreBadge, Skeletons, type Video } from './video.tsx';

const LABELS: Record<Tab, string> = {
  'for-you': 'For You', keywords: 'Keywords', videos: 'Videos', shorts: 'Shorts', channels: 'Channels', thumbnails: 'Thumbnails',
};

/** Research page (LAYOUT.md 5): tab row with a 2 px accent line under the active tab. */
export function Research({ tab, q, similar, role }: { tab: Tab; q?: string; similar?: string; role: Me['role'] | null }) {
  if (similar) return <div className="research"><Outliers key={similar} variant="thumbnails" similar={similar} /></div>;
  return (
    <div className="research">
      <nav className="tabs" aria-label="Research">
        {TABS.map((t) => (
          <a key={t} href={'#/research/' + t} className={'tab' + (t === tab ? ' on' : '')} aria-current={t === tab ? 'page' : undefined}>{LABELS[t]}</a>
        ))}
      </nav>
      {tab === 'for-you' ? <ForYou />
        : tab === 'keywords' ? <Keywords q={q} role={role} />
        : tab === 'channels' ? (q ? <ChannelSearch q={q} canTrack={role === 'owner'} /> : <Channels />)
        : <Outliers key={tab + q} variant={tab} q={q} />}
    </div>
  );
}

/** Sub-tabs (36 px, radius 8); only the first is live until its ticket fills the rest. */
function SubTabs({ items, right }: { items: string[]; right?: string }) {
  return (
    <div className="subtabs">
      {items.map((s, i) => <button key={s} className={'subtab' + (i === 0 ? ' on' : '')} disabled={i > 0} title={i > 0 ? 'Coming soon' : undefined}>{s}</button>)}
      {right && <><span className="push" /><button className="subtab" disabled title="Coming soon">{right}</button></>}
    </div>
  );
}

/** A chip row whose filters arrive with a later ticket. */
function SoonChips({ chips, right }: { chips: string[]; right: string }) {
  return (
    <div className="chip-row chip-row--scroll">
      {chips.map((c) => <button key={c} className="chip" disabled title="Coming soon">{c}</button>)}
      <span className="push" />
      <button className="chip chip--outline" disabled title="Coming soon">{right === 'Sort' && <ArrowUpDown size={14} aria-hidden />}{right}</button>
    </div>
  );
}

type Cells = { key: string; cells: string[] }[];
/** One of the dashboard's small tables: the top 3 keywords, or `empty` with a link when there are none. */
function TopThree({ title, href, columns, path, rows, empty }: {
  title: string; href: string; columns: string[]; path: string; rows: (data: any) => Cells; empty: string;
}) {
  const [data, setData] = useState<Cells | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<unknown>('GET', path).then((d) => setData(rows(d).slice(0, 3)), (e: Error) => setError(e.message)); }, [path]);
  return (
    <section>
      <div className="section-head"><h2 className="label">{title}</h2><a href={href}>Show all</a></div>
      {error ? <p className="notice notice--error">Couldn't load {title.toLowerCase()}: {error}</p> : (
        <table className="table table--top3">
          <thead><tr>{columns.map((c) => <th key={c}>{c}</th>)}</tr></thead>
          <tbody>
            {!data ? Array.from({ length: 3 }, (_, i) => <tr key={i}><td colSpan={columns.length}><span className="skeleton skeleton--line" /></td></tr>)
              : !data.length ? <tr><td colSpan={columns.length}><a href={href}>{empty}</a></td></tr>
              : data.map((r) => (
                <tr key={r.key}>
                  <td><a href={'#/research/keywords?q=' + encodeURIComponent(r.key)} title="Opens its scores: uses 1 of today's 50 searches unless searched in the last 24 hours">{r.key}</a></td>
                  {r.cells.map((c, i) => <td key={i}>{c}</td>)}
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </section>
  );
}

const ideaCells = (d: ForYouList): Cells => d.ideas.map((i) => ({ key: i.keyword, cells: i.score ? [demandText(i.score), String(Math.round(i.score.overall))] : ['-', '-'] }));
const termCells = (d: { terms?: { term: string; views: number; minutes: number }[] }): Cells =>
  (d.terms ?? []).map((x) => ({ key: x.term, cells: [n(x.views), `${n(Math.round(x.minutes))} min`] }));

function ForYou() {
  return (
    <div className="stack">
      <TopThree title="Keywords for you" href="#/research/keywords" columns={['Keyword', 'Demand (from views)', 'Overall']}
        path="/api/keywords/for-you" rows={ideaCells} empty="Ideas appear after tonight's run. Open Keywords to run it now." />
      <OutlierRow kind="video" title="Outlier videos for you" href="#/research/videos" />
      <OutlierRow kind="short" title="Outlier Shorts for you" href="#/research/shorts" />
      <TopThree title="Top search terms" href="#/research/keywords?sub=top" columns={['Keyword', 'Views', 'Watch time']}
        path={'/api/keywords/top-search-terms?days=' + DEFAULT_PERIOD} rows={termCells} empty="No search terms yet. Open Top Search Terms to check the channel connection." />
    </div>
  );
}

/** One sideways-scrolling row of the strongest outliers (2x and up). */
function OutlierRow({ kind, title, href }: { kind: 'video' | 'short'; title: string; href: string }) {
  const [videos, setVideos] = useState<Video[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<Video | null>(null);
  useEffect(() => {
    const ctrl = new AbortController();
    api<{ videos: Video[] }>('GET', `/api/outliers?kind=${kind}&minScore=2`, undefined, ctrl.signal)
      .then((d) => setVideos(d.videos.slice(0, 12)), (e: Error) => { if (e.name !== 'AbortError') setError(e.message); });
    return () => ctrl.abort();
  }, [kind]);
  return (
    <section>
      <div className="section-head"><h2 className="label">{title}</h2><a href={href}>Show all</a></div>
      {error ? <p className="notice notice--error">Couldn't load outliers: {error}</p>
        : videos?.length === 0 ? <p className="hint">No outliers at 2x or more yet.</p>
        : (
          <ul className="row-scroll">
            {!videos ? <Skeletons count={5} className="mini-skeleton" li /> : videos.map((v) => (
              <li key={v.id}>
                <button className="mini-card" onClick={() => setOpen(v)}>
                  <span className="mini-thumb">
                    {v.thumbnail ? <img src={v.thumbnail} alt="" loading="lazy" /> : <span className="thumb" />}
                    <span className="mini-badge"><ScoreBadge score={v.outlierScore} /></span>
                  </span>
                  <span className="mini-title">{v.title}</span>
                  <span className="mini-meta">{n(v.views)} views • {ago(v.publishedAt)}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      {open && <VideoDialog video={open} onClose={() => setOpen(null)} />}
    </section>
  );
}

/** Channels tab before a search: tracked channels as 352 x 88 cards. Breakout comes later. */
function Channels() {
  const [list, setList] = useState<ChannelList | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<ChannelList>('GET', '/api/channels').then(setList, (e: Error) => setError(e.message)); }, []);
  return (
    <>
      <SubTabs items={['All', 'Breakout']} />
      <SoonChips chips={['Views', 'Subscribers', 'Published', 'Type', 'Language', 'Faceless', 'Avg. Views', 'Country', 'View Growth', 'Sub Growth']} right="Sort" />
      <p className="hint">Your tracked channels. Type a name in the search box above to find any channel on YouTube. {SEARCH_COST}</p>
      {error ? <p className="notice notice--error">Couldn't load channels: {error}</p>
        : list?.channels.length === 0 ? <ComingSoon icon={Search} title="No tracked channels yet" text="Type a channel's name in the search box above, then press Track." />
        : (
          <ul className="grid grid--channels">
            {!list ? <Skeletons count={9} className="card-channel" li /> : list.channels.map((c) => (
              <li key={c.id} className="ccard">
                {c.thumbnail ? <img src={c.thumbnail} alt="" width={56} height={56} /> : <span className="avatar avatar--56" />}
                <span className="ccard-text">
                  <a className="ccard-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">{c.title}</a>
                  <span className="meta">{c.views === null ? 'Stats unavailable' : `${c.subscribers === null ? 'Hidden' : n(c.subscribers)} subscribers · ${n(c.views)} views`}</span>
                </span>
                <span className="track-pill" title="Already a tracked competitor"><Users size={12} aria-hidden /> Tracked</span>
              </li>
            ))}
          </ul>
        )}
    </>
  );
}
