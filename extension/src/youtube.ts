import type { State } from './about.ts';
import { makeNotice } from './notice.ts';
import { createPage, PLACES } from './page.ts';
import type { Settings } from './settings.ts';

type Deps = {
  doc: Document;
  /** How the connection stands; fails when the extension was reloaded or removed while this page stayed open. */
  state: () => Promise<State | undefined>;
  settings: () => Promise<Settings>;
  onSettings: (then: () => void) => () => void;
};

/** Everything the extension does on a page of YouTube. Returns how to stop it. */
export function onYouTube({ doc, state, settings, onSettings }: Deps): () => void {
  const page = createPage(doc);
  let shown: State = 'ok', closed: State | null = null, remove = () => {}, latest = 0;

  async function look() {
    const mine = ++latest;
    let now: State;
    try {
      now = (await settings()).notice ? (await state()) ?? 'ok' : 'ok';
    } catch {
      return stop(); // this copy of the extension is gone; the new one starts when I reload the page
    }
    if (mine !== latest || now === shown) return;
    remove();
    remove = () => {};
    shown = now;
    if (now === 'ok') closed = null;
    else if (now !== closed) remove = page.keep({ place: PLACES.topBar, where: 'afterbegin', make: () => makeNotice(doc, now, () => { closed = now; remove(); }) });
  }
  const onVisible = () => { if (!doc.hidden) void look(); };

  page.onMove(() => void look());
  const forget = onSettings(() => void look());
  doc.addEventListener('visibilitychange', onVisible); // I may have connected it in another tab
  void look();

  function stop() {
    latest++;
    doc.removeEventListener('visibilitychange', onVisible);
    page.stop();
    try { forget(); } catch { /* it is gone already */ }
  }
  return stop;
}
