import { useEffect, useState } from 'react';
import { api, SEARCH_COST, type Me } from './api.ts';
import { DEFAULT_PERIOD } from '../../server/analytics-periods.ts';
import { BreakoutRow, ChannelsTab } from './ChannelCards.tsx';
import { FirstSteps } from './FirstSteps.tsx';
import { demandText, type ForYouList } from './ForYouKeywords.tsx';
import { DEMAND_LABEL } from './keyword-filters.ts';
import { Keywords } from './Keywords.tsx';
import { Outliers } from './Outliers.tsx';
import { TABS, type Tab } from './route.ts';
import { VideoDialog } from './VideoDialog.tsx';
import { ago, n, ScoreBadge, Skeletons, type Video } from './video.tsx';

const LABELS: Record<Tab, string> = {
  'for-you': 'For You', keywords: 'Keywords', videos: 'Videos', shorts: 'Shorts', channels: 'Channels', thumbnails: 'Thumbnails',
};

/** Research page (LAYOUT.md 5): tab row with a 2 px accent line under the active tab. */
export function Research({ tab, q, terms, similar, breakout, role }: { tab: Tab; q?: string; terms?: string[]; similar?: string; breakout?: boolean; role: Me['role'] | null }) {
  if (similar) return <div className="research"><Outliers key={similar} variant="thumbnails" similar={similar} /></div>;
  return (
    <div className="research">
      <nav className="tabs" aria-label="Research">
        {TABS.map((t) => (
          <a key={t} href={'#/research/' + t} className={'tab' + (t === tab ? ' on' : '')} aria-current={t === tab ? 'page' : undefined}>{LABELS[t]}</a>
        ))}
      </nav>
      {tab === 'for-you' ? <ForYou canTrack={role === 'owner'} />
        : tab === 'keywords' ? <Keywords q={q} terms={terms} role={role} />
        : tab === 'channels' ? <ChannelsTab q={q} breakout={breakout} canTrack={role === 'owner'} />
        : <Outliers key={tab + q} variant={tab} q={q} />}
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
                  <td><a href={'#/research/keywords?q=' + encodeURIComponent(r.key)} title={'Opens its scores. ' + SEARCH_COST}>{r.key}</a></td>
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

function ForYou({ canTrack }: { canTrack: boolean }) {
  return (
    <div className="stack">
      {canTrack && <FirstSteps />}
      <TopThree title="Keywords for you" href="#/research/keywords" columns={['Keyword', DEMAND_LABEL, 'Overall']}
        path="/api/keywords/for-you" rows={ideaCells} empty="Ideas appear after tonight's run. Open Keywords to run it now." />
      <OutlierRow kind="video" title="Outlier videos for you" href="#/research/videos" />
      <OutlierRow kind="short" title="Outlier Shorts for you" href="#/research/shorts" />
      <TopThree title="Top search terms" href="#/research/keywords?sub=top" columns={['Keyword', 'Views', 'Watch time']}
        path={'/api/keywords/top-search-terms?days=' + DEFAULT_PERIOD} rows={termCells} empty="No search terms yet. Open Top Search Terms to check the channel connection." />
      <BreakoutRow canTrack={canTrack} />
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
