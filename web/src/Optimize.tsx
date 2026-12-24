import { useEffect, useState } from 'react';
import { ArrowUpDown, RefreshCw, Search, Sparkles, Upload } from 'lucide-react';
import { DAILY_LIMIT } from '../../server/quota.ts';
import type { MyVideos } from '../../server/optimize.ts';
import { scoreTitle, TITLE_RULES } from '../../server/title-score.ts';
import { api, quotaChanged, type Me } from './api.ts';
import { firstTab, pickVideos, type Picked } from './my-videos.ts';
import { draftLink, DRAFTS_LINK, videoLink } from './route.ts';
import { shortNumber } from './score.ts';
import { useApi } from './use-api.ts';
import { ago, length, Skeletons } from './video.tsx';
import { VideoDrawer } from './VideoDrawer.tsx';

type MyVideo = MyVideos['videos'][number];

const TABS: [Picked['tab'], string][] = [['long', 'Videos'], ['short', 'Shorts']];
const SHOW: [Picked['show'], string, string][] = [['all', 'All', 'Every video'], ['public', 'Public', 'Everybody can see them'], ['drafts', 'Not public', 'Private, unlisted and scheduled']];
const SORTS: [Picked['sort'], string][] = [['newest', 'Newest first'], ['views', 'Most views'], ['score', 'Lowest title score']];
const VISIBILITY = { public: null, unlisted: 'Unlisted', private: 'Private', scheduled: 'Scheduled' };
const LIST = '/api/optimize/videos';
/** Without a search phrase: this list doesn't know which one a title aims for. */
const RULES = TITLE_RULES.filter((r) => r.rule !== 'phrase');

/** Optimize: every video of my channel with its scores, to see which to fix first. `video`: the one open in the drawer. */
export function Optimize({ role, video: openId }: { role: Me['role'] | null; video?: string }) {
  const first = useApi<MyVideos>(LIST);
  const [list, setList] = useState<MyVideos | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const [tab, setTab] = useState<Picked['tab'] | null>(null);
  const [rest, setRest] = useState<Omit<Picked, 'tab'>>({ show: 'all', sort: 'newest', q: '' });
  useEffect(() => { if (first.data) { setList(first.data); quotaChanged(); } }, [first.data]);

  const picked: Picked = { tab: tab ?? firstTab(list?.videos ?? []), ...rest };
  const videos = list && pickVideos(list.videos, picked);

  /** One change at a time, so a refresh can't undo a move on the page. */
  async function change(work: () => Promise<void>) {
    setBusy(true);
    setFailed(null);
    try { await work(); } catch (err) { setFailed((err as Error).message); }
    setBusy(false);
  }
  const refresh = () => change(async () => {
    try { setList(await api<MyVideos>('POST', LIST + '/refresh', {})); } finally { quotaChanged(); }
  });
  const move = (video: MyVideo) => change(async () => {
    const { id, type } = await api<Pick<MyVideo, 'id' | 'type'>>('POST', `${LIST}/${video.id}/type`, { type: video.type === 'long' ? 'short' : 'long' });
    setTab(picked.tab); // stay here, also when this was the last long video
    setList((l) => l && { ...l, videos: l.videos.map((v) => (v.id === id ? { ...v, type } : v)) });
  });

  const retitle = (id: string, title: string) => setList((l) => l && { ...l, videos: l.videos.map((v) => (v.id === id ? { ...v, title, titleScore: scoreTitle(title) } : v)) });
  const drawer = openId && <VideoDrawer key={openId} id={openId} role={role} onTitle={(title) => retitle(openId, title)} onClose={() => { location.hash = '#/optimize'; }} />;

  if (first.error) return <>{drawer}<p className="notice notice--error" role="alert">Couldn't load your videos: {first.error}</p></>;
  return (
    <div className="optimize">
      {drawer}
      <div className="optimize-bar">
        <div className="segmented" role="group" aria-label="Kind of video">
          {TABS.map(([k, label]) => <button key={k} className={picked.tab === k ? 'on' : ''} aria-pressed={picked.tab === k} onClick={() => setTab(k)}>{label}{list && ` ${list.videos.filter((v) => v.type === k).length}`}</button>)}
          <a href={DRAFTS_LINK}>Drafts</a>
        </div>
        <div className="segmented" role="group" aria-label="Who can see it">
          {SHOW.map(([k, label, title]) => <button key={k} className={picked.show === k ? 'on' : ''} aria-pressed={picked.show === k} title={title} onClick={() => setRest({ ...rest, show: k })}>{label}</button>)}
        </div>
      </div>
      <div className="optimize-bar">
        <label className="mv-search">
          <Search size={18} aria-hidden />
          <input type="search" value={rest.q} onChange={(e) => setRest({ ...rest, q: e.target.value })} placeholder="Search your titles" aria-label="Search your titles" />
        </label>
        <label className="chip chip--outline">
          <ArrowUpDown size={14} aria-hidden /> Sort by:
          <select value={rest.sort} onChange={(e) => setRest({ ...rest, sort: e.target.value as Picked['sort'] })} aria-label="Sort by">
            {SORTS.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
          </select>
        </label>
        <button className="btn btn--ghost" disabled={!list || busy} onClick={refresh}><RefreshCw size={16} aria-hidden /> Refresh</button>
        {role === 'owner' && <a className="btn btn--primary" href={draftLink('new')}><Upload size={16} aria-hidden /> Upload</a>}
      </div>
      {list && (
        <p className="hint optimize-cost" role="status">
          Updated {ago(list.updatedAt)}, and once a day by itself. Refresh costs {list.units} of today's {DAILY_LIMIT.toLocaleString('en-US')} YouTube units (2 for every 50 videos), opening a video 1.
        </p>
      )}
      {failed && <p className="notice notice--error" role="alert">{failed}</p>}
      {list?.missing && <p className="notice">{list.missing} {role === 'owner' && <a href="#/channel-settings">Open Channel Settings</a>}</p>}
      {!videos ? <ul className="my-grid" aria-busy><Skeletons count={8} className="my-skeleton" li /></ul>
        : videos.length === 0 ? <div className="empty"><Sparkles size={32} aria-hidden /><p>{emptyText(list!, picked)}</p></div>
        : <ul className={'my-grid' + (busy ? ' is-loading' : '')} aria-busy={busy}>{videos.map((v) => <MyCard key={v.id} video={v} onMove={role === 'owner' ? () => move(v) : null} busy={busy} />)}</ul>}
      <section className="card">
        <div className="card-head"><h2>How titles are scored</h2></div>
        <ul className="score-rules">{RULES.map((r) => <li key={r.rule}><strong>{r.of} points</strong> {r.text}</li>)}</ul>
        <p className="hint">The points, shown as 0 to 100. This is youtubeIQ's own checklist, not a forecast of views. Click a video's score to see its points.</p>
      </section>
    </div>
  );
}

function emptyText(list: MyVideos, { tab, show, q }: Picked): string {
  const kind = tab === 'short' ? 'Shorts' : 'videos';
  if (q.trim()) return `None of these ${kind} has "${q.trim()}" in its title.`;
  if (show === 'drafts') return list.missing ? 'Videos that are not public need the wider Google permission.' : `No private, unlisted or scheduled ${kind}.`;
  return show === 'public' ? `No public ${kind} yet.` : `No ${kind} on your channel yet.`;
}

const when = (iso: string) => new Date(iso).toLocaleString(undefined, { timeZone: 'Asia/Manila', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });

function MyCard({ video: v, onMove, busy }: { video: MyVideo; onMove: (() => void) | null; busy: boolean }) {
  const href = videoLink(v.id);
  const { score, rules } = v.titleScore;
  const other = v.type === 'long' ? 'Shorts' : 'Videos';
  return (
    <li>
      <span className="top-thumb">
        <a href={href} aria-hidden tabIndex={-1}>{v.thumbnail && <img src={v.thumbnail} alt="" loading="lazy" />}</a>
        {VISIBILITY[v.visibility] && <span className="vcard-corner"><span className="kind-chip">{VISIBILITY[v.visibility]}</span></span>}
        {v.durationSec > 0 && <span className="vcard-len">{length(v.durationSec)}</span>}
      </span>
      <details className="my-scores">
        <summary title="Show the points">
          <span className="score-chip">Title {score}</span>
          <span className="score-chip score-chip--none" title="Thumbnails have no score yet">Thumbnail {v.thumbnailScore ?? '-'}</span>
        </summary>
        <ul className="score-rules">{rules.map((r) => <li key={r.rule}><strong>{r.points} of {r.of}</strong> {r.why}</li>)}</ul>
      </details>
      <a href={href} className="my-title">{v.title}</a>
      <span className="my-line">
        <span>{v.visibility === 'scheduled' && v.publishAt ? `Scheduled for ${when(v.publishAt)}` : `${shortNumber(v.views)} views · ${ago(v.publishedAt)}`}</span>
        {onMove && <button className="link-btn" disabled={busy} onClick={onMove} aria-label={`Move to ${other}: ${v.title}`}>Move to {other}</button>}
      </span>
    </li>
  );
}
