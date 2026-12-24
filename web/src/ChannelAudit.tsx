import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { RefreshCw, Search } from 'lucide-react';
import type { ChannelAudit as Audit, Compared } from '../../server/channel-audit.ts';
import { DAILY_LIMIT } from '../../server/quota.ts';
import { api, quotaChanged, type Me } from './api.ts';
import { auditLink } from './route.ts';
import { ago, length } from './video.tsx';
import { n, VideoDrawer } from './VideoDrawer.tsx';

const FIRST = 10; // videos to improve shown at once
const day = (iso: string) => new Date(iso + 'T00:00Z').toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric' });

/** YouTube's names of traffic sources, in words. */
const SOURCES: Record<string, string> = {
  ADVERTISING: 'Ads', ANNOTATION: 'Annotations', CAMPAIGN_CARD: 'Campaign cards', END_SCREEN: 'End screens', EXT_URL: 'Other websites and apps', HASHTAGS: 'Hashtag pages', LIVE_REDIRECT: 'Live redirects',
  NO_LINK_EMBEDDED: 'Embedded on other websites', NO_LINK_OTHER: 'Direct or unknown', NOTIFICATION: 'Notifications', PLAYLIST: 'Playlists', PRODUCT_PAGE: 'Product pages', PROMOTED: 'YouTube promotions',
  RELATED_VIDEO: 'Suggested videos', SHORTS: 'Shorts feed', SHORTS_CONTENT_LINKS: 'Links in Shorts', SOUND_PAGE: 'Sound pages', SUBSCRIBER: 'Home page and subscriptions', VIDEO_REMIXES: 'Remixes',
  WATCH_WITH: 'Watch With', YT_CHANNEL: 'Channel pages', YT_OTHER_PAGE: 'Other YouTube pages', YT_SEARCH: 'YouTube search',
};

/** Channel Audit: my channel's score, quick wins, the last 28 days and what to improve; or the public part of any `channel`. */
export function ChannelAudit({ role, channel, video }: { role: Me['role'] | null; channel?: string; video?: string }) {
  const [audit, setAudit] = useState<Audit | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (fresh = false) => {
    setBusy(true);
    setFailed(null);
    try {
      setAudit(await (fresh ? api<Audit>('POST', '/api/audit/refresh', { channel }) : api<Audit>('GET', '/api/audit' + (channel ? '?channel=' + encodeURIComponent(channel) : ''))));
    } catch (err) { setFailed((err as Error).message); }
    setBusy(false);
    quotaChanged();
  }, [channel]);
  const drawer = Boolean(video);
  useEffect(() => { if (!drawer || !audit) load(); }, [load, drawer]); // again when the drawer closes: a change may be published

  const check = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    location.hash = auditLink({ channel: String(new FormData(e.currentTarget).get('channel') ?? '').trim() });
  };
  return (
    <div className="audit">
      {video && <VideoDrawer key={video} id={video} role={role} onTitle={() => {}} onClose={() => { location.hash = auditLink({}); }} />}
      <form className="optimize-bar" role="search" onSubmit={check}>
        <label className="mv-search">
          <Search size={18} aria-hidden />
          <input name="channel" defaultValue={channel} placeholder="Check any public channel: @handle, link or channel ID" aria-label="Channel to check" />
        </label>
        <button className="btn btn--primary">Check</button>
        {channel && <a className="btn btn--ghost" href={auditLink({})}>My channel</a>}
        <button type="button" className="btn btn--ghost" disabled={busy} onClick={() => load(true)}><RefreshCw size={16} aria-hidden /> Refresh</button>
      </form>
      {audit && <p className="hint" role="status">
        Updated {ago(audit.updatedAt)}. Checking a channel costs {audit.units} of today's {n(DAILY_LIMIT)} YouTube units and is free again for 24 hours. Only public videos count, the 50 newest at most.
      </p>}
      {failed && <p className="notice notice--error" role="alert">Couldn't check this channel: {failed}</p>}
      {!audit ? !failed && <span className="skeleton audit-skeleton" aria-label="Loading" /> : (
        <div className={'audit-parts' + (busy ? ' is-loading' : '')} aria-busy={busy}>
          <Score audit={audit} />
          <Wins audit={audit} />
          <Videos audit={audit} />
          {audit.last28 ? <Last28 last28={audit.last28} role={role} /> : <p className="notice">{audit.missing}</p>}
        </div>
      )}
    </div>
  );
}

function Score({ audit: { channel, score, scoreNote, categories } }: { audit: Audit }) {
  const stats = [
    ['Subscribers', channel.subscribers === null ? 'Hidden' : n(channel.subscribers)], ['Total views', n(channel.views)],
    ['Videos', n(channel.videoCount)], ['Last video', channel.lastVideoAt ? ago(channel.lastVideoAt) : 'None yet'],
  ];
  return (
    <section className="card">
      <div className="audit-head">
        <span className={'audit-score' + (score === null ? ' audit-score--none' : '')}><strong>{score ?? '–'}</strong><span>{score === null ? 'no score yet' : 'out of 100'}</span></span>
        <div>
          <h2 className="audit-channel">{channel.thumbnail && <img src={channel.thumbnail} alt="" width={32} height={32} />}{channel.title}</h2>
          <p className="hint">{channel.handle} · {scoreNote} This is youtubeIQ's own checklist, not a forecast.</p>
        </div>
        <dl className="audit-stats">{stats.map(([name, value]) => <div key={name}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>
      </div>
      <ul className="audit-categories">
        {categories.map((c) => (
          <li key={c.key}>
            <span className="audit-line"><strong>{c.name}</strong><span>{c.points === null ? 'Not judged' : `${c.points} of ${c.of}`}</span></span>
            {c.points !== null && <span className="audit-bar" aria-hidden><span style={{ width: `${(100 * c.points) / c.of}%` }} /></span>}
            <span>{c.number ?? c.note}</span>
            <span className="hint">{c.rule}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Wins({ audit: { wins, checked, score } }: { audit: Audit }) {
  if (!checked) return null;
  return (
    <section className="card">
      <div className="card-head"><h2>Quick wins</h2></div>
      {wins.length === 0 ? <p>Nothing quick left: the newest videos pass every check, and the last one is fresh.</p> : (
        <ol className="audit-wins">
          {wins.map((w) => <li key={w.kind}><span>{w.text}</span>{score !== null && <strong>{w.gain < 1 ? 'less than 1 point' : `about +${w.gain} ${w.gain === 1 ? 'point' : 'points'}`}</strong>}</li>)}
        </ol>
      )}
    </section>
  );
}

function Videos({ audit: { videos, checked, retentionNote, channel } }: { audit: Audit }) {
  const [all, setAll] = useState(false);
  return (
    <section className="card">
      <div className="card-head"><h2>Videos to improve</h2><span className="hint">{videos.length} of {checked} checked</span></div>
      {retentionNote && <p className="hint">{retentionNote}</p>}
      {videos.length === 0 && <p>{checked ? 'Every video checked passes.' : 'There is no public video yet.'}</p>}
      <ul className="audit-videos">
        {(all ? videos : videos.slice(0, FIRST)).map((v) => (
          <li key={v.id}>
            {v.thumbnail && <img src={v.thumbnail} alt="" width={96} height={54} loading="lazy" />}
            <span>
              <a href={channel.isMine ? auditLink({ video: v.id }) : 'https://www.youtube.com/watch?v=' + v.id} {...(!channel.isMine && { target: '_blank', rel: 'noreferrer' })}>{v.title}</a>
              <small>{v.type === 'short' ? 'Short' : 'Video'} · {n(v.views)} views · {ago(v.publishedAt)}</small>
              <span className="audit-fixes">{v.fixes.map((f) => <span key={f.kind} className="score-chip">{f.text}</span>)}</span>
            </span>
          </li>
        ))}
      </ul>
      {!all && videos.length > FIRST && <button className="btn btn--ghost" onClick={() => setAll(true)}>Show all {videos.length}</button>}
    </section>
  );
}

const minutes = (x: number) => (x < 600 ? `${n(x)} min` : `${n(Math.round(x / 60))} hours`);
const seconds = (x: number) => length(Math.round(x));

type Row = { name: string; value: Compared; show?: (x: number) => string; /** More of it is worse. */ bad?: boolean; /** Already a percentage: the change is shown in points. */ points?: boolean };

/** `none`: what stands where there is no number. */
function Table({ title, rows, none = 'None' }: { title: string; rows: Row[]; none?: string }) {
  return (
    <table className="table">
      <thead><tr><th>{title}</th><th className="num">Last 28 days</th><th className="num">28 before</th><th className="num">Change</th></tr></thead>
      <tbody>
        {rows.map(({ name, value: { now, before, change }, show = n, bad, points }) => (
          <tr key={name}>
            <td>{name}</td>
            {[now, before].map((x, i) => <td key={i} className="num">{x === null ? <span className="hint">{none}</span> : show(x)}</td>)}
            <td className="num">{change === null ? '–' : <span className={change === 0 ? undefined : (change > 0) !== Boolean(bad) ? 'gain' : 'loss'}>{change > 0 ? '+' : ''}{points ? `${n(Math.round((now! - before!) * 10) / 10)} points` : `${n(change)}%`}</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One report, or why it isn't there. */
const Failed = ({ what, error }: { what: string; error: string }) => <p className="notice notice--error">No {what} just now: {error}</p>;

function Last28({ last28, role }: { last28: NonNullable<Audit['last28']>; role: Me['role'] | null }) {
  const head = <div className="card-head"><h2>Last 28 days against the 28 before</h2></div>;
  if (!last28.connected) {
    return (
      <section className="card">
        {head}
        <p>{last28.reconnect ? 'The Google connection of your channel no longer works.' : 'Your channel is not connected to Google.'} Views, watch time, subscribers, retention, traffic sources, search terms, end screens and cards come from there.</p>
        {role === 'owner' ? <a className="btn btn--primary" href="#/channel-settings">Open Channel Settings</a> : <p className="hint">Only the owner can connect the channel.</p>}
      </section>
    );
  }
  if ('error' in last28) return <section className="card">{head}<Failed what="numbers" error={last28.error} /></section>;
  const { numbers, traffic, searches, cards, endScreens } = last28;
  return (
    <section className="card audit-28">
      {head}
      <p className="hint">{day(last28.start)} to {day(last28.end)}, against {day(last28.beforeStart)} to {day(last28.beforeEnd)}: the last days YouTube Analytics has counted, in its Pacific time. Read {ago(last28.updatedAt)}. A dash under Change: fewer than 10 before, or only one of the two periods has a number.</p>
      {last28.notice && <p className="notice">{last28.notice}</p>}
      {numbers && <Table title="Your channel" rows={[
        { name: 'Views', value: numbers.views }, { name: 'Watch time', value: numbers.minutes, show: minutes },
        { name: 'Subscribers gained', value: numbers.subscribersGained }, { name: 'Subscribers lost', value: numbers.subscribersLost, bad: true },
        { name: 'Retention: average part watched', value: numbers.averageViewPercentage, show: (x) => `${x}%`, points: true }, { name: 'Retention: average time watched', value: numbers.averageViewDuration, show: seconds },
      ]} />}
      {'error' in traffic ? <Failed what="traffic sources" error={traffic.error} />
        : traffic.rows.length > 0 && <Table title="Views by traffic source" rows={traffic.rows.map((r) => ({ name: SOURCES[r.name] ?? r.name, value: r }))} />}
      {'error' in searches ? <Failed what="search terms" error={searches.error} />
        : searches.rows.length === 0 ? <p>Top search terms: YouTube names none in these 56 days.</p>
        : <><Table title="Views by search term" none="Not listed" rows={searches.rows.slice(0, 10).map((r) => ({ name: r.name, value: r }))} /><p className="hint">YouTube lists the 25 strongest terms of each period, and leaves out rare ones.</p></>}
      {'error' in cards ? <Failed what="card numbers" error={cards.error} />
        : cards.shown.now === null && cards.shown.before === null ? <p>Cards: none was shown to a viewer in these 56 days, so there are no clicks to count.</p>
        : <Table title="Cards" none="No card shown" rows={[{ name: 'Card clicks', value: cards.clicks }, { name: 'Times a card was shown', value: cards.shown }]} />}
      {'error' in endScreens ? <Failed what="end screen numbers" error={endScreens.error} />
        : <><Table title="End screens" rows={[{ name: 'Views from end screens', value: endScreens.views }]} /><p className="hint">{endScreens.note}</p></>}
    </section>
  );
}
