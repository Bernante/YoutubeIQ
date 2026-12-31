import type { Badges } from '../../server/extension-badges.ts';
import type { Found, Results, Searched } from '../../server/extension-search.ts';
import { createCards, RESULTS } from './cards.ts';
import { PLACES, READY, type Page } from './page.ts';
import type { Acts as PanelActs } from './panel-view.ts';
import { drawCompanion, makeTags, NARROW, type Acts, type Shown, type Sort } from './search-view.ts';
import type { Settings } from './settings.ts';
import { createTip } from './tip.ts';

/** A search I only pass by costs nothing: the first question waits this long. */
const SETTLE = 1_000;
/** And until YouTube has put the new results in place of the old ones, but not longer than this. */
const PATIENCE = 8_000;
/** Results that come while I scroll are gathered for this long. */
const GATHER = 400, AT_ONCE = 50, MAX_TERM = 100;
const SECTIONS = ['search-score', 'search-stats', 'search-channels', 'search-related'] as const;
const SWITCHES = ['companion', 'search-tags', ...SECTIONS] as const;

type Deps = Pick<PanelActs, 'copy'> & {
  doc: Document;
  page: Page;
  /** All three ask our server through the background worker; `undefined`: no answer. Only `scoreTerm` can spend a search. */
  look: (term: string) => Promise<Searched | undefined>;
  scoreTerm: (term: string) => Promise<Searched | undefined>;
  results: (term: string, ids: string[]) => Promise<Results | undefined>;
  onPaused: (paused: NonNullable<Badges['paused']>) => void;
  /** Whether I closed the companion, on this or another search. */
  isCompanionClosed: () => Promise<boolean>;
  saveCompanionClosed: (closed: boolean) => Promise<unknown>;
};

/** What this page searched for; null on every other page. */
function termHere({ pathname, search }: Location): string | null {
  const term = pathname === '/results' ? (new URLSearchParams(search).get('search_query') ?? '').trim().replace(/\s+/g, ' ').toLowerCase() : '';
  return term && term.length <= MAX_TERM ? term : null;
}

/** The Search Companion next to YouTube's results, and the Keywords chip under each. Nothing happens before `show` gives the settings. */
export function createSearch({ doc, page, look, scoreTerm, results: ask, onPaused, isCompanionClosed, saveCompanionClosed, copy }: Deps, { settle = SETTLE } = {}) {
  const tip = createTip(doc);
  /** One search's visit. Every answer that comes later than the next one looks at `now` first, so it never shows another search's numbers. */
  type Visit = { term: string; end: () => void };
  let settings: Settings | null = null, now: Visit | null = null, sort: Sort = 'views';

  function leave() {
    const before = now;
    now = null;
    before?.end();
    tip.hide();
  }

  /** `ready`: the results on the page are those of this search. */
  function visit(ready = true) {
    const term = settings && termHere(doc.location);
    if (term && now?.term === term) return;
    leave();
    if (term) start(term, settings!, ready);
  }

  function start(term: string, on: Settings, ready: boolean) {
    const companion = on.companion && SECTIONS.some((id) => on[id]), tags = on['search-tags'];
    if (!companion && !tags) return;
    const mine: Visit = now = { term, end: () => {} };
    const known = new Map<string, Found>(), asked = new Set<string>(), waiting = new Set<string>();
    const shown: Shown = { closed: true, settings: on, about: 'loading', results: [], waiting: true, failed: false, paused: null, sort };
    let timer: ReturnType<typeof setTimeout> | undefined, settled = false, running = 0, looking = false, placed = false, drawn = '', root: ShadowRoot | null = null;

    const cards = createCards(doc, { on: () => now === mine, kinds: RESULTS, make, looked: () => { if (cards.ids().join() !== drawn) draw(); } });
    /** Whether I can see the companion's numbers: what nobody sees is not asked. */
    const isOpen = () => placed && !shown.closed && doc.defaultView!.innerWidth > NARROW;
    const wantsNumbers = () => tags || (isOpen() && (on['search-stats'] || on['search-channels']));
    const wantsAbout = () => isOpen() && (on['search-score'] || on['search-related']);

    function draw() {
      if (now !== mine || !root) return;
      const ids = cards.ids();
      drawn = ids.join();
      // Only what stands on the page: YouTube leaves the results of the last search there for a moment, and a filter takes some away.
      Object.assign(shown, { results: ids.flatMap((id) => known.get(id) ?? []), waiting: !settled || running > 0 || waiting.size > 0, sort });
      drawCompanion(doc, root, tip, shown, acts);
      tip.check();
    }

    function make(id: string): Element | null {
      const its = known.get(id);
      if (!its && !asked.has(id)) { waiting.add(id); gather(); }
      return tags && its?.tags.length ? makeTags(doc, its.tags, copy) : null;
    }
    function gather() {
      if (settled && waiting.size && wantsNumbers()) timer ??= setTimeout(flush, GATHER);
    }
    function flush() {
      timer = undefined;
      const ids = cards.ids().filter((id) => waiting.has(id));
      waiting.clear(); // one that is gone comes again when YouTube shows it again
      for (let i = 0; i < ids.length; i += AT_ONCE) void fetchThese(ids.slice(i, i + AT_ONCE));
      if (!ids.length) draw();
    }
    async function fetchThese(ids: string[]) {
      for (const id of ids) asked.add(id);
      running++;
      const answer = await ask(term, ids).catch(() => undefined);
      running--;
      if (now !== mine) return;
      for (const video of answer?.videos ?? []) known.set(video.id, video);
      if (!answer) shown.failed = true;
      if (answer?.paused) { shown.paused = answer.paused; onPaused(answer.paused); }
      cards.look();
      draw();
    }

    const askAll = () => { gather(); void askAbout(); };
    async function askAbout() {
      if (!settled || looking || !wantsAbout() || typeof shown.about !== 'string') return;
      looking = true;
      shown.about = 'loading';
      draw();
      const answer = await look(term).catch(() => undefined);
      looking = false;
      if (now !== mine) return;
      shown.about = answer ?? 'failed';
      draw();
    }

    const acts: Acts = {
      close(closed) {
        shown.closed = closed;
        saveCompanionClosed(closed).catch(() => {}); // then only this search remembers it
        draw();
        askAll(); // while it is closed nothing is asked for it
      },
      again() {
        shown.failed = false;
        for (const id of asked) if (!known.has(id)) asked.delete(id);
        cards.look();
        draw();
        void askAbout();
      },
      sort(by) { sort = by; draw(); },
      async score() {
        shown.scoring = 'busy';
        draw();
        const answer = await scoreTerm(term).catch(() => undefined);
        if (now !== mine) return;
        if (answer) shown.about = answer;
        if (answer?.paused) onPaused(answer.paused);
        shown.scoring = answer ? undefined : 'failed';
        draw();
      },
    };

    let remove = () => {};
    mine.end = () => { clearTimeout(timer); clearTimeout(first); clearTimeout(last); doc.removeEventListener(READY, onReady); doc.removeEventListener('visibilitychange', begin); doc.defaultView!.removeEventListener('resize', askAll); remove(); cards.stop(); };
    let rested = false;
    const begin = () => {
      if (settled || !rested || !ready || doc.hidden) return;
      settled = true;
      cards.look();
      askAll();
      draw();
    };
    const onReady = () => { ready = true; begin(); };
    doc.addEventListener(READY, onReady);
    doc.addEventListener('visibilitychange', begin); // a tab I don't look at waits
    doc.defaultView!.addEventListener('resize', askAll);
    const first = setTimeout(() => { rested = true; begin(); }, settle), last = setTimeout(onReady, settle + PATIENCE);
    if (companion) void isCompanionClosed().catch(() => false).then((closed) => {
      if (now !== mine) return;
      shown.closed = closed;
      const host = doc.createElement('youtubeiq-companion');
      root = host.attachShadow({ mode: 'open' });
      for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation()); // no shortcuts of YouTube
      draw();
      remove = page.keep({ place: PLACES.results, where: 'beforeend', make: () => { placed = true; askAll(); return host; } });
    });
  }

  page.onMove(visit); // at once, before anything is asked: the old search's numbers go with it
  return {
    /** null: nothing now. */
    show(next: Settings | null) {
      const same = settings && next && SWITCHES.every((id) => settings![id] === next[id]);
      settings = next;
      if (!same) leave();
      visit();
    },
    stop() { settings = null; leave(); },
  };
}
