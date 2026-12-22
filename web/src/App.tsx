import { useCallback, useEffect, useRef, useState, type FormEvent, type RefObject } from 'react';
import {
  Bot, ChevronDown, GraduationCap, Rocket, UserRoundCheck, CircleHelp, Flame, Languages, Moon, PanelLeft, Settings2, Star, Gauge, LogOut, MessageSquarePlus, Plus, Puzzle, Rss, Search, Settings as SettingsIcon, Sparkles, Telescope, Trophy, Users, type LucideIcon,
} from 'lucide-react';
import { api, SEARCH_COST, type Me } from './api.ts';
import { AccountSettings } from './AccountSettings.tsx';
import { Affiliates } from './Affiliates.tsx';
import { AFFILIATE_ICON, MCP_ICON } from './vidiq-icons.ts';
import { Coaches } from './Coaches.tsx';
import { Competitors } from './Competitors.tsx';
import { BackToLearn, Learn } from './Learn.tsx';
import { MostViewed } from './MostViewed.tsx';
import { Plans } from './Plans.tsx';
import { Subscribers } from './Subscribers.tsx';
import { Research } from './Research.tsx';
import { AddChannelDialog, ChannelSettings, channelLimit } from './ChannelSettings.tsx';
import { parseRoute, type Route, type Tab } from './route.ts';
import { ComingSoon } from './video.tsx';

type NavItem = { page: Route['page']; label: string; icon: LucideIcon; soon?: string };

const NAV: NavItem[] = [
  { page: 'chat', label: 'New Chat', icon: MessageSquarePlus, soon: 'The AI coach (A6) comes in a later ticket.' },
  { page: 'feed', label: 'Feed', icon: Rss, soon: 'The Feed arrives in Week 2 and then becomes the home page.' },
  { page: 'optimize', label: 'Optimize', icon: Sparkles, soon: 'Optimize (A16 + A8) comes in a later ticket.' },
  { page: 'research', label: 'Research', icon: Telescope },
  { page: 'race-to-4k', label: 'Race to 4K', icon: Trophy, soon: 'The YPP progress bar arrives in Week 2.' },
  { page: 'plans', label: 'Upgrade', icon: Rocket },
];
const MORE: NavItem[] = [
  { page: 'competitors', label: 'Competitors', icon: Users },
  { page: 'most-viewed', label: 'Most Viewed', icon: Flame },
  { page: 'learn', label: 'Learn', icon: GraduationCap },
  { page: 'subscribers', label: 'Subscribers', icon: UserRoundCheck },
];
/** Opened from the account block at the bottom of the sidebar, as in vidIQ. */
const SETTINGS: NavItem = { page: 'settings', label: 'Account Settings', icon: SettingsIcon };
const CHANNEL_SETTINGS: NavItem = { page: 'channel-settings', label: 'Channel Settings', icon: Settings2 };

/** Opened from links, not from the sidebar; its title is for screen readers only, as vidIQ shows none. */
const COACHES: NavItem = { page: 'coach-matching', label: 'Coaches', icon: Users };
const AFFILIATES: NavItem = { page: 'affiliates', label: 'Affiliate Center', icon: Users };
/** vidIQ shows no title on these; screen readers still get one. */
const UNTITLED = [COACHES, SETTINGS, AFFILIATES];

/** Who is signed in and their role; null until the server answers. */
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
    const onHash = () => setRoute(read());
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

/** What the Research box searches for on each tab (vidIQ's box follows the tab too); For You searches keywords. */
const SEARCH_BOX: Partial<Record<Tab, { placeholder: string; title: string }>> = {
  videos: { placeholder: 'Find an outlier video...', title: SEARCH_COST },
  shorts: { placeholder: 'Discover a viral short...', title: SEARCH_COST },
  thumbnails: { placeholder: 'Search for a winning thumbnail...', title: SEARCH_COST },
  channels: { placeholder: 'Search for channels by name or topic', title: SEARCH_COST },
};
const KEYWORD_BOX = { placeholder: 'Search for a winning keyword', title: SEARCH_COST };

export type Credits = { connected: false } | {
  connected: true; plan: string | null; credits: number; of: number; monthly: number; addOn: number; monthlyMax: number;
  monthlyResetsAt: string | null; used: number; limit: number;
};
type Balance = Extract<Credits, { connected: true }>;

const fmt = (n: number) => n.toLocaleString('en-US');
/** vidIQ's two credit buckets, in vidIQ's order: add-on (bonus) credits first, then the monthly ones. */
const buckets = (c: Balance) => [{ n: c.addOn, cls: 'add-on' }, { n: c.monthly, cls: 'monthly' }];

/** The credit balance, read every 30 s while the page is open, as vidIQ does (vidiq-data ticket 02). */
function useCredits() {
  const [credits, setCredits] = useState<Credits | null>(null);
  useEffect(() => {
    const load = () => fetch('/api/vidiq/credits')
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(setCredits, () => setCredits(null));
    load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, []);
  return credits?.connected ? credits : null;
}

type VidiqAccount = { connected: boolean; email?: string | null; channels?: { id: string; title: string; handle: string; thumbnail: string | null }[] };

/** The connected vidIQ account (email and its YouTube channels), as vidIQ's own account row shows it. */
function useVidiqAccount() {
  const [account, setAccount] = useState<VidiqAccount | null>(null);
  useEffect(() => { api<VidiqAccount>('GET', '/api/vidiq').then(setAccount, () => setAccount(null)); }, []);
  return account?.connected ? account : null;
}

const initials = (title: string) => title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('');

/** Closes an open menu or popover on Escape or a click outside `ref`. */
function useDismiss(open: boolean, close: () => void, ref: RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close(); };
    addEventListener('mousedown', away);
    addEventListener('keydown', esc);
    return () => { removeEventListener('mousedown', away); removeEventListener('keydown', esc); };
  }, [open, close, ref]);
}

/** vidIQ's 30 px credit ring: one arc per bucket, counter-clockwise from the top, 2 px apart (measured live 2026-12-19). */
function CreditRing({ c }: { c: Balance }) {
  const r = 14.125, round = 2 * Math.PI * r;
  let start = 0;
  return (
    <svg className="credit-ring-svg" width="30" height="30" viewBox="0 0 30 30" aria-hidden>
      <circle className="credit-ring-track" cx="15" cy="15" r={r} fill="none" stroke="currentColor" strokeWidth="1.75" />
      {buckets(c).map(({ n, cls }) => {
        const full = c.of ? (n / c.of) * round : 0, dash = Math.max(full - 2, 0), offset = start + dash;
        start += full;
        return <circle key={cls} className={'credit-' + cls} cx="15" cy="15" r={r} fill="none" stroke="currentColor" strokeWidth="1.75"
          strokeDasharray={`${dash} ${round - dash}`} strokeDashoffset={offset} strokeLinecap="round" />;
      })}
    </svg>
  );
}

/** vidIQ's credit popover: remaining credits, the monthly reset, a bar from 0 to the total, and Upgrade. */
function CreditPopover({ c }: { c: Balance }) {
  const resets = c.monthlyResetsAt ? new Date(c.monthlyResetsAt) : null;
  return (
    <div className="credit-pop" role="dialog" aria-label="Credits">
      <div className="credit-pop-body">
        <div className="credit-pop-head">
          <span className="credit-pop-count"><Sparkles size={14} aria-hidden /><strong>{fmt(c.credits)}</strong></span>
          <strong>Credits remaining</strong>
        </div>
        {resets && (
          <p className="credit-pop-reset">
            <var>{fmt(c.monthlyMax)}</var> <span>{c.plan}</span> credits reset on<br />
            <var>{resets.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} at {resets.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}</var>
          </p>
        )}
      </div>
      <div className="credit-bar-wrap">
        <div className="credit-bar">
          {buckets(c).filter((b) => b.n > 0).map(({ n, cls }) => <div key={cls} className={'credit-' + cls} style={{ width: `${(n / c.of) * 100}%` }} />)}
        </div>
        <div className="credit-bar-ends"><p>0</p><p>{fmt(c.of)}</p></div>
      </div>
      <a className="credit-upgrade" href="#/plans">Upgrade</a>
    </div>
  );
}

/** vidIQ's account row at the bottom of the sidebar: settings icon, email and plan (opens the account menu), credit ring. */
function AccountRow({ me }: { me: Me | null }) {
  const credits = useCredits();
  const vidiq = useVidiqAccount();
  const [open, setOpen] = useState<'menu' | 'credits' | null>(null);
  const [languages, setLanguages] = useState(false);
  const [adding, setAdding] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(null), []);
  useDismiss(open !== null, close, ref);
  const toggle = (which: 'menu' | 'credits') => setOpen(open === which ? null : which);
  const signOut = () => api('POST', '/api/logout', {}).finally(() => location.assign('/'));
  return (
    <div className="account-row" ref={ref}>
      <button className="account" aria-label="Open account menu" aria-expanded={open === 'menu'} onClick={() => toggle('menu')}>
        <SettingsIcon size={18} aria-hidden />
        <span className="account-text">
          <span className="account-email">{vidiq?.email ?? me?.email ?? 'vidIQ not connected'}</span>
          {credits?.plan && <span className="account-plan">{credits.plan}</span>}
        </span>
      </button>
      {credits && (
        <button className="credit-ring" aria-haspopup="dialog" aria-expanded={open === 'credits'} onClick={() => toggle('credits')}>
          <span className="sr-only">Credit balance: <var>{fmt(credits.credits)}</var> of <var>{fmt(credits.of)}</var> credits remaining</span>
          <CreditRing c={credits} />
          <Sparkles className="credit-ring-icon" size={14} aria-hidden />
        </button>
      )}
      {open === 'credits' && credits && <CreditPopover c={credits} />}
      {adding && <AddChannelDialog atLimit={(vidiq?.channels?.length ?? 0) >= channelLimit(credits?.plan)} onClose={() => setAdding(false)} />}
      {open === 'menu' && (
        // vidIQ's account menu (app.vidiq.com, measured 2026-12-19): same items, order, icons and sizes.
        <div className="account-menu" role="menu">
          <a role="menuitem" href="#/plans" onClick={close}><Star size={14} aria-hidden /><p>Plans</p></a>
          <a role="menuitem" href="#/settings" onClick={close}><SettingsIcon size={14} aria-hidden /><p>Account Settings</p></a>
          <a role="menuitem" href="#/channel-settings" onClick={close}><Settings2 size={14} aria-hidden /><p>Channel Settings</p></a>
          <a role="menuitem" href="#/settings/mcp" onClick={close}><span className="menu-svg" dangerouslySetInnerHTML={{ __html: MCP_ICON }} /><p>MCP</p></a>
          <a role="menuitem" href="#/affiliates" onClick={close}><span className="menu-svg" dangerouslySetInnerHTML={{ __html: AFFILIATE_ICON }} /><p>Affiliate Center</p></a>
          <a role="menuitem" href="https://support.vidiq.com" target="_blank" rel="noreferrer" onClick={close}><CircleHelp size={14} aria-hidden /><p>Help</p></a>
          <button role="menuitem" aria-expanded={languages} onClick={() => setLanguages(!languages)}><Languages size={16} aria-hidden /><p>English</p><ChevronDown className={'menu-chevron' + (languages ? ' up' : '')} size={14} aria-hidden /></button>
          {languages && <button role="menuitemradio" aria-checked className="menu-sub" onClick={close}><p>English</p></button>}
          <div role="menuitem" className="menu-switch-row"><Moon size={14} aria-hidden /><p>Dark Mode</p>
            <button role="switch" aria-checked aria-disabled title="youtubeIQ has only the dark look for now" className="menu-switch on" /></div>
          <div role="menuitem" className="menu-switch-row"><PanelLeft size={14} aria-hidden /><p>Expand sidebar on hover <CircleHelp size={12} aria-hidden /></p>
            <button role="switch" aria-checked={false} aria-disabled title="youtubeIQ's sidebar doesn't fold yet" className="menu-switch" /></div>
          {me?.email && <button role="menuitem" onClick={signOut}><LogOut size={16} aria-hidden /><p>Logout</p></button>}
          <div className="account-menu-head"><p>ACCOUNTS</p>{me?.role === 'owner' && <button className="menu-add" onClick={() => { close(); setAdding(true); }}>Add <Plus size={12} aria-hidden /></button>}</div>
          {/* vidIQ marks the channel in use (aria-current, raised row); youtubeIQ uses the first connected channel. */}
          {vidiq?.channels?.map((c, i) => (
            <a key={c.id} className="menu-channel" href="#/channel-settings" onClick={close} title={c.handle} aria-current={i === 0 ? 'true' : undefined}>
              {c.thumbnail ? <img src={c.thumbnail} alt="" width={28} height={28} /> : <span className="account-avatar" aria-hidden>{initials(c.title)}</span>}
              <span>{c.title}</span>
            </a>
          ))}
        </div>
      )}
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
    <a href={'#/' + item.page} className={'nav-item' + (on ? ' active' : '') + (item.page === 'plans' ? ' nav-item--upgrade' : '')} aria-current={on ? 'page' : undefined}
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
  const item = [...NAV, ...MORE, CHANNEL_SETTINGS, ...UNTITLED].find((i) => i.page === route.page)!;

  return (
    <div className="shell">
      <div className="rail">
        <a className="rail-mark" href="#/research/for-you" aria-label="youtubeIQ home">IQ</a>
        <a className="rail-btn" href="#/research/for-you" aria-label="New research" title="New research"><Plus size={18} aria-hidden /></a>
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
        <AccountRow me={me} />
      </nav>
      <div className="main">
        <header className="topbar">
          {route.page === 'learn' && route.course ? <BackToLearn /> : <h1 className={UNTITLED.includes(item) ? 'sr-only' : undefined}>{route.page === 'plans' ? 'Plans' : item.label}</h1>}
          {route.page === 'research' && <SearchBox tab={route.tab} q={route.q} />}
          <div id="topbar-tools" />
          <QuotaCounter />
        </header>
        <main className="content">
          {route.page === 'research' ? <Research tab={route.tab} q={route.q} similar={route.similar} role={me?.role ?? null} />
            : route.page === 'competitors' ? <Competitors role={me?.role ?? null} />
            : route.page === 'most-viewed' ? <MostViewed role={me?.role ?? null} />
            : route.page === 'settings' ? <AccountSettings key={route.tab} tab={route.tab} role={me?.role ?? null} />
            : route.page === 'affiliates' ? <Affiliates />
            : route.page === 'channel-settings' ? <ChannelSettings role={me?.role ?? null} />
            : route.page === 'learn' ? <Learn course={route.course} lesson={route.lesson} />
            : route.page === 'subscribers' ? <Subscribers />
            : route.page === 'plans' ? <Plans step={route.step} />
            : route.page === 'coach-matching' ? <Coaches coach={route.coach} />
            : <ComingSoon icon={item.icon} title={`${item.label}: coming soon`} text={item.soon!} />}
        </main>
      </div>
    </div>
  );
}
