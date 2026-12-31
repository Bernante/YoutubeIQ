const ITEM = 'ai-seen', MOST = 2_000;
const VIDEO_ID = /^[\w-]{11}$/;
/** "AI: Content was made with AI", on a badge next to a video's title and on a button of a Short. Never a title that says something like it. */
const LABEL = ':is(badge-shape, button)[aria-label^="AI: " i][aria-label$="made with AI" i]';
/** How often a video's page is looked at after I open it, and how long between two looks. */
const LOOKS = 8, BETWEEN = 1_500;

const hasLabel = (within: ParentNode) => within.querySelector(LABEL) !== null;

/** The videos I opened that carry YouTube's label, the newest 2,000. In this browser only. */
export function createLabels(area: Pick<chrome.storage.StorageArea, 'get' | 'set'>) {
  const all = async () => ((await area.get(ITEM))[ITEM] as string[] | undefined) ?? [];
  let turn: Promise<unknown> = Promise.resolve();
  return {
    all,
    /** One after the other, so that two tabs never overwrite each other's. */
    add(id: string): Promise<void> {
      const mine = turn.then(async () => {
        const known = await all();
        if (!known.includes(id)) await area.set({ [ITEM]: [...known, id].slice(-MOST) });
      });
      turn = mine.catch(() => {});
      return mine;
    },
  };
}
export type Labels = ReturnType<typeof createLabels>;

/** The video whose own page this is, once the page shows it: for a moment YouTube has the new address and still the old video. */
function videoHere(doc: Document): { id: string; at: Element } | null {
  const { pathname, search } = doc.location, short = /^\/shorts\/([\w-]{11})$/.exec(pathname)?.[1], id = short ?? (pathname === '/watch' ? new URLSearchParams(search).get('v') : null);
  const at = id && [...doc.querySelectorAll(short ? 'ytd-shorts ytd-reel-video-renderer' : `ytd-watch-flexy[video-id="${VIDEO_ID.test(id) ? id : ''}"] ytd-watch-metadata #title`)].find((it) => !it.closest('[hidden]') && (!short || hasLabel(it)));
  return at ? { id, at } : null;
}

/**
 * Reads YouTube's label on the page of the video I opened. YouTube shows it nowhere else: not on the cards, and its API doesn't give it for
 * other people's videos (checked 2026-12-31). `look` starts anew on each page; `saw` gets a video whose label stood there twice in a row.
 */
export function createLabelReader(doc: Document, saw: (id: string) => void, { between = BETWEEN } = {}) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  function stop() { clearTimeout(timer); }
  function look() {
    stop();
    let left = LOOKS, before: string | null = null;
    const next = () => {
      const here = videoHere(doc), id = here && hasLabel(here.at) ? here.id : null;
      if (id && id === before) return saw(id);
      before = id;
      if (--left > 0) timer = setTimeout(next, between);
    };
    if (/^\/(watch$|shorts\/)/.test(doc.location.pathname)) timer = setTimeout(next, between);
  }
  return { look, stop };
}
