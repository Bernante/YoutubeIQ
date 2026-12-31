/** The kinds of video cards on YouTube's pages: the card, its link to the video, and where our line goes. A kind YouTube no longer uses finds nothing and costs nothing. */
type Kind = { card: string; link: string; place: string; where: InsertPosition };
const KINDS: Kind[] = [
  // Home, subscriptions, and next to a video.
  { card: 'yt-lockup-view-model', link: 'a.ytLockupMetadataViewModelTitle', place: '.ytLockupMetadataViewModelTextContainer', where: 'beforeend' },
  // Search results.
  { card: 'ytd-video-renderer', link: 'a#video-title', place: 'ytd-video-meta-block', where: 'afterend' },
  // Shorts on any of them.
  { card: 'ytm-shorts-lockup-view-model', link: 'a.shortsLockupViewModelHostEndpoint', place: '.shortsLockupViewModelHostOutsideMetadataSubhead', where: 'afterend' },
];
/** Only search results, with ours under everything else on the card. */
export const RESULTS: Kind[] = [{ card: 'ytd-search ytd-video-renderer', link: 'a#video-title', place: '.text-wrapper', where: 'beforeend' }];
const HREF = { attributes: true, attributeFilter: ['href'] };
const MAX_TRIES = 5;

/** The video a card's link opens; null for playlists, mixes, channels and anything else. `inList`: on a playlist's own page each video's link names the list and its place in it. */
export function videoOf(href: string | null | undefined, inList = false): string | null {
  if (!href || !URL.canParse(href, 'https://www.youtube.com')) return null;
  const { origin, pathname, searchParams } = new URL(href, 'https://www.youtube.com');
  if (origin !== 'https://www.youtube.com' || (searchParams.has('list') && !(inList && searchParams.has('index')))) return null;
  const id = pathname === '/watch' ? searchParams.get('v') : /^\/shorts\/([^/]+)$/.exec(pathname)?.[1];
  return id && /^[\w-]{11}$/.test(id) ? id : null;
}

/**
 * Puts something of ours on every video card, for as many cards as YouTube shows. YouTube uses a card again for another video, so each card
 * we wrote on is watched by itself, and what belongs to the old video goes before the page is drawn again. New cards come while a page
 * builds, while I scroll or after a click, so we look for them only in the seconds after one of those. `on`: whether this page is one of ours.
 * `make`: what goes on the card of a video; null: nothing, or not yet (`look` asks again). `gone`: a card lost what was on it. `looked`: we
 * went over the cards. `inList`: this is the page of a playlist.
 */
export function createCards(doc: Document, { on, make, gone = () => {}, looked = () => {}, kinds = KINDS, inList = false }: { on: () => boolean; make: (id: string) => Element | null; gone?: () => void; looked?: () => void; kinds?: Kind[]; inList?: boolean }, { awake = 10_000, pause = 250 } = {}) {
  const ANY = kinds.map(({ card }) => card).join();
  const view = doc.defaultView!, navigation = (view as { navigation?: EventTarget }).navigation;
  type Shown = { id: string; ours: Element; tries: number };
  const shown = new WeakMap<Element, Shown>();
  let until = 0, timer: ReturnType<typeof setTimeout> | undefined, end: ReturnType<typeof setTimeout> | undefined;

  const idOf = (card: Element) => videoOf(card.querySelector(kinds.find((k) => card.matches(k.card))!.link)?.getAttribute('href'), inList);
  /** YouTube keeps pages I left in the document, hidden. */
  const all = () => [...doc.querySelectorAll(ANY)].filter((card) => !card.closest('[hidden]'));

  function drop(card: Element, { ours }: Shown) {
    ours.remove();
    shown.delete(card);
    gone();
  }

  function write(card: Element, { place, where }: Kind) {
    const id = idOf(card), before = shown.get(card);
    if (before?.id === id && before.ours.isConnected) return;
    if (before && before.id !== id) drop(card, before);
    const same = before?.id === id ? before : null;
    if (!id || (same && same.tries >= MAX_TRIES) || card.closest('[hidden]')) return; // YouTube keeps pages I left, hidden; or takes ours away each time
    const at = card.querySelector(place), ours = at && (same?.ours ?? make(id));
    if (!ours) return;
    at.insertAdjacentElement(where, ours);
    shown.set(card, { id, ours, tries: (same?.tries ?? 0) + 1 });
    reuse.observe(card, { subtree: true, childList: true, ...HREF });
  }

  function look() {
    clearTimeout(timer);
    timer = undefined;
    if (!on()) return;
    for (const kind of kinds) {
      for (const card of doc.querySelectorAll(kind.card)) {
        try { write(card, kind); } catch { /* left out: YouTube goes on without us */ }
      }
    }
    looked();
  }
  const soon = () => { timer ??= setTimeout(look, pause); };
  const arrivals = new view.MutationObserver(soon);

  // Runs before the page is drawn: a card never shows another video's numbers, not even for a moment.
  const reuse = new view.MutationObserver((changes) => {
    for (const card of new Set(changes.map(({ target }) => (target as Element).closest(ANY)))) {
      const now = card && shown.get(card);
      if (!now) continue;
      if (idOf(card) !== now.id) {
        drop(card, now);
        soon();
      } else if (!now.ours.isConnected) soon();
    }
  });

  function rest() {
    const left = until - Date.now();
    if (left > 0) {
      end = setTimeout(rest, left);
      return;
    }
    end = undefined;
    arrivals.disconnect();
  }
  function wake() {
    until = Date.now() + awake;
    if (end !== undefined) return;
    arrivals.observe(doc.documentElement, { subtree: true, childList: true, attributes: true, attributeFilter: ['href', 'hidden'] });
    end = setTimeout(rest, awake);
    soon();
  }
  const onMove = () => { wake(); soon(); };
  const PASSIVE = { capture: true, passive: true };
  navigation?.addEventListener('currententrychange', onMove);
  doc.addEventListener('yt-navigate-finish', onMove);
  doc.addEventListener('scroll', wake, PASSIVE);
  doc.addEventListener('click', wake, PASSIVE);
  wake();

  /** Takes ours off all cards, or off those of one video. */
  function clear(id?: string) {
    for (const card of doc.querySelectorAll(ANY)) {
      const now = shown.get(card);
      if (now && (!id || now.id === id)) drop(card, now);
    }
  }

  return {
    /** The videos on the page now, each once, in its order. */
    ids: () => [...new Set(all().flatMap((card) => idOf(card) ?? []))],
    /** Every card on the page now, in its order; `id` null: no video. */
    all: () => all().map((card) => ({ card, id: idOf(card) })),
    /** Goes over the cards again: there is something new to put on them. */
    look,
    /** Makes them anew, all or those of one video. */
    renew(id?: string) { clear(id); look(); },
    stop() {
      clearTimeout(timer);
      clearTimeout(end);
      arrivals.disconnect();
      reuse.disconnect();
      navigation?.removeEventListener('currententrychange', onMove);
      doc.removeEventListener('yt-navigate-finish', onMove);
      doc.removeEventListener('scroll', wake, PASSIVE);
      doc.removeEventListener('click', wake, PASSIVE);
      clear();
    },
  };
}
export type Cards = ReturnType<typeof createCards>;
