import { useEffect, useState } from 'react';
import { ArrowUpDown, Search, Users } from 'lucide-react';
import { api, type ChannelList } from './api.ts';
import { Outliers } from './Outliers.tsx';
import { TABS, type Tab } from './route.ts';
import { VideoDialog } from './VideoDialog.tsx';
import { ago, ComingSoon, n, ScoreBadge, Skeletons, type Video } from './video.tsx';

const LABELS: Record<Tab, string> = {
  'for-you': 'For You', keywords: 'Keywords', videos: 'Videos', shorts: 'Shorts', channels: 'Channels', thumbnails: 'Thumbnails',
};

/** Research page (LAYOUT.md 5): tab row with a 2 px accent line under the active tab. */
export function Research({ tab }: { tab: Tab }) {
  return (
    <div className="research">
      <nav className="tabs" aria-label="Research">
        {TABS.map((t) => (
          <a key={t} href={'#/research/' + t} className={'tab' + (t === tab ? ' on' : '')} aria-current={t === tab ? 'page' : undefined}>{LABELS[t]}</a>
        ))}
      </nav>
      {tab === 'for-you' ? <ForYou />
        : tab === 'keywords' ? <Keywords />
        : tab === 'channels' ? <Channels />
        : <Outliers key={tab} variant={tab} />}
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

const KEYWORD_COLUMNS = ['Keyword', 'Search volume', 'Competition', 'Overall', 'Number of words'];

function KeywordTable({ note }: { note: string }) {
  return (
    <table className="table table--kw">
      <thead>
        <tr><th className="col-check"><input type="checkbox" disabled aria-label="Select all" /></th>
          {KEYWORD_COLUMNS.map((c) => <th key={c}>{c}</th>)}<th aria-label="Actions" /></tr>
      </thead>
      <tbody><tr><td colSpan={7} className="hint">{note}</td></tr></tbody>
    </table>
  );
}

function Keywords() {
  return (
    <>
      <SubTabs items={['For you', 'Top Search Terms', 'Rising', 'Saved']} right="Manage" />
      <SoonChips chips={['Search volume', 'Competition', 'More filters']} right="Export" />
      <KeywordTable note="Keyword research arrives with ticket 08." />
    </>
  );
}

function ForYou() {
  return (
    <div className="stack">
      <section>
        <div className="section-head"><h2 className="label">Keywords for you</h2><a href="#/research/keywords">Show all</a></div>
        <KeywordTable note="Keyword ideas arrive with ticket 08." />
      </section>
      <OutlierRow kind="video" title="Outlier videos for you" href="#/research/videos" />
      <OutlierRow kind="short" title="Outlier Shorts for you" href="#/research/shorts" />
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

/** Channels tab: tracked channels as 352 x 88 cards for now; channel search and Breakout come later. */
function Channels() {
  const [list, setList] = useState<ChannelList | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { api<ChannelList>('GET', '/api/channels').then(setList, (e: Error) => setError(e.message)); }, []);
  return (
    <>
      <SubTabs items={['All', 'Breakout']} />
      <SoonChips chips={['Views', 'Subscribers', 'Published', 'Type', 'Language', 'Faceless', 'Avg. Views', 'Country', 'View Growth', 'Sub Growth']} right="Sort" />
      <p className="hint">Your tracked channels. Channel search and Breakout arrive with ticket 10.</p>
      {error ? <p className="notice notice--error">Couldn't load channels: {error}</p>
        : list?.channels.length === 0 ? <ComingSoon icon={Search} title="No tracked channels yet" text="Add competitors to see them here. Searching all of YouTube for channels arrives with ticket 10." />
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
