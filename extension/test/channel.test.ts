import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import type { Batch, ChannelPage, Similar } from '../../server/extension-channel.ts';
import { cardText, clock, countryName, earnings, exportCost, paceText } from '../src/channel-view.ts';
import { onSettings, readRpm, readSettings, saveRpm, saveSetting, type SettingId } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const ID = 'UC' + '3'.repeat(22), OTHER = 'UC' + '4'.repeat(22), AT = '2026-12-31T12:00:00Z';
const video = (n: number, extra = {}) => ({ id: 'video' + String(n).padStart(6, '0'), title: `Video ${n}`, short: false, views: 1_000 * n, vph: 10 * n, score: n, publishedAt: '2026-12-01T12:00:00Z', seconds: 600, ...extra });
const DAYS = Array.from({ length: 15 }, (_, i) => ({ day: new Date(Date.UTC(2026, 11, 17 + i)).toISOString().slice(0, 10), views: 1_000_000 + 1_000 * i, subscribers: 45_000, videos: 100 }));
const full = (extra: Partial<ChannelPage> = {}): ChannelPage => ({
  channel: { id: ID, title: 'Some <b>Channel</b>', handle: '@somebody', subscribers: 45_600, views: 1_014_000, videoCount: 120, createdAt: '2020-01-15T12:00:00Z', country: 'PH', tags: [{ tag: 'ai', score: null }], checkedAt: AT },
  followed: false, mine: false, days: [], paused: null, units: { used: 100, limit: 2_000, resetsAt: '2099-01-01T08:00:00Z' },
  videos: { of: 50, perWeek: 2.5, averageSeconds: { video: 725, short: 40 }, vph: [video(3), video(2)], views: [video(9)], outliers: [video(7)], keywords: [{ tag: 'claude code', count: 12, score: 61.4 }, { tag: 'habits', count: 1, score: null }], checkedAt: AT },
  ...extra,
});
const tracked = { followed: true, days: DAYS };

type Opts = { path?: string; page?: string; answer?: ChannelPage; off?: SettingId[]; state?: 'signed-out'; settle?: number; batches?: (Batch | undefined)[]; similar?: Similar };
async function visit(t: TestContext, opts: Opts = {}) {
  const { window } = new JSDOM(readFileSync(new URL(`pages/${opts.page ?? 'channel-videos'}.html`, import.meta.url), 'utf8'), { url: 'https://www.youtube.com' + (opts.path ?? '/@Somebody/videos'), virtualConsole: new VirtualConsole() }), doc = window.document;
  Object.defineProperty(doc, 'hidden', { value: false, configurable: true }); // jsdom calls every document hidden
  const navigation = new window.EventTarget();
  Object.assign(window, { navigation }); // Chrome has it, jsdom not
  const store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, asked: [string, boolean][] = [], files: [string, string][] = [], pages: (string | undefined)[] = [], likes: string[] = [];
  for (const id of ['badges', 'filters', 'panel', 'companion', 'search-tags', ...(opts.off ?? [])] as SettingId[]) await saveSetting(id, false, at);
  const net = { answer: (opts.answer ?? full()) as ChannelPage | undefined, wait: Promise.resolve() as Promise<unknown>, batches: opts.batches ?? [] };
  const stop = onYouTube({
    ...NO_PANEL, doc, state: async () => opts.state ?? 'ok', settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), turn: async () => {}, numbers: async () => undefined, score: async () => undefined,
    channel: async (name, brief) => { asked.push([name, brief]); await net.wait; return net.answer; }, similar: async (id) => { likes.push(id); return opts.similar; },
    channelVideos: async (_, next) => { pages.push(next); await net.wait; return net.batches.shift(); }, rpm: () => readRpm(at), saveRpm: (rpm) => saveRpm(rpm, at), save: (csv, name) => { files.push([name, csv]); },
  }, { channel: { settle: opts.settle ?? 5, rest: 10 } });
  t.after(() => { stop(); window.close(); });
  await after(60);
  const strip = () => doc.querySelector('youtubeiq-channel')?.shadowRoot!.querySelector('section') ?? null, win = () => doc.querySelector('youtubeiq-channel-window')?.shadowRoot!.querySelector('dialog') ?? null;
  const press = async (name: string, inside: Element | null = win()) => {
    const it = [...inside!.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name);
    assert.ok(it, name);
    it.click();
    await after(10);
  };
  const stats = () => [...strip()!.querySelectorAll('.stat')].map((s) => [...s.children].map((c) => c.textContent).join(': '));
  const go = async (path: string, ready = true) => { window.history.pushState(null, '', path); navigation.dispatchEvent(new window.Event('currententrychange')); if (ready) doc.dispatchEvent(new window.Event('yt-navigate-finish')); await after(60); };
  return { window, doc, asked, files, pages, likes, net, strip, win, press, stats, go, stop, at, text: () => win()?.textContent ?? '', turn: (id: SettingId, on: boolean) => saveSetting(id, on, at) };
}

test('a channel nobody tracks: one line above its videos with what is known, and a way to track it instead of a guess', async (t) => {
  const { strip, stats, asked, doc } = await visit(t);
  assert.deepEqual(asked, [['@Somebody', false]]);
  assert.equal(doc.querySelector('youtubeiq-channel')!.parentElement!.id, 'primary');
  assert.deepEqual(stats(), ['Total views: 1M', 'Subscribers: 46K', 'Videos: 120', 'Avg length: 12:05', 'Uploads: 2.5 a week', 'Country: Philippines']);
  assert.match(strip()!.querySelector('a')!.href, new RegExp(`#/competitors\\?add=${ID}$`));
  assert.doesNotMatch(strip()!.textContent!, /Earnings|gained/);
});

test('a channel I track: views gained and a guess of its earnings, from counted days', async (t) => {
  const { stats, strip } = await visit(t, { answer: full(tracked) });
  assert.deepEqual([stats()[1], stats().at(-1)], ['Views, 7 days: +7K', 'Earnings, a guess: $30–$150']);
  assert.equal(strip()!.querySelector('a'), null);
});

test('I choose the numbers, and no line at all', async (t) => {
  const { stats, turn, strip, asked } = await visit(t, { off: ['stat-country', 'stat-videos'] });
  assert.equal(stats().length, 4);
  await turn('stat-length', false);
  await after(30);
  assert.deepEqual([stats().length, asked.length], [3, 1], 'without asking again');
  await turn('channel', false);
  await after(30);
  assert.equal(strip(), null);
});

test('the next channel has its own numbers, its other tabs ask nothing, other pages have no line', async (t) => {
  const { go, asked, strip, net } = await visit(t);
  await go('/@Somebody/shorts');
  assert.equal(asked.length, 1);
  net.answer = full({ channel: { ...full().channel!, views: 5 } });
  await go('/channel/' + OTHER, false);
  assert.deepEqual([asked.length, strip()], [1, null], 'the old page still stands there');
  await go('/channel/' + OTHER + '/videos');
  assert.deepEqual(asked.at(-1), [OTHER, false]);
  assert.match(strip()!.textContent!, /Total views5/);
  for (const path of ['/results?search_query=x', '/', '/feed/subscriptions', '/playlist?list=PL1']) { await go(path); assert.equal(strip(), null, path); }
  assert.equal(asked.length, 2);
});

test('an answer that comes after I left shows nowhere', async (t) => {
  let free = () => {};
  const it = await visit(t, { settle: 40 });
  it.net.wait = new Promise<void>((done) => { free = done; });
  await after(20);
  await it.go('/');
  free();
  await after(20);
  assert.equal(it.strip(), null);
});

test('an old address without a handle: the name stands on the page', async (t) => {
  const { asked, go, doc } = await visit(t, { path: '/' });
  doc.querySelector('yt-page-header-view-model .ytContentMetadataViewModelMetadataText')!.textContent = '@Real.Name';
  await go('/c/Somebody');
  assert.deepEqual(asked, [['@Real.Name', false]]);
});

test('signed out nothing is asked; no answer and a used-up limit are said', async (t) => {
  assert.deepEqual((await visit(t, { state: 'signed-out' })).asked, []);
  const it = await visit(t, { answer: full({ channel: null, videos: null, paused: { why: 'limit', limit: 2_000, resetsAt: '2099-01-01T08:00:00Z' } }) });
  assert.match(it.strip()!.textContent!, /today's YouTube units for the extension are used/);
  const down = await visit(t);
  down.net.answer = undefined;
  await down.go('/@Else');
  assert.match(down.strip()!.textContent!, /didn't answer/);
  down.net.answer = full();
  await down.press('Try again', down.strip());
  assert.equal(down.stats().length, 6);
});

test('the window: charts for a tracked channel, only a Track link for another, and the line keeps its answer', async (t) => {
  const mine = await visit(t, { answer: full(tracked) });
  await mine.press('Channel stats', mine.strip());
  assert.equal(mine.asked.length, 1);
  assert.equal(mine.win()!.querySelector('h2')!.textContent, 'Some <b>Channel</b>');
  assert.match(mine.text(), /Views a dayTotal viewsSubscribersVideos/);
  assert.match(mine.text(), /Dec 31: 1,000/);
  await mine.press('Total views');
  assert.match(mine.win()!.querySelector('svg')!.getAttribute('aria-label')!, /from 1,000,000 on Dec 17 to 1,014,000 on Dec 31/);
  assert.match([...mine.win()!.querySelectorAll('a')].map((a) => a.href).join(), new RegExp(`versus=${ID}`));
  const other = await visit(t);
  await other.press('Channel stats', other.strip());
  assert.equal(other.win()!.querySelector('svg'), null);
  assert.equal(other.win()!.querySelector('form'), null);
  assert.match(other.win()!.querySelector('a.go')!.textContent!, /Track this channel/);
  await other.press('Close');
  assert.equal(other.win(), null);
});

test('the range for earnings is mine: saved, and used at once in the window and the line', async (t) => {
  const { press, strip, win, text, window, stats, at } = await visit(t, { answer: full(tracked) });
  await press('Channel stats', strip());
  const set = async (low: string, high: string) => {
    const [a, b] = win()!.querySelectorAll('input');
    [a.value, b.value] = [low, high];
    win()!.querySelector('form')!.dispatchEvent(new window.Event('submit', { cancelable: true }));
    await after(30);
  };
  for (const [low, high] of [['5', '1'], ['', '3'], ['-1', '3'], ['1', '900']]) { await set(low, high); assert.match(text(), /Type two numbers/); }
  await set('2', '10');
  assert.match(text(), /\$60–\$300/);
  assert.equal(stats().at(-1), 'Earnings, a guess: $60–$300');
  assert.deepEqual(await readRpm(at), { low: 2, high: 10 });
});

test('best videos in three orders, and the tags with counts to copy and save', async (t) => {
  const { press, strip, win, files, text } = await visit(t), first = () => win()!.querySelector('.list li')!.textContent!;
  await press('Channel stats', strip());
  await press('Best videos');
  assert.match(first(), /^Video 3.*30 VPH$/);
  await press('Most viewed');
  assert.match(first(), /^Video 9.*9K$/);
  await press('Strongest outliers');
  assert.match(first(), /^Video 7.*7x$/);
  assert.match(text(), /its newest 50 videos/);
  await press('Keywords');
  assert.match(text(), /claude code ×12 61/);
  await press('Save top keywords as a CSV file');
  assert.deepEqual(files, [['somebody-top-tags.csv', '\uFEFF"tag","videos","keyword score"\r\n"claude code","12","61.4"\r\n"habits","1",""\r\n']]);
});

test('similar channels are looked up only when I open them, with the reason', async (t) => {
  const { press, strip, text, likes, win } = await visit(t, { similar: { paused: null, channels: [{ id: OTHER, title: 'Alike', handle: '@alike', subscribers: 5_000, tracked: false, searches: ['claude code'], tags: [] }] } });
  await press('Channel stats', strip());
  assert.deepEqual(likes, []);
  await press('Similar');
  await press('Stats');
  await press('Similar');
  assert.deepEqual(likes, [ID]);
  assert.match(text(), /Alike5K subscribersSame searches: claude code/);
  assert.match(win()!.querySelector<HTMLAnchorElement>('.list a.small')!.href, new RegExp(`add=${OTHER}`));
});

test('Similar opened before the channel is there, and a range half typed when something else arrives', async (t) => {
  const it = await visit(t, { page: 'search', path: '/results?search_query=x', answer: full({ ...tracked, videos: null }), similar: { channels: [], paused: null }, batches: [{ videos: [], next: null, ok: true, paused: null }] });
  const link = it.doc.querySelector('ytd-video-renderer ytd-channel-name')!.appendChild(it.doc.createElement('a'));
  link.setAttribute('href', '/@somebody');
  link.dispatchEvent(new it.window.Event('mouseover', { bubbles: true }));
  await after(40);
  let free = () => {};
  it.net.wait = new Promise<void>((done) => { free = done; });
  await it.press('Channel stats', it.doc.querySelector('youtubeiq-tip')!.shadowRoot!.querySelector('div'));
  await it.press('Similar');
  assert.deepEqual(it.likes, []);
  free();
  await after(20);
  assert.match(it.text(), /None yet/);
  await it.press('Stats');
  it.win()!.querySelector('input')!.value = '3.5';
  await it.press('Export');
  await it.press('Stats');
  assert.equal(it.win()!.querySelector('input')!.value, '3.5');
});

const listed = (n: number) => ({ id: 'video' + String(n).padStart(6, '0'), title: n === 1 ? '=1+1' : `Video ${n}`, short: n === 2, publishedAt: AT, seconds: 60, views: n, likes: null, comments: 3, tags: ['a', 'b'] });
test('all videos as a file: the cost first, then page by page', async (t) => {
  const { press, strip, text, pages, files } = await visit(t, { batches: [{ videos: [listed(1), listed(2)], next: 'p2', ok: true, paused: null }, { videos: [listed(3)], next: null, ok: true, paused: null }] });
  await press('Channel stats', strip());
  await press('Export');
  assert.match(text(), /120 videos cost about 6 of today's YouTube units.*1,900 left/);
  assert.deepEqual(pages, []);
  await press('Get the file (about 6 units)');
  await after(20);
  assert.deepEqual(pages, [undefined, 'p2']);
  const [name, csv] = files[0], rows = csv.split('\r\n');
  assert.deepEqual([files.length, name, rows.length], [1, 'somebody-videos.csv', 5]);
  assert.equal(rows[1], `"video000001","'=1+1","https://www.youtube.com/watch?v=video000001","Video","${AT}","60","1","","3","a, b"`);
  assert.match(rows[2], /shorts\/video000002/);
  assert.match(text(), /Done: 3 videos/);
});

test('a file that ends early keeps what came and says why; closing the window asks no more but saves too', async (t) => {
  const some: Batch = { videos: [listed(1)], next: 'p2', ok: true, paused: null }, resetsAt = '2099-01-01T08:00:00Z';
  const ends: [Batch | undefined, RegExp][] = [[{ videos: [], next: null, ok: false, paused: { why: 'limit', limit: 2_000, resetsAt } }, /units for the extension are used\. The file has the 1/], [undefined, /didn't answer\. The file has the 1/]];
  for (const [last, says] of ends) {
    const it = await visit(t, { batches: [some, last] });
    await it.press('Channel stats', it.strip());
    await it.press('Export');
    await it.press('Get the file (about 6 units)');
    await after(20);
    assert.equal(it.files.length, 1);
    assert.match(it.text(), says);
  }
  for (const how of ['Stop and save', 'Close']) {
    const it = await visit(t, { batches: [some, some] });
    await it.press('Channel stats', it.strip());
    await it.press('Export');
    let free = () => {};
    it.net.wait = new Promise<void>((done) => { free = done; });
    await it.press('Get the file (about 6 units)');
    await it.press(how);
    free();
    await after(20);
    assert.deepEqual([it.pages.length, it.files.length], [1, 1], how);
  }
});

test('resting the mouse on a channel name shows its card, passing by asks nothing, and a second time it is free', async (t) => {
  const { doc, window, asked, press, win, turn } = await visit(t, { page: 'search', path: '/results?search_query=x', answer: full({ videos: null }) });
  const link = doc.querySelector('ytd-video-renderer #channel-info ytd-channel-name')!.appendChild(doc.createElement('a'));
  link.setAttribute('href', '/@somebody');
  const move = (to: Element, type = 'mouseover') => to.dispatchEvent(new window.Event(type, { bubbles: type === 'mouseover' })), tip = () => doc.querySelector('youtubeiq-tip')?.shadowRoot!.querySelector('div') ?? null;
  move(link);
  move(doc.body);
  await after(40);
  assert.deepEqual([asked, tip()], [[], null]);
  move(link);
  await after(40);
  assert.deepEqual(asked, [['@somebody', true]]);
  assert.match(tip()!.textContent!, /Some <b>Channel<\/b>46K subscribers · 1M views · 120 videos\nPhilippines · since Jan 2020/);
  move(link, 'mouseleave');
  move(doc.body);
  await after(260);
  assert.equal(tip(), null);
  move(link);
  await after(40);
  assert.equal(asked.length, 1);
  await press('Channel stats', tip());
  assert.match(win()!.textContent!, /Some <b>Channel/);
  assert.deepEqual(asked.at(-1), ['@somebody', false]);
  await press('Close');
  assert.equal(doc.activeElement, link, 'the keyboard is back where it was');
  await turn('channel-card', false);
  await after(20);
  move(doc.body);
  move(link);
  await after(40);
  assert.equal(tip(), null);
});

test('numbers in words', () => {
  assert.deepEqual([clock(5), clock(725), clock(3_729)], ['0:05', '12:05', '1:02:09']);
  assert.deepEqual([paceText(0), paceText(0.08), paceText(0.2), paceText(1.17), paceText(12.5)], ['None lately', 'Under 1 a month', '1 a month', '1.2 a week', '12.5 a week']);
  assert.deepEqual([countryName('US'), countryName('??')], ['United States', '??']);
  assert.deepEqual([exportCost(0), exportCost(50), exportCost(51), exportCost(5_000)], [2, 2, 4, 200]);
  assert.deepEqual(earnings(DAYS, { low: 1, high: 5 }), { low: 30, high: 150, views: 30_000 });
  assert.equal(earnings(DAYS.slice(0, 7), { low: 1, high: 5 }), null, '6 days are too few');
  assert.match(cardText({ ...full(tracked), channel: full().channel! }, { low: 1, high: 5 }), /\+7K views and 0 subscribers in 7 days\nEarnings a month, a guess: \$30–\$150$/);
});
