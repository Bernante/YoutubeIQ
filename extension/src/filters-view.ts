import { DATES, isNone, LENGTHS, NONE, PRESETS, SORTS, SUBS, type Filters, type Sort } from './filter-rules.ts';
import { button, part, type Child } from './panel-view.ts';
import { AI_MODES, type AiMode } from './settings.ts';
import type { Tip } from './tip.ts';

/** One click loads at most this many more pages of YouTube's list, about 300 videos. */
export const MAX_PAGES = 10;
/** YouTube units for the numbers of one page: its videos and their channels. */
const PAGE_COST = 2, LOADS = `Loads up to ${MAX_PAGES} more pages of YouTube's list to find matching videos, for about ${PAGE_COST} YouTube units each.`;
/** Scores worked out with one click, and what one of them can cost (extension-badges.ts). */
export const SCORES = 10;
const COST = [4, 7];

/** `found` of `total` videos on the page match. `why`: what ended the last look for more. `scorable`: videos that match except for a score nobody worked out yet. */
export type Shown = {
  filters: Filters; sort: Sort; preset: string | null; hideShorts: boolean; ai: AiMode;
  total: number; found: number; reading: number; missing: number; scorable: number;
  looking: boolean; scoring: boolean; saving: boolean; why: 'limit' | 'end' | 'slow' | null;
};
export type Acts = { preset: (label: string) => void; filter: (filters: Filters) => void; sort: (by: Sort) => void; reset: () => void; more: () => void; stop: () => void; scores: () => void; save: () => void; hideShorts: (on: boolean) => void; ai: (mode: AiMode) => void };

/* A small world of its own, as in notice.ts. Colours: web/src/styles.css. */
const CSS = `:host{all:initial;display:block;margin:12px 0 16px;width:100%}
*{box-sizing:border-box;margin:0}section{padding:10px 12px;border:1px solid #232c38;border-radius:16px;background:#151b23;color:#f2f5f8;font:400 13px/19px Inter,Roboto,Arial,sans-serif}
.row,form{display:flex;flex-wrap:wrap;align-items:center;gap:8px}.mark{flex:none;display:grid;place-items:center;width:28px;height:28px;border-radius:8px;background:#2fe0a0;color:#0b0f14;font:700 12px/1 Inter,Roboto,Arial,sans-serif}
button,select,input{font:500 12px/18px Inter,Roboto,Arial,sans-serif;color:#f2f5f8;background:#1c2430;border:1px solid #232c38;border-radius:999px;padding:0 12px;height:28px}button,select{cursor:pointer}button:hover,select:hover{background:#252f3d}
input:not([type=checkbox]){width:120px;cursor:text}input.wide{width:200px}input::placeholder{color:#99a3b1}[aria-pressed=true],[aria-expanded=true]{border-color:#2fe0a0;color:#2fe0a0}.go{background:#2fe0a0;border-color:#2fe0a0;color:#0b0f14;font-weight:600}.go:hover{background:#5ae8b5}
button:disabled{color:#99a3b1;cursor:default}:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}label{display:inline-flex;align-items:center;gap:6px;color:#c5ccd6;font-size:12px;white-space:nowrap}label input[type=checkbox]{width:16px;height:16px;margin:0;accent-color:#2fe0a0;cursor:pointer}
form{align-items:end;margin-top:10px;padding-top:10px;border-top:1px solid #232c38}form label{display:grid;gap:4px;color:#99a3b1}.end{margin-left:auto}.status{margin-top:10px;color:#c5ccd6;font-size:12px}[hidden]{display:none!important}`;

/** The bar above YouTube's videos. `onlyShorts`: a page of nothing else, so there is no switch to hide them. Built once; `draw` changes what is different, so that what I type and where I am stays. */
export function makeBar(doc: Document, tip: Tip, presets: 'channel' | 'feed', onlyShorts: boolean, acts: Acts) {
  const el = (tag: string, set?: Record<string, string>, ...children: Child[]) => part(doc, tag, set, ...children);
  const choice = (name: string, options: Record<string, string>, set: Record<string, string> = {}) => {
    const it = el('select', { 'aria-label': name, ...set }, ...Object.entries(options).map(([value, text]) => el('option', { value }, text))) as HTMLSelectElement;
    it.value = Object.keys(options)[0];
    return it;
  };
  const names = (steps: Record<string, { name: string }>) => Object.fromEntries([['', 'Any'], ...Object.entries(steps).map(([key, { name }]) => [key, name])]);

  const field = (name: string, it: HTMLElement) => { it.setAttribute('aria-label', name); return el('label', {}, name, it); };
  const number = (set: Record<string, string> = {}) => el('input', { type: 'number', min: '0', step: 'any', inputmode: 'decimal', placeholder: 'Any', ...set }) as HTMLInputElement;
  const inputs: Record<Exclude<keyof Filters, 'gems'>, HTMLInputElement | HTMLSelectElement> = {
    title: el('input', { type: 'search', class: 'wide', placeholder: 'Words in the title', maxlength: '100' }) as HTMLInputElement,
    type: choice('Type', { '': 'All', video: 'Videos', short: 'Shorts' }), views: number(), subs: choice('Subscribers', names(SUBS)), vph: number(), score: number(), length: choice('Length', names(LENGTHS)),
    date: el('select') as HTMLSelectElement,
  };
  // Numbers as names stand first in an object, so the dates are written out in their order.
  inputs.date.replaceChildren(...['', '1', '7', '30', '90', '365', 'old'].map((value) => el('option', { value }, value ? DATES[value].name : 'Any')));
  const form = el('form', { hidden: '', 'aria-label': 'Video filters' }, field('Title', inputs.title), field('Type', inputs.type), field('Views, at least', inputs.views), field('Subscribers', inputs.subs), field('Views per hour, at least', inputs.vph),
    field('Outlier score, at least', inputs.score), field('Length', inputs.length), field('Date', inputs.date), el('button', { type: 'submit', class: 'go', title: LOADS }, 'Show matching videos')) as HTMLFormElement;
  form.addEventListener('submit', (e) => {
    e.preventDefault();
    acts.filter({ ...NONE, ...Object.fromEntries(Object.entries(inputs).map(([name, it]) => [name, it.value.trim()])) });
  });

  const opens = button(doc, 'Filters', () => { form.hidden = !form.hidden; opens.setAttribute('aria-expanded', String(!form.hidden)); if (!form.hidden) inputs.title.focus(); }, { 'aria-expanded': 'false' });
  const chips = PRESETS.filter(({ on }) => on === presets).map(({ label, about }) => {
    const chip = button(doc, label, () => {}, { 'aria-pressed': 'false', 'aria-description': `${about} ${LOADS}` });
    tip.on(chip, { title: label, text: `${about} ${LOADS}` }, () => acts.preset(label));
    return chip;
  });
  const sort = choice('Sort by', SORTS), ai = choice('Videos made with AI', Object.fromEntries(Object.entries(AI_MODES).map(([mode, name]) => [mode, `AI videos: ${name}`])));
  sort.addEventListener('change', () => acts.sort(sort.value as Sort));
  ai.addEventListener('change', () => acts.ai(ai.value as AiMode));
  const about = "Videos YouTube labels as made with AI. YouTube shows that label only on a video's own page, so this works for the videos you opened in this browser.";
  ai.setAttribute('aria-description', about);
  ai.title = about;
  const shorts = el('input', { type: 'checkbox', role: 'switch' }) as HTMLInputElement;
  shorts.addEventListener('change', () => acts.hideShorts(shorts.checked));
  const save = button(doc, 'CSV', () => acts.save(), { 'aria-label': 'Save these videos as a CSV file' }) as HTMLButtonElement, reset = button(doc, 'Reset', () => acts.reset());

  const words = el('span', { role: 'status' }), more = button(doc, 'Load more', () => acts.more(), { title: LOADS }), stop = button(doc, 'Stop', () => acts.stop()), scores = button(doc, '', () => acts.scores()) as HTMLButtonElement;
  const status = el('div', { class: 'row status', hidden: '' }, words, more, stop, scores);
  const host = doc.createElement('youtubeiq-filters');
  host.attachShadow({ mode: 'open' }).append(el('style', {}, CSS), el('section', { 'aria-label': 'youtubeIQ filters' },
    el('div', { class: 'row' }, el('span', { class: 'mark', 'aria-hidden': 'true' }, 'IQ'), opens, ...chips, el('div', { class: 'row end' }, !onlyShorts && el('label', {}, shorts, 'Hide Shorts'), ai, sort, save, reset)), form, status));
  for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup', 'keypress']) host.addEventListener(type, (e) => e.stopPropagation()); // no shortcuts of YouTube

  let drawn: Filters | null = null;
  const show = (it: HTMLElement, on: boolean) => { if (it.hidden === on) it.hidden = !on; };
  const say = (it: HTMLElement, text: string) => { if (it.textContent !== text) it.textContent = text; };
  return {
    host,
    draw(s: Shown) {
      const at = host.shadowRoot!.activeElement as HTMLButtonElement | null;
      const active = !isNone(s.filters) || s.sort !== '', count = Object.entries(s.filters).filter(([name, value]) => name !== 'gems' && value).length;
      if (drawn !== s.filters) for (const [name, it] of Object.entries(inputs)) it.value = s.filters[name as keyof typeof inputs]; // only a new choice: what I am typing stays
      drawn = s.filters;
      say(opens, count ? `Filters (${count})` : 'Filters');
      for (const chip of chips) chip.setAttribute('aria-pressed', String(chip.dataset.key === s.preset));
      sort.value = s.sort;
      ai.value = s.ai;
      shorts.checked = s.hideShorts;
      save.disabled = s.saving;
      show(reset, active);
      show(status, active);
      const videos = (x: number) => `${x} video${x === 1 ? '' : 's'}`;
      say(words, [
        s.looking ? `Looking for matching videos… ${s.found} of ${s.total} so far.` : s.reading ? `Reading the numbers of ${videos(s.reading)}…` : `${s.found} of ${videos(s.total)} match${s.found === 1 ? 'es' : ''}.`,
        !s.looking && s.why && { limit: 'That is enough for one go: Load more goes on.', end: 'YouTube has no more videos here.', slow: "YouTube didn't load more just now." }[s.why],
        s.missing > 0 && `No numbers for ${videos(s.missing)} just now.`,
      ].filter(Boolean).join(' '));
      show(more, !s.looking && s.why !== 'end');
      show(stop, s.looking);
      const next = Math.min(SCORES, s.scorable);
      show(scores, s.scorable > 0 && !s.looking);
      scores.disabled = s.scoring;
      say(scores, s.scoring ? 'Working…' : `Work out ${next} of ${s.scorable} missing score${s.scorable === 1 ? '' : 's'} (${next * COST[0]} to ${next * COST[1]} YouTube units)`);
      if (at && (at.disabled || at.closest('[hidden]'))) (!stop.hidden ? stop : !status.hidden && !more.hidden ? more : opens).focus(); // the keyboard keeps its place
    },
  };
}
export type Bar = ReturnType<typeof makeBar>;

const CHIP = ':host{all:initial;display:block;margin:4px 0 2px}button{box-sizing:border-box;padding:0 7px;border:1px solid #232c38;border-radius:999px;background:#151b23;color:#f2f5f8;font:500 11px/18px Inter,Roboto,Arial,sans-serif;cursor:pointer}button:hover{background:#1c2430}button:focus-visible{outline:2px solid #2fe0a0;outline-offset:1px}';
/** Under a blurred video: why, and a way to see it. */
export function makeReveal(doc: Document, reveal: () => void): Element {
  const host = doc.createElement('youtubeiq-ai');
  host.attachShadow({ mode: 'open' }).append(part(doc, 'style', {}, CHIP), button(doc, 'Made with AI, says YouTube · Show anyway', () => {
    host.parentElement?.closest('yt-lockup-view-model, ytd-video-renderer, ytm-shorts-lockup-view-model')?.querySelector<HTMLElement>('h3 a')?.focus(); // this button goes
    reveal();
  }));
  for (const type of ['click', 'pointerdown', 'mousedown', 'mouseup', 'keydown', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation()); // else the card opens its video
  return host;
}
