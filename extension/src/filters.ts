import { toCsv } from '../../server/csv.ts';
import { createCards, type Cards } from './cards.ts';
import { csvRows, fits, isNone, needNumbers, needScores, NONE, pageScores, PRESETS, sorted, usualLikes, type Filters, type Row, type Sort } from './filter-rules.ts';
import { makeBar, makeReveal, MAX_PAGES, SCORES, type Acts, type Bar, type Shown } from './filters-view.ts';
import { createLabelReader } from './labels.ts';
import type { Numbers } from './numbers.ts';
import { PLACES, type Page } from './page.ts';
import type { AiMode, Settings } from './settings.ts';
import { createTip } from './tip.ts';

/** This many matching videos fill a screen: looking for more stops there. */
const ENOUGH = 12;
const NUMBERS_WAIT = 20_000, PAGE_WAIT = 10_000;

/** One video in YouTube's list, with all that stands around its card. */
const ITEM = 'ytd-rich-item-renderer, .ytGridShelfViewModelGridShelfItem';
/** Rows of videos inside a list, such as those of Shorts. One with nothing left in it goes too. */
const SHELF = 'ytd-rich-section-renderer, grid-shelf-view-model, ytd-reel-shelf-renderer, ytd-shelf-renderer, horizontal-shelf-view-model';
/** YouTube's ads stay as they are. */
const AD = 'ytd-ad-slot-renderer, ytd-in-feed-ad-layout-renderer';
/** The end of a list, on a playlist's page the second name: YouTube loads more when it comes into view. */
const END = 'ytd-continuation-item-renderer, yt-continuation-item-view-model';

const HIDDEN = 'youtubeiq-hidden', LOADING = 'youtubeiq-loading', BLURRED = 'youtubeiq-blurred', LIST = 'youtubeiq-list', FLAT = 'youtubeiq-flat', OURS = [HIDDEN, LOADING, BLURRED, LIST, FLAT];
/* On YouTube's own parts. LOADING: the end of the list stands in view, so that YouTube loads more, but nobody sees it. */
const PAGE_CSS = `[${HIDDEN}]:not([${LOADING}]){display:none!important}[${LOADING}]{position:fixed!important;bottom:0!important;left:0!important;min-width:1px;min-height:1px;opacity:0!important;pointer-events:none!important}
[${BLURRED}] :is(yt-thumbnail-view-model,ytd-thumbnail){overflow:hidden!important}[${BLURRED}] :is(yt-thumbnail-view-model,ytd-thumbnail) img{filter:blur(24px)!important}[${LIST}]{display:flex!important;flex-direction:column!important}[${FLAT}]{display:contents!important}`;

type Where = 'home' | 'search' | 'subscriptions' | 'channel' | 'playlist';
function whereIs(path: string): Where | null {
  if (path === '/') return 'home';
  if (path === '/results') return 'search';
  if (path === '/playlist') return 'playlist';
  if (/^\/feed\/subscriptions(\/shorts)?$/.test(path)) return 'subscriptions';
  return /^\/(@[^/]+|(channel|c|user)\/[^/]+)\/(videos|shorts|streams)$/.test(path) ? 'channel' : null;
}

type Deps = {
  doc: Document;
  page: Page;
  numbers: Numbers;
  save: (csv: string, name: string) => void;
  /** Both change what `show` brings next. */
  hideShorts: (on: boolean) => Promise<unknown>;
  saveAi: (mode: AiMode) => Promise<unknown>;
  /** The videos known to carry YouTube's label "made with AI", and one more. */
  labelled: () => Promise<string[] | undefined>;
  saw: (id: string) => Promise<unknown>;
};

/** Sets or takes away one of our marks, and touches the page only when that changes something. */
const mark = (el: Element, name: string, on: boolean) => { if (el.hasAttribute(name) !== on) el.toggleAttribute(name, on); };

/** The bar above YouTube's videos, and what it hides, blurs and sorts. Nothing happens before `show` gives the settings. */
export function createFilters({ doc, page, numbers, save, hideShorts, saveAi, labelled, saw }: Deps, { poll = 200, labels: labelTimes }: { poll?: number; labels?: { between?: number } } = {}) {
  const tip = createTip(doc), labels = new Set<string>(), shownAnyway = new Set<string>();
  type Visit = { key: string; cards: Cards; apply: () => void; end: () => void };
  let settings: Settings | null = null, ai: AiMode = 'show', now: Visit | null = null;
  const reader = createLabelReader(doc, (id) => { labels.add(id); saw(id).catch(() => {}); }, labelTimes);
  const forget = numbers.onChange(() => now?.apply());
  const style = doc.createElement('style');
  style.textContent = PAGE_CSS;

  /** The page's address without what YouTube adds for itself. */
  function keyHere(): string {
    const { pathname, search } = doc.location, asked = new URLSearchParams(search);
    return [pathname, ...['search_query', 'sp', 'list'].map((name) => asked.get(name) ?? '')].join('\n');
  }

  function leave() {
    const before = now;
    now = null;
    before?.end();
    tip.hide();
  }

  /** Goes to the page I am on: a new one starts without filters. */
  function visit() {
    const where = whereIs(doc.location.pathname), on = settings?.filters && where && settings[`filters-${where}`];
    if (on && now?.key === keyHere()) return now.apply();
    leave();
    if (on) start(where);
  }

  function start(where: Where) {
    let filters: Filters = NONE, sort: Sort = '', preset: string | null = null, run: object | null = null, why: Shown['why'] = null, scoring = false, saving = false, bar: Bar | null = null;
    /** On a page of Shorts only, hiding them would leave nothing. */
    const kind = where === 'channel' ? 'channel' : 'feed', onlyShorts = doc.location.pathname.endsWith('/shorts');
    const cards = createCards(doc, { on: () => now === mine, inList: where === 'playlist', make: reveal, looked: () => apply() });
    const mine: Visit = now = { key: keyHere(), cards, apply, end };
    const active = () => !isNone(filters), paused = () => active() || sort !== '';

    function reveal(id: string): Element | null {
      return ai === 'blur' && labels.has(id) && !shownAnyway.has(id) ? makeReveal(doc, () => { shownAnyway.add(id); cards.renew(id); }) : null;
    }

    /** The videos on the page as the filters see them. Asks for their numbers when a filter needs those. */
    function read() {
      const ask = needNumbers(filters, sort) || saving, all = cards.all().filter(({ card }) => !card.closest(AD));
      const found = all.flatMap(({ card, id }) => (id ? [{ card, row: { id, title: titleOf(card), short: card.querySelector('a[href^="/shorts/"]') !== null, badge: (ask ? numbers.of(id) : numbers.known(id))?.badge ?? null } satisfies Row }] : []));
      const rows = where === 'channel' && ask ? pageScores(found.map((f) => f.row)) : found.map((f) => f.row), about = { now: Date.now(), usualLikes: usualLikes(rows) };
      const its = found.map(({ card }, i) => {
        const row = rows[i], out = (settings!['hide-shorts'] && !onlyShorts && row.short) || (ai === 'hide' && labels.has(row.id));
        return { card, row, out, fits: out ? false : fits(row, filters, about) };
      });
      return { its, ask, others: all.filter(({ id }) => !id).map(({ card }) => card), reading: ask ? rows.filter(({ id }) => !numbers.known(id)).length : 0 };
    }
    let state = read(), ordered = new Set<HTMLElement>();
    const matching = () => state.its.filter((it) => it.fits);
    /** A video can stand in a list twice, and in a row of its own too. */
    const once = <T extends { row: Row }>(its: T[]) => its.filter(({ row }, i) => its.findIndex((it) => it.row.id === row.id) === i);
    /** Videos that would match, if only somebody had worked out their score. */
    const scorable = () => (needScores(filters, sort) ? once(state.its).filter(({ out, fits: yes, row }) => !out && row.badge?.outlier === 'ask' && yes !== false) : []);
    const missing = () => (state.ask ? once(state.its).filter(({ out, row }) => !out && !row.badge && numbers.known(row.id)).length : 0);

    function apply() {
      if (now !== mine) return;
      state = read();
      if (!style.isConnected) doc.head.append(style);
      for (const { card, row, fits: yes } of state.its) {
        mark(itemOf(card), HIDDEN, !yes);
        mark(card, BLURRED, ai === 'blur' && labels.has(row.id) && !shownAnyway.has(row.id));
      }
      for (const card of state.others) mark(itemOf(card), HIDDEN, active()); // playlists, mixes and channels are no videos
      hideEmptyShelves();
      for (const end of doc.querySelectorAll(END)) mark(end, HIDDEN, paused()); // else YouTube loads on and on while few videos are left
      order();
      if (saving && !state.reading) {
        saving = false;
        save(toCsv(csvRows(sorted(once(matching()).map((it) => it.row), sort))), `youtube-${where}-videos.csv`);
      }
      draw();
    }
    function hideEmptyShelves() {
      const left = new Map<Element, boolean>();
      for (const { card } of [...state.its, ...state.others.map((card) => ({ card }))]) {
        const shelf = card.closest(SHELF);
        if (shelf) left.set(shelf, left.get(shelf) || !itemOf(card).hasAttribute(HIDDEN));
      }
      for (const [shelf, some] of left) mark(shelf, HIDDEN, !some);
    }

    /** Sorts by CSS alone: YouTube's own parts stay where YouTube put them. Rows inside the list come after it. */
    function order() {
      const mains = sort ? matching().filter(({ card }) => !card.closest(SHELF)) : [], place = new Map(sorted(mains.map((it) => it.row), sort).map((row, i) => [row.id, i - mains.length]));
      const items = new Map(mains.map(({ card, row }) => [itemOf(card) as HTMLElement, String(place.get(row.id))]));
      for (const el of ordered) if (!items.has(el)) el.style.removeProperty('order');
      for (const [el, at] of items) if (el.style.order !== at) el.style.setProperty('order', at);
      ordered = new Set(items.keys());
      const { list, between } = around([...items.keys()]);
      for (const name of [LIST, FLAT]) for (const el of doc.querySelectorAll(`[${name}]`)) if (name === LIST ? el !== list : !between.has(el)) el.removeAttribute(name);
      if (list && !list.hasAttribute(LIST) && !/flex|grid/.test(doc.defaultView!.getComputedStyle(list).display)) list.setAttribute(LIST, '');
      for (const el of between) mark(el, FLAT, true);
    }

    function draw() {
      bar?.draw({ filters, sort, preset, hideShorts: settings!['hide-shorts'], ai, total: once(state.its).filter((it) => !it.out).length, found: once(matching()).length, reading: state.reading, missing: missing(), scorable: scorable().length, looking: run !== null, scoring, saving, why });
      tip.check();
    }

    /** Waits until something is so; false: not in time, or I stopped it. */
    async function until(so: () => boolean, ms: number, its: object): Promise<boolean> {
      for (const end = Date.now() + ms; Date.now() < end;) {
        if (now !== mine || run !== its) return false;
        if (so()) return true;
        await new Promise((done) => setTimeout(done, poll));
      }
      return false;
    }
    const quiet = () => { for (const end of doc.querySelectorAll(`[${LOADING}]`)) end.removeAttribute(LOADING); };
    /** Lets YouTube load more of its list until `extra` more videos match, or that many more wait for a score: loading on wouldn't work those out. */
    async function look(extra: number, { found, unscored } = { found: 0, unscored: 0 }) {
      const its = run = {};
      quiet();
      why = null;
      draw();
      for (let pages = 0; ; pages++) {
        const answered = await until(() => !state.reading, NUMBERS_WAIT, its);
        if (run !== its) return;
        // Without numbers for these, more of them would tell nothing either.
        if (!answered || once(matching()).length >= found + extra || scorable().length >= unscored + extra || missing() >= ENOUGH) break;
        const ends = [...doc.querySelectorAll(END)].filter((it) => !it.closest('[hidden]'));
        if (!ends.length || pages === MAX_PAGES) { why = ends.length ? 'limit' : 'end'; break; }
        const before = cards.all().length;
        for (const end of ends) mark(end, LOADING, true);
        const came = await until(() => cards.all().length > before, PAGE_WAIT, its);
        if (run !== its) return; // whoever ended it did `quiet`, or loads by now
        quiet();
        if (!came) { why = 'slow'; break; }
        cards.look(); // and with it `apply`
      }
      run = null;
      if (now === mine) apply();
    }
    function choose(next: Filters, by: Sort, name: string | null) {
      [filters, sort, preset, run, why] = [next, by, name, null, null];
      quiet();
      apply();
      if (active()) void look(ENOUGH);
    }

    const acts: Acts = {
      preset(name) {
        const chosen = PRESETS.find((p) => p.label === name && p.on === kind)!;
        if (preset === name) choose(NONE, '', null);
        else choose({ ...NONE, ...chosen.filters }, chosen.sort, name);
      },
      filter: (next) => choose(next, sort, null),
      sort(by) { sort = by; apply(); },
      reset: () => choose(NONE, '', null),
      more: () => void look(ENOUGH, { found: once(matching()).length, unscored: scorable().length }),
      stop() { run = null; quiet(); apply(); },
      async scores() {
        const its = filters;
        scoring = true;
        draw();
        const tried = (it: { row: Row }) => Number(numbers.known(it.row.id)?.asked === 'failed');
        for (const { row } of scorable().toSorted((a, b) => tried(a) - tried(b)).slice(0, SCORES)) {
          await numbers.score(row.id);
          if (now !== mine) return;
          if (filters !== its || numbers.known(row.id)?.asked === 'paused') break;
        }
        scoring = false;
        apply();
      },
      save() { saving = true; apply(); },
      hideShorts: (on) => void hideShorts(on).catch(() => {}).then(draw),
      ai: (mode) => void saveAi(mode).catch(() => {}).then(draw),
    };

    const remove = page.keep({
      place: PLACES.videos, where: 'beforebegin',
      make() {
        if (!cards.all().length) return null; // the empty home page of somebody who is signed out
        bar = makeBar(doc, tip, kind, onlyShorts, acts);
        draw();
        return bar.host;
      },
    });
    function end() {
      run = null;
      remove();
      cards.stop();
      style.remove();
      for (const el of ordered) el.style.removeProperty('order');
      for (const name of OURS) for (const el of doc.querySelectorAll(`[${name}]`)) el.removeAttribute(name);
    }
    void labelled().catch(() => undefined).then((known) => {
      for (const id of known ?? []) labels.add(id);
      if (now !== mine) return;
      cards.renew();
    });
  }

  page.onMove(() => { visit(); if (settings?.filters) reader.look(); });
  return {
    /** null: nothing now. */
    show(next: Settings | null, mode: AiMode) {
      const changed = mode !== ai, wasOn = settings?.filters;
      settings = next;
      ai = mode;
      visit();
      if (changed) now?.cards.renew();
      if (next?.filters && !wasOn) reader.look();
      if (!next?.filters) reader.stop();
    },
    stop() {
      settings = null;
      leave();
      forget();
      reader.stop();
    },
  };
}

/** What stands for one video in the list: hiding the card alone would leave its place empty. */
function itemOf(card: Element): Element {
  const item = card.closest(ITEM);
  if (item) return item;
  let at = card;
  while (at.parentElement?.localName === 'div' && !at.parentElement.id && at.parentElement.childElementCount === 1) at = at.parentElement;
  return at;
}

function titleOf(card: Element): string {
  const head = card.querySelector('h3');
  return (head?.getAttribute('title') ?? head?.querySelector('[title]')?.getAttribute('title') ?? head?.textContent ?? '').trim();
}

/** The closest part of the page that holds all of these, and everything between it and them. */
function around(items: Element[]): { list: Element | null; between: Set<Element> } {
  const between = new Set<Element>();
  let list = items[0]?.parentElement ?? null;
  while (list && !items.every((it) => list!.contains(it))) list = list.parentElement;
  for (const it of items) for (let at = it.parentElement; at && at !== list; at = at.parentElement) between.add(at);
  return { list, between };
}
