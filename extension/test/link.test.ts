import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from '../../test/harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from '../../test/fake-google.ts';
import { VERSION } from '../src/about.ts';
import { createLabels } from '../src/labels.ts';
import { createLink } from '../src/link.ts';
import { createMessages } from '../src/messages.ts';
import type { ToolWindow } from '../src/tool-window.ts';
import { fakeStorage } from './fake-chrome.ts';

const SITE = 'https://yiq.example', ID = 'a'.repeat(32), MINUTE = 60_000;
const SITE_PAGE = { origin: SITE, url: SITE + '/#/extension', frameId: 0 };
const YOUTUBE = { id: ID, origin: 'https://www.youtube.com', url: 'https://www.youtube.com/watch?v=abc', frameId: 0 }, POPUP = { id: ID, origin: `chrome-extension://${ID}` };

/** The extension's background worker next to our real server; `net.down` cuts the line between them. */
async function extension(t: TestContext) {
  const h = await startTestApp({ env: AUTH_ENV, fixtures: fakeGoogle({ email: 'owner@gmail.com' }) });
  t.after(h.close);
  const cookie = sessionCookie(await signIn(h))!, json = { cookie, 'content-type': 'application/json' };
  const local = fakeStorage(), session = fakeStorage(), net = { down: false, asked: [] as { url: string; init: RequestInit }[], answer: null as null | (() => Response), wait: null as null | Promise<void>, only: null as string | null };
  const fetch = async (url: string, init: RequestInit) => {
    net.asked.push({ url, init });
    if (net.down || (net.only && !url.endsWith(net.only))) throw new TypeError('Failed to fetch');
    if (net.answer) return net.answer();
    await net.wait;
    return globalThis.fetch(url.replace(SITE, h.url), init);
  };
  const make = () => createMessages({ link: createLink({ local: local.area, session: session.area, fetch: fetch as typeof globalThis.fetch, now: () => h.clock.now().getTime(), site: SITE }), labels: createLabels(local.area), tools: {} as ToolWindow, id: ID, site: SITE });
  let messages = make();
  /** What the Connect button on our page does. */
  const connect = async () => {
    const challenge = await messages.outside({ type: 'begin' }, SITE_PAGE);
    const { code } = JSON.parse(await (await h.raw('/api/extension/connect', { method: 'POST', headers: json, body: JSON.stringify({ challenge }) })).text());
    return messages.outside({ type: 'finish', code }, SITE_PAGE);
  };
  const keys = async () => JSON.parse(await (await h.raw('/api/extension', { headers: { cookie } })).text()).keys as { id: number }[];
  return {
    h, local, session, net, connect, keys,
    ask: (type: string, sender: object = POPUP, brings: object = {}) => messages.inside({ ...brings, type }, sender) as Promise<any>,
    fromPage: (message: unknown, sender: object = SITE_PAGE) => messages.outside(message, sender) as Promise<any>,
    /** Chrome stops the worker after half a minute without work. */
    restart: () => { messages = make(); },
    removeOnSite: async () => { for (const { id } of await keys()) await h.raw('/api/extension/keys/' + id, { method: 'DELETE', headers: { cookie } }); },
  };
}

test('one click on our page connects the extension: it knows my account, and a page of YouTube only that it is connected', async (t) => {
  const { ask, connect, fromPage, restart, local, net } = await extension(t);
  assert.equal((await ask('check')).state, 'signed-out');
  assert.equal(await ask('state', YOUTUBE), 'signed-out');
  assert.equal(net.asked.length, 0, 'without a key there is nothing to ask');
  assert.equal(await connect(), true);
  restart();
  const { state, email, channel } = await ask('check');
  assert.deepEqual([state, email, channel.handle], ['ok', 'owner@gmail.com', '@agentdesk']);
  assert.equal(await ask('state', YOUTUBE), 'ok');
  assert.deepEqual(await fromPage({ type: 'hello' }), { version: VERSION, state: 'ok', email: 'owner@gmail.com' });
  assert.equal(local.level(), 'TRUSTED_CONTEXTS', "our scripts in YouTube's pages can't read the key");
  for (const { url, init } of net.asked) assert.deepEqual([new URL(url).origin, init.credentials, init.redirect], [SITE, 'omit', 'error']);
});

test('nobody gets the key or the secret behind it: not our page, not YouTube, not the popup', async (t) => {
  const { ask, connect, fromPage, local, session } = await extension(t);
  const first = await fromPage({ type: 'begin' }), { verifier } = session.kept.get('begun') as { verifier: string };
  assert.match(first, /^[\w-]{43}$/);
  assert.notEqual(first, verifier);
  await connect();
  const key = local.kept.get('key') as string;
  assert.match(key, /^[\w-]{43}$/);
  const said = JSON.stringify([await fromPage({ type: 'hello' }), await fromPage({ type: 'begin' }), await ask('last'), await ask('check'), await ask('state', YOUTUBE)]);
  assert.ok(!said.includes(key) && !said.includes(verifier));
});

test('messages from anybody else are refused', async (t) => {
  const { ask, connect, fromPage, net } = await extension(t);
  await connect();
  const before = net.asked.length;
  for (const type of ['last', 'check', 'disconnect']) assert.equal(await ask(type, YOUTUBE), undefined, `a page of YouTube asks ${type}`);
  for (const type of ['state', 'last', 'check', 'disconnect']) {
    for (const sender of [{ ...POPUP, id: 'b'.repeat(32) }, {}, { id: ID }, { id: ID, origin: 'https://evil.example' }, { id: ID, origin: 'null' }]) assert.equal(await ask(type, sender), undefined, JSON.stringify(sender));
  }
  for (const type of ['constructor', '__proto__', '', 'key']) for (const sender of [POPUP, YOUTUBE]) assert.equal(await ask(type, sender), undefined);
  const strangers = [
    { ...SITE_PAGE, origin: 'https://evil.example', url: 'https://evil.example/' }, { ...SITE_PAGE, origin: 'https://www.youtube.com', url: 'https://www.youtube.com/' }, { ...SITE_PAGE, origin: 'http://yiq.example' },
    { ...SITE_PAGE, frameId: 3 }, { origin: SITE, url: SITE + '/' }, { ...SITE_PAGE, url: SITE + '/shared/review/abc' }, { ...SITE_PAGE, url: undefined }, { id: 'b'.repeat(32) }, {},
  ];
  for (const sender of strangers) for (const type of ['hello', 'begin', 'finish']) assert.equal(await fromPage({ type, code: 'c'.repeat(43) }, sender), undefined, JSON.stringify(sender));
  for (const message of [null, undefined, 'hello', 7, [], {}, { type: 'disconnect' }, { type: 'check' }, { type: 'finish' }, { type: 'finish', code: 7 }]) assert.equal(await fromPage(message), undefined);
  assert.equal(net.asked.length, before, 'none of them reached our server');
});

test('a code our extension did not ask for, or too late, connects nothing and breaks nothing', async (t) => {
  const { ask, connect, fromPage, h } = await extension(t);
  assert.equal(await fromPage({ type: 'finish', code: 'c'.repeat(43) }), false);
  await connect();
  await fromPage({ type: 'begin' });
  assert.equal(await fromPage({ type: 'finish', code: 'c'.repeat(43) }), false);
  await fromPage({ type: 'begin' });
  h.clock.advance(6 * MINUTE);
  assert.equal(await fromPage({ type: 'finish', code: 'c'.repeat(43) }), false);
  assert.equal((await ask('check')).state, 'ok', 'the connection from before still works');
});

test('removed on the site: the extension notices at its next question and forgets the key', async (t) => {
  const { ask, connect, removeOnSite, local, net } = await extension(t);
  await connect();
  await removeOnSite();
  assert.equal((await ask('check')).state, 'signed-out');
  assert.equal(local.kept.has('key'), false);
  const before = net.asked.length;
  assert.equal(await ask('state', YOUTUBE), 'signed-out');
  assert.equal(net.asked.length, before);
  await connect();
  assert.equal((await ask('check')).state, 'ok');
});

test('our server unreachable: said so, the key stays, and it works again by itself', async (t) => {
  const { ask, connect, net, local, h } = await extension(t);
  await connect();
  const broken: (() => Response)[] = [() => new Response('<h1>502</h1>', { status: 502 }), () => new Response('<html>a hotel login</html>', { status: 200 }), () => new Response('sign in to Vercel', { status: 401 })];
  for (const answer of [null, ...broken]) {
    net.down = !answer;
    net.answer = answer;
    const known = await ask('check');
    assert.deepEqual([known.state, known.email], ['unreachable', 'owner@gmail.com']);
    assert.ok(local.kept.has('key'));
  }
  const before = net.asked.length;
  assert.equal(await ask('state', YOUTUBE), 'unreachable');
  assert.equal(net.asked.length, before, 'not asked again on every page');
  net.answer = null;
  h.clock.advance(MINUTE);
  assert.equal(await ask('state', YOUTUBE), 'ok');
});

test('pages ask our server at most every 30 minutes, and together only once', async (t) => {
  const { ask, connect, net, h } = await extension(t);
  await connect();
  const before = net.asked.length;
  for (let i = 0; i < 20; i++) await ask('state', YOUTUBE);
  assert.equal(net.asked.length, before);
  h.clock.advance(30 * MINUTE);
  assert.deepEqual(await Promise.all([1, 2, 3, 4].map(() => ask('state', YOUTUBE))), ['ok', 'ok', 'ok', 'ok']);
  assert.equal(net.asked.length, before + 1);
});

test('Disconnect ends the key on the server too, and says when it could not', async (t) => {
  const { ask, connect, keys, net, local } = await extension(t);
  await connect();
  await connect();
  assert.equal((await keys()).length, 1, 'connecting again replaces this browser');
  assert.equal(await ask('disconnect'), true);
  assert.deepEqual([await keys(), local.kept.has('key'), (await ask('last')).state], [[], false, 'signed-out']);
  await connect();
  net.down = true;
  assert.equal(await ask('disconnect'), false);
  assert.equal(local.kept.has('key'), false);
  net.down = false;
  assert.equal((await keys()).length, 1);
});

test('connected, but the first question failed: it says what it knows, and nothing it does not', async (t) => {
  const { connect, fromPage, ask, net } = await extension(t);
  net.only = '/api/extension/key';
  assert.equal(await connect(), true);
  const { state, email } = await fromPage({ type: 'hello' });
  assert.deepEqual([state, email], ['unreachable', undefined]);
  net.only = null;
  assert.equal((await ask('check')).email, 'owner@gmail.com');
});

test('connecting while an old question is still open: the new key stays and is asked about', async (t) => {
  const { connect, removeOnSite, ask, net, local } = await extension(t);
  await connect();
  await removeOnSite();
  const { promise, resolve } = Promise.withResolvers<void>(), before = net.asked.length;
  net.wait = promise;
  const late = ask('check');
  while (net.asked.length === before) await new Promise((r) => setTimeout(r, 1));
  net.wait = null;
  await connect();
  assert.equal((await ask('last')).email, 'owner@gmail.com');
  resolve();
  assert.equal((await late).state, 'ok');
  assert.ok(local.kept.has('key'));
});

test('Disconnect while it is connecting wins: no key stays, here or on the server', async (t) => {
  const { connect, ask, keys, net, local } = await extension(t);
  const { promise, resolve } = Promise.withResolvers<void>();
  net.wait = promise;
  const connecting = connect();
  while (!net.asked.length) await new Promise((r) => setTimeout(r, 1));
  net.wait = null;
  await ask('disconnect');
  resolve();
  assert.equal(await connecting, false);
  assert.deepEqual([local.kept.has('key'), await keys()], [false, []]);
});

test('an answer that comes after I disconnected brings nothing back', async (t) => {
  const { ask, connect, local, net } = await extension(t);
  await connect();
  const { promise, resolve } = Promise.withResolvers<void>();
  net.wait = promise;
  const before = net.asked.length, late = ask('check');
  while (net.asked.length === before) await new Promise((r) => setTimeout(r, 1));
  net.wait = null;
  await ask('disconnect');
  resolve();
  await late;
  assert.deepEqual([local.kept.has('key'), local.kept.has('known')], [false, false]);
});

test('a page of YouTube gets numbers for video IDs, and nothing else can be asked that way', async (t) => {
  const { ask, connect, net } = await extension(t), id = 'abcdefghijk';
  assert.equal(await ask('badges', YOUTUBE, { ids: [id] }), undefined, 'not connected');
  await connect();
  assert.deepEqual(await ask('badges', YOUTUBE, { ids: [id] }), { videos: [], paused: null });
  assert.deepEqual([net.asked.at(-1)!.url, net.asked.at(-1)!.init.method, net.asked.at(-1)!.init.body], [SITE + '/api/extension/videos', 'POST', JSON.stringify({ ids: [id] })]);
  assert.deepEqual(await ask('score', YOUTUBE, { id }), { videos: [], paused: null });
  const before = net.asked.length;
  for (const ids of [undefined, id, [], [7], ['../../me'], [id, 'x'], Array(51).fill(id), { length: 1, 0: id }]) assert.equal(await ask('badges', YOUTUBE, { ids }), undefined);
  for (const wrong of [undefined, 7, [id], id + '/', '../../../me']) assert.equal(await ask('score', YOUTUBE, { id: wrong }), undefined);
  for (const type of ['badges', 'score']) assert.equal(await ask(type, { id: ID, origin: 'https://evil.example' }, { ids: [id], id }), undefined);
  await ask('badges', YOUTUBE, { ids: [id], path: '/api/me', units: 9999, method: 'DELETE' });
  assert.equal(net.asked.length, before + 1);
  assert.deepEqual([net.asked.at(-1)!.url, net.asked.at(-1)!.init.body], [SITE + '/api/extension/videos', JSON.stringify({ ids: [id] })], 'a page chooses no path, no price and no method');
});

test('the panel asks about one video, by its ID and nothing else', async (t) => {
  const { ask, connect, net } = await extension(t), id = 'abcdefghijk';
  assert.equal(await ask('panel', YOUTUBE, { id }), undefined, 'not connected');
  await connect();
  assert.deepEqual(await ask('panel', YOUTUBE, { id, path: '/api/me', units: 0, ids: ['x'] }), { video: null, texts: null, channel: null, followed: false, history: null, looks: null, paused: null });
  assert.deepEqual([net.asked.at(-1)!.url, net.asked.at(-1)!.init.method, net.asked.at(-1)!.init.body], [SITE + '/api/extension/video', 'POST', JSON.stringify({ id })]);
  const before = net.asked.length;
  for (const wrong of [undefined, 7, [id], id + '/', '../../../me', '']) assert.equal(await ask('panel', YOUTUBE, { id: wrong }), undefined);
  for (const sender of [POPUP, { id: ID, origin: 'https://evil.example' }]) assert.equal(await ask('panel', sender, { id }), undefined);
  assert.equal(net.asked.length, before);
});

test('a page asks about a channel by its handle or ID, and nothing else', async (t) => {
  const { ask, connect, net } = await extension(t), id = 'UC' + '3'.repeat(22);
  await connect();
  const sent = () => [net.asked.at(-1)!.url.slice(SITE.length), net.asked.at(-1)!.init.body];
  assert.equal((await ask('channel', YOUTUBE, { channel: '@nobody', path: '/api/me' })).channel, null);
  assert.deepEqual(sent(), ['/api/extension/channel', JSON.stringify({ channel: '@nobody', brief: false })]);
  assert.deepEqual(await ask('similar', YOUTUBE, { channel: id }), { channels: [], paused: null });
  assert.equal((await ask('channel-videos', YOUTUBE, { channel: id, page: 'CDIQAA==' })).ok, false);
  assert.deepEqual(sent(), ['/api/extension/channel/videos', JSON.stringify({ channel: id, page: 'CDIQAA==' })]);
  const before = net.asked.length;
  for (const channel of [undefined, 7, '', '@', '@a/b', 'UC1', '../../me', [id]]) for (const type of ['channel', 'similar', 'channel-videos']) assert.equal(await ask(type, YOUTUBE, { channel }), undefined);
  assert.equal(await ask('channel-videos', YOUTUBE, { channel: id, page: 'a b' }), undefined);
  for (const sender of [POPUP, { id: ID, origin: 'https://evil.example' }]) assert.equal(await ask('channel', sender, { channel: id }), undefined);
  assert.equal(net.asked.length, before);
});

test('our server gone: a page full of videos does not ask it again and again', async (t) => {
  const { ask, connect, net } = await extension(t), ids = ['abcdefghijk'];
  await connect();
  net.down = true;
  assert.equal(await ask('badges', YOUTUBE, { ids }), undefined);
  const before = net.asked.length;
  for (let i = 0; i < 5; i++) assert.equal(await ask('badges', YOUTUBE, { ids }), undefined);
  assert.equal(net.asked.length, before);
});

test('a page asks about a search term and its results, and only with values that can be right', async (t) => {
  const { ask, connect } = await extension(t), id = 'abcdefghijk';
  assert.equal(await ask('look', YOUTUBE, { term: 'claude' }), undefined, 'not connected');
  await connect();
  assert.equal((await ask('look', YOUTUBE, { term: ' Claude  code' })).term, 'claude code');
  assert.deepEqual(await ask('results', YOUTUBE, { term: 'claude', ids: [id] }), { videos: [], paused: null });
  for (const term of [undefined, '', '  ', 7, ['x'], 'x'.repeat(101)]) for (const type of ['look', 'score-term', 'results']) assert.equal(await ask(type, YOUTUBE, { term, ids: [id] }), undefined);
  for (const ids of [undefined, [], ['../../me'], Array(51).fill(id)]) assert.equal(await ask('results', YOUTUBE, { term: 'x', ids }), undefined);
  for (const type of ['look', 'score-term', 'results']) assert.equal(await ask(type, { id: ID, origin: 'https://evil.example' }, { term: 'x', ids: [id] }), undefined);
});

test("YouTube's pages can add a video with the label “made with AI” and read the list, nothing else of what is stored", async (t) => {
  const { ask, local } = await extension(t);
  assert.deepEqual(await ask('ai-videos', YOUTUBE), []);
  await Promise.all([ask('ai-video', YOUTUBE, { id: 'abcdefghijk' }), ask('ai-video', YOUTUBE, { id: 'ABCDEFGHIJK' }), ask('ai-video', YOUTUBE, { id: 'abcdefghijk' })]);
  for (const id of ['short', 7, null, ['abcdefghijk']]) await ask('ai-video', YOUTUBE, { id });
  assert.deepEqual(await ask('ai-videos', YOUTUBE), ['abcdefghijk', 'ABCDEFGHIJK']);
  assert.equal(await ask('ai-videos', { ...YOUTUBE, origin: 'https://evil.example' }), undefined);
  await local.area.set({ 'ai-seen': Array.from({ length: 2_000 }, (_, i) => String(i).padStart(11, '0')) });
  await ask('ai-video', YOUTUBE, { id: 'abcdefghijk' });
  const all = await ask('ai-videos', YOUTUBE);
  assert.deepEqual([all.length, all[0], all.at(-1)], [2_000, '00000000001', 'abcdefghijk'], 'the oldest goes');
});

test("the numbers at the top of YouTube come once for all tabs, for 5 minutes; anew when I want it, and never another account's", async (t) => {
  const { ask, connect, net, h } = await extension(t), asked = () => net.asked.filter(({ url }) => url.endsWith('/toolbar')).length;
  assert.equal(await ask('toolbar', YOUTUBE), undefined);
  await connect();
  const first = await ask('toolbar', YOUTUBE);
  assert.deepEqual([first.newCards, first.stats.show.length], [0, 5]);
  assert.deepEqual(await ask('toolbar', YOUTUBE), first);
  assert.equal(asked(), 1);
  await ask('toolbar', YOUTUBE, { fresh: true });
  assert.equal(asked(), 2);
  h.clock.advance(5 * MINUTE);
  await ask('toolbar', YOUTUBE);
  assert.equal(asked(), 3);
  await ask('disconnect');
  assert.equal(await ask('toolbar', YOUTUBE), undefined);
  await connect();
  await ask('toolbar', YOUTUBE);
  assert.equal(asked(), 4);
});

test('numbers that come back after the key changed are not kept', async (t) => {
  const { ask, connect, net } = await extension(t), asked = () => net.asked.filter(({ url }) => url.endsWith('/toolbar')).length;
  await connect();
  let go = () => {};
  net.wait = new Promise((done) => { go = done; });
  const late = ask('toolbar', YOUTUBE);
  await new Promise((done) => setTimeout(done, 30));
  const gone = ask('disconnect');
  go();
  assert.equal(await late, undefined);
  await gone;
  net.wait = null;
  await connect();
  await ask('toolbar', YOUTUBE);
  assert.equal(asked(), 2);
});
