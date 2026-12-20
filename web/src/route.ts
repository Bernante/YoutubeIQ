/** Hash routes. Research tabs live at #/research/<tab>; the v1 Outliers and Keywords links redirect there. */
export const TABS = ['for-you', 'keywords', 'videos', 'shorts', 'channels', 'thumbnails'] as const;
export type Tab = (typeof TABS)[number];

export const PAGES = ['chat', 'feed', 'optimize', 'race-to-4k', 'competitors', 'most-viewed', 'channel-settings', 'subscribers', 'affiliates'] as const;
export type OtherPage = (typeof PAGES)[number];

export const SETTINGS_TABS = ['my-account', 'plans', 'apps-extras', 'email-preferences', 'mcp'] as const;
export type SettingsTab = (typeof SETTINGS_TABS)[number];

export type Route = { page: 'research'; tab: Tab; q?: string; similar?: string } | { page: OtherPage }
  | { page: 'settings'; tab?: SettingsTab } | { page: 'plans'; step?: 'plans' } | { page: 'learn'; course?: string; lesson?: string } | { page: 'coach-matching'; coach?: string };

const OLD: Record<string, Tab> = { outliers: 'videos', keywords: 'keywords' };
/** Where vidIQ itself sends these pages on the Free plan (seen live 2026-12-19 and 2026-12-20). */
const SENT_ON: Record<string, 'plans' | 'feed'> = {
  coaching: 'plans', '1on1-coaching': 'plans', 'coach-matching': 'plans', 'coach-matching/landing': 'plans',
  'onboarding/instagram-connect': 'feed', 'onboarding/instagram-analyzing': 'feed',
  boost: 'feed', 'refer-a-friend': 'feed', dashboard: 'feed', mcn: 'feed', onboarding: 'feed', welcome: 'feed',
};
const HOME: Tab = 'for-you'; // vidIQ's first Research tab, and free (Videos can spend vidIQ credits); Feed becomes home later (LAYOUT.md section 4)

export function parseRoute(hash: string): { route: Route; redirect?: string } {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page, tab, third] = path.split('/');
  const params = new URLSearchParams(query);
  const q = params.get('q')?.trim();
  const similar = tab === 'thumbnails' ? params.get('similar') : null;
  if ((PAGES as readonly string[]).includes(page) && tab === undefined) return { route: { page: page as OtherPage } };
  if (page === 'research' && (TABS as readonly string[]).includes(tab)) return { route: { page, tab: tab as Tab, ...(q ? { q } : {}), ...(similar ? { similar } : {}) } };
  if (page === 'settings') {
    if (tab === undefined) return { route: { page } };
    if ((SETTINGS_TABS as readonly string[]).includes(tab)) return { route: { page, tab: tab as SettingsTab } };
    return { route: { page }, redirect: '#/settings' };
  }
  if (page === 'plans' && tab === undefined) return { route: { page, ...(params.get('step') === 'plans' ? { step: 'plans' } : {}) } };
  if (page === 'learn') return { route: { page, ...(tab ? { course: tab, ...(third ? { lesson: third } : {}) } : {}) } };
  if (path === 'coach-matching/directory') return { route: { page: 'coach-matching' } };
  if (page === 'coach-matching' && tab === 'results' && third) return { route: { page, coach: third } };
  if (Object.hasOwn(SENT_ON, path)) return { route: { page: SENT_ON[path] }, redirect: '#/' + SENT_ON[path] };
  const to = Object.hasOwn(OLD, page) ? OLD[page] : HOME; // hasOwn: #/constructor must not reach Object's prototype
  return { route: { page: 'research', tab: to }, redirect: '#/research/' + to };
}
