import { useEffect, useState } from 'react';
import { Flame, Gauge, Search, TrendingUp, Users, type LucideIcon } from 'lucide-react';
import { Competitors } from './Competitors.tsx';
import { Outliers } from './Outliers.tsx';

type Page = { id: string; label: string; icon: LucideIcon; empty?: string };

const PAGES: Page[] = [
  { id: 'competitors', label: 'Competitors', icon: Users },
  { id: 'outliers', label: 'Outliers', icon: TrendingUp },
  { id: 'most-viewed', label: 'Most Viewed', icon: Flame, empty: 'Most Viewed fills in after the first hourly run.' },
  { id: 'keywords', label: 'Keywords', icon: Search, empty: 'Keyword research is not built yet.' },
];

function usePage(): Page {
  const read = () => PAGES.find((p) => '#/' + p.id === location.hash) ?? PAGES[0];
  const [page, setPage] = useState(read);
  useEffect(() => {
    const onHash = () => setPage(read());
    addEventListener('hashchange', onHash);
    return () => removeEventListener('hashchange', onHash);
  }, []);
  return page;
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

export function App() {
  const page = usePage();
  return (
    <div className="shell">
      <nav className="sidebar" aria-label="Main">
        <div className="brand">youtube<span>IQ</span></div>
        {PAGES.map((p) => (
          <a key={p.id} href={'#/' + p.id} className={'nav-item' + (p === page ? ' active' : '')} aria-current={p === page ? 'page' : undefined}>
            <p.icon size={18} aria-hidden />
            {p.label}
          </a>
        ))}
      </nav>
      <div className="main">
        <header className="topbar">
          <h1>{page.label}</h1>
          <QuotaCounter />
        </header>
        <main className="content">
          {page.id === 'competitors' ? <Competitors /> : page.id === 'outliers' ? <Outliers /> : (
            <div className="empty">
              <page.icon size={32} aria-hidden />
              <p>{page.empty}</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
