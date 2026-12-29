import type { State } from './about.ts';
import { createBadges } from './badges.ts';
import { makeNotice, type Trouble } from './notice.ts';
import { createPage, PLACES } from './page.ts';
import type { Settings } from './settings.ts';

type Deps = Pick<Parameters<typeof createBadges>[0], 'doc' | 'numbers' | 'score' | 'turn'> & {
  /** How the connection stands; fails when the extension was reloaded or removed while this page stayed open. */
  state: () => Promise<State | undefined>;
  settings: () => Promise<Settings>;
  onSettings: (then: () => void) => () => void;
};

/** Everything the extension does on a page of YouTube. Returns how to stop it. */
export function onYouTube({ doc, state, settings, onSettings, ...badgesNeed }: Deps): () => void {
  const page = createPage(doc);
  type Kind = State | 'paused';
  let shown: Kind = 'ok', closed: Kind | null = null, remove = () => {}, latest = 0, paused: Exclude<Trouble, string> | null = null;
  const badges = createBadges({
    doc, ...badgesNeed,
    onPaused: (now) => {
      const before = paused;
      paused = now.limit ? now : null; // a limit of 0 is my own choice, no news
      if (!before && paused) void look();
    },
  });

  async function look() {
    const mine = ++latest;
    let on: Settings, stands: State;
    try {
      on = await settings();
      stands = on.notice || on.badges ? (await state()) ?? 'ok' : 'ok';
    } catch {
      return stop(); // this copy of the extension is gone; the new one starts when I reload the page
    }
    if (mine !== latest) return;
    badges.show(on.badges && stands !== 'signed-out' ? on : null); // unreachable: what is known may stay
    if (paused && Date.now() >= Date.parse(paused.resetsAt)) paused = null;
    const now: Kind = !on.notice ? 'ok' : stands === 'ok' && on.badges && paused ? 'paused' : stands;
    if (now === shown) return;
    remove();
    remove = () => {};
    shown = now;
    const trouble = now === 'paused' ? paused! : now;
    if (trouble === 'ok') closed = null;
    else if (now !== closed) remove = page.keep({ place: PLACES.topBar, where: 'afterbegin', make: () => makeNotice(doc, trouble, () => { closed = now; remove(); }) });
  }
  const onVisible = () => { if (!doc.hidden) void look(); };

  page.onMove(() => void look());
  const forget = onSettings(() => void look());
  doc.addEventListener('visibilitychange', onVisible); // I may have connected it in another tab
  void look();

  function stop() {
    latest++;
    doc.removeEventListener('visibilitychange', onVisible);
    badges.stop();
    page.stop();
    try { forget(); } catch { /* it is gone already */ }
  }
  return stop;
}
