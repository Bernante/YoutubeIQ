import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM, VirtualConsole } from 'jsdom';
import type { Badge, Badges } from '../../server/extension-badges.ts';
import type { Panel } from '../../server/extension-panel.ts';
import type { Looks } from '../../server/video-looks.ts';
import { isPanelClosed, onSettings, readSettings, savePanelClosed, saveSetting, type SettingId } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const ONE = 'video000001', TWO = 'video000002', HOUR = 3_600_000, CHANNEL = 'UC' + '3'.repeat(22);
const VIDEO: Badge = { id: ONE, channelId: CHANNEL, vph: 1234, since: 'published', outlier: 7.1, subscribers: 45_600, views: 10_000, likes: 300, comments: 20, short: false, seconds: 600, channelTitle: 'Made up', ad: false, publishedAt: '2026-12-01T12:00:00Z', checkedAt: '2026-12-29T12:00:00Z' };
const full = (extra: Partial<Panel> = {}): Panel => ({
  video: VIDEO, followed: false, history: null, looks: null, paused: null,
  texts: { tags: [{ tag: 'claude code', score: 61.4 }, { tag: '=HYPERLINK("x")', score: null }], seo: { score: 65, checks: [{ ok: true, of: 20, text: 'One of its tags in the title' }, { ok: false, of: 15, text: 'Chapters that YouTube accepts' }] }, risks: [{ category: 'violence', name: 'Violence', why: 'YouTube limits ads for it.', found: [{ word: 'kill', fields: ['title', 'tags'] }] }], checkedAt: '2026-12-29T12:00:00Z' },
  channel: { id: CHANNEL, title: 'Some <b>Channel</b>', handle: '@some', subscribers: 45_600, views: 1_000_000, videoCount: 100, createdAt: '2020-01-15T12:00:00Z', country: null, tags: [{ tag: 'ai', score: null }], checkedAt: '2026-12-29T12:00:00Z' },
  ...extra,
});

async function watch(t: TestContext, opts: { answer?: (id: string) => Panel | undefined; score?: (id: string) => Badges | undefined; off?: SettingId[]; closed?: boolean; path?: string; page?: string; state?: 'signed-out'; settle?: number; patience?: number } = {}) {
  const { window } = new JSDOM(readFileSync(new URL(`pages/${opts.page ?? 'watch'}.html`, import.meta.url), 'utf8'), { url: 'https://www.youtube.com' + (opts.path ?? '/watch?v=' + ONE), virtualConsole: new VirtualConsole() }), doc = window.document;
  Object.defineProperty(doc, 'hidden', { value: false, configurable: true }); // jsdom calls every document hidden
  const store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, asked: string[] = [], copied: string[] = [], files: [string, string][] = [], scored: string[] = [];
  for (const id of ['badges', ...(opts.off ?? [])] as SettingId[]) await saveSetting(id, false, at);
  if (opts.closed) await savePanelClosed(true, at);
  const net = { wait: Promise.resolve() as Promise<unknown>, answer: opts.answer ?? ((): Panel | undefined => full()) };
  const stop = onYouTube({
    ...NO_PANEL, doc, state: async () => opts.state ?? 'ok', settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), turn: async () => {}, numbers: async () => undefined,
    score: async (id) => { scored.push(id); return opts.score?.(id); },
    panel: async (id) => { asked.push(id); const answer = net.answer(id); await net.wait; return answer; },
    isClosed: () => isPanelClosed(at), saveClosed: (closed) => savePanelClosed(closed, at),
    copy: async (text) => { copied.push(text); }, save: (csv, name) => { files.push([name, csv]); },
  }, { settle: opts.settle ?? 10, patience: opts.patience ?? 60_000 });
  t.after(() => { stop(); window.close(); });
  await after(5);
  const video = doc.querySelector('video') ?? doc.querySelector('#movie_player, ytd-app')!.appendChild(doc.createElement('video'));
  const player = (paused: boolean) => Object.defineProperty(video, 'paused', { value: paused, configurable: true });
  player(false); // jsdom plays nothing
  const host = () => doc.querySelector('youtubeiq-panel'), root = () => host()!.shadowRoot!;
  const text = () => (host() ? root().querySelector('section')!.textContent! : null);
  const press = (name: string) => { const it = [...root().querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === name || b.getAttribute('aria-label') === name); assert.ok(it, name); it.click(); return after(5); };
  /** The player plays, as it does four times a second. */
  const play = async (wait = 30) => { await after(wait); video.dispatchEvent(new window.Event('timeupdate')); await after(15); };
  const go = (path: string) => { window.history.pushState(null, '', path); doc.dispatchEvent(new window.Event('yt-navigate-finish')); };
  return { window, doc, asked, copied, files, scored, net, stop, player, host, root, text, press, play, go, store, turn: (id: SettingId, on: boolean) => saveSetting(id, on, at), closedNow: () => isPanelClosed(at) };
}

test('it waits for the video to play, then stands above the recommendations, once', async (t) => {
  const { host, asked, play, doc, root, player } = await watch(t);
  await after(60);
  assert.deepEqual([host(), asked], [null, []], 'not before the video plays');
  player(true);
  await play();
  assert.deepEqual([host(), asked], [null, []], 'a paused video tells its time too, while it loads');
  player(false);
  await play();
  await play();
  assert.deepEqual([asked, doc.querySelectorAll('youtubeiq-panel').length], [[ONE], 1]);
  assert.equal(host()!.parentElement!.id, 'related');
  assert.equal(host()!.parentElement!.firstElementChild, host());
  assert.deepEqual([...root().querySelectorAll('.stat')].map((s) => s.textContent), ['Outlier score7.1x', 'Views per hour1.2K', 'Engagement3.2%']);
});

test('a video that never starts by itself gets its panel after a while, but not in a tab I do not look at', async (t) => {
  const { host, doc, window, asked } = await watch(t, { patience: 40 });
  Object.defineProperty(doc, 'hidden', { value: true, configurable: true });
  await after(100);
  assert.deepEqual([host(), asked], [null, []]);
  Object.defineProperty(doc, 'hidden', { value: false, configurable: true });
  doc.dispatchEvent(new window.Event('visibilitychange'));
  await after(20);
  assert.ok(host());
});

test('the next video: the old numbers are gone at once, and a late answer for the old one never shows', async (t) => {
  const { net, go, play, text, host, asked } = await watch(t, { answer: (id) => full({ video: { ...VIDEO, id, views: id === ONE ? 111 : 222 } }) });
  await play();
  assert.match(text()!, /111 views/);
  go('/watch?v=' + TWO);
  assert.equal(host(), null, 'before anything else happens');
  let late = () => {};
  net.wait = new Promise<void>((done) => { late = done; });
  await play();
  assert.match(text()!, /Loading/);
  go('/watch?v=' + ONE);
  net.wait = Promise.resolve();
  await play();
  late();
  await after(20);
  assert.match(text()!, /111 views/);
  assert.doesNotMatch(text()!, /222 views/);
  assert.deepEqual(asked, [ONE, TWO, ONE]);
});

test('videos I only pass by, a new time in the same video, and other pages cost no question', async (t) => {
  const { go, play, asked, host } = await watch(t, { settle: 60 });
  for (const n of [2, 3, 4]) { go('/watch?v=video00000' + n); await after(10); }
  await play(90);
  assert.deepEqual(asked, ['video000004']);
  const panel = host();
  go('/watch?v=video000004&t=60s');
  await play(90);
  assert.deepEqual([asked.length, host() === panel], [1, true]);
  for (const path of ['/results?search_query=x', '/', '/shorts/' + ONE, '/watch?v=short', '/watch']) {
    go(path);
    await play(90);
    assert.deepEqual([asked.length, host()], [1, null], path);
  }
  go(`/watch?v=${ONE}&list=PLabc&index=2`);
  await play(90);
  assert.equal(asked.at(-1), ONE, 'a video in a playlist too');
});

test('closed: remembered for the next video, and nothing is asked until I open it', async (t) => {
  const { play, press, go, text, asked, closedNow, root } = await watch(t);
  await play();
  await press('Close the youtubeIQ panel');
  assert.deepEqual([text(), await closedNow(), root().querySelector('.fold')!.getAttribute('aria-expanded')], ['IQyoutubeIQ+', true, 'false']);
  await press('Open the youtubeIQ panel');
  assert.equal(asked.length, 1, 'what it knew is still there');
  await press('Close the youtubeIQ panel');
  go('/watch?v=' + TWO);
  await play();
  assert.deepEqual([text(), asked.length], ['IQyoutubeIQ+', 1]);
  await press('Open the youtubeIQ panel');
  assert.deepEqual([asked, await closedNow()], [[ONE, TWO], false]);
  assert.match(text()!, /Outlier score/);
});

test('Overview: the channel, the score with its checklist, risk words and tags, all of it only text', async (t) => {
  const { play, press, root, text, copied, files } = await watch(t);
  await play();
  await press('Overview');
  assert.equal(root().querySelector('section b b, .about b'), null);
  assert.ok(text()!.includes('Some <b>Channel</b>'), "a channel's name is never HTML");
  for (const part of ['@some', '46K subscribers', '100 videos', '1M views', '10K views a video', 'since Jan 2020', 'SEO score65/ 100', 'Not a forecast', '✓One of its tags in the title20/20', '✗Chapters that YouTube accepts0/15', 'Violence: kill (title, tags)', 'Video tags (2)', 'claude code 61', 'Channel tags (1)']) assert.ok(text()!.includes(part), part);
  await press('Copy video tags');
  assert.deepEqual(copied, ['claude code, =HYPERLINK("x")']);
  assert.equal(root().querySelector('[aria-label="Copy video tags"]')!.textContent, 'Copied');
  await press('Save video tags as a CSV file');
  await press('Save channel tags as a CSV file');
  assert.deepEqual(files.map(([name]) => name), [`${ONE}-video-tags.csv`, `${ONE}-channel-tags.csv`]);
  assert.equal(files[0][1], '\uFEFF"tag","keyword score"\r\n"claude code","61.4"\r\n"\'=HYPERLINK(""x"")",""\r\n', 'no cell starts a formula');
});

test('nothing to show is said so: no tags, no risk words', async (t) => {
  const { play, press, text } = await watch(t, { answer: () => full({ texts: { ...full().texts!, tags: [], risks: [] }, channel: { ...full().channel!, tags: [], subscribers: null, videoCount: 0 } }) });
  await play();
  await press('Overview');
  assert.match(text()!, /None of the words on our own list.*This video has no tags\..*This channel has no tags\./);
  assert.doesNotMatch(text()!, /subscribers|views a video|NaN|null|undefined/);
});

test('a channel I do not track has a Track button to our own page, which spends nothing by itself', async (t) => {
  const { play, root, text } = await watch(t);
  await play();
  const link = root().querySelector<HTMLAnchorElement>('a.go')!;
  assert.deepEqual([link.href, link.target, link.rel], [`https://youtube-iq-azure.vercel.app/#/competitors?add=${CHANNEL}`, '_blank', 'noopener noreferrer']);
  assert.match(text()!, /for the channels you track/);
});

test('a channel I track: views over time against its usual, for the periods that differ', async (t) => {
  const points = [2, 12, 24, 72, 120].map((hours) => ({ age: hours * HOUR, views: hours * 100, usual: hours < 12 ? null : hours * 50 }));
  const { play, root, text, press } = await watch(t, { answer: () => full({ followed: true, history: { points, times: 2 } }) });
  await play();
  assert.match(text()!, /2x the views the channel's earlier videos usually had at this age/);
  assert.match(text()!, /At 5 days: 12,000 views, usually 6,000/);
  assert.equal(root().querySelector('a.go'), null);
  const [usual, mine] = [...root().querySelectorAll('path')].map((p) => p.getAttribute('d')!);
  assert.deepEqual([usual.match(/[ML]/g)!.join(''), mine.match(/[ML]/g)!.join('')], ['MLLL', 'MLLLL']);
  assert.deepEqual([...root().querySelectorAll('.line .small')].map((b) => b.textContent), ['First day', 'All'], '7 and 28 days would show the same as all');
  await press('First day');
  assert.match(text()!, /At 24 hours: 2,400 views, usually 1,200/);
});

test('tracked, but too little is counted: said in words, without a chart or a comparison', async (t) => {
  const one = { age: HOUR, views: 10, usual: null };
  for (const [points, want] of [[[], /hasn't counted this video yet/], [[one], /counted this video once/], [[one, { ...one, age: 2 * HOUR }], /Too few of the channel's earlier videos/]] as const) {
    const { play, text, root } = await watch(t, { answer: () => full({ followed: true, history: { points: [...points], times: null } }) });
    await play();
    assert.match(text()!, want);
    assert.equal(root().querySelectorAll('svg').length, points.length > 1 ? 1 : 0);
  }
});

test('numbers we do not have are left out, never made up', async (t) => {
  const { play, root } = await watch(t, { answer: () => full({ video: { ...VIDEO, vph: null, likes: null, outlier: null } }) });
  await play();
  assert.deepEqual([...root().querySelectorAll('.stat')].map((s) => s.textContent), ['Outlier scoreNo score']);
  const off = await watch(t, { answer: () => full({ video: { ...VIDEO, vph: 0, comments: null } }) });
  await off.play();
  assert.deepEqual([...off.root().querySelectorAll('.stat')].slice(1).map((s) => s.textContent), ['Views per hourUnder 1', 'Engagement3.0%']);
});

test('the score of a channel we do not know comes on my click, with its cost said before', async (t) => {
  const ask = { ...VIDEO, outlier: 'ask' as const };
  let answer: Badges | undefined;
  const { play, press, root, scored } = await watch(t, { answer: () => full({ video: ask }), score: () => answer }), stat = () => root().querySelector('.stat button')!;
  await play();
  assert.equal(stat().textContent, 'Work it out');
  assert.match(stat().getAttribute('aria-description')!, /4 to 7 of today's YouTube units/);
  await press('Work it out');
  assert.equal(stat().textContent, 'Try again');
  answer = { videos: [{ ...VIDEO, outlier: 9.4 }], paused: null };
  await press('Try again');
  assert.deepEqual([stat().textContent, scored], ['9.4x', [ONE, ONE]]);
});

test("the day's units are used: what we know shows, the rest says until when, and one line stands at the top", async (t) => {
  const paused = { why: 'limit' as const, limit: 2000, resetsAt: '2099-12-30T08:00:00Z' };
  const { play, press, text, doc } = await watch(t, { answer: () => full({ texts: null, channel: null, followed: true, history: { points: [], times: null }, paused }) });
  await play();
  await after(20);
  assert.match(text()!, /7\.1x/);
  assert.match(doc.querySelector('youtubeiq-notice')!.shadowRoot!.textContent!, /Numbers pause until/);
  await press('Overview');
  assert.match(text()!, /The rest waits until \d+:\d\d [AP]M/);
  const none = await watch(t, { answer: () => full({ video: null, texts: null, channel: null, paused }) });
  await none.play();
  assert.match(none.text()!, /The rest waits until/);
  assert.doesNotMatch(none.text()!, /Track|channels you track/, 'we do not know whose video it is');
});

test('no answer, or a video YouTube does not show: said so, with another try', async (t) => {
  const { play, press, text, net, root } = await watch(t, { answer: () => undefined });
  await play();
  assert.match(text()!, /didn't answer/);
  net.answer = () => full({ video: null, texts: null, channel: null });
  root().querySelector<HTMLElement>('.body button')!.focus();
  await press('Try again');
  assert.ok(root().activeElement, 'the focus is not lost');
  assert.match(text()!, /YouTube gives no numbers/);
  net.answer = () => full();
  await press('Try again');
  assert.match(text()!, /7\.1x/);
});

test('the numbers came but not the texts: Overview says so, with another try, and the channel can still be tracked', async (t) => {
  const { play, press, text, net, root } = await watch(t, { answer: () => full({ texts: null, channel: null }) });
  await play();
  assert.match(root().querySelector<HTMLAnchorElement>('a.go')!.href, new RegExp(CHANNEL + '$'));
  await press('Overview');
  assert.match(text()!, /didn't give all of this just now/);
  net.answer = () => full();
  await press('Try again');
  assert.match(text()!, /SEO score/);
  assert.doesNotMatch(text()!, /just now/);
});

test('a preview or another player on the page starts nothing', async (t) => {
  const { doc, window, asked } = await watch(t), preview = doc.body.appendChild(doc.createElement('video'));
  Object.defineProperty(preview, 'paused', { value: false });
  await after(30);
  preview.dispatchEvent(new window.Event('timeupdate'));
  await after(20);
  assert.deepEqual(asked, []);
});

test('the chart is read with the arrow keys too', async (t) => {
  const points = [1, 2, 3].map((n) => ({ age: n * HOUR, views: n * 100, usual: n === 2 ? 50 : null }));
  const { play, root, window, text } = await watch(t, { answer: () => full({ followed: true, history: { points, times: null } }) });
  await play();
  const chart = root().querySelector('svg')!, key = (name: string) => chart.dispatchEvent(new window.KeyboardEvent('keydown', { key: name, bubbles: true }));
  assert.equal(chart.getAttribute('tabindex'), '0');
  assert.doesNotMatch(text()!, /Usual for this channel/, 'one number alone is no line');
  key('ArrowLeft');
  assert.match(text()!, /At 2 hours: 200 views, usually 50/);
  key('ArrowLeft');
  key('ArrowLeft');
  assert.match(text()!, /At 1 hour: 100 views/);
  key('ArrowRight');
  assert.match(text()!, /At 2 hours/);
});

test('its clicks and keys stay with it: the player hears none of them, and the focus stays on its button', async (t) => {
  const { play, doc, window, root, press } = await watch(t), heard: string[] = [];
  for (const type of ['click', 'keydown']) doc.body.addEventListener(type, () => heard.push(type));
  await play();
  const tab = [...root().querySelectorAll('button')].find((b) => b.textContent === 'Overview')!;
  tab.focus();
  tab.dispatchEvent(new window.KeyboardEvent('keydown', { key: 'k', bubbles: true, composed: true }));
  await press('Overview');
  assert.deepEqual([heard, root().activeElement?.textContent], [[], 'Overview']);
});

const SEEN = '2026-12-10T12:00:00Z', jpg = (text: string) => 'data:image/jpeg;base64,' + btoa(text);
const looks = (extra: Partial<Looks> = {}): Looks => ({
  thumbnail: jpg('three'), since: { title: SEEN, thumbnail: SEEN },
  changes: [
    { kind: 'thumbnail', changedAt: '2026-12-28T12:00:00Z', before: jpg('two'), after: jpg('three'), vphChange: null },
    { kind: 'title', changedAt: '2026-12-22T12:00:00Z', before: 'Old <b>title</b>', after: 'New title', vphChange: 44 },
    { kind: 'thumbnail', changedAt: '2026-12-20T12:00:00Z', before: jpg('one'), after: jpg('two'), vphChange: -12 },
    { kind: 'title', changedAt: '2026-12-15T12:00:00Z', before: 'Oldest title', after: 'Old <b>title</b>', vphChange: 0 },
  ], ...extra,
});
const tracked = (its: Looks | null) => ({ answer: () => full({ followed: true, history: { points: [], times: null }, looks: its }) });

test('title and thumbnail changes: newest first, old and new, with what they did to views per hour', async (t) => {
  const { play, press, root, text } = await watch(t, tracked(looks())), items = () => [...root().querySelectorAll('.changes li')];
  await play();
  assert.equal(items().length, 3);
  assert.match(items()[0].textContent!, /New thumbnail.*Dec 28, 2026.*Too few view checks or views/);
  assert.deepEqual([...items()[0].querySelectorAll('img')].map((i) => [i.src, i.alt]), [[jpg('two'), 'Thumbnail before'], [jpg('three'), 'Thumbnail after']]);
  assert.match(items()[1].textContent!, /New title.*Views per hour up 44% after this change.*Old <b>title<\/b>.*New title/);
  assert.equal(items()[1].querySelector('.mint')!.textContent, 'Views per hour up 44% after this change');
  assert.equal(items()[2].querySelector('.red')!.textContent, 'Views per hour down 12% after this change');
  await press('All 4 changes');
  assert.equal(items().length, 4);
  assert.match(text()!, /Views per hour the same after this change/);
  await press('Newest only');
  assert.equal(items().length, 3);
});

test('thumbnail gallery: arrows go round through every picture, and each can be downloaded', async (t) => {
  const { play, press, root } = await watch(t, tracked(looks()));
  await play();
  const now = () => { const link = root().querySelector<HTMLAnchorElement>('.gallery a')!; return [root().querySelector<HTMLImageElement>('.gallery img')!.src, root().querySelector('.gallery [aria-live]')!.textContent, link.href, link.download]; };
  assert.deepEqual(now(), [jpg('three'), '1 of 3: the thumbnail now', jpg('three'), `${ONE}-thumbnail-3.jpg`]);
  await press('Older thumbnail');
  assert.match(now()[1]!, /^2 of 3: until Dec 28, 2026/);
  await press('Older thumbnail');
  assert.deepEqual([now()[0], now()[3]], [jpg('one'), `${ONE}-thumbnail-1.jpg`]);
  await press('Older thumbnail');
  assert.equal(now()[0], jpg('three'));
  await press('Newer thumbnail');
  assert.equal(now()[0], jpg('one'));
});

test('no changes, no picture read yet, or nothing watched: said in words, never as an empty list', async (t) => {
  const none = await watch(t, tracked(looks({ changes: [] })));
  await none.play();
  assert.match(none.text()!, /No changes seen since Dec 10, 2026/);
  assert.equal(none.root().querySelectorAll('.gallery img').length, 1);
  assert.equal(none.root().querySelector('.gallery button'), null, 'one picture needs no arrows');
  const bare = await watch(t, tracked({ changes: [], thumbnail: null, since: { title: SEEN, thumbnail: null } }));
  await bare.play();
  assert.match(bare.text()!, /No title change seen since Dec 10, 2026.*thumbnail could not be read yet/);
  assert.equal(bare.root().querySelector('.gallery'), null);
  const unwatched = await watch(t, tracked(null));
  await unwatched.play();
  assert.doesNotMatch(unwatched.text()!, /Title and thumbnail/);
  const strange = await watch(t);
  await strange.play();
  assert.doesNotMatch(strange.text()!, /Title and thumbnail/);
});

test('the switch works at once, signed out there is no panel, and a page without the place stays as it is', async (t) => {
  const { play, turn, host, asked, stop, go } = await watch(t);
  await play();
  await turn('panel', false);
  await after(10);
  assert.equal(host(), null);
  await turn('panel', true);
  await play();
  assert.ok(host());
  stop();
  assert.equal(host(), null);
  go('/watch?v=' + TWO);
  await play();
  assert.equal(asked.length, 2);

  const out = await watch(t, { state: 'signed-out' });
  await out.play();
  assert.deepEqual([out.host(), out.asked], [null, []]);

  const other = await watch(t, { page: 'search', patience: 10 });
  await other.play();
  await after(50);
  assert.deepEqual([other.host(), other.asked], [null, []], 'and nothing is asked for a panel nobody would see');
});
