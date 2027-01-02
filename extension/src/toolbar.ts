import { NUMBERS, type NumberName } from '../../server/live-numbers.ts';
import type { LiveStats, Toolbar } from '../../server/live-stats.ts';
import { about, amount, barsOf, LABELS, shown, valueOf } from '../../web/src/live-text.ts';
import { drawChart } from './chart.ts';
import { keepToUs, toolLink } from './menu-links.ts';
import { PLACES, type Page } from './page.ts';
import { button, CSS as PANEL_CSS, part, refillPart, type Child } from './panel-view.ts';
import type { Settings } from './settings.ts';
import { TOOLS, type Tool } from './tools.ts';

/** Under each number, where there is hardly any room; its full name is in its chart and for screen readers. */
const TINY: Record<NumberName, string> = { views60m: '60 min', views48h: '48 hours', views7d: '7 days', watch7d: 'watched', subscribers: 'subs' };
const MENU: Tool[] = ['feed', 'competitors', 'most-viewed', 'audit', 'keywords', 'ideas', 'coach'];

const MINUTE = 60_000;
const WAIT = 200, LEAVE = 250;

const CSS = `:host{flex:none;align-self:center;margin:0 8px 0 0}.bar{display:flex;align-items:center;gap:2px;height:36px;padding:0 4px;border:1px solid #232c38;border-radius:18px;background:#151b23;color:#f2f5f8}.bar[hidden]{display:none}
.number{display:grid;justify-items:center;min-width:44px;padding:2px 6px;border-radius:10px;white-space:nowrap}.number strong{font-size:13px;line-height:16px}.number span{color:#99a3b1;font-weight:400;font-size:10px;line-height:12px}.number:hover,.number[aria-expanded=true]{background:#252f3d}
.iq{position:relative;display:grid;place-items:center;width:28px;height:28px;border-radius:50%;background:#2fe0a0;color:#0b0f14;font-size:12px;line-height:1}.iq b{position:absolute;top:-6px;right:-6px;min-width:16px;padding:0 4px;border-radius:8px;background:#ffb547;color:#0b0f14;font:700 10px/16px Inter,Roboto,Arial,sans-serif}
.pop{position:fixed;inset:auto;margin:0;box-sizing:border-box;width:320px;max-width:calc(100vw - 16px);max-height:calc(100vh - 72px);overflow:auto;padding:12px;border:1px solid #232c38;border-radius:12px;background:#151b23;color:#f2f5f8;font:400 13px/19px Inter,Roboto,Arial,sans-serif;box-shadow:0 8px 24px rgb(0 0 0/.4)}.pop:not(.open){display:none}.pop.menu{width:220px;padding:8px}
.pop>*+*{margin-top:8px}.pop.menu>*+*{margin-top:0}.big{font:700 22px/28px Inter,Roboto,Arial,sans-serif}.item{display:flex;justify-content:space-between;box-sizing:border-box;width:100%;padding:8px 10px;border-radius:8px;color:#f2f5f8;font:500 13px/20px Inter,Roboto,Arial,sans-serif;text-align:left;text-decoration:none}.item:hover{background:#252f3d}.item b{color:#ffb547}.last{margin-top:4px!important;border-top:1px solid #232c38;border-radius:0 0 8px 8px}
.top li{display:flex;gap:8px;justify-content:space-between;font-size:12px;line-height:18px}.top a{color:#f2f5f8;text-decoration:none}.top a:hover{text-decoration:underline}@media(max-width:1000px){.number{display:none}}`;

type Deps = {
  doc: Document;
  page: Page;
  /** My channel's numbers from our server; `undefined`: none just now. `fresh`: not the ones all tabs share for some minutes. */
  toolbar: (fresh: boolean) => Promise<Toolbar | undefined>;
  open: (tool: Tool | 'settings') => Promise<unknown>;
};

/** My channel's live numbers and our menu in YouTube's bar at the top. Nothing happens before `show` gives the settings. */
export function createToolbar({ doc, page, toolbar: ask, open: openTool }: Deps, { every = 5 * MINUTE, wait = WAIT, leave = LEAVE }: { every?: number; wait?: number; leave?: number } = {}) {
  const view = doc.defaultView!, el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children);
  let settings: Settings | null = null, remove: (() => void) | null = null, known: Toolbar | undefined, asked = -Infinity, latest = 0, went = false;
  let opened: { what: NumberName | 'menu'; by: HTMLElement } | null = null, timer: ReturnType<typeof setTimeout> | undefined;

  const host = doc.createElement('youtubeiq-toolbar'), root = host.attachShadow({ mode: 'open' }), bar = el('div', { class: 'bar', role: 'group', 'aria-label': 'youtubeIQ' }), pop = el('div', { class: 'pop', popover: 'manual' }), all = el('div', {}, bar, pop);
  root.append(el('style', {}, PANEL_CSS + CSS), all);
  keepToUs(host);

  async function load(fresh = false) {
    if (!host.isConnected || doc.hidden) return; // a tab I don't look at waits
    asked = Date.now();
    const mine = ++latest, answer = await ask(fresh).catch(() => undefined);
    if (mine !== latest || !remove) return;
    known = answer; // without an answer no number stays: an old one would pass for now
    if (!answer) asked = Date.now() - every + MINUTE; // sooner than usual
    draw();
  }
  const check = () => { if (Date.now() - asked >= every) void load(); };

  function go(tool: Tool | 'settings') {
    close();
    went ||= tool !== 'settings';
    void openTool(tool).catch(() => {});
  }
  /** Back from our window: I may have seen the Feed there, or chosen other numbers. */
  const onFocus = () => { if (went) { went = false; void load(true); } };

  const later = (then: () => void, ms: number) => { clearTimeout(timer); timer = setTimeout(then, ms); };
  function close() {
    clearTimeout(timer);
    opened?.by.setAttribute('aria-expanded', 'false');
    opened = null;
    pop.classList.remove('open');
    if (pop.isConnected) pop.hidePopover?.();
  }
  const outside = (e: Event) => { if (opened && !e.composedPath().includes(host)) close(); };
  const escape = (e: KeyboardEvent) => {
    if (e.key !== 'Escape' || !opened) return;
    const { by } = opened, mine = root.activeElement;
    close();
    if (mine) by.focus();
  };

  function show(what: NumberName | 'menu', by: HTMLElement) {
    if (opened?.what === what) return clearTimeout(timer);
    close();
    if (what !== 'menu' && !known) return;
    opened = { what, by };
    by.setAttribute('aria-expanded', 'true');
    pop.className = what === 'menu' ? 'pop menu open' : 'pop open';
    pop.setAttribute('role', 'group');
    pop.setAttribute('aria-label', what === 'menu' ? 'youtubeIQ menu' : LABELS[what]);
    pop.replaceChildren(...(what === 'menu' ? menu() : chart(what, known!.stats)));
    pop.showPopover?.(); // YouTube's own parts can't cover it
    const at = by.getBoundingClientRect(), { width } = pop.getBoundingClientRect();
    pop.style.left = `${Math.max(8, Math.min(at.left, view.innerWidth - width - 8))}px`;
    pop.style.top = `${at.bottom + 8}px`;
  }

  function menu(): HTMLElement[] {
    const count = known?.newCards ?? 0;
    return [
      ...MENU.map((tool) => toolLink(doc, tool, go, { class: 'item', 'data-key': tool }, TOOLS[tool].label, ...(tool === 'feed' && count ? [el('b', {}, `${count} new`)] : []))),
      button(doc, 'Settings', () => go('settings'), { class: 'item last' }),
      ...(!known && settings?.['toolbar-stats'] ? [el('p', { class: 'hint', role: 'status' }, "youtubeIQ gave no numbers just now. It tries again by itself.")] : []),
    ];
  }

  function chart(name: NumberName, stats: LiveStats): HTMLElement[] {
    const value = valueOf(name, stats), bars = barsOf(name, stats), period = stats.numbers[name], top = 'top' in period ? period.top : [];
    const plot = el('div'), read = el('p', { class: 'hint', 'aria-live': 'polite' }), parts = [el('h3', {}, LABELS[name])];
    if (value !== null) parts.push(el('p', { class: 'big' }, shown(name, value, true)));
    if (bars.length > 1) {
      const by = new Map(bars.map((b) => [b.to, b])), from = bars[0].label.split(' to ')[0], to = bars.at(-1)!.label.split(' to ').at(-1)!;
      drawChart(doc, plot, read, bars.map((b) => ({ at: b.to, value: b.value })), {
        at: (at) => (at === bars[0].to ? from : to), say: ({ at, value: its }) => `${by.get(at)!.label}: ${amount(name, its)}`,
        label: `${LABELS[name]}, ${bars.length} steps from ${from} to ${to}.`,
      }, name !== 'subscribers');
      parts.push(plot, read);
    }
    parts.push(...about(name, stats).map((line) => el('p', { class: 'hint' }, line)));
    if (top.length) parts.push(el('h3', {}, 'Most of it came from'), el('ul', { class: 'top' }, ...top.map((v) => el('li', {}, el('a', { href: '/watch?v=' + v.id }, v.title), el('span', {}, shown(name, v.views, true))))));
    return parts;
  }

  function draw() {
    if (!settings) return;
    const what = opened?.what, count = known?.newCards ?? 0, stats = settings['toolbar-stats'] ? known?.stats : undefined;
    const numbers = NUMBERS.filter((name) => stats?.show.includes(name)).map((name) => {
      const value = valueOf(name, stats!), text = value === null ? '–' : shown(name, value, stats!.exact);
      const it = el('button', { type: 'button', class: 'number', 'data-key': name, 'aria-expanded': 'false', 'aria-label': `${LABELS[name]}: ${value === null ? 'not known yet' : text}` }, el('strong', {}, text), el('span', {}, TINY[name]));
      it.addEventListener('mouseenter', () => later(() => { if (it.isConnected && opened?.what !== 'menu') show(name, it); }, wait));
      it.addEventListener('click', (e) => ((e as MouseEvent).detail === 0 && opened?.what === name ? close() : show(name, it))); // a mouse opened it already; a key closes it again
      return it;
    });
    const iq = el('button', { type: 'button', class: 'iq', 'data-key': 'menu', 'aria-expanded': 'false', 'aria-label': 'youtubeIQ menu' + (count ? `, ${count} new Feed ${count === 1 ? 'card' : 'cards'}` : '') }, 'IQ', count > 0 && el('b', { 'aria-hidden': 'true' }, count > 9 ? '9+' : String(count)));
    iq.addEventListener('click', () => (opened?.what === 'menu' ? close() : show('menu', iq)));
    const inside = [...numbers, ...(settings['toolbar-menu'] ? [iq] : [])];
    refillPart(root, bar, iq, ...inside);
    bar.hidden = !inside.length;
    // What is open stays open, at its new button and with the new numbers.
    const by = what && inside.find((it) => it.dataset.key === what);
    if (!what) return;
    if (by && pop.contains(root.activeElement)) { opened = { what, by }; by.setAttribute('aria-expanded', 'true'); return; } // not under my fingers
    close();
    if (by) show(what, by);
  }

  all.addEventListener('mouseleave', () => { if (opened?.what === 'menu') clearTimeout(timer); else later(close, leave); });
  all.addEventListener('mouseenter', () => { if (opened) clearTimeout(timer); });
  doc.addEventListener('pointerdown', outside, true);
  doc.addEventListener('keydown', escape, true);
  doc.addEventListener('visibilitychange', check);
  view.addEventListener('focus', onFocus);
  const clock = setInterval(() => { if (remove) check(); }, Math.min(every, MINUTE / 2));
  (clock as { unref?: () => void }).unref?.();

  function hide() {
    close();
    remove?.();
    remove = null;
    latest++;
    asked = -Infinity;
    known = undefined;
  }
  page.onMove(close);
  return {
    /** Opens a tool, from wherever on YouTube I asked for it. */
    open: go,
    /** null: nothing now. */
    show(next: Settings | null) {
      settings = next;
      if (!next || !(next['toolbar-stats'] || next['toolbar-menu'])) return hide();
      draw();
      // Only once its place is there: a bar nobody sees asks nothing.
      if (!remove) {
        let first = true;
        remove = page.keep({ place: PLACES.topBar, where: 'afterbegin', make: () => { if (first) { first = false; setTimeout(check); } return host; } });
      }
    },
    stop() {
      settings = null;
      hide();
      clearInterval(clock);
      doc.removeEventListener('pointerdown', outside, true);
      doc.removeEventListener('keydown', escape, true);
      doc.removeEventListener('visibilitychange', check);
      view.removeEventListener('focus', onFocus);
    },
  };
}
