import { SITE } from './about.ts';
import { PLACES, type Page } from './page.ts';
import { part } from './panel-view.ts';
import type { SettingId, Settings } from './settings.ts';
import { TOOLS, type Tool } from './tools.ts';

/** In the menu on the left, each with its own switch. */
const ON_THE_LEFT = { 'guide-feed': 'feed', 'guide-ideas': 'ideas', 'guide-keywords': 'keywords', 'guide-competitors': 'competitors', 'guide-most-viewed': 'most-viewed', 'guide-audit': 'audit', 'guide-coach': 'coach' } as const satisfies Partial<Record<SettingId, Tool>>;
const UNDER_CREATE: Tool[] = ['ideas', 'titles', 'script', 'draft'];

/* Looks like YouTube's own entries, in both of its themes: its colours reach in here by their names. */
const CSS = `:host{all:initial;display:block}a{display:flex;align-items:center;box-sizing:border-box;height:40px;margin-bottom:2px;padding:0 12px;border-radius:10px;color:var(--yt-spec-text-primary,#0f0f0f);font:400 14px/20px Roboto,Arial,sans-serif;text-decoration:none;white-space:nowrap;cursor:pointer}
a:hover{background:var(--yt-spec-badge-chip-background,rgb(128 128 128/.15))}a:focus-visible{outline:2px solid currentColor;outline-offset:-2px}span{flex:none;display:grid;place-items:center;width:24px;height:24px;margin-right:24px;border-radius:7px;background:#2fe0a0;color:#0b0f14;font:700 11px/1 Inter,Roboto,Arial,sans-serif}`;
/* YouTube may fill the same box with another of its menus: there ours don't show. */
const CREATE_CSS = `:host{display:none;padding:8px 0;border-top:1px solid var(--yt-spec-10-percent-layer,rgb(128 128 128/.25))}:host-context([menu-style="multi-page-menu-style-type-creation"]){display:block}a{margin:0;padding:0 16px;border-radius:0}span{margin-right:16px}`;

/** A link to a page of ours: a click opens it over YouTube, a click with Ctrl or the middle button in a tab. */
export function toolLink(doc: Document, tool: Tool, open: (tool: Tool) => void, set: Record<string, string>, ...inside: (Node | string)[]): HTMLElement {
  const link = part(doc, 'a', { href: SITE + TOOLS[tool].path, target: '_blank', rel: 'noopener noreferrer', ...set }, ...inside);
  link.addEventListener('click', (e) => {
    if (e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    open(tool);
  });
  return link;
}
/** No shortcuts of YouTube, and no click its own entries would take. */
export const keepToUs = (host: Element) => { for (const type of ['click', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation()); };

/** Links to our pages in YouTube's menu on the left and in its Create menu. */
export function createMenuLinks({ doc, page, open }: { doc: Document; page: Page; open: (tool: Tool) => void }) {
  function list(name: string, tools: Tool[], css: string) {
    const host = doc.createElement(name), root = host.attachShadow({ mode: 'open' });
    keepToUs(host);
    root.append(part(doc, 'style', {}, css), ...tools.map((tool) => toolLink(doc, tool, open, {}, part(doc, 'span', { 'aria-hidden': 'true' }, 'IQ'), TOOLS[tool].label)));
    return host;
  }
  /** Keeps one list of links in its place, and makes it anew when others are wanted. */
  function place(where: readonly string[], name: string, css: string) {
    let now = '', remove = () => {};
    return (tools: Tool[]) => {
      if (tools.join() === now) return;
      now = tools.join();
      remove();
      remove = tools.length ? page.keep({ place: where, where: 'beforeend', make: () => {
        const host = list(name, tools, css);
        setTimeout(() => host.dispatchEvent(new (doc.defaultView!.Event)('iron-resize', { bubbles: true }))); // YouTube sized the Create menu before ours came: it measures it again
        return host;
      } }) : () => {};
    };
  }
  const left = place(PLACES.guide, 'youtubeiq-guide', CSS), create = place(PLACES.create, 'youtubeiq-create', CSS + CREATE_CSS);

  // YouTube builds both menus only when I open them, long after the page.
  const onClick = (e: Event) => { if ((e.target as Element | null)?.closest?.('ytd-masthead')) page.again(); };
  doc.addEventListener('click', onClick, { capture: true, passive: true });
  return {
    /** null: nothing now. */
    show(on: Settings | null) {
      left((Object.keys(ON_THE_LEFT) as (keyof typeof ON_THE_LEFT)[]).filter((id) => on?.[id]).map((id) => ON_THE_LEFT[id]));
      create(on?.['create-menu'] ? UNDER_CREATE : []);
    },
    stop() {
      doc.removeEventListener('click', onClick, { capture: true });
      left([]);
      create([]);
    },
  };
}
