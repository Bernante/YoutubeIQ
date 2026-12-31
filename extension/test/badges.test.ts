import { readFileSync } from 'node:fs';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { JSDOM } from 'jsdom';
import type { Badge, Badges } from '../../server/extension-badges.ts';
import { createCards, videoOf } from '../src/cards.ts';
import { onSettings, readSettings, saveSetting, type SettingId } from '../src/settings.ts';
import { onYouTube } from '../src/youtube.ts';
import { fakeStorage, NO_PANEL } from './fake-chrome.ts';

const after = (ms: number) => new Promise((done) => setTimeout(done, ms));
const LINKS = { lockup: 'a.ytLockupMetadataViewModelTitle', result: 'ytd-video-renderer a#video-title', short: 'a.shortsLockupViewModelHostEndpoint' };
const PATHS: Record<string, string> = { search: '/results?search_query=x', 'search-shorts': '/results?search_query=x', watch: '/watch?v=now' };
const idOf = (n: number) => 'video' + String(n).padStart(6, '0');

/** A saved page of YouTube (names of parts only), with made-up addresses: every card gets a video of its own. */
function open(t: TestContext, name: string) {
  const { window } = new JSDOM(readFileSync(new URL(`pages/${name}.html`, import.meta.url), 'utf8'), { url: 'https://www.youtube.com' + (PATHS[name] ?? '/') }), doc = window.document;
  t.after(() => window.close());
  let n = 0;
  for (const card of doc.querySelectorAll('yt-lockup-view-model, ytd-video-renderer, ytm-shorts-lockup-view-model')) {
    const id = idOf(++n), short = card.localName.startsWith('ytm');
    for (const a of card.querySelectorAll('a')) a.setAttribute('href', short ? '/shorts/' + id : `/watch?v=${id}&pp=abc`);
  }
  const go = (path: string) => { window.history.pushState(null, '', path); doc.dispatchEvent(new window.Event('yt-navigate-finish')); };
  return { window, doc, go, count: n };
}
const badge = (id: string, extra: Partial<Badge> = {}): Badge => ({ id, channelId: 'UC' + '3'.repeat(22), vph: 1234, since: 'published', outlier: 7.1, subscribers: 45_600, views: 9_000, likes: 300, comments: 20, short: false, seconds: 600, channelTitle: 'Made up', ad: false, publishedAt: '2020-01-05T12:00:00Z', checkedAt: '2026-12-29T12:00:00Z', ...extra });

async function youtube(t: TestContext, name: string, opts: { answer?: (ids: string[]) => Badges | undefined; score?: (id: string) => Badges | undefined; off?: SettingId[] } = {}) {
  const page = open(t, name), store = fakeStorage('sync'), at = { area: store.area, changed: store.changed }, asked: string[][] = [], scored: string[] = [];
  for (const id of opts.off ?? []) await saveSetting(id, false, at);
  const net = { wait: Promise.resolve() as Promise<unknown>, answer: opts.answer ?? ((ids: string[]) => ({ videos: ids.map((id) => badge(id)), paused: null })) };
  const stop = onYouTube({
    ...NO_PANEL, doc: page.doc, state: async () => 'ok', settings: () => readSettings(at), onSettings: (then) => onSettings(then, at), turn: (on) => saveSetting('badges', on, at),
    numbers: async (ids) => { asked.push(ids); const answer = net.answer(ids); await net.wait; return answer; },
    score: async (id) => { scored.push(id); return opts.score?.(id); },
  });
  t.after(stop);
  const ours = () => [...page.doc.querySelectorAll('youtubeiq-badges')], chips = (host: Element) => [...host.shadowRoot!.querySelectorAll('button')];
  const texts = (host = ours()[0]) => (host ? chips(host).map((c) => c.textContent) : []);
  const tip = () => page.doc.querySelector('youtubeiq-tip')?.shadowRoot!.querySelector('div') ?? null;
  /** The page has its cards and our server's answer. */
  const ready = () => after(700);
  return { ...page, asked, scored, net, stop, ours, chips, texts, tip, ready, turn: (id: SettingId, on: boolean) => saveSetting(id, on, at), isOn: async (id: SettingId) => (await readSettings(at))[id] };
}

test('only links to one video count: no playlist, mix, channel or other website', () => {
  assert.deepEqual(['/watch?v=abcdefghijk', '/watch?v=abcdefghijk&pp=x&t=3s', 'https://www.youtube.com/watch?v=abcdefghijk', '/shorts/abcdefghijk'].map((href) => videoOf(href)), Array(4).fill('abcdefghijk'));
  for (const href of [null, undefined, '', '/watch', '/watch?v=short', '/watch?v=abcdefghijk&list=PL1', '/watch?v=abcdefghijk&list=RDabc&start_radio=1', '/playlist?list=PL1', '/@somebody', '/shorts/', 'https://evil.example/watch?v=abcdefghijk', 'http://[', '/watch?v=<b>abcdefg']) assert.equal(videoOf(href), null, String(href));
  assert.deepEqual([videoOf('/watch?v=abcdefghijk&list=PL1&index=3', true), videoOf('/watch?v=abcdefghijk&list=RDabc&start_radio=1', true)], ['abcdefghijk', null], "on a playlist's own page");
});

test('every kind of video card on the saved pages gets its badges, once, asked together', async (t) => {
  for (const name of ['search', 'search-shorts', 'watch']) {
    const { ours, texts, asked, count, go, doc, ready } = await youtube(t, name);
    await ready();
    assert.ok(count >= 3, name);
    assert.equal(ours().length, count, name);
    assert.deepEqual(texts(), ['1.2K VPH', '7.1x', '46K subs']);
    assert.deepEqual([asked.length, asked.flat().length], [1, count], 'one question for all of them');
    go(PATHS[name] + '&more=1');
    doc.dispatchEvent(new doc.defaultView!.Event('scroll'));
    await ready();
    assert.deepEqual([ours().length, asked.length], [count, 1], name);
  }
});

test('more than 50 new videos are asked 50 at a time', async (t) => {
  const { doc, asked, ready, ours } = await youtube(t, 'watch');
  const card = doc.querySelector('yt-lockup-view-model')!;
  for (let i = 100; i < 200; i++) {
    const more = card.cloneNode(true) as Element;
    more.querySelector(LINKS.lockup)!.setAttribute('href', '/watch?v=' + idOf(i));
    card.after(more);
  }
  await ready();
  assert.ok(asked.every((ids) => ids.length <= 50));
  assert.equal(new Set(asked.flat()).size, asked.flat().length);
  assert.ok(ours().length > 100);
});

test('cards that come in waves are gathered into few questions', async (t) => {
  const { doc, asked, ours, count } = await youtube(t, 'watch'), card = doc.querySelector('yt-lockup-view-model')!;
  for (let i = 0; i < 8; i++) {
    const more = card.cloneNode(true) as Element;
    more.querySelector('youtubeiq-badges')?.remove();
    more.querySelector(LINKS.lockup)!.setAttribute('href', '/watch?v=' + idOf(300 + i));
    card.after(more);
    await after(200);
  }
  await after(2_000);
  assert.equal(ours().length, count + 8);
  assert.ok(asked.length <= 3, String(asked.length));
});

test('YouTube uses a card for another video: the old numbers are gone at once, and the new ones are its own', async (t) => {
  const { doc, ready, texts, ours, net } = await youtube(t, 'watch', { answer: (ids) => ({ videos: ids.map((id) => badge(id, { vph: Number(id.slice(5)) })), paused: null }) });
  await ready();
  const card = doc.querySelector('yt-lockup-view-model')!, link = card.querySelector(LINKS.lockup)!, others = ours().length - 1;
  assert.equal(texts(card.querySelector('youtubeiq-badges')!)[0], '1 VPH');
  let answer = () => {};
  net.wait = new Promise<void>((done) => { answer = done; });
  link.setAttribute('href', '/watch?v=' + idOf(777));
  await Promise.resolve(); // before the page is drawn again
  assert.equal(card.querySelector('youtubeiq-badges'), null);
  await after(1_600);
  link.setAttribute('href', '/watch?v=' + idOf(888)); // and once more while the question is open
  answer();
  await after(50);
  assert.equal(card.querySelector('youtubeiq-badges'), null, "777's answer is not for 888");
  await after(1_700);
  assert.equal(texts(card.querySelector('youtubeiq-badges')!)[0], '888 VPH');
  assert.equal(ours().length, others + 1);
  // YouTube swaps the whole link, long after it went quiet.
  const next = link.cloneNode(true) as Element;
  next.setAttribute('href', '/watch?v=abcdefghijk&list=PL1');
  link.replaceWith(next);
  await Promise.resolve();
  assert.equal(card.querySelector('youtubeiq-badges'), null, 'a playlist now');
});

test('a card gets another video while I point at its badge: the little window goes too', async (t) => {
  const { doc, window, ready, chips, tip } = await youtube(t, 'watch'), card = doc.querySelector('yt-lockup-view-model')!;
  await ready();
  chips(card.querySelector('youtubeiq-badges')!)[0].dispatchEvent(new window.MouseEvent('mouseenter'));
  await after(300);
  assert.match(tip()!.textContent!, /1,234 views per hour/);
  card.querySelector(LINKS.lockup)!.setAttribute('href', '/watch?v=' + idOf(555));
  await Promise.resolve();
  assert.equal(tip(), null);
});

test('switched off before the question went out: it is not asked', async (t) => {
  const { turn, asked } = await youtube(t, 'watch');
  await after(100);
  await turn('badges', false);
  await after(900);
  assert.equal(asked.length, 0);
});

test('it looks for new cards only for some seconds after I move, scroll or click', async (t) => {
  const { doc, window } = open(t, 'watch'), card = doc.querySelector('yt-lockup-view-model')!, seen: string[] = [];
  let looks = 0;
  const cards = createCards(doc, { on: () => { looks++; return true; }, make: (id) => { seen.push(id); return doc.createElement('our-thing'); } }, { awake: 60, pause: 5 });
  t.after(cards.stop);
  await after(100);
  const add = (n: number) => { const more = card.cloneNode(true) as Element; more.querySelector('our-thing')?.remove(); more.querySelector(LINKS.lockup)!.setAttribute('href', '/watch?v=' + idOf(n)); card.after(more); };
  const before = looks;
  add(500);
  await after(30);
  assert.deepEqual([looks, seen.includes(idOf(500))], [before, false], 'asleep');
  for (const type of ['scroll', 'click']) {
    doc.dispatchEvent(new window.Event(type));
    await after(30);
    assert.ok(seen.includes(idOf(500)));
    add(type === 'scroll' ? 600 : 700);
    await after(20);
    assert.ok(seen.includes(idOf(type === 'scroll' ? 600 : 700)), type);
    await after(80);
  }
});

test('YouTube takes ours away: it comes back, but we do not fight about it', async (t) => {
  const { doc } = open(t, 'watch'), page = createCards(doc, { on: () => true, make: () => doc.createElement('our-thing') }, { awake: 500, pause: 2 });
  t.after(page.stop);
  await after(20);
  const card = doc.querySelector('yt-lockup-view-model')!;
  let times = 0;
  for (let i = 0; i < 20; i++) {
    const it = card.querySelector('our-thing');
    if (it) { times++; it.remove(); }
    await after(10);
  }
  assert.ok(times > 1 && times <= 5, String(times));
});

test('pages without a place for us, other pages and hidden ones stay as they are', async (t) => {
  const { doc, ours, asked, ready, go } = await youtube(t, 'watch');
  for (const place of doc.querySelectorAll('.ytLockupMetadataViewModelTextContainer')) place.className = 'something-new';
  go('/watch?v=two');
  await ready();
  assert.deepEqual([ours().length, asked.length], [0, 0]);

  const channel = await youtube(t, 'channel');
  channel.go('/@somebody/videos');
  await channel.ready();
  assert.equal(channel.ours().length, 0, 'not a page with badges');

  const hidden = await youtube(t, 'search');
  hidden.doc.querySelector('ytd-video-renderer')!.setAttribute('hidden', '');
  await hidden.ready();
  assert.equal(hidden.ours().length, hidden.count - 1);
});

test('only numbers we have: no made-up zero, no score under 2x, never more than >100x', async (t) => {
  const cases: [Partial<Badge>, string[]][] = [
    [{ outlier: 1.99 }, ['1.2K VPH', '46K subs']],
    [{ outlier: 2 }, ['1.2K VPH', '2x', '46K subs']],
    [{ outlier: 100.4 }, ['1.2K VPH', '>100x', '46K subs']],
    [{ outlier: 5321 }, ['1.2K VPH', '>100x', '46K subs']],
    [{ outlier: null, vph: null, subscribers: null }, []],
    [{ outlier: null, vph: 0, subscribers: 9_999 }, ['Small channel · 10K subs']],
    [{ outlier: null, vph: 5.3, subscribers: 10_000 }, ['5.3 VPH', '10K subs']],
    [{ outlier: null, vph: null, subscribers: 740 }, ['Small channel · 740 subs']],
  ];
  for (const [extra, want] of cases) {
    const { ready, texts } = await youtube(t, 'watch', { answer: (ids) => ({ videos: ids.map((id) => badge(id, extra)), paused: null }) });
    await ready();
    assert.deepEqual(texts(), want, JSON.stringify(extra));
  }
});

test('Shorts say the day they came out, with the year when it is another one', async (t) => {
  const year = new Date().getFullYear();
  for (const [publishedAt, want] of [[`${year}-03-05T12:00:00Z`, 'Mar 5'], ['2020-01-05T12:00:00Z', 'Jan 5, 2020']]) {
    const { doc, ready, texts } = await youtube(t, 'search-shorts', { answer: (ids) => ({ videos: ids.map((id) => badge(id, { short: true, publishedAt })), paused: null }) });
    await ready();
    assert.equal(texts(doc.querySelector('ytm-shorts-lockup-view-model youtubeiq-badges')!).at(-1), want);
  }
});

test('the score of a channel we do not know comes on my click, and the badge says the cost before', async (t) => {
  let outlier: Badge['outlier'] = 9.4;
  const { doc, window, ready, ours, chips, texts, tip, scored } = await youtube(t, 'watch', { answer: (ids) => ({ videos: ids.map((id) => badge(id, { outlier: 'ask' })), paused: null }), score: (id) => ({ videos: [badge(id, { outlier })], paused: null }) });
  await ready();
  const chip = () => chips(ours()[0])[1];
  assert.equal(chip().textContent, 'Outlier?');
  assert.match(chip().getAttribute('aria-description')!, /4 to 7 of today's YouTube units/);
  chip().dispatchEvent(new window.MouseEvent('mouseenter'));
  await after(300);
  assert.match(tip()!.textContent!, /4 to 7 of today's YouTube units/);
  assert.deepEqual(scored, [], 'pointing at it costs nothing');
  let opened = 0;
  doc.querySelector('yt-lockup-view-model')!.addEventListener('click', () => { opened++; });
  const first = chip();
  first.click();
  first.click();
  assert.equal(first.textContent, 'Working…');
  await after(20);
  assert.deepEqual([scored, texts()[1], opened], [[idOf(1)], '9.4x', 0], 'asked once, and the video did not open');
  for (const [score, want] of [[1.3, 'Under 2x'], [null, 'No score']] as const) {
    outlier = score;
    const host = ours()[score ? 1 : 2], card = host.closest('yt-lockup-view-model')!;
    chips(host)[1].click();
    await after(20);
    assert.equal(texts(card.querySelector('youtubeiq-badges')!)[1], want);
  }
});

test('a score that does not come can be asked again', async (t) => {
  const { ready, ours, chips, texts, scored } = await youtube(t, 'watch', { answer: (ids) => ({ videos: ids.map((id) => badge(id, { outlier: 'ask' })), paused: null }) });
  await ready();
  chips(ours()[0])[1].click();
  await after(20);
  assert.equal(texts()[1], 'Try again');
  chips(ours()[0])[1].click();
  await after(20);
  assert.equal(scored.length, 2);
});

test('a click at the daily limit says that it is the limit', async (t) => {
  const paused = { why: 'limit' as const, limit: 0, resetsAt: new Date(Date.now() + 3_600_000).toISOString() };
  const { doc, ready, ours, chips } = await youtube(t, 'watch', { answer: (ids) => ({ videos: ids.map((id) => badge(id, { outlier: 'ask' })), paused: null }), score: (id) => ({ videos: [badge(id, { outlier: 'ask' })], paused }) });
  await ready();
  chips(ours()[0])[1].click();
  await after(20);
  const chip = chips(ours()[0])[1];
  assert.equal(chip.textContent, 'Paused');
  assert.match(chip.getAttribute('aria-description')!, /used its YouTube units for today/);
  assert.equal(doc.querySelector('youtubeiq-notice'), null, 'a limit of 0 is my own choice');
});

test('old numbers are asked again on a later page, and stay when no answer comes', async (t) => {
  const { ready, asked, texts, net, go, count, ours } = await youtube(t, 'watch', { answer: (ids) => ({ videos: ids.map((id) => badge(id, { vph: 100 })), paused: null }) });
  await ready();
  const now = Date.now;
  t.after(() => { Date.now = now; });
  /** YouTube builds the cards anew. */
  const rebuilt = async (minutes: number) => { Date.now = () => now() + minutes * 60_000; for (const it of ours()) { const card = it.closest('yt-lockup-view-model')!; card.replaceWith(card.cloneNode(true)); } for (const it of ours()) it.remove(); go('/watch?v=' + minutes); await ready(); };
  await rebuilt(20);
  assert.deepEqual([asked.length, ours().length], [1, count], 'still fresh');
  net.answer = () => undefined;
  await rebuilt(40);
  assert.deepEqual([asked.length, texts()[0]], [2, '100 VPH']);
  net.answer = (ids) => ({ videos: ids.map((id) => badge(id, { vph: 300 })), paused: null });
  await rebuilt(80);
  await rebuilt(81);
  assert.deepEqual([asked.length, texts()[0]], [3, '300 VPH']);
});

test('"Hide badges" takes them all away and says where to turn them on again', async (t) => {
  const { ready, ours, chips, tip, isOn, asked, go } = await youtube(t, 'watch');
  await ready();
  const count = ours().length;
  chips(ours()[0])[0].click();
  const button = [...tip()!.querySelectorAll('button')].at(-1)!;
  assert.equal(button.textContent, 'Hide badges');
  button.click();
  await after(30);
  assert.deepEqual([ours().length, await isOn('badges')], [0, false]);
  assert.match(tip()!.textContent!, /Badges hidden.*toolbar.*Settings.*Badges on videos/);
  go('/watch?v=two');
  await ready();
  assert.deepEqual([ours().length, asked.length], [0, 1], 'nothing is asked while they are off');
  tip()!.querySelector('button')!.click();
  await ready();
  assert.deepEqual([ours().length, tip()], [count, null]);
});

test('each switch works at once; all off asks for nothing', async (t) => {
  const { ready, texts, turn, asked } = await youtube(t, 'watch');
  await ready();
  await turn('badge-vph', false);
  await after(20);
  assert.deepEqual(texts(), ['7.1x', '46K subs']);
  await turn('badge-outlier', false);
  await turn('badge-subscribers', false);
  await after(20);
  assert.deepEqual([texts(), asked.length], [[], 1]);
  const off = await youtube(t, 'watch', { off: ['badge-vph', 'badge-outlier', 'badge-subscribers', 'badge-date'] });
  await off.ready();
  assert.equal(off.asked.length, 0);
});

test('at the daily limit the badges we know stay, and one line at the top says until when', async (t) => {
  const resetsAt = new Date(Date.now() + 3_600_000).toISOString();
  const { ready, ours, doc } = await youtube(t, 'watch', { answer: (ids) => ({ videos: [badge(ids[0])], paused: { why: 'limit', limit: 2000, resetsAt } }) });
  await ready();
  assert.equal(ours().length, 1);
  const line = doc.querySelector('youtubeiq-notice')!.shadowRoot!.querySelector('div')!;
  assert.match(line.textContent!, /^Numbers pause until \d+:\d\d [AP]M: today's 2,000 YouTube units for them are used/);
  line.querySelector('button')!.click();
  await ready();
  assert.equal(doc.querySelector('youtubeiq-notice'), null);
});

test('the line about the pause goes when the pause is over', async (t) => {
  const { ready, doc, go } = await youtube(t, 'watch', { answer: () => ({ videos: [], paused: { why: 'reserve', limit: 2000, resetsAt: new Date(Date.now() + 900).toISOString() } }) });
  await ready();
  assert.match(doc.querySelector('youtubeiq-notice')!.shadowRoot!.textContent!, /youtubeIQ needs the rest of today's YouTube units/);
  await after(1_000);
  go('/watch?v=two');
  await after(50);
  assert.equal(doc.querySelector('youtubeiq-notice'), null);
});

test('no answer: no badges, no fault, and the same videos are not asked again at every scroll', async (t) => {
  const { ready, ours, asked, doc, window } = await youtube(t, 'watch', { answer: () => undefined });
  await ready();
  for (let i = 0; i < 3; i++) { doc.dispatchEvent(new window.Event('scroll')); doc.body.append(doc.createElement('p')); await after(300); }
  assert.deepEqual([ours().length, asked.length], [0, 1]);
});

test('stopped: nothing of ours stays on the page', async (t) => {
  const { ready, ours, stop, doc } = await youtube(t, 'watch');
  await ready();
  assert.ok(ours().length);
  stop();
  doc.querySelector(LINKS.lockup)!.setAttribute('href', '/watch?v=' + idOf(999));
  await ready();
  assert.equal(ours().length, 0);
});
