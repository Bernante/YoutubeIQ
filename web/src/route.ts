/** Hash routes. Research tabs live at #/research/<tab>; the v1 Outliers and Keywords links redirect there. */
export const TABS = ['for-you', 'keywords', 'videos', 'shorts', 'channels', 'thumbnails'] as const;
export type Tab = (typeof TABS)[number];

export const PAGES = ['chat', 'feed', 'optimize', 'race-to-4k', 'competitors', 'most-viewed', 'settings', 'channel-settings'] as const;
export type OtherPage = (typeof PAGES)[number];

export type Route = { page: 'research'; tab: Tab; q?: string; similar?: string } | { page: OtherPage };

const OLD: Record<string, Tab> = { outliers: 'videos', keywords: 'keywords' };
const HOME: Tab = 'for-you'; // free to open; Feed becomes home later (LAYOUT.md section 4)
/** Tabs of the old Account Settings whose pages are gone. */
const GONE_SETTINGS = ['mcp', 'plans'];

export function parseRoute(hash: string): { route: Route; redirect?: string } {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page, tab] = path.split('/');
  const params = new URLSearchParams(query);
  const q = params.get('q')?.trim();
  const similar = tab === 'thumbnails' ? params.get('similar') : null;
  if ((PAGES as readonly string[]).includes(page) && tab === undefined) return { route: { page: page as OtherPage } };
  if (page === 'research' && (TABS as readonly string[]).includes(tab)) return { route: { page, tab: tab as Tab, ...(q ? { q } : {}), ...(similar ? { similar } : {}) } };
  if (page === 'settings' && !GONE_SETTINGS.includes(tab)) return { route: { page }, redirect: '#/settings' };
  const to = Object.hasOwn(OLD, page) ? OLD[page] : HOME; // hasOwn: #/constructor must not reach Object's prototype
  return { route: { page: 'research', tab: to }, redirect: '#/research/' + to };
}
