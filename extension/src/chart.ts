import { shortNumber } from '../../web/src/score.ts';
import { part } from './panel-view.ts';

/** `at` along the bottom, `value` up; `usual`: a second, dashed line. */
export type Point = { at: number; value: number; usual?: number | null };
type Texts = { /** An end of the bottom line. */ at: (at: number) => string; /** One point in words. */ say: (point: Point) => string; label: string };
const W = 360, H = 130, TOP = 14, BOTTOM = 16;

/** Draws two points or more into `plot`. The one I point at, or reach with the arrow keys, stands in words in `read`. `fromZero`: the bottom is 0, else the lowest value. */
export function drawChart(doc: Document, plot: HTMLElement, read: HTMLElement, some: Point[], { at: atText, say: sayText, label }: Texts, fromZero = true) {
  const svg = (tag: string, set: Record<string, string | number>, text?: string) => {
    const it = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(set)) it.setAttribute(name, String(value));
    if (text !== undefined) it.textContent = text;
    return it;
  };
  const say = (p: Point) => { read.textContent = sayText(p); };
  const from = some[0].at, to = some.at(-1)!.at, all = some.flatMap((p) => [p.value, p.usual ?? p.value]), low = fromZero ? Math.min(0, ...all) : Math.min(...all), top = Math.max(low + 1, ...all);
  const x = (at: number) => ((at - from) / (to - from)) * W, y = (v: number) => H - BOTTOM - ((v - low) / (top - low)) * (H - TOP - BOTTOM);
  const line = (of: (p: Point) => number | null | undefined) => {
    let open = false;
    return some.map((p) => { const v = of(p) ?? null, move = open ? 'L' : 'M'; open = v !== null; return v === null ? '' : `${move}${x(p.at).toFixed(1)},${y(v).toFixed(1)}`; }).join('');
  };
  const picture = svg('svg', { viewBox: `0 0 ${W} ${H}`, role: 'img', tabindex: 0, 'aria-label': `${label} The arrow keys read it.` });
  const mark = svg('line', { y1: TOP, y2: H - BOTTOM, stroke: '#99a3b1', visibility: 'hidden' });
  picture.append(
    svg('line', { x1: 0, x2: W, y1: TOP, y2: TOP, stroke: '#232c38' }), svg('line', { x1: 0, x2: W, y1: H - BOTTOM, y2: H - BOTTOM, stroke: '#232c38' }),
    svg('text', { x: 0, y: TOP - 4 }, shortNumber(top)), ...(low ? [svg('text', { x: 0, y: H - BOTTOM - 4 }, shortNumber(low))] : []), svg('text', { x: 0, y: H - 4 }, atText(from)), svg('text', { x: W, y: H - 4, 'text-anchor': 'end' }, atText(to)),
    svg('path', { d: line((p) => p.usual), fill: 'none', stroke: '#99a3b1', 'stroke-width': 2, 'stroke-dasharray': '4 4' }), svg('path', { d: line((p) => p.value), fill: 'none', stroke: '#2fe0a0', 'stroke-width': 2 }), mark,
  );
  let at = some.length - 1;
  const point = (i: number) => {
    at = i;
    for (const end of ['x1', 'x2']) mark.setAttribute(end, String(x(some[i].at)));
    mark.setAttribute('visibility', 'visible');
    say(some[i]);
  };
  picture.addEventListener('pointermove', (e) => {
    const { left, width } = picture.getBoundingClientRect(), its = from + (((e as PointerEvent).clientX - left) / width) * (to - from);
    const near = some.reduce((best, p) => (Math.abs(p.at - its) < Math.abs(best.at - its) ? p : best));
    point(some.indexOf(near));
  });
  const away = () => { at = some.length - 1; mark.setAttribute('visibility', 'hidden'); say(some[at]); };
  picture.addEventListener('pointerleave', away);
  picture.addEventListener('blur', away);
  picture.addEventListener('keydown', (e) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[(e as KeyboardEvent).key];
    if (!step) return;
    e.preventDefault();
    point(Math.min(some.length - 1, Math.max(0, at + step)));
  });
  say(some.at(-1)!);
  plot.replaceChildren(picture);
}

/** Small buttons of which one is on; `pick` runs for that one at once. */
export function choices<T extends string>(doc: Document, options: readonly (readonly [T, string])[], on: T, pick: (it: T) => void): HTMLElement {
  const row = part(doc, 'div', { class: 'line' });
  row.append(...options.map(([value, name]) => {
    const it = part(doc, 'button', { type: 'button', class: 'small', 'data-key': name, 'aria-pressed': String(value === on) }, name);
    it.addEventListener('click', () => {
      for (const other of row.children) other.setAttribute('aria-pressed', String(other === it));
      pick(value);
    });
    return it;
  }));
  pick(on);
  return row;
}
