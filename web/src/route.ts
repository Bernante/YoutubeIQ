import { MAX_KEYWORDS, tidy } from '../../server/keyword-list.ts';
import type { VideoType } from '../../server/ai-tools.ts';
import { VIEWS, type View } from './calendar.ts';

/** Hash routes. Research tabs live at #/research/<tab>; the v1 Outliers and Keywords links redirect there. */
export const TABS = ['for-you', 'keywords', 'videos', 'shorts', 'channels', 'thumbnails'] as const;
export type Tab = (typeof TABS)[number];

export const PAGES = ['chat', 'feed', 'optimize', 'comments', 'milestones', 'calendar', 'best-time', 'audit', 'analysis', 'year', 'competitors', 'most-viewed', 'create', 'ideas', 'title-generator', 'script-writer', 'reports', 'reviews', 'settings', 'channel-settings', 'apps', 'extension'] as const;
export type OtherPage = (typeof PAGES)[number];

/** An idea to fill a form with. */
export type StartIdea = { idea: string; type: VideoType; phrase: string };

export type CommentsView = 'saved' | 'templates' | 'insights';
export type Route = { page: 'research'; tab: Tab; q?: string; terms?: string[]; similar?: string; breakout?: true } | { page: OtherPage; chat?: number; project?: number; video?: string; drafts?: true; draft?: number | 'new'; view?: View; day?: string; channel?: string; add?: string; versus?: string; kept?: CommentsView; unanswered?: true; remix?: string; script?: number; blueprint?: number; report?: number; review?: number; start?: StartIdea };

const MAX_START = 1_000; // characters of an idea in a link
const OLD: Record<string, Tab> = { outliers: 'videos', keywords: 'keywords' };
/** Tabs of the old Account Settings whose pages are gone. */
const GONE_SETTINGS = ['mcp', 'plans'];

/** One keyword's own page; opening it searches the keyword. */
export const keywordLink = (keyword: string) => '#/research/keywords?q=' + encodeURIComponent(keyword);

/** Keywords with several keywords side by side, or empty. Opening it spends nothing, unlike `?q=`. */
export const keywordsLink = (keywords: string[]) => '#/research/keywords' + (keywords.length ? '?' : '') + keywords.map((k) => 'terms=' + encodeURIComponent(k)).join('&');

/** The Channels tab: channels for a phrase or my topics (may spend a search), or the breakout channels (free). */
export const channelsLink = (q: string | undefined, breakout: boolean) =>
  '#/research/channels' + (breakout ? '?view=breakout' : '') + (q ? (breakout ? '&' : '?') + 'q=' + encodeURIComponent(q) : '');

/** Optimize with one of my videos open. */
export const videoLink = (id: string) => '#/optimize?video=' + id;

/** The drafts, and one of them open. */
export const DRAFTS_LINK = '#/optimize?view=drafts';
export const draftLink = (id: number | 'new') => '#/optimize?draft=' + id;

/** The calendar, without `view` on this month and without `day` on today; `video` or `draft` opens one over it. */
export function calendarLink(to: { view?: View; day?: string; video?: string; draft?: number | 'new' }): string {
  const query = Object.entries(to).filter(([key, value]) => value !== undefined && !(key === 'view' && value === 'month')).map(([key, value]) => `${key}=${value}`).join('&');
  return '#/calendar' + (query && '?' + query);
}

/** The audit of my channel, or of `channel` (handle, link or ID); `video` opens one of mine over it. */
export const auditLink = ({ channel, video }: { channel?: string; video?: string }) => '#/audit' + (channel ? '?channel=' + encodeURIComponent(channel) : video ? '?video=' + video : '');

/** Competitors: `add` (link, @handle or ID) asks whether to track that channel, `versus` compares mine with a tracked one. */
export const competitorsLink = ({ add, versus }: { add?: string; versus?: string }) => '#/competitors' + (add ? '?add=' + encodeURIComponent(add) : versus ? '?versus=' + versus : '');

/** The comments under all my videos or one, the ones I saved, my templates, or what the AI makes of them. `unanswered`: with that filter on. */
export function commentsLink({ kept, video, unanswered }: { kept?: CommentsView; video?: string; unanswered?: true }): string {
  const query = [kept && 'view=' + kept, video && 'video=' + video, unanswered && 'unanswered=1'].filter(Boolean).join('&');
  return '#/comments' + (query && '?' + query);
}

/** The Title Generator, starting from a video. Opening it spends nothing. */
export const remixLink = (id: string) => '#/title-generator?remix=' + id;

/** The Script Writer with one script open. */
export const scriptLink = (id: number) => '#/script-writer?script=' + id;

/** One chat with the coach. */
export const chatLink = (id: number) => '#/chat?id=' + id;

/** A new chat, in a project or in none. */
export const newChatLink = (project?: number) => '#/chat' + (project ? '?project=' + project : '');

/** Create with one blueprint open. */
export const blueprintLink = (id: number) => '#/create?blueprint=' + id;

/** One scheduled report with its results. */
export const reportLink = (id: number) => '#/reports?report=' + id;

/** One review of a video, with its notes. */
export const reviewLink = (id: number) => '#/reviews?review=' + id;

/** The Title Generator or the Script Writer with an idea filled in. Opening it asks nothing. */
export const ideaLink = (page: 'title-generator' | 'script-writer', { idea, type, phrase }: StartIdea) => `#/${page}?idea=${encodeURIComponent(idea)}&type=${type}` + (phrase ? '&phrase=' + encodeURIComponent(phrase) : '');

/** Asked before another address opens; false stays where we are. Set while something there would be lost. */
export const leaving: { allowed: (() => boolean) | null } = { allowed: null };
/** For a change on the page itself that would lose it too. */
export const mayLeave = () => !leaving.allowed || leaving.allowed();

export function parseRoute(hash: string): { route: Route; redirect?: string } {
  const [path, query = ''] = hash.replace(/^#\/?/, '').split('?');
  const [page, tab] = path.split('/');
  const params = new URLSearchParams(query);
  const q = params.get('q')?.trim();
  const terms = tab === 'keywords' && !q ? tidy(params.getAll('terms')).slice(0, MAX_KEYWORDS) : [];
  const similar = tab === 'thumbnails' ? params.get('similar') : null;
  const breakout = tab === 'channels' && params.get('view') === 'breakout';
  const video = params.get('video') ?? '';
  const draft = params.get('draft') ?? '';
  if (page === 'calendar' && tab === undefined) {
    const view = VIEWS.find((v) => v === params.get('view')), day = params.get('day') ?? '';
    return { route: {
      page, ...(view && view !== 'month' ? { view } : {}), ...(/^\d{4}-\d\d-\d\d$/.test(day) && new Date(day + 'T00:00Z').toJSON()?.startsWith(day) ? { day } : {}),
      ...(/^[\w-]{11}$/.test(video) ? { video } : /^(\d{1,15}|new)$/.test(draft) ? { draft: draft === 'new' ? draft : Number(draft) } : {}),
    } };
  }
  if (page === 'comments' && tab === undefined) {
    const kept = (['saved', 'templates', 'insights'] as const).find((k) => k === params.get('view'));
    return { route: { page, ...(kept ? { kept } : params.get('unanswered') === '1' ? { unanswered: true as const } : {}), ...(/^[\w-]{11}$/.test(video) ? { video } : {}) } };
  }
  if (page === 'audit' && tab === undefined) {
    const channel = params.get('channel')?.trim();
    return { route: { page, ...(channel ? { channel } : /^[\w-]{11}$/.test(video) ? { video } : {}) } };
  }
  if (page === 'competitors' && tab === undefined) {
    const add = params.get('add')?.trim(), versus = params.get('versus') ?? '';
    return { route: { page, ...(add ? { add } : /^UC[\w-]{22}$/.test(versus) ? { versus } : {}) } };
  }
  const remix = params.get('remix') ?? '';
  if (page === 'title-generator' && tab === undefined && /^[\w-]{11}$/.test(remix)) return { route: { page, remix } };
  const script = params.get('script') ?? '';
  if (page === 'script-writer' && tab === undefined && /^\d{1,15}$/.test(script)) return { route: { page, script: Number(script) } };
  const chat = params.get('id') ?? '';
  if (page === 'chat' && tab === undefined && /^\d{1,15}$/.test(chat)) return { route: { page, chat: Number(chat) } };
  const project = params.get('project') ?? '';
  if (page === 'chat' && tab === undefined && /^\d{1,15}$/.test(project)) return { route: { page, project: Number(project) } };
  const blueprint = params.get('blueprint') ?? '';
  if (page === 'create' && tab === undefined && /^\d{1,15}$/.test(blueprint)) return { route: { page, blueprint: Number(blueprint) } };
  const report = params.get('report') ?? '';
  if (page === 'reports' && tab === undefined && /^\d{1,15}$/.test(report)) return { route: { page, report: Number(report) } };
  const review = params.get('review') ?? '';
  if (page === 'reviews' && tab === undefined && /^\d{1,15}$/.test(review)) return { route: { page, review: Number(review) } };
  const idea = params.get('idea')?.trim().slice(0, MAX_START);
  if ((page === 'title-generator' || page === 'script-writer') && tab === undefined && idea) return { route: { page, start: { idea, type: params.get('type') === 'short' ? 'short' : 'long', phrase: (params.get('phrase') ?? '').trim().slice(0, 100) } } };
  if (page === 'optimize' && tab === undefined && /^[\w-]{11}$/.test(video)) return { route: { page, video } };
  if (page === 'optimize' && tab === undefined && /^(\d{1,15}|new)$/.test(draft)) return { route: { page, drafts: true, draft: draft === 'new' ? draft : Number(draft) } };
  if (page === 'optimize' && tab === undefined && params.get('view') === 'drafts') return { route: { page, drafts: true } };
  if ((PAGES as readonly string[]).includes(page) && tab === undefined) return { route: { page: page as OtherPage } };
  if (page === 'research' && (TABS as readonly string[]).includes(tab)) return { route: { page, tab: tab as Tab, ...(q ? { q } : {}), ...(terms.length ? { terms } : {}), ...(similar ? { similar } : {}), ...(breakout ? { breakout } : {}) } };
  if (page === 'race-to-4k') return { route: { page: 'milestones' }, redirect: '#/milestones' }; // its name before your-channel 09
  if (page === 'settings' && !GONE_SETTINGS.includes(tab)) return { route: { page }, redirect: '#/settings' };
  const to = Object.hasOwn(OLD, page) ? OLD[page] : page === 'research' ? 'for-you' : null; // hasOwn: #/constructor must not reach Object's prototype
  if (!to) return { route: { page: 'feed' }, redirect: '#/feed' }; // the home page
  return { route: { page: 'research', tab: to }, redirect: '#/research/' + to };
}
