import type { Badges } from '../../server/extension-badges.ts';
import type { Panel } from '../../server/extension-panel.ts';
import { PLACES, type Page } from './page.ts';
import { drawPanel, type Acts, type Shown, type Tab } from './panel-view.ts';
import { createTip } from './tip.ts';

/** A video I only pass by costs nothing: the panel waits this long. */
const SETTLE = 1_000;
/** And then for the video to play, but not longer than this: some never start by themselves. */
const PATIENCE = 8_000;

type Deps = Pick<Acts, 'copy' | 'save'> & {
  doc: Document;
  page: Page;
  /** Both ask our server through the background worker; `undefined`: no answer. */
  panel: (id: string) => Promise<Panel | undefined>;
  score: (id: string) => Promise<Badges | undefined>;
  onPaused: (paused: NonNullable<Badges['paused']>) => void;
  /** Whether I closed the panel, on this or another video. */
  isClosed: () => Promise<boolean>;
  saveClosed: (closed: boolean) => Promise<unknown>;
};

/** The video this page plays; null on every other page. */
function videoHere({ pathname, search }: Location): string | null {
  const id = pathname === '/watch' ? new URLSearchParams(search).get('v') : null;
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/** The player itself, not a preview on a card or an advertisement next to it. A paused one tells its time too while it loads. */
const plays = (it: HTMLMediaElement) => !it.paused && it.closest('#movie_player') !== null;

/** The panel next to a video. Nothing happens before `show(true)`. */
export function createPanel({ doc, page, panel: ask, score, onPaused, isClosed, saveClosed, copy, save }: Deps, { settle = SETTLE, patience = PATIENCE } = {}) {
  const tip = createTip(doc);
  /** One video's visit. Everything that comes later than the next one looks at `now` first, so it never shows another video's numbers. */
  type Visit = { id: string; end: () => void };
  let on = false, now: Visit | null = null, tab: Tab = 'performance';

  function leave() {
    now?.end();
    now = null;
    tip.hide();
  }

  /** Calls `then` once the video plays and I can see the page. */
  function whenPlaying(then: () => void): () => void {
    let late = false, settled = false;
    const look = (e?: Event) => { if (!doc.hidden && settled && (late || (e?.type === 'timeupdate' && plays(e.target as HTMLMediaElement)))) { stop(); then(); } };
    const timers = [setTimeout(() => { settled = true; }, settle), setTimeout(() => { late = true; look(); }, settle + patience)];
    const stop = () => { timers.forEach(clearTimeout); doc.removeEventListener('timeupdate', look, true); doc.removeEventListener('visibilitychange', look); };
    doc.addEventListener('timeupdate', look, true); // from the player itself; it doesn't bubble
    doc.addEventListener('visibilitychange', look);
    return stop;
  }

  function visit() {
    const id = videoHere(doc.location);
    if (on && id && now?.id === id) return;
    leave();
    if (!on || !id) return;
    const mine: Visit = now = { id, end: whenPlaying(() => void open(mine)) };
  }

  async function open(mine: Visit) {
    const closed = await isClosed().catch(() => false);
    if (now !== mine) return;
    const host = doc.createElement('youtubeiq-panel'), root = host.attachShadow({ mode: 'open' }), shown: Shown = { id: mine.id, closed, tab, panel: 'loading' };
    for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation()); // the player has a shortcut on nearly every key
    const draw = () => { if (now === mine) { drawPanel(doc, root, tip, shown, acts); tip.check(); } };

    let asking = false;
    async function load() {
      asking = true;
      shown.panel = 'loading';
      draw();
      const answer = await ask(mine.id).catch(() => undefined);
      asking = false;
      if (now !== mine) return;
      shown.panel = answer ?? 'failed';
      if (answer?.paused) onPaused(answer.paused);
      draw();
    }
    const acts: Acts = {
      copy, save,
      again: () => void load(),
      open: (next) => { tab = shown.tab = next; draw(); },
      close: (next) => {
        shown.closed = next;
        saveClosed(next).catch(() => {}); // then only this video remembers it
        if (!next && shown.panel === 'loading' && !asking) void load(); // while it is closed nothing is asked
        else draw();
      },
      score: async () => {
        shown.scoring = 'busy';
        draw();
        const answer = await score(mine.id).catch(() => undefined), video = answer?.videos[0];
        if (now !== mine || typeof shown.panel === 'string') return;
        if (answer?.paused) onPaused(answer.paused);
        if (video) shown.panel = { ...shown.panel, video };
        shown.scoring = answer?.paused ? 'paused' : 'failed'; // shows only while there is no score
        draw();
      },
    };
    let started = false;
    mine.end = page.keep({
      place: PLACES.beside, where: 'afterbegin',
      make: () => { // only once its place is there: a panel nobody sees costs nothing
        if (!started) { started = true; if (closed) draw(); else void load(); }
        return host;
      },
    });
  }

  page.onMove(visit); // at once, before anything is asked: the old video's numbers go with it
  return {
    show(want: boolean) { on = want; visit(); },
    stop() { on = false; leave(); },
  };
}
