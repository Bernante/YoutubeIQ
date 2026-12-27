import { YouTubeError } from './youtube.ts';

const DAY = 86_400_000, TIMEOUT_MS = 15_000;
const DAYS = 45, PER_PAGE = 15; // how old, and how many of each page
const LENGTH = 700; // characters of one piece
const POLICIES = 'https://support.google.com/youtube/answer/10008196';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/** `says`: YouTube's own words. `published`: the day, or the month where the page only gives that. */
export type News = { id: string; from: string; title: string; published: string; says: string; url: string };

const NAMED: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (html: string) => html.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '')
  .replace(/&(?:#(\d+)|#x([\da-f]+)|(\w+));/gi, (all, dec, hex, name) => (name ? NAMED[name.toLowerCase()] ?? all : String.fromCodePoint(Math.min(0x10ffff, dec ? Number(dec) : parseInt(hex, 16)))))
  .replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
const within = (xml: string, tag: string) => plain(xml.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)</${tag}>`))?.[1] ?? '');
const blocks = (xml: string, tag: string) => xml.match(new RegExp(`<${tag}[\\s>][\\s\\S]*?</${tag}>`, 'g')) ?? [];
const isoDay = (text: string) => (Number.isNaN(Date.parse(text)) ? '' : new Date(text).toISOString().slice(0, 10));
type Piece = Omit<News, 'id' | 'from'> & { at: string };

/** Only an address of the page's own site: whatever stands there becomes a link for me. */
const own = (address: string, base: string) => { const url = URL.canParse(address, base) ? new URL(address, base) : null; return url?.origin === new URL(base).origin ? url.href : base; };

/** YouTube's official pages. None needs a key or costs units. */
const PAGES: { from: string; url: string; read: (body: string) => Piece[] }[] = [
  {
    from: 'YouTube policy updates', url: POLICIES,
    // The newest stand above "Previous updates", each with its month: "[November 2026] Title: text".
    read: (html) => blocks(html.slice(html.indexOf('Latest updates</h2>')).split('Previous updates')[0], 'li').flatMap((li) => {
      const [, month, year, rest] = plain(li).match(/^\[(\w+),? (\d{4})\]\s*(.+)$/) ?? [], n = MONTHS.indexOf(month) + 1;
      if (!n) return [];
      const text = rest.replace(/\s*Learn more\.?$/, ''), title = text.match(/^(.{8,120}?):\s/)?.[1] ?? 'Policy update', more = li.match(/<a href="([^"]+)"[^>]*>(?:<u>)?Learn more/)?.[1];
      return [{ title, says: text, published: `${month} ${year}`, at: `${year}-${String(n).padStart(2, '0')}-28`, url: more ? own(more.replaceAll('&amp;', '&'), POLICIES) : POLICIES }];
    }),
  },
  {
    from: "YouTube's blog", url: 'https://blog.youtube/rss/',
    read: (xml) => blocks(xml, 'item').map((x) => ({ title: within(x, 'title'), says: within(x, 'description'), published: isoDay(within(x, 'pubDate')), at: isoDay(within(x, 'pubDate')), url: own(x.match(/<link>([^<]+)<\/link>/)?.[1] ?? '', 'https://blog.youtube/') })),
  },
  {
    from: 'YouTube Creators, the official channel', url: 'https://www.youtube.com/feeds/videos.xml?channel_id=UCkRfArvrzheW2E7b6SVT7vQ',
    read: (xml) => blocks(xml, 'entry').map((x) => ({ title: within(x, 'title'), says: within(x, 'media:description'), published: isoDay(within(x, 'published')), at: isoDay(within(x, 'published')), url: `https://www.youtube.com/watch?v=${encodeURIComponent(within(x, 'yt:videoId'))}` })),
  },
];

/** What YouTube itself announced lately. A page that can't be read is named; the others stay. */
export function createYouTubeNews(deps: { fetch: typeof globalThis.fetch; now: () => Date }) {
  return async (): Promise<{ readFrom: string[]; couldNotRead: string[]; news: News[] }> => {
    const since = new Date(deps.now().getTime() - DAYS * DAY).toISOString().slice(0, 10);
    const pages = await Promise.all(PAGES.map(async ({ from, url, read }) => {
      try {
        const res = await deps.fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const all = read(await res.text()).filter((p) => p.title && p.at);
        if (!all.length) throw new Error('nothing found on it'); // the page is built in another way now
        return { from, ok: true, news: all.filter((p) => p.at >= since).sort((a, b) => b.at.localeCompare(a.at)).slice(0, PER_PAGE).map(({ at: _, ...p }) => ({ from, ...p, says: p.says.slice(0, LENGTH) })) };
      } catch (err) {
        console.error(`${from}: ${err instanceof Error ? err.message : err}`);
        return { from, ok: false, news: [] };
      }
    }));
    if (!pages.some((p) => p.ok)) throw new YouTubeError("None of YouTube's official pages could be read just now.");
    return { readFrom: pages.filter((p) => p.ok).map((p) => p.from), couldNotRead: pages.filter((p) => !p.ok).map((p) => p.from), news: pages.flatMap((p) => p.news).map((p, i) => ({ id: `news-${i + 1}`, ...p })) };
  };
}
