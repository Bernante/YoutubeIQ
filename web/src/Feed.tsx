import { useEffect, useState, type ReactNode } from 'react';
import { CalendarRange, Check, Download, Flame, ListPlus, MessagesSquare, Search, TrendingUp, Trophy, Users, Waypoints, X, type LucideIcon } from 'lucide-react';
import type { Card, Feed as Data } from '../../server/feed.ts';
import type { Milestones } from '../../server/milestones.ts';
import { api, quotaChanged, SEARCH_COST } from './api.ts';
import { TrackButton, whyText } from './ChannelCards.tsx';
import { place, titleOf, VERDICTS, waitingOn, whyLatest } from './feed-text.ts';
import { FirstSteps } from './FirstSteps.tsx';
import { shownPercent } from './keyword-filters.ts';
import { moment } from './live-text.ts';
import { Bar } from './Milestones.tsx';
import { auditLink, commentsLink, competitorsLink, keywordLink, videoLink } from './route.ts';
import { shortNumber, vphText } from './score.ts';
import { useApi } from './use-api.ts';
import { ago, ScoreBadge } from './video.tsx';
import { VideoDialog } from './VideoDialog.tsx';
import { ViewsChart } from './ViewsChart.tsx';
import { longDay, n, savePicture } from './win.ts';

const FIRST = 20; // cards shown at once
const TOP_VIDEOS = 3; // with comments that wait, on their card
const KEPT = 'A card keeps the numbers of the moment it was made and leaves after 14 days.';
const Out = ({ id, children }: { id: string; children: string }) => <a className="feed-name" href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noreferrer">{children}</a>;

/** The dismissed card took the focus along: it goes to Undo, without scrolling. */
const focus = (button: HTMLButtonElement | null) => button?.focus({ preventScroll: true });

/** The home page: how my channel stands, how my latest video does, and cards about what happened, newest first. */
export function Feed() {
  const [feed, setFeed] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [last, setLast] = useState<Card | null>(null); // dismissed just now
  const [failed, setFailed] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const { data: miles, error: noMiles } = useApi<Milestones>('/api/milestones');
  const load = () => api<Data>('GET', '/api/feed').then((d) => {
    setFeed(d);
    setError(null);
    if (d.cards[0]) api('POST', '/api/feed/seen', { madeAt: d.cards[0].madeAt }).catch(() => {}); // the extension counts the ones after it
  }, (e: Error) => setError(e.message));
  useEffect(() => {
    let last = 0;
    const look = () => { if (Date.now() - last > 60_000) { last = Date.now(); void load(); } };
    look();
    addEventListener('focus', look); // this page stays open behind others, and the extension says there is something new
    return () => removeEventListener('focus', look);
  }, []);

  /** Takes `card` away, or brings it back. */
  async function dismiss(card: Card, away: boolean) {
    setFailed(null);
    try {
      await api(away ? 'POST' : 'DELETE', `/api/feed/cards/${card.id}/dismissed`, away ? {} : undefined);
      setLast(away ? card : null);
      await load();
    } catch (err) {
      setFailed((err as Error).message);
    }
  }
  const cards = feed?.cards ?? [];
  return (
    <div className="feed">
      <FirstSteps />
      {noMiles ? <p className="notice notice--error">Couldn't load your channel's numbers: {noMiles}</p> : <Counts kinds={miles?.kinds ?? null} />}
      {error && <p className="notice notice--error" role="alert">Couldn't load the Feed: {error}</p>}
      {!feed ? !error && <span className="skeleton feed-skeleton" aria-label="Loading" /> : (
        <>
          <Latest latest={feed.latest} />
          <section aria-labelledby="feed-cards">
            <div className="feed-title"><h2 id="feed-cards">What happened</h2></div>
            {last && <p className="notice feed-undo" role="status">"{titleOf(last)}" is gone. <button key={last.id} ref={focus} className="link-btn" onClick={() => dismiss(last, false)}>Undo</button></p>}
            {failed && <p className="notice notice--error" role="alert">{failed}</p>}
            <ul className="feed-cards">
              {(all ? cards : cards.slice(0, FIRST)).map((card) => <FeedCard key={card.id} card={card} dismiss={() => dismiss(card, true)} />)}
            </ul>
            {!all && cards.length > FIRST ? <button className="btn btn--ghost" onClick={() => setAll(true)}>Show {cards.length - FIRST} more</button> : (
              <div className="feed-end">
                <strong>{cards.length ? "You're all caught up" : 'No cards just now'}</strong>
                <p className="hint">New ones come by themselves: every hour when a competitor's video takes off, and once a day for the rest. {KEPT}</p>
                {miles && !miles.partner.connected && <p className="hint">Search terms, related videos and most milestones need your Google connection. <a href="#/channel-settings">Open Channel Settings</a></p>}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}

/** Subscribers and views, each on its way from the last milestone to the next. */
function Counts({ kinds }: { kinds: Milestones['kinds'] | null }) {
  const shown = kinds?.filter((k) => k.key === 'subscribers' || k.key === 'views');
  return (
    <div className="feed-counts">
      {!shown ? <><span className="skeleton feed-count" aria-label="Loading" /><span className="skeleton feed-count" aria-hidden /></> : shown.map(({ key, name, count, previous, next }) => (
        <a key={key} className="card feed-count" href="#/milestones" title="Open Milestones">
          <span className="label">{name}</span>
          <strong>{count === null ? '–' : n(count)}</strong>
          {count === null ? <span className="hint">YouTube shows no subscriber count for your channel.</span> : next !== null && (
            <>
              <Bar share={(count - previous) / (next - previous)} label={`${name}: from ${n(previous)} to ${n(next)}`} />
              <span className="audit-line hint"><span>{n(previous)}</span><span>Next: {n(next)}</span></span>
            </>
          )}
        </a>
      ))}
    </div>
  );
}

function Latest({ latest }: { latest: Data['latest'] }) {
  const { video, verdict } = latest, why = whyLatest(latest, moment);
  return (
    <section aria-labelledby="feed-latest">
      <div className="feed-title"><h2 id="feed-latest">Latest video</h2>{video && <span className="hint">Published {ago(video.publishedAt)}</span>}</div>
      <div className="card feed-latest">
        {video && <Video thumbnail={video.thumbnail} meta={`${n(video.views)} ${video.views === 1 ? 'view' : 'views'}, counted ${moment(video.checkedAt)}`}><a className="feed-name" href={videoLink(video.id)}>{video.title}</a></Video>}
        {(verdict === 'under' || verdict === 'average' || verdict === 'over') && (
          <div className={'feed-verdict feed-verdict--' + verdict}>
            <span className="feed-scale" aria-hidden><span style={{ left: `${place(latest.times)}%` }} /></span>
            <span className="feed-parts">{(['under', 'average', 'over'] as const).map((v) => <span key={v} className={v === verdict ? 'on' : undefined} aria-hidden={v !== verdict}>{VERDICTS[v]}</span>)}</span>
          </div>
        )}
        <p className={verdict && verdict !== 'early' ? 'hint' : 'feed-note'}>{why}</p>
      </div>
    </section>
  );
}

/** A picture with a video's title (`children`) and a line about it. */
function Video({ thumbnail, meta, children }: { thumbnail: string | null; meta: string; children: ReactNode }) {
  return (
    <div className="feed-video">
      {thumbnail ? <img src={thumbnail} alt="" loading="lazy" /> : <span className="thumb" />}
      <span>{children}<span className="hint">{meta}</span></span>
    </div>
  );
}

const ICONS: Record<Card['kind'], LucideIcon> = { breakout: Flame, competitors: Users, keyword: TrendingUp, details: ListPlus, terms: Search, related: Waypoints, milestone: Trophy, recap: CalendarRange, comments: MessagesSquare };

function FeedCard({ card, dismiss }: { card: Card; dismiss: () => void }) {
  const Icon = ICONS[card.kind], title = titleOf(card);
  return (
    <li className="card feed-card">
      <header>
        <Icon size={18} aria-hidden />
        <h3>{title}</h3>
        <span className="hint" title={moment(card.madeAt)}>{ago(card.madeAt)}</span>
        <button className="ccard-dismiss" onClick={dismiss} aria-label={`Dismiss: ${title}`} title="Dismiss"><X size={16} aria-hidden /></button>
      </header>
      <Body card={card} />
    </li>
  );
}

function Body({ card }: { card: Card }) {
  switch (card.kind) {
    case 'breakout': return <Breakout video={card.video} />;
    case 'competitors': return <Suggested channels={card.channels} />;
    case 'keyword': return <Keyword card={card} />;
    case 'details': return (
      <>
        <Video thumbnail={card.video.thumbnail} meta={card.fixes.map((f) => f.text).join(' · ')}><a className="feed-name" href={videoLink(card.video.id)}>{card.video.title}</a></Video>
        <p className="feed-links"><a href={videoLink(card.video.id)}>Open it in Optimize</a></p>
      </>
    );
    case 'terms': return (
      <>
        <ul className="feed-list">{card.terms.map((x) => <li key={x.term}><span>{x.term}</span><span className="hint">{n(x.views)} {x.views === 1 ? 'view' : 'views'} · {n(Math.round(x.minutes))} min watched</span></li>)}</ul>
        <p className="hint">YouTube searches that led to your videos in the last {card.days} days.</p>
        <p className="feed-links"><a href="#/research/keywords?sub=top">See all search terms</a></p>
      </>
    );
    case 'related': return (
      <>
        <ul className="feed-list">{card.videos.map((v) => <li key={v.id}><Video thumbnail={v.thumbnail} meta={v.channelTitle}><Out id={v.id}>{v.title}</Out></Video><span className="hint">{n(v.views)} {v.views === 1 ? 'view' : 'views'} to you</span></li>)}</ul>
        <p className="hint">YouTube showed your videos next to these in the last {card.days} days.</p>
        <p className="feed-links"><a href={auditLink({})}>See all traffic sources</a></p>
      </>
    );
    case 'milestone': return <Win card={card} />;
    case 'comments': {
      const videos = waitingOn(card), more = videos.length - TOP_VIDEOS;
      return (
        <>
          <ul className="feed-list">{videos.slice(0, TOP_VIDEOS).map((v) => (
            <li key={v.id}><Video thumbnail={v.thumbnail} meta={`${v.count} ${v.count === 1 ? 'comment' : 'comments'}${v.asks ? `, ${v.asks} with a question` : ''} · newest ${ago(v.newest)}`}><a className="feed-name" href={commentsLink({ video: v.id, unanswered: true })}>{v.title}</a></Video></li>
          ))}</ul>
          <p className="hint">{more > 0 && `And ${more} more ${more === 1 ? 'video' : 'videos'}. `}Comments of the last 14 days without a reply from your channel, looked at once a day.</p>
          <p className="feed-links"><a href={commentsLink({ unanswered: true })}>Open the unanswered comments</a></p>
        </>
      );
    }
    case 'recap': return (
      <>
        <div className="feed-tiles">
          {([['Views', card.views], ['Subscribers', card.subscribers], ['Videos', card.uploads]] as const).map(([name, x]) => (
            <div key={name} className="stat-tile"><span>{name}</span><strong>{x.now === null ? '–' : (x.now > 0 ? '+' : '') + n(x.now)}</strong>
              <span className="meta">{x.before === null ? 'no count from the week before' : `${n(x.before)} the week before${x.change === null ? '' : ` (${x.change > 0 ? '+' : ''}${n(x.change)}%)`}`}</span></div>
          ))}
        </div>
        <p className="hint">Between our own daily counts of your public numbers. From 1,000 subscribers on, YouTube rounds that count.</p>
        <p className="feed-links"><a href={auditLink({})}>Open Channel Audit</a></p>
      </>
    );
  }
}

function Breakout({ video }: { video: Extract<Card, { kind: 'breakout' }>['video'] }) {
  const [open, setOpen] = useState(false), vph = vphText(video.vph);
  return (
    <>
      <Video thumbnail={video.thumbnail} meta={[video.channelTitle, `${n(video.views)} views`, vph, `out ${ago(video.publishedAt)}`].filter(Boolean).join(' · ')}><button className="feed-name" onClick={() => setOpen(true)}>{video.title}</button></Video>
      <p className="feed-score"><ScoreBadge score={video.outlierScore} /> as many views as usual on its channel</p>
      <p className="feed-links"><button className="link-btn" onClick={() => setOpen(true)}>See its details</button><a href="#/research/videos">All outliers</a></p>
      {open && <VideoDialog video={video} onClose={() => setOpen(false)} />}
    </>
  );
}

function Suggested({ channels }: { channels: Extract<Card, { kind: 'competitors' }>['channels'] }) {
  const [tracked, setTracked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  async function track({ id, title }: { id: string; title: string }) {
    setError(null);
    try {
      await api('POST', '/api/channels', { input: id });
      setTracked((ids) => [...ids, id]);
    } catch (err) {
      setError(`Couldn't track ${title}: ${(err as Error).message}`);
    } finally {
      quotaChanged();
    }
  }
  return (
    <>
      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <ul className="feed-list">
        {channels.map((c) => (
          <li key={c.id}>
            {c.thumbnail ? <img className="feed-avatar" src={c.thumbnail} alt="" width={40} height={40} loading="lazy" referrerPolicy="no-referrer" /> : <span className="feed-avatar avatar" />}
            <span className="feed-channel">
              <a className="feed-name" href={`https://www.youtube.com/channel/${c.id}`} target="_blank" rel="noreferrer">{c.title}</a>
              <span className="hint">{c.subscribers === null ? 'Hidden' : shortNumber(c.subscribers)} subscribers · {whyText(c.why)}</span>
            </span>
            {c.tracked || tracked.includes(c.id) ? <span className="track-pill track-pill--on"><Check size={12} aria-hidden /> Tracked</span> : <TrackButton title={c.title} track={() => track(c)} />}
          </li>
        ))}
      </ul>
      <p className="feed-links"><a href={competitorsLink({})}>Open Competitors</a></p>
    </>
  );
}

function Keyword({ card }: { card: Extract<Card, { kind: 'keyword' }> }) {
  const points = card.history.flatMap((h) => (h.vph === null ? [] : [{ takenAt: h.day + 'T12:00:00Z', views: h.vph }]));
  return (
    <>
      <p className="feed-keyword">{card.keyword}</p>
      <div className="feed-tiles">
        <div className="stat-tile"><span>Overall score</span><strong>{card.score ? Math.round(card.score.overall) : '–'}</strong><span className="meta">of 100, our own</span></div>
        <div className="stat-tile"><span>Views per hour</span><strong>{card.vph === null ? '–' : n(card.vph)}</strong><span className="meta">its top 10 results</span></div>
        <div className="stat-tile"><span>Change</span><strong>{card.growth === null ? '–' : '+' + shownPercent(card.growth)}</strong><span className="meta">against 7 days before</span></div>
      </div>
      {points.length >= 2 && <ViewsChart snapshots={points} label="Views per hour" unit="views per hour" daily />}
      <p className="hint">Of the keywords you follow, this one's views per hour grew the most. They are our own counts, not a number of searches.</p>
      <p className="feed-links"><a href={keywordLink(card.keyword)} title={SEARCH_COST}>Open the keyword (1 search)</a></p>
    </>
  );
}

function Win({ card }: { card: Extract<Card, { kind: 'milestone' }> }) {
  const [said, setSaid] = useState('');
  const share = () => savePicture({ channel: card.channel, kind: card.metric, at: card.at, on: card.on }).then(
    () => setSaid('The picture was saved on this device. Nothing was posted.'), (err: Error) => setSaid(`The picture was not made: ${err.message}`));
  return (
    <>
      <p className="feed-note">{card.channel} got there on {longDay(card.on)}.</p>
      <p className="hint" role="status">{said}</p>
      <p className="feed-links"><button className="link-btn" onClick={share}><Download size={14} aria-hidden /> Share this win</button><a href="#/milestones">Open Milestones</a></p>
    </>
  );
}
