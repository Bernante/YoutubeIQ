import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Bot, CalendarDays, ChevronDown, ClipboardCheck, Clock, Compass, FileClock, FileText, Flame, GalleryHorizontal, Gauge, Lightbulb, LogOut, MessageSquarePlus, MessageSquareText, MessagesSquare, Plus, Puzzle, Rss, ScanSearch, Search, Settings as SettingsIcon, Settings2, Sparkles, Telescope, Trophy, Type, Users, type LucideIcon,
} from 'lucide-react';
import { api, SEARCH_COST, type Me } from './api.ts';
import { AccountSettings } from './AccountSettings.tsx';
import { AppsPage } from './Apps.tsx';
import { BestTime } from './BestTime.tsx';
import { Calendar } from './Calendar.tsx';
import { ChannelAnalysis } from './ChannelAnalysis.tsx';
import { ChannelAudit } from './ChannelAudit.tsx';
import { ChannelSettings, ConnectFirst } from './ChannelSettings.tsx';
import { Comments } from './Comments.tsx';
import { Competitors } from './Competitors.tsx';
import { Drafts } from './Drafts.tsx';
import { Coach } from './Coach.tsx';
import { CreateHub } from './CreateHub.tsx';
import { DailyIdeas } from './DailyIdeas.tsx';
import { ExtensionPage } from './Extension.tsx';
import { closeWithEscape } from './extension-link.ts';
import { Feed } from './Feed.tsx';
import { KeywordBox } from './KeywordBox.tsx';
import { LiveStats } from './LiveStats.tsx';
import { Milestones } from './Milestones.tsx';
import { MostViewed } from './MostViewed.tsx';
import { Optimize } from './Optimize.tsx';
import { FrameNotes } from './FrameNotes.tsx';
import { Reports } from './Reports.tsx';
import { Research } from './Research.tsx';
import { leaving, parseRoute, type Route, type Tab } from './route.ts';
import { ScriptWriter } from './ScriptWriter.tsx';
import { TitleGenerator } from './TitleGenerator.tsx';
import { useDismiss } from './use-dismiss.ts';
import { Year } from './Year.tsx';

type NavItem = { page: Route['page']; label: string; icon: LucideIcon };

const NAV: NavItem[] = [
  { page: 'chat', label: 'New Chat', icon: MessageSquarePlus },
  { page: 'feed', label: 'Feed', icon: Rss },
  { page: 'optimize', label: 'Optimize', icon: Sparkles },
  { page: 'research', label: 'Research', icon: Telescope },
  { page: 'milestones', label: 'Milestones', icon: Trophy },
];
const MORE: NavItem[] = [
  { page: 'create', label: 'Create', icon: Compass },
  { page: 'ideas', label: 'Daily Ideas', icon: Lightbulb },
  { page: 'title-generator', label: 'Title Generator', icon: Type },
  { page: 'script-writer', label: 'Script Writer', icon: FileText },
  { page: 'reports', label: 'Scheduled Reports', icon: FileClock },
  { page: 'reviews', label: 'Reviews', icon: MessageSquareText },
  { page: 'comments', label: 'Comments', icon: MessagesSquare },
  { page: 'calendar', label: 'Calendar', icon: CalendarDays },
  { page: 'best-time', label: 'Best Time to Post', icon: Clock },
  { page: 'audit', label: 'Channel Audit', icon: ClipboardCheck },
  { page: 'analysis', label: 'Channel Analysis', icon: ScanSearch },
  { page: 'year', label: 'Year in Review', icon: GalleryHorizontal },
  { page: 'competitors', label: 'Competitors', icon: Users },
  { page: 'most-viewed', label: 'Most Viewed', icon: Flame },
];
/** Opened from the account block at the bottom of the sidebar. */
const SETTINGS: NavItem = { page: 'settings', label: 'Account Settings', icon: SettingsIcon };
const CHANNEL_SETTINGS: NavItem = { page: 'channel-settings', label: 'Channel Settings', icon: Settings2 };
const APPS: NavItem = { page: 'apps', label: 'Claude & ChatGPT', icon: Bot };
const EXTENSION: NavItem = { page: 'extension', label: 'Chrome extension', icon: Puzzle };

/** Pages about my own channel: without one they show how to connect it. */
const MY_PAGES: Route['page'][] = ['chat', 'feed', 'optimize', 'milestones', 'calendar', 'comments', 'best-time', 'audit', 'analysis', 'year', 'competitors', 'create', 'ideas', 'title-generator', 'script-writer', 'reports', 'reviews'];

/** Who is signed in, their role and channel; null until the server answers. */
function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { api<Me>('GET', '/api/me').then(setMe, () => {}); }, []);
  return me;
}

/** On the server: who is signed in, and a way out. On the laptop (no sign-in) it shows nothing. */
function useRoute(): Route {
  const read = () => {
    const { route, redirect } = parseRoute(location.hash);
    if (redirect) history.replaceState(null, '', redirect); // old links (#/outliers, #/keywords) keep working
    return route;
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    let here = location.hash;
    const onHash = () => {
      if (leaving.allowed && !leaving.allowed()) return history.pushState(null, '', here);
      setRoute(read());
      here = location.hash;
    };
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  return route;
}

type Quota = { used: number; limit: number; resetsAt: string };
type Counters = { searches: Quota & { left: number }; units: Quota };

/** Today's YouTube searches left, on every page: the one limit that runs out. The units of everything else are in its title. */
function QuotaCounter() {
  const [counters, setCounters] = useState<Counters | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const read = (path: string) => fetch(path).then((r) => (r.ok ? r.json() : Promise.reject(r.status)));
    const load = () => Promise.all([read('/api/keywords/limit'), read('/api/quota')])
      .then(([searches, units]) => { setCounters({ searches, units }); setFailed(false); }, () => setFailed(true));
    load();
    const timer = setInterval(load, 60_000);
    addEventListener('quota-changed', load);
    return () => { clearInterval(timer); removeEventListener('quota-changed', load); };
  }, []);

  const fmt = (n: number) => n.toLocaleString('en-US');
  const text = failed ? 'Searches left: unavailable' : counters ? `${counters.searches.left} searches left today` : 'Loading…';
  const title = counters ? `Of ${counters.searches.limit} YouTube searches a day. Resets ${new Date(counters.searches.resetsAt).toLocaleString()}. Everything else today: ${fmt(counters.units.used)} of ${fmt(counters.units.limit)} units.` : undefined;
  return (
    <div className={'quota' + (failed ? ' quota--error' : '')} title={title} aria-live="polite">
      <Gauge size={16} aria-hidden />
      <span>{text}</span>
    </div>
  );
}

/** What the Research box searches for on each tab; For You and Keywords have the keyword box. */
const SEARCH_BOX: Partial<Record<Tab, { placeholder: string; title: string }>> = {
  videos: { placeholder: 'Find an outlier video...', title: SEARCH_COST },
  shorts: { placeholder: 'Discover a viral short...', title: SEARCH_COST },
  thumbnails: { placeholder: 'Search for a winning thumbnail...', title: SEARCH_COST },
  channels: { placeholder: 'Search for channels by name or topic', title: SEARCH_COST },
};

const initials = (title: string) => title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** The foot of the sidebar: who is signed in; it opens the account menu with the settings and my channel. */
function AccountRow({ me }: { me: Me | null }) {
  const mine = me?.channel;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(open, close, ref);
  const signOut = () => api('POST', '/api/logout', {}).finally(() => location.assign('/'));
  const role = me?.role === 'member' ? 'Member' : 'Owner';
  return (
    <div className="account-row" ref={ref}>
      <button className="account" aria-label="Open account menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        <SettingsIcon size={18} aria-hidden />
        {me && (
          <span className="account-text">
            <span className="account-email">{me.email ?? role}</span>
            <span className="account-role">{me.email ? role : 'No sign-in needed here'}</span>
          </span>
        )}
      </button>
      {open && (
        <div className="account-menu" role="menu">
          {[SETTINGS, CHANNEL_SETTINGS, APPS, EXTENSION].map((i) => <a key={i.page} role="menuitem" href={'#/' + i.page} onClick={close}><i.icon size={16} aria-hidden /><p>{i.label}</p></a>)}
          {me?.email && <button role="menuitem" onClick={signOut}><LogOut size={16} aria-hidden /><p>Log out</p></button>}
          {mine && (
            <a role="menuitem" className="menu-channel" href="#/channel-settings" onClick={close} title={mine.handle}>
              {mine.thumbnail ? <img src={mine.thumbnail} alt="" width={28} height={28} /> : <span className="account-avatar" aria-hidden>{initials(mine.title)}</span>}
              <p>{mine.title}</p>
            </a>
          )}
        </div>
      )}
    </div>
  );
}

function SearchBox({ tab, q, terms }: { tab: Tab; q?: string; terms?: string[] }) {
  const box = SEARCH_BOX[tab];
  if (!box) return <KeywordBox keywords={terms ?? (q ? [q] : [])} />;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const term = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    location.hash = `#/research/${tab}` + (term ? '?q=' + encodeURIComponent(term) : '');
  };
  return (
    <form className="search" role="search" onSubmit={submit} title={box.title}>
      <Search size={18} aria-hidden />
      <input key={tab + q} name="q" defaultValue={q} placeholder={box.placeholder} aria-label={box.placeholder} />
    </form>
  );
}

function NavLink({ item, route }: { item: NavItem; route: Route }) {
  const on = item.page === route.page;
  return (
    <a href={'#/' + item.page} className={'nav-item' + (on ? ' active' : '')} aria-current={on ? 'page' : undefined}
      aria-label={item.label} title={item.label}>
      <item.icon size={18} aria-hidden />
      <span>{item.label}</span>
    </a>
  );
}

export function App() {
  const route = useRoute();
  const me = useMe();
  const [moreOpen, setMoreOpen] = useState(true);
  useEffect(() => closeWithEscape(), []);
  const item = [...NAV, ...MORE, SETTINGS, CHANNEL_SETTINGS, APPS, EXTENSION].find((i) => i.page === route.page)!;

  return (
    <div className="shell">
      <div className="rail">
        <a className="rail-mark" href="#/feed" aria-label="youtubeIQ home">IQ</a>
        <a className="rail-btn" href="#/research/for-you" aria-label="New research" title="New research"><Plus size={18} aria-hidden /></a>
      </div>
      <nav className="sidebar" aria-label="Main">
        {NAV.map((i) => <NavLink key={i.page} item={i} route={route} />)}
        <a className="pill-btn" href="#/extension" aria-current={route.page === 'extension' ? 'page' : undefined}><Puzzle size={16} aria-hidden /> Install extension</a>
        <a className="pill-btn" href="#/apps" aria-current={route.page === 'apps' ? 'page' : undefined}><Bot size={16} aria-hidden /> Use youtubeIQ in Claude</a>
        <button className={'nav-group' + (moreOpen ? ' open' : '')} aria-expanded={moreOpen} aria-label="More tools"
          onClick={() => setMoreOpen(!moreOpen)}>
          <span>More tools</span> <ChevronDown size={16} aria-hidden />
        </button>
        {moreOpen && MORE.map((i) => <NavLink key={i.page} item={i} route={route} />)}
        <AccountRow me={me} />
      </nav>
      <div className="main">
        <header className="topbar">
          <h1>{item.label}</h1>
          {route.page === 'research' && <SearchBox tab={route.tab} q={route.q} terms={route.terms} />}
          <div id="topbar-tools" />
          <QuotaCounter />
        </header>
        {(!me || me.channel) && <LiveStats />}
        <main className="content">
          {me && !me.channel && (MY_PAGES.includes(route.page) || (route.page === 'research' && route.tab === 'for-you')) ? <ConnectFirst />
            : route.page === 'research' ? <Research tab={route.tab} q={route.q} terms={route.terms} similar={route.similar} breakout={route.breakout} role={me?.role ?? null} />
            : route.page === 'chat' ? me && <Coach chat={route.chat} project={route.project} mayAsk={me.role === 'owner'} />
            : route.page === 'feed' ? <Feed />
            : route.page === 'competitors' ? <Competitors add={route.add} versus={route.versus} />
            : route.page === 'most-viewed' ? <MostViewed />
            : route.page === 'calendar' ? <Calendar view={route.view} day={route.day} video={route.video} draft={route.draft} />
            : route.page === 'comments' ? me && <Comments video={route.video} view={route.kept} unanswered={route.unanswered} mayAsk={me.role === 'owner'} />
            : route.page === 'best-time' ? <BestTime />
            : route.page === 'milestones' ? <Milestones />
            : route.page === 'year' ? <Year />
            : route.page === 'audit' ? <ChannelAudit key={route.channel} channel={route.channel} video={route.video} />
            : route.page === 'analysis' ? me && <ChannelAnalysis mayAsk={me.role === 'owner'} />
            : route.page === 'optimize' && route.drafts ? <Drafts open={route.draft} />
            : route.page === 'optimize' ? <Optimize video={route.video} />
            : route.page === 'create' ? me && <CreateHub blueprint={route.blueprint} mayAsk={me.role === 'owner'} />
            : route.page === 'ideas' ? me && <DailyIdeas mayAsk={me.role === 'owner'} />
            : route.page === 'title-generator' ? me && <TitleGenerator key={route.remix ?? route.start?.idea} remix={route.remix} start={route.start} mayAsk={me.role === 'owner'} />
            : route.page === 'script-writer' ? me && <ScriptWriter script={route.script} start={route.start} mayAsk={me.role === 'owner'} />
            : route.page === 'reports' ? me && <Reports report={route.report} mayAsk={me.role === 'owner'} />
            : route.page === 'reviews' ? <FrameNotes review={route.review} />
            : route.page === 'settings' ? <AccountSettings me={me} />
            : route.page === 'apps' ? <AppsPage />
            : route.page === 'extension' ? <ExtensionPage />
            : <ChannelSettings />}
        </main>
      </div>
    </div>
  );
}
