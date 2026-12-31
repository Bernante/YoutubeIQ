import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import type { Badge, Badges } from '../../server/extension-badges.ts';
import { onSettings, readAiMode, readSettings, saveAiMode, saveSetting, type SettingId } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const DAY = 86_400_000, idOf = (n: number) => 'video' + String(n).padStart(6, '0'), numberOf = (id: string) => Number(id.slice(5));
const PATHS: Record<string, string> = { 'channel-videos': '/@somebody/videos', 'channel-shorts': '/@somebody/shorts', playlist: '/playlist?list=PL1', search: '/results?search_query=x', 'search-shorts': '/results?search_query=x' };
const CARDS = 'yt-lockup-view-model, ytd-video-renderer, ytm-shorts-lockup-view-model';
/** Video 1 is the newest; each is a day older than the one before. */
const badge = (id: string, extra: Partial<Badge> = {}): Badge => ({ id, channelId: 'UC' + '3'.repeat(22), channelTitle: 'Some channel', vph: 10, since: 'published', outlier: 'ask', subscribers: 45_600, views: 100, likes: 3, comments: 20, short: false, seconds: 600, ad: false, publishedAt: new Date(Date.now() - numberOf(id) * DAY).toISOString(), checkedAt: '2026-12-29T12:00:00Z', ...extra });

type Opts = { cards?: number; path?: string; of?: (n: number) => Partial<Badge>; answer?: (ids: string[]) => Badges | undefined; score?: (id: string) => Badges | undefined; off?: SettingId[]; on?: SettingId[]; ai?: 'blur' | 'hide'; labelled?: string[]; more?: number; titles?: Record<number, string>; badges?: boolean; /** How long YouTube takes to load more. */ slow?: number };
async function youtube(t: TestContext, name: string, opts: Opts = {}) {
  const { window } = new JSDOM(readFileSync(new URL(`pages/${name}.html`, import.meta.url), 'utf8'), { url: 'https://www.youtube.com' + (opts.path ?? PATHS[name]), virtualConsole: new VirtualConsole() }), doc = window.document;
  let count = 0;
  const cards = () => [...doc.querySelectorAll(CARDS)];
  const itemOf = (card: Element) => card.closest('ytd-rich-item-renderer, .ytGridShelfViewModelGridShelfItem') ?? (name === 'playlist' ? card.parentElement! : card);
  const point = (card: Element) => {
    const id = idOf(++count), short = card.localName.startsWith('ytm');
    for (const a of card.querySelectorAll('a')) a.setAttribute('href', short ? '/shorts/' + id : name === 'playlist' ? `/watch?v=${id}&list=PL1&index=${count}` : `/watch?v=${id}&pp=x`);
    card.querySelector('h3')?.setAttribute('title', opts.titles?.[count] ?? `Video ${count}`);
  };
  /** The last item once more, as YouTube adds to its list. */
  const add = (n: number) => {
    for (let i = 0; i < n; i++) {
      const last = itemOf(cards().at(-1)!), more = last.cloneNode(true) as Element;
      for (const el of [more, ...more.querySelectorAll('*')]) for (const { name: at } of [...el.attributes]) if (at.startsWith('youtubeiq') || at === 'style') el.removeAttribute(at);
      more.querySelectorAll('youtubeiq-badges, youtubeiq-ai').forEach((it) => it.remove());
      last.after(more);
      point(more.matches(CARDS) ? more : more.querySelector(CARDS)!);
    }
  };
  cards().forEach(point);
  if (opts.cards) { cards().slice(opts.cards).forEach((c) => itemOf(c).remove()); count = Math.min(count, opts.cards); add(opts.cards - count); }
  if (opts.more && !doc.querySelector('ytd-continuation-item-renderer')) itemOf(cards().at(-1)!).after(doc.createElement('ytd-continuation-item-renderer'));
  /** YouTube loads the next page while the end of its list is in view. */
  const loads: number[] = [];
  let pages = opts.more ?? 0, since = 0;
  const end = () => doc.querySelector('ytd-continuation-item-renderer');
  if (!opts.more) end()?.remove();
  const watch = setInterval(() => {
    if (!end()?.hasAttribute('youtubeiq-loading') || !pages) { since = 0; return; }
    since ||= Date.now();
    if (Date.now() - since < (opts.slow ?? 0)) return;
    since = 0;
    pages--;
    loads.push(count);
    add(10);
    if (!pages) end()!.remove();
  }, 5);

  const store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, asked: string[][] = [], scored: string[] = [], saved: [string, string][] = [], seen: string[] = [];
  for (const id of ['companion', 'search-tags', 'panel', ...(opts.badges ? [] : ['badges']), ...(opts.off ?? [])] as SettingId[]) await saveSetting(id, false, at);
  for (const id of opts.on ?? []) await saveSetting(id, true, at);
  if (opts.ai) await saveAiMode(opts.ai, at);
  const stop = onYouTube({
    ...NO_PANEL, doc, state: async () => 'ok', settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), turn: async () => {},
    numbers: async (ids) => { asked.push(ids); return opts.answer ? opts.answer(ids) : { videos: ids.map((id) => badge(id, opts.of?.(numberOf(id)))), paused: null }; },
    score: async (id) => { scored.push(id); return opts.score?.(id); },
    aiMode: () => readAiMode(at), saveAi: (mode) => saveAiMode(mode, at), hideShorts: (on) => saveSetting('hide-shorts', on, at), labelled: async () => opts.labelled ?? [], saw: async (id) => { seen.push(id); },
    save: (csv, file) => { saved.push([file, csv]); },
  }, { filters: { poll: 5, labels: { between: 20 } } });
  t.after(() => { clearInterval(watch); stop(); window.close(); });
  await after(50);

  const bars = () => [...doc.querySelectorAll('youtubeiq-filters')], root = () => bars()[0].shadowRoot!;
  const button = (text: string) => { const it = [...root().querySelectorAll('button')].find((b) => b.textContent!.startsWith(text) || b.getAttribute('aria-label') === text); assert.ok(it, text); return it; };
  const pick = (label: string, value: string) => { const it = root().querySelector<HTMLSelectElement>(`[aria-label="${label}"]`)!; it.value = value; it.dispatchEvent(new window.Event('change')); };
  const hidden = (el: Element) => el.closest('[youtubeiq-hidden]') !== null;
  /** The numbers of the videos I can see, in the order I see them. */
  const seenNow = () => cards().filter((c) => !hidden(c)).map((c) => ({ n: numberOf(/(video\d+)/.exec(c.querySelector('a')!.getAttribute('href')!)![1]), order: Number((itemOf(c) as HTMLElement).style.order || 0) })).toSorted((a, b) => a.order - b.order).map(({ n }) => n);
  const status = () => root().querySelector('[role=status]')!.textContent;
  const go = (path: string) => { window.history.pushState(null, '', path); doc.dispatchEvent(new window.Event('yt-navigate-finish')); };
  const filter = (fields: Record<string, string>) => {
    for (const [label, value] of Object.entries(fields)) root().querySelector<HTMLInputElement>(`form [aria-label="${label}"]`)!.value = value;
    root().querySelector('form')!.dispatchEvent(new window.Event('submit', { cancelable: true }));
  };
  /** The numbers are there and nothing more is looked for. */
  const ready = async () => {
    await after(420);
    for (let i = 0; i < 400 && /Looking|Reading/.test(bars()[0] ? status()! : ''); i++) await after(25);
  };
  return { window, doc, cards, itemOf, add, loads, asked, scored, saved, seen, bars, root, button, press: (text: string) => button(text).click(), pick, filter, seenNow, status, go, stop, end, hidden, turn: (id: SettingId, on: boolean) => saveSetting(id, on, at), settings: () => readSettings(at), aiMode: () => readAiMode(at), ready };
}

test('a bar above the videos of channel, search and playlist pages; nothing is asked before I filter', async (t) => {
  for (const name of ['channel-videos', 'channel-shorts', 'playlist', 'search']) {
    const { bars, asked, seenNow, cards, ready, root } = await youtube(t, name);
    await ready();
    assert.equal(bars().length, 1, name);
    assert.ok(bars()[0].nextElementSibling!.contains(cards()[0]), name);
    assert.deepEqual([asked.length, seenNow().length], [0, cards().length], name);
    assert.equal([...root().querySelectorAll('button')].some((b) => b.textContent === 'Evergreens'), name.startsWith('channel'), name);
  }
});

test('no bar where there are no videos, on other pages, or when it is switched off', async (t) => {
  for (const [name, opts] of [['home', { path: '/' }], ['channel-videos', { path: '/@somebody' }], ['channel-videos', { off: ['filters'] }], ['channel-videos', { off: ['filters-channel'] }], ['playlist', { off: ['filters-playlist'] }]] as [string, Opts][]) {
    assert.equal((await youtube(t, name, opts)).bars().length, 0, JSON.stringify(opts));
  }
});

test('outliers of a channel: scored by the videos on the page, the highest first; Reset brings all back', async (t) => {
  const { press, seenNow, status, ready, asked, scored, button, cards, doc } = await youtube(t, 'channel-videos', { cards: 15, of: (n) => ({ views: n === 4 ? 300 : n === 9 ? 710 : 100 }) });
  press('Outliers 2x+');
  await ready();
  assert.deepEqual([seenNow(), status()], [[9, 4], '2 of 15 videos match. YouTube has no more videos here.']);
  assert.deepEqual([asked.flat().length, scored], [15, []]);
  assert.equal(button('Outliers 2x+').getAttribute('aria-pressed'), 'true');
  press('Reset');
  assert.equal(seenNow().length, 15);
  assert.equal(doc.querySelectorAll('[style*=order], [youtubeiq-hidden], [youtubeiq-list], [youtubeiq-flat]').length, 0, 'the page is as YouTube made it');
  assert.equal(cards().length, 15);
});

test('my own filters work together, and stay in the form', async (t) => {
  const { filter, press, seenNow, ready, button, root } = await youtube(t, 'playlist', { cards: 8, titles: { 2: 'Claude Code tips', 5: 'More claude code', 6: 'claude code again' }, of: (n) => ({ views: n * 1_000 }) });
  press('Filters');
  assert.equal(root().querySelector('form')!.hidden, false);
  filter({ Title: 'claude code', 'Views, at least': '5000' });
  await ready();
  assert.deepEqual(seenNow(), [5, 6]);
  assert.equal(button('Filters').textContent, 'Filters (2)');
  assert.equal(root().querySelector<HTMLInputElement>('form [aria-label=Title]')!.value, 'claude code');
});

test('sorting changes only what I see, also across the parts of a list that is not a grid', async (t) => {
  const { pick, seenNow, ready, doc, press, cards } = await youtube(t, 'search', { cards: 4, of: (n) => ({ views: [0, 5, 9, 1, 7][n] }) });
  const before = cards().map((c) => c.querySelector('a')!.getAttribute('href'));
  pick('Sort by', 'views');
  await ready();
  assert.deepEqual(seenNow(), [2, 4, 1, 3]);
  assert.equal(doc.querySelectorAll('[youtubeiq-list]').length, 1);
  assert.deepEqual(cards().map((c) => c.querySelector('a')!.getAttribute('href')), before);
  press('Reset');
  assert.deepEqual(seenNow(), [1, 2, 3, 4]);
});

test('it loads more until 12 match, and YouTube loads nothing by itself meanwhile', async (t) => {
  const { filter, seenNow, loads, status, end, ready } = await youtube(t, 'channel-videos', { cards: 10, more: 20, of: (n) => ({ views: n % 2 ? 9_000 : 1 }) });
  filter({ 'Views, at least': '9000' });
  await ready();
  assert.deepEqual([seenNow().length, loads.length, status()], [15, 2, '15 of 30 videos match.']);
  assert.ok(end()!.hasAttribute('youtubeiq-hidden'));
});

test('it stops at the limit, at a click on Stop, and when YouTube has no more', async (t) => {
  const none = { of: () => ({ views: 1 }) };
  const limit = await youtube(t, 'channel-videos', { cards: 10, more: 20, ...none });
  limit.filter({ Title: 'nothing like it' });
  await limit.ready();
  assert.deepEqual([limit.loads.length, limit.status(), limit.asked.length], [10, '0 of 110 videos match. That is enough for one go: Load more goes on.', 0]);
  limit.press('Load more');
  await limit.ready();
  assert.equal(limit.loads.length, 20);
  assert.match(limit.status()!, /0 of 210 videos match. YouTube has no more videos here/);

  const stopped = await youtube(t, 'channel-videos', { cards: 10, more: 20, ...none });
  stopped.filter({ 'Views, at least': '5' });
  await after(20);
  assert.match(stopped.status()!, /Looking for matching videos/);
  stopped.press('Stop');
  await after(1_000);
  assert.deepEqual([stopped.loads.length, stopped.status()], [0, '0 of 10 videos match.']);
});

test('without filters YouTube goes on loading by itself', async (t) => {
  const { end, press, ready } = await youtube(t, 'channel-videos', { cards: 13, more: 5 });
  assert.equal(end()!.hasAttribute('youtubeiq-hidden'), false);
  press('Top hits');
  await ready();
  assert.ok(end()!.hasAttribute('youtubeiq-hidden'));
  press('Top hits'); // a second click lets go
  assert.equal(end()!.hasAttribute('youtubeiq-hidden'), false);
});

test('Hide Shorts takes them away with their rows, and is remembered', async (t) => {
  const { root, window, cards, hidden, settings, doc, go } = await youtube(t, 'search-shorts');
  const shorts = cards().filter((c) => c.localName.startsWith('ytm')), others = cards().filter((c) => !c.localName.startsWith('ytm'));
  assert.ok(shorts.length && others.length);
  const box = root().querySelector<HTMLInputElement>('input[type=checkbox]')!;
  box.checked = true;
  box.dispatchEvent(new window.Event('change'));
  await after(20);
  assert.ok((await settings())['hide-shorts']);
  assert.deepEqual([shorts.every(hidden), others.some(hidden)], [true, false]);
  const shelf = shorts[0].closest('grid-shelf-view-model, ytd-reel-shelf-renderer');
  assert.ok(shelf!.hasAttribute('youtubeiq-hidden'));
  go('/watch?v=abcdefghijk');
  assert.equal(doc.querySelectorAll('[youtubeiq-hidden]').length, 0);
});

test("a channel's own Shorts tab keeps its Shorts", async (t) => {
  const { seenNow, cards, root } = await youtube(t, 'channel-shorts', { on: ['hide-shorts'] });
  assert.equal(root().querySelector('input[type=checkbox]'), null, 'and has no switch for it');
  assert.equal(seenNow().length, cards().length);
});

test('videos YouTube labels as made with AI: hidden, or blurred until I say so', async (t) => {
  const hide = await youtube(t, 'channel-videos', { cards: 5, ai: 'hide', labelled: [idOf(2), idOf(4)] });
  assert.deepEqual(hide.seenNow(), [1, 3, 5]);
  const blur = await youtube(t, 'channel-videos', { cards: 5, ai: 'blur', labelled: [idOf(2)] }), blurred = () => blur.cards().filter((c) => c.hasAttribute('youtubeiq-blurred')).length;
  assert.deepEqual([blur.seenNow().length, blurred()], [5, 1]);
  const chip = blur.cards()[1].querySelector('youtubeiq-ai')!.shadowRoot!.querySelector('button')!;
  assert.match(chip.textContent!, /Made with AI.*Show anyway/);
  chip.click();
  assert.deepEqual([blurred(), blur.doc.querySelectorAll('youtubeiq-ai').length], [0, 0]);
  blur.pick('Videos made with AI', 'show');
  await after(20);
  assert.equal(await blur.aiMode(), 'show');
});

test("YouTube's label on a video's own page is remembered, never for the video before or after it", async (t) => {
  const { doc, seen, go } = await youtube(t, 'watch', { path: '/watch?v=' + idOf(1) }), flexy = doc.querySelector('ytd-watch-flexy')!, title = flexy.querySelector('ytd-watch-metadata #title')!;
  const label = doc.createElement('badge-shape');
  label.setAttribute('aria-label', 'AI: Content was made with AI');
  title.append(label);
  flexy.setAttribute('video-id', idOf(1));
  await after(100);
  assert.deepEqual(seen, [idOf(1)]);
  go('/watch?v=' + idOf(2)); // the old video still stands there
  await after(60);
  label.remove();
  flexy.setAttribute('video-id', idOf(2));
  await after(200);
  assert.deepEqual(seen, [idOf(1)]);
  title.insertAdjacentHTML('beforeend', '<h1 aria-label="AI: made with AI tools, a video about it"></h1>');
  go('/watch?v=' + idOf(2) + '&t=1');
  await after(100);
  assert.deepEqual(seen, [idOf(1)], 'a title is no label');
});

test('scores nobody worked out yet: said, and worked out only by a click that names its cost', async (t) => {
  const { filter, ready, scored, seenNow, status, button, press } = await youtube(t, 'search', { cards: 3, score: (id) => ({ videos: [badge(id, { outlier: numberOf(id) })], paused: null }), of: (n) => (n === 1 ? { views: 1 } : {}) });
  filter({ 'Outlier score, at least': '3', 'Views, at least': '50' });
  await ready();
  assert.deepEqual([seenNow(), scored], [[], []]);
  assert.equal(button('Work out').textContent, 'Work out 2 of 2 missing scores (8 to 14 YouTube units)', 'not for the one that fails anyway');
  press('Work out');
  await after(50);
  assert.deepEqual([scored, seenNow()], [[idOf(2), idOf(3)], [3]]);
  assert.match(status()!, /1 of 3 videos matches/);
});

test('without numbers it says so and loads no more', async (t) => {
  const { filter, ready, status, loads } = await youtube(t, 'channel-videos', { cards: 15, more: 5, answer: () => ({ videos: [], paused: { why: 'limit', limit: 2_000, resetsAt: new Date(Date.now() + DAY).toISOString() } }) });
  filter({ 'Views, at least': '1' });
  await ready();
  assert.deepEqual([loads.length, status()], [0, '0 of 15 videos match. No numbers for 15 videos just now.']);
});

test('CSV holds the videos that match, in their order, with their numbers', async (t) => {
  const { press, ready, saved, pick, filter } = await youtube(t, 'channel-videos', { cards: 3, titles: { 2: '=1+1' }, of: (n) => ({ views: n }) });
  press('Save these videos as a CSV file');
  await ready();
  assert.deepEqual([saved.length, saved[0][0], saved[0][1].split('\r\n').length], [1, 'youtube-channel-videos.csv', 5]);
  filter({ 'Views, at least': '2' });
  pick('Sort by', 'views');
  await ready();
  press('Save these videos as a CSV file');
  await after(20);
  const [, first, second, end] = saved[1][1].split('\r\n');
  assert.ok(first.startsWith(`"${idOf(3)}"`) && second.startsWith(`"${idOf(2)}","'=1+1"`) && end === '', saved[1][1]);
});

test('the next page starts without filters, and nothing of the last one stays hidden', async (t) => {
  const { press, ready, go, doc, bars, button, seenNow, cards } = await youtube(t, 'channel-videos', { cards: 13, of: (n) => ({ views: n === 1 ? 900 : 100 }) });
  press('Outliers 2x+');
  await ready();
  assert.equal(seenNow().length, 1);
  go('/@somebody/streams');
  assert.deepEqual([bars().length, button('Outliers 2x+').getAttribute('aria-pressed'), seenNow().length], [1, 'false', cards().length]);
  go('/@somebody/about');
  assert.deepEqual([bars().length, doc.querySelectorAll('[youtubeiq-hidden]').length], [0, 0]);
});

test('badges and filters share one question for the same videos', async (t) => {
  const { press, asked } = await youtube(t, 'search', { cards: 4, badges: true });
  press('Blowing up');
  await after(900);
  assert.deepEqual(asked.map((ids) => ids.length), [4]);
});

test('a switch turned off takes everything back at once', async (t) => {
  const { press, ready, turn, doc, bars } = await youtube(t, 'channel-videos', { cards: 13 });
  press('Blowing up');
  await ready();
  assert.ok(doc.querySelector('[youtubeiq-hidden]'));
  await turn('filters', false);
  await after(20);
  assert.deepEqual([bars().length, doc.querySelectorAll('[youtubeiq-hidden], [style*=order]').length], [0, 0]);
});

test('another choice while YouTube loads: the new one goes on loading', async (t) => {
  const { press, ready, loads, doc, status } = await youtube(t, 'channel-videos', { cards: 10, more: 3, slow: 60 });
  press('Outliers 2x+');
  await after(500); // the numbers are there and the first page is on its way
  press('Blowing up');
  await ready();
  assert.deepEqual([loads.length, doc.querySelectorAll('[youtubeiq-loading]').length], [3, 0]);
  assert.match(status()!, /0 of 40 videos match. YouTube has no more/);
});

test('working out scores ends when I choose something else', async (t) => {
  const { filter, ready, scored, press } = await youtube(t, 'search', { cards: 3, score: (id) => ({ videos: [badge(id, { outlier: 1 })], paused: null }) });
  filter({ 'Outlier score, at least': '3' });
  await ready();
  press('Work out');
  press('Reset');
  await after(50);
  assert.equal(scored.length, 1);
});

test('the keyboard keeps its place when a button goes', async (t) => {
  const { press, ready, root, button } = await youtube(t, 'channel-videos', { cards: 13 });
  press('Outliers 2x+');
  await ready();
  button('Reset').focus();
  press('Reset');
  assert.equal(root().activeElement?.textContent, 'Filters');
});

test('it stops loading when a screen of videos only waits for scores nobody worked out; Load more says its cost and goes on', async (t) => {
  const { filter, ready, loads, press, button } = await youtube(t, 'search', { cards: 3, more: 5 });
  filter({ 'Outlier score, at least': '2' });
  await ready();
  assert.equal(loads.length, 1);
  assert.match(button('Load more').title, /10 more pages.*about 2 YouTube units each/);
  press('Load more');
  await ready();
  assert.equal(loads.length, 3);
});

test('a score that failed lets the others go first', async (t) => {
  const { filter, ready, scored, press } = await youtube(t, 'search', { cards: 12 });
  filter({ 'Outlier score, at least': '2' });
  await ready();
  press('Work out');
  await ready();
  press('Work out');
  await ready();
  assert.deepEqual(scored.slice(10, 12), [idOf(11), idOf(12)]);
});

test('a Short on a card like any other is a Short, and a video that stands there twice counts once', async (t) => {
  const { cards, filter, ready, seenNow, status, press, saved } = await youtube(t, 'search', { cards: 4 });
  for (const a of cards()[1].querySelectorAll('a')) a.setAttribute('href', '/shorts/' + idOf(2));
  for (const a of cards()[3].querySelectorAll('a')) a.setAttribute('href', '/watch?v=' + idOf(3));
  filter({ Type: 'video' });
  await ready();
  assert.deepEqual([seenNow(), status()], [[1, 3, 3], '2 of 3 videos match. YouTube has no more videos here.']);
  press('Save these videos as a CSV file');
  await ready();
  assert.equal(saved[0][1].split('\r\n').length, 4);
});
