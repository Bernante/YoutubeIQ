import type { Found, Results, Searched } from '../../server/extension-search.ts';
import { agoFrom, level, shortNumber } from '../../web/src/score.ts';
import { keywordLink } from '../../web/src/route.ts';
import { SITE } from './about.ts';
import { full } from './badges.ts';
import { button, copyButton, CSS, part, refill, type Acts as PanelActs, type Child } from './panel-view.ts';
import type { Settings } from './settings.ts';
import type { Tip, Told } from './tip.ts';

const DAY = 86_400_000, TOP = 5;
/** Up to this width of the window the results need the room, and the companion hides. */
export const NARROW = 1_000;
export type Sort = 'views' | 'subscribers';
/** `about`: 'loading', or 'failed' when no answer came. `scoring`: how the score I clicked for is doing. `failed`: some results got no answer. `waiting`: some are still asked. */
export type Shown = { closed: boolean; settings: Settings; about: Searched | 'loading' | 'failed'; scoring?: 'busy' | 'failed'; results: Found[]; waiting: boolean; failed: boolean; paused: Results['paused']; sort: Sort };
export type Acts = { close: (closed: boolean) => void; again: () => void; score: () => void; sort: (by: Sort) => void };

/* Fixed, because YouTube's search page is a box that scrolls by itself: `sticky` does nothing in it. */
const MORE_CSS = `:host{flex:none;width:360px;margin:0 0 0 24px}section{position:fixed;top:128px;width:360px;max-height:calc(100vh - 144px);overflow:auto;overscroll-behavior:contain;scrollbar-width:thin}.stats{display:grid;grid-template-columns:1fr 1fr;margin-bottom:6px}a{color:#f2f5f8;text-decoration:none}a:hover{text-decoration:underline}.pills{max-height:none}
.channels{display:grid;gap:8px}.verdict{font-size:13px;padding:2px 8px;border-radius:999px;background:#1c2430}@media(max-width:1300px){:host,section{width:300px}:host{margin-left:16px}}@media(max-width:${NARROW}px){:host{display:none}}`;

const average = (all: number[]) => all.reduce((sum, x) => sum + x, 0) / all.length;
const searchLink = (term: string) => '/results?search_query=' + encodeURIComponent(term);

/** The words for a keyword score as it is shown, by our own rule. */
function verdict(overall: number, rare: boolean): { text: string; tone: string } {
  if (rare) return { text: 'Rarely searched', tone: 'grey' };
  return overall >= 60 ? { text: 'Great opportunity', tone: 'mint' } : overall >= 40 ? { text: 'Solid pick', tone: 'amber' } : { text: 'Hard to rank', tone: 'red' };
}
const RULE = "By youtubeIQ's own keyword score: from 60 on a great opportunity, from 40 on a solid pick, below that hard to rank. The score is 60% demand (monthly views of the top 10 results) and 40% low competition. With fewer than 10 suggestions from YouTube a term counts as rarely searched.";

/** Each channel among the results once, the first by `sort` on top. */
function channelsOf(results: Found[], sort: Sort) {
  const all = new Map<string, { id: string; title: string; subscribers: number | null; views: number; videos: number }>();
  for (const { channelId: id, channelTitle: title, subscribers, views } of results) {
    const before = all.get(id);
    all.set(id, { id, title, subscribers, views: (before?.views ?? 0) + views, videos: (before?.videos ?? 0) + 1 });
  }
  return [...all.values()].sort((a, b) => (b[sort] ?? -1) - (a[sort] ?? -1));
}

/** What makes the companion's inside, anew for each change. */
export function drawCompanion(doc: Document, root: ShadowRoot, tip: Tip, { closed, settings, about, scoring, results, waiting, failed, paused, sort }: Shown, acts: Acts) {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children), hint = (...text: Child[]) => el('p', { class: 'hint' }, ...text);
  const again = (key: string) => button(doc, 'Try again', acts.again, { class: 'small', 'data-key': 'again ' + key });
  const time = (iso: string) => new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  const NO_ANSWER = "YouTube or youtubeIQ didn't answer just now.";

  function score(): HTMLElement {
    const box = (...inside: Child[]) => el('div', {}, el('h3', {}, 'Keyword score'), ...inside);
    if (about === 'loading') return box(hint('Loading…'));
    if (about === 'failed') return box(hint(NO_ANSWER), again('score'));
    const { term, score: its, free, left, trouble, paused: waits } = about;
    if (its) {
      const shows = Math.round(its.overall), { text, tone } = verdict(shows, its.rare), says = el('button', { type: 'button', class: `verdict ${tone}`, 'data-key': 'verdict', 'aria-description': RULE }, text);
      tip.on(says, { title: text, text: RULE });
      return box(el('div', { class: 'line' }, el('span', { class: 'score' }, String(shows)), el('span', { class: 'hint' }, '/ 100'), says),
        el('p', {}, `Demand: ${its.rare ? 'Very low' : level(its.volume)} · Competition: ${level(its.competition)}`), hint(`The top 10 results get ${full(its.demand)} views a month. Our own estimate, not a number of searches: YouTube shares that with nobody.`),
        el('a', { class: 'go', 'data-key': 'open', href: `${SITE}/${keywordLink(term)}`, target: '_blank', rel: 'noopener noreferrer' }, 'Open in youtubeIQ'));
    }
    const why = waits ? `The score waits until ${time(waits.resetsAt)}: today's YouTube units for the extension are used.` : trouble === 'limit' ? "The extension's searches for today are used." : trouble === 'failed' || scoring === 'failed' ? NO_ANSWER : null;
    if (scoring === 'busy') return box(hint('Working…'));
    return box(why && hint(why), left > 0 || free
      ? el('div', {}, button(doc, 'Work it out', acts.score, { class: 'go' }), hint(free ? 'Costs no search: this term was searched today.' : `Costs 1 of today's YouTube searches. The extension has ${left} left.`))
      : !why && hint("The extension's searches for today are used."));
  }

  /** What stands in place of the results' numbers when there are none. */
  const nothing = () => hint(waiting ? 'Reading the results…' : failed ? NO_ANSWER : paused ? `No numbers until ${time(paused.resetsAt)}.` : 'No videos among the results on this page.');

  function stats(): HTMLElement {
    const head = el('h3', {}, 'Search term statistics');
    if (!results.length) return el('div', {}, head, nothing());
    const now = Date.now(), views = results.map((r) => r.views), age = average(results.map((r) => now - Date.parse(r.publishedAt)));
    const subscribers = channelsOf(results, 'views').flatMap((c) => c.subscribers ?? []);
    const share = (is: (r: Found) => boolean) => `${results.filter(is).length} of ${results.length}`;
    const cell = (name: string, text: string, told: Omit<Told, 'title'>) => {
      const value = el('button', { type: 'button', 'data-key': name, 'aria-label': `${name}: ${text}`, 'aria-description': told.text }, text);
      tip.on(value, { title: name, ...told });
      return el('div', { class: 'stat' }, el('span', {}, name), value);
    };
    return el('div', {}, head, hint(`From the ${results.length} result${results.length === 1 ? '' : 's'} on this page, without its rows of Shorts. Scroll for more.`), el('div', { class: 'stats' },
      cell('Highest views', shortNumber(Math.max(...views)), { text: `${full(Math.max(...views))} views, the most of one result.` }),
      cell('Average views', shortNumber(Math.round(average(views))), { text: `${full(Math.round(average(views)))} views a result. One big hit lifts it a lot.` }),
      subscribers.length > 0 && cell('Average subscribers', shortNumber(Math.round(average(subscribers))), { text: 'Of the channels of these results, each counted once.' }),
      cell('Average age', agoFrom(new Date(now - age).toISOString(), now).replace(/ ago$/, ''), { text: 'How long ago these results came out.' }),
      cell('In title', share((r) => r.inTitle), { text: 'Results with every word of the search in their title.' }),
      cell('In description', share((r) => r.inDescription), { text: 'Results with every word of the search in their description.' }),
      cell('Last 7 days', share((r) => now - Date.parse(r.publishedAt) < 7 * DAY), { text: 'Results that came out in the last 7 days.' }),
      cell('Own captions', share((r) => r.captions), { text: "Results with captions somebody uploaded. YouTube's automatic ones don't count." })));
  }

  function channels(): HTMLElement {
    const by = (name: string, its: Sort) => button(doc, name, () => acts.sort(its), { class: 'small', 'aria-pressed': String(sort === its) });
    return el('div', {}, el('div', { class: 'line' }, el('h3', {}, 'Top channels'), ...(results.length ? [by('Views', 'views'), by('Subscribers', 'subscribers')] : [])), !results.length ? nothing()
      : el('ul', { class: 'channels' }, ...channelsOf(results, sort).slice(0, TOP).map((c) => el('li', {}, el('a', { href: '/channel/' + c.id, 'data-key': c.id }, c.title),
        hint(`${c.subscribers === null ? '' : `${shortNumber(c.subscribers)} subscribers · `}${shortNumber(c.views)} views with ${c.videos} result${c.videos === 1 ? '' : 's'}`)))));
  }

  function related(): HTMLElement {
    const its = typeof about === 'string' ? null : about.related;
    return el('div', {}, el('h3', {}, 'Related keywords'), about === 'loading' ? hint('Loading…') : !its ? hint("YouTube's suggestions didn't come just now.") : !its.length ? hint('YouTube suggests nothing for this term.')
      : el('ul', { class: 'pills related' }, ...its.map(({ keyword, score: known }) => el('li', {}, el('a', { href: searchLink(keyword), 'data-key': 'related ' + keyword }, keyword, known && el('b', { class: 'mint', title: 'Keyword score' }, ` ${Math.round(known.overall)}`))))));
  }

  const numbers = settings['search-stats'] || settings['search-channels'];
  const body = () => el('div', { class: 'body' }, settings['search-score'] && score(), settings['search-stats'] && stats(), settings['search-channels'] && channels(),
    numbers && failed && el('div', {}, results.length > 0 && hint('Some results got no answer.'), again('results')), numbers && paused && results.length > 0 && hint(`The rest waits until ${time(paused.resetsAt)}: today's YouTube units for the extension are used.`), settings['search-related'] && related());
  const fold = button(doc, closed ? '+' : '–', () => acts.close(!closed), { class: 'fold', 'data-key': 'fold', 'aria-expanded': String(!closed), 'aria-label': `${closed ? 'Open' : 'Close'} the Search Companion` });
  const scrolled = root.querySelector('section')?.scrollTop ?? 0;
  refill(root, fold, el('style', {}, CSS + MORE_CSS), el('section', { 'aria-label': 'youtubeIQ Search Companion' }, el('header', {}, el('span', { class: 'mark', 'aria-hidden': 'true' }, 'IQ'), el('span', { class: 'name' }, 'Search Companion'), fold), !closed && body()));
  root.querySelector('section')!.scrollTop = scrolled;
}

const TAGS_CSS = `:host{all:initial;display:block;margin:6px 0 2px}div{display:flex;flex-wrap:wrap;gap:4px}
button,a{box-sizing:border-box;margin:0;padding:0 7px;border:1px solid #232c38;border-radius:999px;background:#151b23;color:#f2f5f8;font:500 11px/18px Inter,Roboto,Arial,sans-serif;text-decoration:none;overflow-wrap:anywhere;cursor:pointer}
button:hover,a:hover{background:#1c2430}.does{color:#2fe0a0}:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}`;

/** The Keywords chip under a result: a click opens the video's tags. */
export function makeTags(doc: Document, tags: string[], copy: PanelActs['copy']): Element {
  const host = doc.createElement('youtubeiq-tags'), row = part(doc, 'div', { role: 'group', 'aria-label': 'youtubeIQ keywords' });
  const chip = button(doc, `Keywords ${tags.length}`, () => show(row.childElementCount === 1), { 'aria-label': `Keywords ${tags.length}: the tags of this video` });
  function show(open: boolean) {
    chip.setAttribute('aria-expanded', String(open));
    row.replaceChildren(chip, ...(open ? [...tags.map((tag) => part(doc, 'a', { href: searchLink(tag) }, tag)), copyButton(doc, 'Copy all', tags.join(', '), copy, { class: 'does' }),
      button(doc, 'Show less', () => { show(false); chip.focus(); }, { class: 'does' })] : []));
  }
  show(false);
  host.attachShadow({ mode: 'open' }).append(part(doc, 'style', {}, TAGS_CSS), row);
  for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation()); // else the card opens its video
  return host;
}
