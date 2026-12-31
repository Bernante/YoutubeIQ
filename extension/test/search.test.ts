import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import type { Found, Results, Searched } from '../../server/extension-search.ts';
import { isCompanionClosed, onSettings, readSettings, saveCompanionClosed, saveSetting, type SettingId } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const DAY = 86_400_000, daysAgo = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const idOf = (n: number) => 'video' + String(n).padStart(6, '0'), channelOf = (n: number) => 'UC' + String(n).repeat(22);
/** Three results: two of channel 1, one of channel 2. */
const FOUND: Partial<Found>[] = [
  { channelId: channelOf(1), channelTitle: 'Big <b>one</b>', views: 1_000, subscribers: 500_000, publishedAt: daysAgo(2), inTitle: true, inDescription: true, captions: true, tags: ['ai', 'claude & code'] },
  { channelId: channelOf(1), channelTitle: 'Big <b>one</b>', views: 2_000, subscribers: 500_000, publishedAt: daysAgo(100), inTitle: true, tags: [] },
  { channelId: channelOf(2), channelTitle: 'Loud one', views: 9_000, subscribers: 100_000, publishedAt: daysAgo(198), tags: ['x'] },
];
const found = (id: string): Found => ({ id, channelId: channelOf(3), channelTitle: 'Three', views: 0, subscribers: null, publishedAt: daysAgo(1), inTitle: false, inDescription: false, captions: false, tags: [], ...FOUND[Number(id.slice(5)) - 1] });
const SCORE = { keyword: 'claude code', words: 2, results: 10, topViews: 1, demand: 45_678, volume: 72, competition: 35, overall: 69.2, rare: false, updatedAt: '2026-12-30T12:00:00Z' };
const searched = (term: string, extra: Partial<Searched> = {}): Searched => ({ term, score: null, free: false, left: 12, related: [{ keyword: 'claude code tips', score: null }, { keyword: 'claude code & me', score: SCORE }], trouble: null, paused: null, ...extra });
const PAUSED = { why: 'limit' as const, limit: 2_000, resetsAt: new Date(Date.now() + DAY).toISOString() };

async function results(t: TestContext, opts: { off?: SettingId[]; closed?: boolean; path?: string; cards?: number; state?: 'signed-out'; settle?: number; hidden?: boolean; noPlace?: boolean; width?: number; look?: (term: string) => Searched | undefined; score?: (term: string) => Searched | undefined; found?: (ids: string[]) => Results | undefined } = {}) {
  const { window } = new JSDOM(readFileSync(new URL('pages/search.html', import.meta.url), 'utf8'), { url: 'https://www.youtube.com' + (opts.path ?? '/results?search_query=Claude+Code'), virtualConsole: new VirtualConsole() }), doc = window.document;
  const look = (hidden: boolean) => { Object.defineProperty(doc, 'hidden', { value: hidden, configurable: true }); doc.dispatchEvent(new window.Event('visibilitychange')); };
  look(opts.hidden ?? false); // jsdom calls every document hidden
  if (opts.noPlace) doc.querySelector('ytd-two-column-search-results-renderer')!.replaceWith(...doc.querySelectorAll('ytd-search ytd-video-renderer'));
  if (opts.width) Object.assign(window, { innerWidth: opts.width });
  const navigation = new window.EventTarget();
  Object.assign(window, { navigation }); // Chrome has it, jsdom not
  const all = [...doc.querySelectorAll('ytd-video-renderer')];
  all.slice(opts.cards ?? 3).forEach((card) => card.remove());
  const point = (card: Element, id: string) => { for (const a of card.querySelectorAll('a')) a.setAttribute('href', '/watch?v=' + id); };
  all.forEach((card, i) => point(card, idOf(i + 1)));
  const store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, looked: string[] = [], scored: string[] = [], asked: [string, string[]][] = [], copied: string[] = [];
  for (const id of ['badges', ...(opts.off ?? [])] as SettingId[]) await saveSetting(id, false, at);
  if (opts.closed) await saveCompanionClosed(true, at);
  const net = { wait: Promise.resolve() as Promise<unknown>, found: opts.found ?? ((ids: string[]): Results | undefined => ({ videos: ids.map(found), paused: null })) };
  const stop = onYouTube({
    ...NO_PANEL, doc, state: async () => opts.state ?? 'ok', settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), turn: async () => {}, numbers: async () => undefined, score: async () => undefined,
    look: async (term) => { looked.push(term); return (opts.look ?? searched)(term); },
    scoreTerm: async (term) => { scored.push(term); return opts.score?.(term); },
    results: async (term, ids) => { asked.push([term, ids]); const answer = net.found(ids); await net.wait; return answer; },
    isCompanionClosed: () => isCompanionClosed(at), saveCompanionClosed: (closed) => saveCompanionClosed(closed, at),
    copy: async (text) => { copied.push(text); },
  }, { searchSettle: opts.settle ?? 20 });
  t.after(() => { stop(); window.close(); });
  const host = () => doc.querySelector('youtubeiq-companion'), root = () => host()!.shadowRoot!, text = () => host()?.shadowRoot!.querySelector('section')!.textContent ?? null;
  const chips = () => [...doc.querySelectorAll('youtubeiq-tags')], inside = (chip: Element) => [...chip.shadowRoot!.querySelectorAll<HTMLElement>('button, a')];
  const press = async (name: string, where: ParentNode = root()) => { const it = [...where.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name); assert.ok(it, name); it.click(); await after(10); };
  const go = (path: string) => { window.history.pushState(null, '', path); doc.dispatchEvent(new window.Event('yt-navigate-finish')); };
  /** YouTube has the new address, but not the new results yet. */
  const leaveFor = (path: string) => { window.history.pushState(null, '', path); navigation.dispatchEvent(new window.Event('currententrychange')); };
  const stats = () => Object.fromEntries([...root().querySelectorAll('.stat')].map((s) => [s.querySelector('span')!.textContent, s.lastElementChild!.textContent]));
  return { window, doc, see: look, looked, scored, asked, copied, net, host, root, text, chips, inside, press, go, leaveFor, stats, point, stop, ready: async () => { await after(450); await after(450); }, turn: (id: SettingId, on: boolean) => saveSetting(id, on, at), closedNow: () => isCompanionClosed(at) };
}

test('next to the results: the numbers of the results on the page, once', async (t) => {
  const { host, ready, stats, asked, looked, doc, text } = await results(t);
  await ready();
  assert.equal(host()!.parentElement!.localName, 'ytd-two-column-search-results-renderer');
  assert.equal(doc.querySelectorAll('youtubeiq-companion').length, 1);
  assert.deepEqual([looked, asked], [['claude code'], [['claude code', [1, 2, 3].map(idOf)]]]);
  // Channel 1 counts once: (500,000 + 100,000) / 2. Age: (2 + 100 + 198) / 3 days.
  assert.deepEqual(stats(), { 'Highest views': '9K', 'Average views': '4K', 'Average subscribers': '300K', 'Average age': '3 months', 'In title': '2 of 3', 'In description': '1 of 3', 'Last 7 days': '1 of 3', 'Own captions': '1 of 3' });
  assert.match(text()!, /3 results on this page/);
});

test('top channels of the page by views, or by subscribers', async (t) => {
  const { ready, root, press } = await results(t);
  await ready();
  const names = () => [...root().querySelectorAll('.channels a')].map((a) => a.textContent);
  assert.deepEqual(names(), ['Loud one', 'Big <b>one</b>']);
  assert.equal(root().querySelector('.channels a')!.getAttribute('href'), '/channel/' + channelOf(2));
  assert.match(root().querySelectorAll('.channels li')[1].textContent!, /500K subscribers.*3K views.*2 results/);
  await press('Subscribers');
  assert.deepEqual(names(), ['Big <b>one</b>', 'Loud one']);
});

test('related keywords lead to their own search, with our score when there is one', async (t) => {
  const { ready, root } = await results(t);
  await ready();
  assert.deepEqual([...root().querySelectorAll('.related a')].map((a) => [a.textContent, a.getAttribute('href')]), [['claude code tips', '/results?search_query=claude%20code%20tips'], ['claude code & me 69', '/results?search_query=claude%20code%20%26%20me']]);
});

test('the keyword score: a button with its cost, and after a click the score with its rule', async (t) => {
  const { ready, scored, text, press, root } = await results(t, { score: (term) => searched(term, { score: SCORE, free: true, left: 11 }) });
  await ready();
  assert.match(text()!, /1 of today's YouTube searches.*12 left/);
  assert.deepEqual(scored, [], 'never by itself');
  await press('Work it out');
  assert.deepEqual(scored, ['claude code']);
  assert.match(text()!, /69\/ 100Great opportunity/);
  assert.match(text()!, /Demand: High.*Competition: Low/);
  const rule = [...root().querySelectorAll('button')].find((b) => b.textContent === 'Great opportunity')!;
  assert.match(rule.getAttribute('aria-description')!, /60.*40/);
});

test('the words for a score follow its number; a rarely searched term is said as such', async (t) => {
  for (const [score, words] of [[{ overall: 60 }, 'Great opportunity'], [{ overall: 59.5 }, '60/ 100Great opportunity'], [{ overall: 59.4 }, '59/ 100Solid pick'], [{ overall: 39.5 }, '40/ 100Solid pick'], [{ overall: 39.4 }, '39/ 100Hard to rank'], [{ overall: 25, volume: 0, rare: true }, 'Rarely searched']] as const) {
    const { ready, text } = await results(t, { look: (term) => searched(term, { score: { ...SCORE, ...score }, free: true }) });
    await ready();
    assert.ok(text()!.includes(words), `${JSON.stringify(score)}: ${text()}`);
  }
});

test('a score that does not come says why', async (t) => {
  for (const [answer, words] of [[searched('claude code', { trouble: 'limit', left: 0 }), /searches for today are used/], [searched('claude code', { trouble: 'failed' }), /didn't answer/], [undefined, /didn't answer/], [searched('claude code', { paused: PAUSED }), /units for the extension are used/]] as const) {
    const { ready, text, press } = await results(t, { score: () => answer });
    await ready();
    await press('Work it out');
    assert.match(text()!, words);
  }
});

test('each result has a Keywords chip: its tags open, lead to a search, can be copied and close again', async (t) => {
  const { ready, chips, inside, press, copied, doc } = await results(t);
  await ready();
  assert.deepEqual(chips().map((c) => inside(c).map((b) => b.textContent)), [['Keywords 2'], ['Keywords 1']], 'none on a video without tags');
  const [chip] = chips();
  assert.ok(chip.closest('ytd-video-renderer')!.contains(doc.querySelector(`a[href="/watch?v=${idOf(1)}"]`)));
  await press('Keywords 2', chip.shadowRoot!);
  assert.deepEqual(inside(chip).map((b) => b.textContent), ['Keywords 2', 'ai', 'claude & code', 'Copy all', 'Show less']);
  assert.equal(inside(chip)[2].getAttribute('href'), '/results?search_query=claude%20%26%20code');
  await press('Copy all', chip.shadowRoot!);
  assert.deepEqual([copied, inside(chip)[3].textContent], [['ai, claude & code'], 'Copied']);
  await press('Show less', chip.shadowRoot!);
  assert.deepEqual(inside(chip).map((b) => b.textContent), ['Keywords 2']);
});

test('more results while I scroll: only the new ones are asked, and the numbers count them', async (t) => {
  const { ready, asked, doc, point, window, stats } = await results(t);
  await ready();
  const last = [...doc.querySelectorAll('ytd-video-renderer')].at(-1)!, more = last.cloneNode(true) as Element;
  more.querySelector('youtubeiq-tags')?.remove();
  point(more, idOf(4));
  last.after(more);
  doc.dispatchEvent(new window.Event('scroll'));
  await after(2_000);
  assert.deepEqual(asked[1], ['claude code', [idOf(4)]]);
  assert.equal(stats()['In title'], '2 of 4');
});

test('another search: the old numbers go at once, a late answer never shows, and results YouTube still had there do not count', async (t) => {
  const { ready, go, net, host, doc, point, asked, stats } = await results(t);
  let late = () => {};
  net.wait = new Promise<void>((done) => { late = done; });
  await ready();
  go('/results?search_query=other');
  assert.equal(host(), null);
  net.wait = Promise.resolve();
  doc.querySelectorAll('ytd-video-renderer').forEach((card, i) => { if (i) card.remove(); else point(card, idOf(3)); });
  await ready();
  late();
  await after(50);
  assert.deepEqual(asked.at(-1), ['other', [idOf(3)]]);
  assert.equal(stats()['In title'], '0 of 1');
});

test('while YouTube still shows the results of the last search, nothing is asked for the next one', async (t) => {
  const { ready, leaveFor, asked, looked, doc, point, window, host } = await results(t);
  await ready();
  leaveFor('/results?search_query=slow');
  await after(900);
  assert.deepEqual([asked.length, looked.length], [1, 1]);
  assert.match(host()!.shadowRoot!.textContent!, /Reading the results/);
  doc.querySelectorAll('ytd-video-renderer').forEach((card, i) => point(card, idOf(i + 7)));
  doc.dispatchEvent(new window.Event('yt-navigate-finish'));
  await ready();
  assert.deepEqual([asked.at(-1), looked.at(-1)], [['slow', [7, 8, 9].map(idOf)], 'slow']);
});

test('searches I only pass by, a filter of the same search, and other pages cost no question', async (t) => {
  const { go, looked, asked, host, chips } = await results(t, { settle: 200 });
  for (const term of ['a', 'b', 'c']) { go('/results?search_query=' + term); await after(20); }
  await after(900);
  assert.deepEqual([looked, asked.map(([term]) => term)], [['c'], ['c']]);
  go('/results?search_query=c&sp=EgIIAw');
  await after(900);
  assert.deepEqual([looked.length, asked.length], [1, 1]);
  for (const path of ['/', '/watch?v=video000001', '/results', '/results?search_query=+', '/results?search_query=' + 'x'.repeat(101)]) {
    go(path);
    await after(500);
    assert.deepEqual([looked.length, asked.length, host(), chips().length], [1, 1, null, 0], path);
  }
});

test('each section can be switched off, and what nobody shows is not asked', async (t) => {
  const titles = (root: ShadowRoot) => [...root.querySelectorAll('h3')].map((h) => h.textContent);
  const ALL = ['Keyword score', 'Search term statistics', 'Top channels', 'Related keywords'], IDS: SettingId[] = ['search-score', 'search-stats', 'search-channels', 'search-related'];
  const page = await results(t);
  await page.ready();
  assert.deepEqual(titles(page.root()), ALL);
  for (const [i, id] of IDS.slice(0, 3).entries()) {
    await page.turn(id, false);
    await page.ready();
    assert.deepEqual(titles(page.root()), ALL.slice(i + 1), id);
  }
  await page.turn('search-tags', false);
  await page.ready();
  assert.equal(page.chips().length, 0);

  const none = await results(t, { off: [...IDS, 'search-tags'] });
  await none.ready();
  assert.deepEqual([none.host(), none.looked, none.asked], [null, [], []]);
  const tags = await results(t, { off: ['companion'] });
  await tags.ready();
  assert.deepEqual([tags.host(), tags.looked, tags.chips().length, tags.asked.length], [null, [], 2, 1]);
  const related = await results(t, { off: ['search-score', 'search-stats', 'search-channels', 'search-tags'] });
  await related.ready();
  assert.deepEqual([related.looked.length, related.asked], [1, []]);
});

test('closed it asks nothing but for the chips, stays closed on the next search, and opens again', async (t) => {
  const { ready, text, looked, asked, press, closedNow, go, stats } = await results(t, { closed: true, off: ['search-tags'] });
  await ready();
  assert.equal(text(), 'IQSearch Companion+');
  assert.deepEqual([looked, asked], [[], []]);
  await press('Open the Search Companion');
  await ready();
  assert.deepEqual([looked.length, asked.length, await closedNow(), stats()['In title']], [1, 1, false, '2 of 3']);
  await press('Close the Search Companion');
  assert.equal(await closedNow(), true);
  go('/results?search_query=next');
  await ready();
  assert.equal(text(), 'IQSearch Companion+');
  assert.equal(looked.length, 1);
});

test('what I cannot see is not asked: a tab in the background, a narrow window, a page without its place', async (t) => {
  const tab = await results(t, { hidden: true });
  await tab.ready();
  assert.deepEqual([tab.looked, tab.asked], [[], []]);
  tab.see(false);
  await tab.ready();
  assert.deepEqual([tab.looked.length, tab.asked.length], [1, 1]);

  const narrow = await results(t, { width: 900, off: ['search-tags'] });
  await narrow.ready();
  assert.deepEqual([narrow.looked, narrow.asked], [[], []]);
  Object.assign(narrow.window, { innerWidth: 1400 });
  narrow.window.dispatchEvent(new narrow.window.Event('resize'));
  await narrow.ready();
  assert.deepEqual([narrow.looked.length, narrow.asked.length], [1, 1]);

  const other = await results(t, { noPlace: true, off: ['search-tags'] });
  await other.ready();
  assert.deepEqual([other.host(), other.looked, other.asked], [null, [], []]);
});

test('new results leave the keyboard where it is', async (t) => {
  const { ready, root, doc, window, stats } = await results(t);
  await ready();
  root().querySelector<HTMLElement>('.channels a')!.focus();
  doc.querySelector('ytd-video-renderer')!.remove();
  doc.dispatchEvent(new window.Event('scroll'));
  await ready();
  assert.equal(stats()['In title'], '1 of 2', 'drawn anew');
  assert.equal(root().activeElement?.textContent, 'Loud one');
});

test('no answer: it says so once and asks again only on a click', async (t) => {
  const { ready, text, net, asked, press, stats, doc, window } = await results(t, { found: () => undefined });
  await ready();
  assert.match(text()!, /didn't answer/);
  doc.dispatchEvent(new window.Event('scroll'));
  await after(2_000);
  assert.equal(asked.length, 1);
  net.found = (ids) => ({ videos: ids.map(found), paused: null });
  await press('Try again');
  await after(2_000);
  assert.equal(stats()['In title'], '2 of 3');
});

test('units used: it says until when, and what is known still shows', async (t) => {
  const { ready, text, stats } = await results(t, { found: (ids) => ({ videos: ids.slice(0, 1).map(found), paused: PAUSED }) });
  await ready();
  assert.match(text()!, /The rest waits until/);
  assert.equal(stats()['In title'], '1 of 1');
});

test('nothing without a connection', async (t) => {
  const { ready, host, asked, looked } = await results(t, { state: 'signed-out' });
  await ready();
  assert.deepEqual([host(), asked, looked], [null, [], []]);
});
