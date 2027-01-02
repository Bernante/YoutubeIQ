import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import type { LiveStats, Toolbar } from '../../server/live-stats.ts';
import { onSettings, readSettings, saveSetting, type SettingId } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const bar = (hour: number, views: number) => ({ from: `2026-12-25T0${hour}:00:00.000Z`, to: `2026-12-25T0${hour + 1}:00:00.000Z`, views });
const stats: LiveStats = {
  show: ['views60m', 'views48h', 'subscribers'], exact: false, step: 15, followed: true, videos: 8, checkedAt: '2026-12-25T06:15:00.000Z', paused: null,
  numbers: {
    views60m: { views: null, why: 'late' }, views48h: { views: 1_234, from: bar(1, 0).from, to: bar(3, 0).to, leftOut: 0, bars: [bar(1, 200), bar(2, 1_000), bar(3, 34)], top: [{ id: 'a'.repeat(11), title: 'Some <b>video</b>', views: 900 }] }, views7d: { views: null, why: 'late' },
    watch7d: { minutes: 91, start: '2026-12-16', end: '2026-12-22', days: [] }, subscribers: { count: 16, at: '2026-12-25T04:00:00.000Z', days: [{ day: '2026-12-24', count: 15 }, { day: '2026-12-25', count: 16 }] },
  },
};
const CREATE = '<ytd-popup-container><tp-yt-iron-dropdown><ytd-multi-page-menu-renderer menu-style="multi-page-menu-style-type-creation"><div id="sections"></div></ytd-multi-page-menu-renderer></tp-yt-iron-dropdown></ytd-popup-container>';

type Opts = { page?: string; answer?: Toolbar; on?: SettingId[]; off?: SettingId[]; state?: 'signed-out' | 'unreachable'; every?: number; hidden?: boolean; change?: (html: string) => string };
async function visit(t: TestContext, opts: Opts = {}) {
  const { window } = new JSDOM((opts.change ?? String)(readFileSync(new URL(`pages/${opts.page ?? 'home'}.html`, import.meta.url), 'utf8')), { url: 'https://www.youtube.com/', virtualConsole: new VirtualConsole() }), doc = window.document, look = { hidden: opts.hidden ?? false };
  Object.defineProperty(doc, 'hidden', { get: () => look.hidden, configurable: true });
  const store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, asked: boolean[] = [], opened: string[] = [];
  for (const id of ['badges', 'filters', 'panel', 'companion', 'search-tags', 'channel', 'channel-card', 'notice', ...(opts.off ?? [])] as SettingId[]) await saveSetting(id, false, at);
  for (const id of opts.on ?? []) await saveSetting(id, true, at);
  const net = { answer: ('answer' in opts ? opts.answer : { stats, newCards: 2 }) as Toolbar | undefined };
  const stop = onYouTube({
    ...NO_PANEL, doc, state: async () => opts.state ?? 'ok', settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), turn: async () => {}, numbers: async () => undefined, score: async () => undefined,
    toolbar: async (fresh) => { asked.push(fresh); return net.answer; }, open: async (tool) => { opened.push(tool); },
  }, { toolbar: { every: opts.every, wait: 5, leave: 5 } });
  t.after(() => { stop(); window.close(); });
  await after(60);
  const root = () => doc.querySelector('youtubeiq-toolbar')?.shadowRoot ?? null, pop = () => root()!.querySelector<HTMLElement>('.pop.open');
  const by = (key: string) => root()!.querySelector<HTMLElement>(`[data-key="${key}"]`)!;
  const numbers = () => [...root()!.querySelectorAll('.number')].map((n) => [...n.children].map((c) => c.textContent).join(' '));
  const links = (name: string) => [...doc.querySelector(name)?.shadowRoot!.querySelectorAll('a') ?? []];
  const point = async (key: string, event = 'mouseenter') => { by(key).dispatchEvent(new window.MouseEvent(event)); await after(20); };
  const escape = () => doc.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
  return { window, doc, look, net, asked, opened, root, pop, by, numbers, links, point, escape, stop, turn: async (id: SettingId, on: boolean) => { await saveSetting(id, on, at); await after(30); } };
}

test('the numbers I chose stand in the bar at the top, and how many Feed cards are new on the menu button', async (t) => {
  const { doc, numbers, by, asked } = await visit(t);
  assert.equal(doc.querySelector('youtubeiq-toolbar')!.parentElement!.id, 'end');
  assert.deepEqual(numbers(), ['– 60 min', '1.2K 48 hours', '16 subs']);
  assert.equal(by('menu').textContent, 'IQ2');
  assert.equal(by('menu').getAttribute('aria-label'), 'youtubeIQ menu, 2 new Feed cards');
  assert.deepEqual(asked, [false]);
});

test('exact numbers when I chose them, and no number for nothing new', async (t) => {
  const { numbers, by } = await visit(t, { answer: { stats: { ...stats, exact: true }, newCards: 0 } });
  assert.equal(numbers()[1], '1,234 48 hours');
  assert.equal(by('menu').textContent, 'IQ');
});

test('pointing at a number opens its chart, leaving closes it; a missing one says why', async (t) => {
  const { pop, point, root, window } = await visit(t);
  await point('views48h');
  assert.match(pop()!.textContent!, /^Views, last 48 hours1,234/);
  assert.ok(pop()!.querySelector('svg'));
  assert.match(pop()!.textContent!, /: 34 views/, 'the last step in words');
  assert.equal(pop()!.querySelector('li a')!.textContent, 'Some <b>video</b>', 'a title is only text');
  root()!.querySelector('.bar')!.parentElement!.dispatchEvent(new window.MouseEvent('mouseleave'));
  await after(20);
  assert.equal(pop(), null);
  await point('views60m');
  assert.match(pop()!.textContent!, /The last check was on .* too long ago/);
  assert.equal(pop()!.querySelector('svg'), null);
});

test('the keyboard opens and closes a chart too, and Escape closes what is open and gives the button back', async (t) => {
  const { pop, by, escape, root } = await visit(t);
  by('subscribers').click();
  assert.match(pop()!.textContent!, /^Subscribers16/);
  assert.equal(by('subscribers').getAttribute('aria-expanded'), 'true');
  by('subscribers').click();
  assert.equal(pop(), null);
  by('menu').focus(); // the numbers are hidden in a window as narrow as this one
  by('menu').click();
  pop()!.querySelector<HTMLElement>('.item')!.focus();
  escape();
  assert.equal(pop(), null);
  assert.equal(root()!.activeElement, by('menu'));
});

test('the menu has our tools in order, and a click names the tool to open over YouTube', async (t) => {
  const { pop, by, opened, asked, window } = await visit(t);
  by('menu').click();
  const items = () => [...pop()!.querySelectorAll<HTMLElement>('.item')];
  assert.deepEqual(items().map((i) => i.textContent), ['Feed2 new', 'Competitors', 'Most Viewed', 'Channel Audit', 'Keywords', 'Daily Ideas', 'AI Coach', 'Settings']);
  assert.match((items()[0] as HTMLAnchorElement).href, /\/#\/feed$/, 'the middle button opens it in a tab');
  items()[0].click();
  assert.deepEqual([opened, pop()], [['feed'], null]);
  by('menu').click();
  items().at(-1)!.click();
  assert.deepEqual(opened, ['feed', 'settings']);
  assert.equal(asked.length, 1);
  by('menu').click();
  items()[1].click();
  window.dispatchEvent(new window.Event('focus')); // back from our window
  await after(10);
  assert.deepEqual(asked, [false, true], 'what I saw there is not new any more');
});

test('no answer: no old numbers, but the menu stays and says so', async (t) => {
  const { net, numbers, by, pop, asked } = await visit(t, { every: 60 });
  assert.equal(numbers().length, 3);
  net.answer = undefined;
  await after(120);
  assert.ok(asked.length > 1);
  assert.deepEqual(numbers(), []);
  by('menu').click();
  assert.match(pop()!.textContent!, /gave no numbers just now/);
});

test('a tab I do not look at asks nothing until I do; without a connection there is nothing', async (t) => {
  const { look, doc, asked, window } = await visit(t, { hidden: true });
  assert.equal(asked.length, 0);
  look.hidden = false;
  doc.dispatchEvent(new window.Event('visibilitychange'));
  await after(30);
  assert.equal(asked.length, 1);
  const out = await visit(t, { state: 'signed-out' });
  assert.deepEqual([out.root(), out.asked.length, out.links('youtubeiq-guide').length], [null, 0, 0]);
});

test('without its place at the top of YouTube nothing is asked, however long it waits', async (t) => {
  const { asked } = await visit(t, { every: 20, page: 'watch', change: (html) => html.replaceAll('id="end"', 'id="other"') });
  await after(100);
  assert.equal(asked.length, 0);
});

test('numbers and menu have a switch each; with both off nothing is asked', async (t) => {
  const { turn, numbers, by, root, asked } = await visit(t);
  await turn('toolbar-stats', false);
  assert.deepEqual([numbers(), by('menu').textContent], [[], 'IQ2']);
  await turn('toolbar-menu', false);
  assert.equal(root(), null);
  await turn('toolbar-stats', true);
  assert.deepEqual([numbers().length, by('menu')], [3, null]);
  const off = await visit(t, { off: ['toolbar-stats', 'toolbar-menu'] });
  assert.deepEqual([off.root(), off.asked.length], [null, 0]);
});

test('new numbers leave an open menu open', async (t) => {
  const { net, by, pop, asked } = await visit(t, { every: 60 });
  by('menu').click();
  net.answer = { stats, newCards: 5 };
  await after(120);
  assert.ok(asked.length > 1);
  assert.match(pop()!.textContent!, /^Feed5 new/);
  assert.equal(by('menu').getAttribute('aria-expanded'), 'true');
});

test("links in YouTube's menu on the left, each with its own switch", async (t) => {
  const { doc, links, opened, turn, asked, window } = await visit(t), names = () => links('youtubeiq-guide').map((a) => a.textContent!.slice(2));
  assert.equal(doc.querySelector('youtubeiq-guide')!.parentElement, doc.querySelector('ytd-guide-section-renderer #items'));
  assert.deepEqual(names(), ['Daily Ideas', 'Keywords', 'Competitors']);
  links('youtubeiq-guide')[1].click();
  assert.deepEqual(opened, ['keywords']);
  window.dispatchEvent(new window.Event('focus'));
  await after(10);
  assert.deepEqual(asked, [false, true], 'from here too I may have gone on to the Feed');
  await turn('guide-keywords', false);
  await turn('guide-audit', true);
  assert.deepEqual(names(), ['Daily Ideas', 'Competitors', 'Channel Audit']);
  for (const id of ['guide-ideas', 'guide-competitors', 'guide-audit'] as const) await turn(id, false);
  assert.equal(doc.querySelector('youtubeiq-guide'), null);
});

test('menus YouTube builds only on a click get their links then: the one on the left of a video, and Create', async (t) => {
  const { doc, links, opened, turn } = await visit(t, { page: 'watch' });
  assert.equal(doc.querySelector('youtubeiq-guide, youtubeiq-create'), null);
  doc.querySelector<HTMLElement>('ytd-masthead #guide-button')!.click();
  doc.body.insertAdjacentHTML('beforeend', '<ytd-guide-renderer><div id="sections"><ytd-guide-section-renderer><div id="items"></div></ytd-guide-section-renderer></div></ytd-guide-renderer>' + CREATE);
  let fitted = 0;
  doc.addEventListener('iron-resize', (e) => { if ((e.target as Element).localName === 'youtubeiq-create') fitted++; });
  await after(250);
  assert.equal(fitted, 1, 'YouTube gave the box its height before ours came: it measures it again');
  assert.equal(links('youtubeiq-guide').length, 3);
  assert.deepEqual(links('youtubeiq-create').map((a) => a.textContent!.slice(2)), ['Daily Ideas', 'Title Generator', 'Script Writer', 'New draft']);
  links('youtubeiq-create')[3].click();
  assert.deepEqual(opened, ['draft']);
  await turn('create-menu', false);
  assert.equal(doc.querySelector('youtubeiq-create'), null);
});

test('stopping takes everything away', async (t) => {
  const { doc, stop } = await visit(t);
  stop();
  assert.equal(doc.querySelector('youtubeiq-toolbar, youtubeiq-guide, youtubeiq-create'), null);
});
