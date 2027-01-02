/** What the small window next to a badge says. */
export type Told = { title: string; text: string; button?: { text: string; act: () => void } };

/* Its own small world, as in notice.ts. Colours: web/src/styles.css. */
const CSS = `:host{all:initial}
div{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:max-content;max-width:min(280px,calc(100vw - 16px));padding:12px;border:1px solid #232c38;border-radius:12px;background:#151b23;color:#f2f5f8;font:400 12px/18px Inter,Roboto,Arial,sans-serif;box-shadow:0 8px 24px rgb(0 0 0/.4)}
strong{display:block;margin-bottom:4px;font-weight:600}p{margin:0;color:#c5ccd6;white-space:pre-line}button{margin:8px 0 -4px -8px;padding:4px 8px;border:0;border-radius:6px;background:none;color:#2fe0a0;font:600 12px/18px Inter,Roboto,Arial,sans-serif;cursor:pointer}
button:hover{background:#1c2430}:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}`;
const WAIT = 250, LEAVE = 200;

/** One small window for all badges: beside the badge I point at, above everything else on the page. */
export function createTip(doc: Document) {
  const view = doc.defaultView!;
  let host: Element | null = null, box: HTMLElement | null = null, timer: ReturnType<typeof setTimeout> | undefined, anchor: HTMLElement | null = null, staying = false;

  function hide() {
    clearTimeout(timer);
    host?.remove();
    host = box = anchor = null;
    doc.removeEventListener('scroll', hide, true);
    doc.removeEventListener('pointerdown', outside, true);
    doc.removeEventListener('keydown', escape, true);
  }
  const later = (then: () => void, ms: number) => { clearTimeout(timer); timer = setTimeout(then, ms); };
  const outside = (e: Event) => { if (host && !e.composedPath().includes(host)) hide(); };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    const back = anchor, mine = host && doc.activeElement === host;
    hide();
    if (mine) back?.focus();
  };

  function show({ left, top, bottom }: Pick<DOMRect, 'left' | 'top' | 'bottom'>, { title, text, button }: Told, { by = null, focus = false, stay = false }: { by?: HTMLElement | null; focus?: boolean; stay?: boolean } = {}) {
    hide();
    host = doc.createElement('youtubeiq-tip');
    box = doc.createElement('div');
    anchor = by;
    staying = stay;
    const style = doc.createElement('style'), head = doc.createElement('strong'), words = doc.createElement('p');
    style.textContent = CSS;
    head.textContent = title;
    words.textContent = text;
    box.setAttribute('role', stay ? 'status' : 'group');
    box.setAttribute('popover', 'manual'); // YouTube's own parts can't cover or cut it
    box.append(head, words);
    if (button) {
      const does = doc.createElement('button');
      does.type = 'button';
      does.textContent = button.text;
      does.addEventListener('click', () => { hide(); button.act(); });
      box.append(does);
    }
    for (const type of ['click', 'keydown', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation()); // no shortcuts of YouTube
    if (!stay) {
      box.addEventListener('mouseenter', () => clearTimeout(timer));
      box.addEventListener('mouseleave', () => later(hide, LEAVE));
      doc.addEventListener('scroll', hide, true);
    }
    host.attachShadow({ mode: 'open' }).append(style, box);
    doc.body.append(host);
    box.showPopover?.();
    const { width, height } = box.getBoundingClientRect(), below = bottom + 6;
    box.style.left = `${Math.max(8, Math.min(left, view.innerWidth - width - 8))}px`;
    box.style.top = `${below + height > view.innerHeight - 8 ? Math.max(8, top - height - 6) : below}px`;
    doc.addEventListener('pointerdown', outside, true);
    doc.addEventListener('keydown', escape, true);
    if (focus) box.querySelector('button')?.focus();
  }

  return {
    /** A note at a place on the screen, open until I click elsewhere. */
    note(at: DOMRect, told: Told) { show(at, told, { stay: true }); },
    hide,
    /** Opens it at a part of YouTube's own that I point at, until I leave both. */
    at(by: HTMLElement, told: Told) {
      show(by.getBoundingClientRect(), told, { by });
      by.addEventListener('mouseleave', () => later(() => { if (anchor === by) hide(); }, LEAVE), { once: true });
    },
    /** Closes it, unless it is a note. */
    leave() { if (!staying || !host) hide(); },
    /** Closes it when its badge is no longer on the page. */
    check() { if (anchor && !anchor.isConnected) hide(); },
    /** Opens it when I point at `by` or reach it with the keyboard; `click`: what a click does instead of keeping it open. */
    on(by: HTMLElement, told: Told, click?: () => void) {
      by.addEventListener('mouseenter', () => later(() => { if (by.isConnected) show(by.getBoundingClientRect(), told, { by }); }, WAIT));
      by.addEventListener('mouseleave', () => later(() => { if (anchor === by) hide(); }, LEAVE));
      by.addEventListener('focus', () => { if (by.matches(':focus-visible')) show(by.getBoundingClientRect(), told, { by }); });
      by.addEventListener('blur', () => later(() => { if (anchor === by && doc.activeElement !== host) hide(); }, LEAVE));
      by.addEventListener('click', () => (click ? (hide(), click()) : show(by.getBoundingClientRect(), told, { by, focus: true })));
    },
  };
}
export type Tip = ReturnType<typeof createTip>;
