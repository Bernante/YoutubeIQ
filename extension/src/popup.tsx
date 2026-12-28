import { StrictMode, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ChartLine, House, LayoutDashboard, Lightbulb, ListVideo, MessageSquarePlus, MessagesSquare, Rss, Sparkles, SquarePlay, Telescope, Upload, Users, type LucideIcon } from 'lucide-react';
import { CONNECT_PAGE, SITE } from './about.ts';
import { Account, useKnown } from './Account.tsx';
import { onSettings, readSettings, type Settings } from './settings.ts';

type Shortcut = [label: string, href: string, icon: LucideIcon];

const STUDIO = 'https://studio.youtube.com';
/** `channel`: its pages in Studio need its ID, which our server told us. */
const youtubeLinks = (channel: string | undefined): Shortcut[] => [
  ['Home', 'https://www.youtube.com/', House],
  ['Dashboard', STUDIO + '/', LayoutDashboard],
  ['Upload', 'https://www.youtube.com/upload', Upload],
  ...(channel ? [
    ['My videos', `${STUDIO}/channel/${channel}/videos`, SquarePlay],
    ['Playlists', `${STUDIO}/channel/${channel}/content/playlists`, ListVideo],
    ['Analytics', `${STUDIO}/channel/${channel}/analytics`, ChartLine],
    ['Comments', `${STUDIO}/channel/${channel}/comments`, MessagesSquare],
  ] satisfies Shortcut[] : []),
];
const SITE_LINKS: Shortcut[] = [
  ['Feed', SITE + '/#/feed', Rss],
  ['New Chat', SITE + '/#/chat', MessageSquarePlus],
  ['Optimize', SITE + '/#/optimize', Sparkles],
  ['Research', SITE + '/#/research/for-you', Telescope],
  ['Daily Ideas', SITE + '/#/ideas', Lightbulb],
  ['Competitors', SITE + '/#/competitors', Users],
];

function Links({ title, links }: { title: string; links: Shortcut[] }) {
  return (
    <nav aria-label={title}>
      <h2>{title}</h2>
      <ul>{links.map(([label, href, Icon]) => <li key={label}><a href={href} target="_blank" rel="noreferrer"><Icon size={16} aria-hidden />{label}</a></li>)}</ul>
    </nav>
  );
}

function Popup() {
  const account = useKnown(), [settings, setSettings] = useState<Settings | null>(null);
  useEffect(() => {
    const read = () => void readSettings().then(setSettings);
    read();
    return onSettings(read);
  }, []);
  return (
    <>
      <header>
        <a className="mark" href={SITE} target="_blank" rel="noreferrer" aria-label="Open youtubeIQ">IQ</a>
        <h1>youtubeIQ</h1>
      </header>
      <Account {...account} />
      {settings?.['youtube-links'] && <Links title="YouTube shortcuts" links={youtubeLinks(account.known?.channel?.id)} />}
      {settings?.['site-links'] && <Links title="youtubeIQ shortcuts" links={SITE_LINKS} />}
      <footer>
        <a href="settings.html" target="_blank">Settings</a>
        <a href={CONNECT_PAGE} target="_blank" rel="noreferrer">Help</a>
        <a href="https://www.youtube.com/t/terms" target="_blank" rel="noreferrer">YouTube Terms</a>
        <a href="https://policies.google.com/privacy" target="_blank" rel="noreferrer">Google Privacy Policy</a>
      </footer>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<StrictMode><Popup /></StrictMode>);
