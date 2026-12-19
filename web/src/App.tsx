import { useEffect, useState, type FormEvent } from 'react';
import {
  Bot, ChevronDown, Flame, Gauge, LogOut, MessageSquarePlus, Plus, Puzzle, Rss, Search, Settings as SettingsIcon, Sparkles, Telescope, Trophy, Users, type LucideIcon,
} from 'lucide-react';
import { api, type Me } from './api.ts';
import { SEARCH_COST } from './ChannelCards.tsx';
import { Competitors } from './Competitors.tsx';
import { MostViewed } from './MostViewed.tsx';
import { OUTLIER_COST } from './Outliers.tsx';
import { Research } from './Research.tsx';
import { Settings } from './Settings.tsx';
import { parseRoute, type Route, type Tab } from './route.ts';
import { ComingSoon } from './video.tsx';

type NavItem = { page: Route['page']; label: string; icon: LucideIcon; soon?: string };

const NAV: NavItem[] = [
  { page: 'chat', label: 'New Chat', icon: MessageSquarePlus, soon: 'The AI coach (A6) comes in a later ticket.' },
  { page: 'feed', label: 'Feed', icon: Rss, soon: 'The Feed arrives in Week 2 and then becomes the home page.' },
  { page: 'optimize', label: 'Optimize', icon: Sparkles, soon: 'Optimize (A16 + A8) comes in a later ticket.' },
  { page: 'research', label: 'Research', icon: Telescope },
  { page: 'race-to-4k', label: 'Race to 4K', icon: Trophy, soon: 'The YPP progress bar arrives in Week 2.' },
];
const MORE: NavItem[] = [
  { page: 'competitors', label: 'Competitors', icon: Users },
  { page: 'most-viewed', label: 'Most Viewed', icon: Flame },
];
/** Opened from the account block at the bottom of the sidebar, as in vidIQ. */
const SETTINGS: NavItem = { page: 'settings', label: 'Settings', icon: SettingsIcon };

/** Who is signed in and their role; null until the server answers. */
function useMe(): Me | null {
  const [me, setMe] = useState<Me | null>(null);
  useEffect(() => { api<Me>('GET', '/api/me').then(setMe, () => {}); }, []);
  return me;
}

/** On the server: who is signed in, and a way out. On the laptop (no sign-in) it shows nothing. */
function SignedIn({ me }: { me: Me | null }) {
  if (!me?.email) return null;
  const signOut = () => api('POST', '/api/logout', {}).finally(() => location.assign('/'));
  return (
    <div className="signed-in">
      <span className="faint" title={me.role === 'owner' ? 'Owner' : 'Member'}>{me.email}</span>
      <button className="icon-btn" onClick={signOut} aria-label="Sign out" title="Sign out"><LogOut size={16} aria-hidden /></button>
    </div>
  );
}

function useRoute(): Route {
  const read = () => {
    const { route, redirect } = parseRoute(location.hash);
    if (redirect) history.replaceState(null, '', redirect); // old links (#/outliers, #/keywords) keep working
    return route;
  };
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onHash = () => setRoute(read());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  return route;
}

type Quota = { used: number; limit: number; resetsAt: string };

function QuotaCounter() {
  const [quota, setQuota] = useState<Quota | null>(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const load = () =>
      fetch('/api/quota')
        .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
        .then((q: Quota) => { setQuota(q); setFailed(false); })
        .catch(() => setFailed(true));
    load();
    const timer = setInterval(load, 60_000);
    addEventListener('quota-changed', load);
    return () => { clearInterval(timer); removeEventListener('quota-changed', load); };
  }, []);

  const fmt = (n: number) => n.toLocaleString('en-US');
  const text = failed ? 'Quota unavailable' : quota ? `${fmt(quota.used)} / ${fmt(quota.limit)} units today` : 'Loading quota…';
  const title = quota ? `YouTube API quota. Resets ${new Date(quota.resetsAt).toLocaleString()}` : undefined;
  return (
    <div className={'quota' + (failed ? ' quota--error' : '')} title={title} aria-live="polite">
      <Gauge size={16} aria-hidden />
      <span>{text}</span>
    </div>
  );
}

/** What the Research box searches for on each tab (vidIQ's box follows the tab too); For You searches keywords. */
const SEARCH_BOX: Partial<Record<Tab, { placeholder: string; title: string }>> = {
  videos: { placeholder: 'Search for outlier videos on YouTube', title: OUTLIER_COST },
  shorts: { placeholder: 'Search for outlier Shorts on YouTube', title: OUTLIER_COST },
  thumbnails: { placeholder: 'Search for a winning thumbnail', title: OUTLIER_COST },
  channels: { placeholder: 'Search for channels by name', title: SEARCH_COST },
};
const KEYWORD_BOX = { placeholder: 'Search for a winning keyword', title: "A new keyword costs 100 YouTube units (1 of today's 50 searches); one searched in the last 24 hours is free." };

export type Credits = { connected: false } | { connected: true; plan: string | null; credits: number; of: number; used: number; limit: number };

/** vidIQ's sidebar line under the account (vidiq-data ticket 02), read every 30 s while the page is open, as vidIQ does. */
function CreditBalance() {
  const [credits, setCredits] = useState<Credits | null>(null);
  useEffect(() => {
    const load = () => fetch('/api/vidiq/credits')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setCredits, () => setCredits(null));
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);
  if (!credits?.connected) return null;
  const fmt = (n: number) => n.toLocaleString('en-US');
  return (
    <div className="credit-balance faint" title={`youtubeIQ used ${fmt(credits.used)} of its ${fmt(credits.limit)} vidIQ credits today (limit in Settings).`}>
      {credits.plan && <span className="block">{credits.plan}</span>}
      <span className="block">Credit balance: {fmt(credits.credits)} of {fmt(credits.of)} credits remaining</span>
    </div>
  );
}

function SearchBox({ tab, q }: { tab: Tab; q?: string }) {
  const box = SEARCH_BOX[tab] ?? KEYWORD_BOX;
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const term = String(new FormData(e.currentTarget).get('q') ?? '').trim();
    location.hash = `#/research/${SEARCH_BOX[tab] ? tab : 'keywords'}` + (term ? '?q=' + encodeURIComponent(term) : '');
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
  const item = [...NAV, ...MORE, SETTINGS].find((i) => i.page === route.page)!;

  return (
    <div className="shell">
      <div className="rail">
        <a className="rail-mark" href="#/research/videos" aria-label="youtubeIQ home">IQ</a>
        <a className="rail-btn" href="#/research/videos" aria-label="New research" title="New research"><Plus size={18} aria-hidden /></a>
      </div>
      <nav className="sidebar" aria-label="Main">
        {NAV.map((i) => <NavLink key={i.page} item={i} route={route} />)}
        <button className="pill-btn" disabled title="Coming in Week 3"><Puzzle size={16} aria-hidden /> Install extension</button>
        <button className="pill-btn" disabled title="Coming in Week 3"><Bot size={16} aria-hidden /> Use youtubeIQ in Claude</button>
        <button className={'nav-group' + (moreOpen ? ' open' : '')} aria-expanded={moreOpen} aria-label="More tools"
          onClick={() => setMoreOpen(!moreOpen)}>
          <span>More tools</span> <ChevronDown size={16} aria-hidden />
        </button>
        {moreOpen && MORE.map((i) => <NavLink key={i.page} item={i} route={route} />)}
        <a className="account" href="#/settings" title="Settings">
          <span className="account-avatar" aria-hidden>AD</span>
          <span><strong>Agent Desk</strong><span className="faint block">@agentdesklab</span></span>
        </a>
        <SignedIn me={me} />
        <CreditBalance />
      </nav>
      <div className="main">
        <header className="topbar">
          <h1>{item.label}</h1>
          {route.page === 'research' && <SearchBox tab={route.tab} q={route.q} />}
          <QuotaCounter />
        </header>
        <main className="content">
          {route.page === 'research' ? <Research tab={route.tab} q={route.q} role={me?.role ?? null} />
            : route.page === 'competitors' ? <Competitors role={me?.role ?? null} />
            : route.page === 'most-viewed' ? <MostViewed role={me?.role ?? null} />
            : route.page === 'settings' ? <Settings role={me?.role ?? null} />
            : <ComingSoon icon={item.icon} title={`${item.label}: coming soon`} text={item.soon!} />}
        </main>
      </div>
    </div>
  );
}
