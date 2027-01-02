/** Places on YouTube's pages. The first that is on the page and not hidden counts, so an older name can stand behind a newer one. */
export const PLACES = {
  /** The right end of the bar at the top, on every page. */
  topBar: ['ytd-masthead #end', '#masthead-container #end'],
  /** Above the recommendations next to a video. In a narrow window YouTube moves this whole part under the video, and ours with it. */
  beside: ['ytd-watch-flexy #related'],
  /** Above what a tab of a channel shows, under the channel's name and tabs. */
  channel: ['ytd-browse ytd-two-column-browse-results-renderer > #primary'],
  /** The row that holds the search results. Its own second column is empty and hidden. */
  results: ['ytd-search ytd-two-column-search-results-renderer'],
  /** The first part of YouTube's menu on the left: Home, Shorts. Built when the menu opens for the first time. */
  guide: ['ytd-guide-renderer #sections > ytd-guide-section-renderer #items'],
  /** YouTube's Create menu, only there for who is signed in; built on a click on Create. */
  create: ['ytd-popup-container ytd-multi-page-menu-renderer[menu-style="multi-page-menu-style-type-creation"] #sections'],
  /** The list of videos on the home page, Subscriptions and a channel's tabs; of the search results; and of a playlist. */
  videos: ['ytd-rich-grid-renderer > #contents', 'ytd-search ytd-section-list-renderer > #contents', 'ytd-browse yt-section-list-renderer > .ytSectionListRendererContents'],
};

/** YouTube's own event: the page it went to is there. Until then the old page's parts still stand. */
export const READY = 'yt-navigate-finish';

export type Kept = {
  place: readonly string[];
  /** Where in that place, as in `insertAdjacentElement`. */
  where: InsertPosition;
  /** Makes what goes there; null: nothing just now. */
  make: () => Element | null;
};

/**
 * Puts things of ours into YouTube's page and keeps them there while YouTube builds and rebuilds it. YouTube changes pages without loading
 * them again, so after each change we look for the places anew, for a few seconds. What isn't found by then is left out without a word:
 * YouTube must never break or slow down because of us.
 */
export function createPage(doc: Document, { giveUpAfter = 10_000, pause = 200 } = {}) {
  const view = doc.defaultView!, kept = new Map<Kept, Element | null>(), moved = new Set<(ready: boolean) => void>();
  let timer: ReturnType<typeof setTimeout> | undefined, end: ReturnType<typeof setTimeout> | undefined, address = view.location.href;

  /** YouTube keeps pages I left in the document, hidden. */
  const find = (names: readonly string[]) => names.flatMap((name) => [...doc.querySelectorAll(name)]).find((el) => !el.closest('[hidden]'));

  function put() {
    for (const [thing, element] of kept) {
      if (element?.isConnected && !element.closest('[hidden]')) continue;
      try {
        const place = find(thing.place);
        if (!place) continue;
        const made = element ?? thing.make();
        if (made) place.insertAdjacentElement(thing.where, made);
        kept.set(thing, made);
      } catch {
        kept.delete(thing); // a fault of ours: without it from now on
      }
    }
  }
  const observer = new view.MutationObserver(() => { timer ??= setTimeout(() => { timer = undefined; put(); }, pause); });

  function rest() {
    observer.disconnect();
    clearTimeout(timer);
    clearTimeout(end);
    timer = undefined;
  }
  /** Looks for the places now, and whenever the page changes in the next seconds. */
  function look() {
    rest();
    put();
    if (!kept.size) return;
    observer.observe(doc.documentElement, { childList: true, subtree: true });
    end = setTimeout(rest, giveUpAfter);
  }

  function onMove(e: Event) {
    if (view.location.href !== address) {
      address = view.location.href;
      for (const then of moved) then(e.type === READY);
    }
    look();
  }
  // Chrome's own word for a new address, and YouTube's for a page that is ready.
  const navigation = (view as { navigation?: EventTarget }).navigation;
  navigation?.addEventListener('currententrychange', onMove);
  doc.addEventListener(READY, onMove);

  return {
    /** Returns how to take it away again. */
    keep(thing: Kept): () => void {
      kept.set(thing, null);
      look();
      return () => {
        kept.get(thing)?.remove();
        kept.delete(thing);
      };
    },
    /** Looks for the places once more: YouTube may just build a part of its page. */
    again: look,
    /** Calls `then` when YouTube goes to another page. `ready`: what is on it is the new page's already; else `READY` comes later. */
    onMove(then: (ready: boolean) => void) { moved.add(then); },
    /** Takes everything away and listens to nothing any more. */
    stop() {
      rest();
      navigation?.removeEventListener('currententrychange', onMove);
      doc.removeEventListener(READY, onMove);
      for (const element of kept.values()) element?.remove();
      kept.clear();
      moved.clear();
    },
  };
}
export type Page = ReturnType<typeof createPage>;
