import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeComments, type FakeThread } from './fake-comments.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', MINUTE = 60_000;
const channel = fakeChannel(1, '@agentdesk', 'Agent Desk'), other = fakeChannel(9, '@other', 'Somebody else');
const sam = fakeChannel(2, '@sam', 'Sam'), shy = { ...fakeChannel(3, '@shy', 'Shy'), hidden: true };
const VIDEO = 'mineeeeeeee', SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';

const thread = (id: string, text: string, more: Partial<FakeThread> = {}): FakeThread => ({ id, text, author: '@sam', channelId: sam.id, video: VIDEO, on: channel.id, replies: [], ...more });
const replies = (count: number, more: object = {}) => Array.from({ length: count }, (_, i) => ({ id: `r${i}`, author: '@viewer', channelId: shy.id, text: `Reply ${i}`, ...more }));

/** An app with my channel and `threads` on a stand-in Google; no real comment can be reached. `onWrite` answers a reply instead of YouTube. */
async function app(t: TestContext, threads: FakeThread[], opts: { connected?: boolean; onWrite?: () => unknown; env?: Record<string, string | undefined> } = {}) {
  const youtube = fakeYouTube([channel, other, sam, shy], [fakeVideo(channel, '2026-12-10T00:00:00Z', { id: VIDEO })]), comments = fakeComments(threads, channel);
  const google = { onWrite: opts.onWrite, mine: channel };
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: NOW,
    fixtures: async (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (init?.method === 'POST' && url.origin === 'https://www.googleapis.com') {
        const answer = await google.onWrite?.();
        if (answer) return answer;
      }
      return comments(url, init) ?? youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + google.mine.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  if (opts.connected !== false) await connectChannel(h);
  const used = async () => (await h.app.quota.status()).used;
  /** What `work` spends. */
  const cost = async <T>(work: () => Promise<T>): Promise<[T, number]> => { const before = await used(), made = await work(); return [made, await used() - before]; };
  const posted = () => h.calls.filter((c) => c.init?.method === 'POST' && c.url.startsWith('https://www.googleapis.com/youtube/v3/comments')).map((c) => JSON.parse(String(c.init!.body)).snippet);
  const reply = (id: string, text: string, seen: string[] = []) => h.send('POST', `/api/comments/${id}/reply`, { text, seen });
  return { h, google, threads, cost, posted, reply };
}

test("the inbox shows my channel's comments with each commenter's subscribers: 1 unit, and 1 for up to 50 new commenters", async (t) => {
  const { h, cost } = await app(t, [
    thread('t1', 'How do I start?'), thread('t2', 'Nice <b>video</b>', { author: '@shy', channelId: shy.id, replies: replies(7) }), thread('t3', 'Mine too', { author: '@ghost', channelId: undefined }), thread('x', 'Elsewhere', { on: other.id }),
  ]);
  const [{ body }, units] = await cost(() => h.get('/api/comments'));
  assert.deepEqual(body.comments.map((c: any) => [c.id, c.text, c.subscribers, c.replyCount, c.replies.length]), [['t1', 'How do I start?', 2000, 0, 0], ['t2', 'Nice <b>video</b>', 'hidden', 7, 5], ['t3', 'Mine too', null, 0, 0]]);
  assert.deepEqual([body.channel, body.missing, body.nextPageToken, units], [{ id: channel.id, title: 'Agent Desk' }, null, null, 2]);
  assert.equal((await cost(() => h.get('/api/comments')))[1], 1, 'subscriber counts are kept for a day');
});

test('without a connection the public comments still show, and the page says that replying needs one', async (t) => {
  const { h, posted, reply } = await app(t, [thread('t1', 'Hello'), thread('t2', 'On an unlisted video', { privately: true })], { connected: false });
  const { body } = await h.get('/api/comments');
  assert.deepEqual(body.comments.map((c: any) => c.id), ['t1']);
  assert.match(body.missing, /not connected to Google/);
  const { status, body: refused } = await reply('t1', 'Hi');
  assert.equal(status, 403);
  assert.match(refused.error, /not connected to Google/);
  assert.deepEqual(posted(), []);
});

test('all replies of a long thread can be read, 1 unit for every 100', async (t) => {
  const { h, cost } = await app(t, [thread('t1', 'Long', { replies: replies(120) })]);
  const [{ body }, units] = await cost(() => h.get('/api/comments/t1/replies'));
  assert.deepEqual([body.replies.length, body.replies[119].text, units], [120, 'Reply 119', 2]);
});

test('Reply posts my text once, for 51 units, and gives the reply back', async (t) => {
  const { threads, cost, posted, reply } = await app(t, [thread('t1', 'How do I start?')]);
  const [{ status, body }, units] = await cost(() => reply('t1', '  Like this <3  '));
  assert.deepEqual([status, body.posted, body.replies.map((r: any) => [r.text, r.authorChannelId]), units], [200, true, [['Like this <3', channel.id]], 51]);
  assert.deepEqual(posted(), [{ parentId: 't1', textOriginal: 'Like this <3' }]);
  assert.equal(threads[0].replies.length, 1);
});

test('the same reply is never posted twice: two clicks at once, or again right after', async (t) => {
  const { threads, posted, reply } = await app(t, [thread('t1', 'Hi'), thread('t2', 'Hi')]);
  const both = await Promise.all([reply('t1', 'Thanks!'), reply('t1', 'Thanks!')]);
  assert.equal(both.filter((r) => r.body.posted).length, 1);
  const again = await reply('t1', 'Thanks! ');
  assert.deepEqual([again.status, posted().length], [400, 1]);
  assert.match(again.body.error, /already posted/);
  assert.equal((await reply('t2', 'Thanks!')).body.posted, true, 'another comment may get the same text');
  assert.equal(threads[0].replies.length, 1);
});

test('a reply that is on YouTube already is not posted again, also when it is far down in a long thread', async (t) => {
  const { h, posted, reply, cost } = await app(t, [thread('t1', 'Hi', { replies: [...replies(8), { id: 'mine', author: '@agentdesk', channelId: channel.id, text: 'Thanks!' }] })]);
  const [{ body }, units] = await cost(() => reply('t1', 'Thanks!'));
  assert.deepEqual([body.posted, body.why, body.replies.at(-1).id, units, posted()], [false, 'same', 'mine', 2, []]);
  h.clock.advance(60 * MINUTE);
  assert.equal((await reply('t1', 'Thanks!')).body.posted, false, 'nor an hour later');
});

test('when I answered meanwhile elsewhere, nothing is posted until I have seen that answer', async (t) => {
  const { posted, reply } = await app(t, [thread('t1', 'Hi', { replies: [{ id: 'mine', author: '@agentdesk', channelId: channel.id, text: 'From the phone' }] })]);
  const first = (await reply('t1', 'Welcome!')).body;
  assert.deepEqual([first.posted, first.why, first.replies.map((r: any) => r.text), posted()], [false, 'answered', ['From the phone'], []]);
  assert.equal((await reply('t1', 'Welcome!', ['mine'])).body.posted, true);
});

test("when YouTube's answer gets lost, the reply is looked for before it is posted again", async (t) => {
  const threads = [thread('t1', 'Hi'), thread('t2', 'Hi')];
  const { h, google, posted, reply } = await app(t, threads);
  google.onWrite = () => { threads[0].replies.push({ id: 'arrived', author: '@agentdesk', channelId: channel.id, text: 'Thanks!' }); throw new Error('socket hang up'); };
  const lost = await reply('t1', 'Thanks!');
  assert.equal(lost.status, 502);
  assert.match(lost.body.error, /may or may not be there/);
  google.onWrite = undefined;
  assert.deepEqual([(await reply('t1', 'Thanks!')).body.why, posted().length], ['same', 1], 'it had arrived');

  google.onWrite = () => new Response('down', { status: 503 });
  assert.equal((await reply('t2', 'Thanks!')).status, 502);
  google.onWrite = undefined;
  const soon = await reply('t2', 'Thanks!');
  assert.equal(soon.status, 400, 'YouTube may show it late');
  assert.match(soon.body.error, /10 minutes/);
  h.clock.advance(11 * MINUTE);
  assert.equal((await reply('t2', 'Thanks!')).body.posted, true, 'it never arrived');
});

test('a reply with a link is known again, though YouTube shows the link in its own way', async (t) => {
  const { h, posted, reply } = await app(t, [thread('t1', 'Hi')]);
  const text = 'See https://youtu.be/mineeeeeeee for more';
  assert.equal((await reply('t1', text)).body.replies[0].text, text);
  h.clock.advance(60 * MINUTE);
  assert.deepEqual([(await reply('t1', text)).body.why, posted().length], ['same', 1]);
});

test('while one reply is on its way or got lost, no other text goes to that comment either', async (t) => {
  const { h, google, threads, posted, reply } = await app(t, [thread('t1', 'Hi'), thread('t2', 'Hi'), thread('t3', 'Hi')]);
  await Promise.all([reply('t1', 'One'), reply('t1', 'Two')]); // two windows
  assert.ok(threads[0].replies.length <= 1);
  google.onWrite = () => new Response('down', { status: 503 });
  await reply('t2', 'Thanks!');
  google.onWrite = undefined;
  const before = posted().length, other = await reply('t2', 'Thank you!');
  assert.deepEqual([other.status, posted().length], [400, before]);
  assert.match(other.body.error, /10 minutes/);
  assert.equal((await reply('t3', 'Thank you!')).body.posted, true, 'other comments go on');
  h.clock.advance(11 * MINUTE);
  assert.equal((await reply('t2', 'Thank you!')).body.posted, true);
});

test('a reply YouTube refuses can be sent again at once', async (t) => {
  const { google, reply } = await app(t, [thread('t1', 'Hi')]);
  google.onWrite = () => Response.json({ error: { message: 'Slow down', errors: [{ reason: 'rateLimitExceeded' }] } }, { status: 403 });
  const { status, body } = await reply('t1', 'Thanks!');
  assert.deepEqual([status, body.error], [502, 'YouTube API error: Slow down']);
  google.onWrite = undefined;
  assert.equal((await reply('t1', 'Thanks!')).body.posted, true);
});

test('nothing goes out to a comment that is not on my channel, is gone or takes no replies, or without a proper text', async (t) => {
  const { h, posted, reply, cost } = await app(t, [thread('t1', 'Hi'), thread('x', 'Elsewhere', { on: other.id }), thread('lock', 'Closed', { locked: true })]);
  const tried = [];
  for (const [id, text] of [['x', 'Hi'], ['gone', 'Hi'], ['lock', 'Hi']]) tried.push((await reply(id, text)).status);
  assert.deepEqual(tried, [400, 404, 400]);
  const [, units] = await cost(async () => {
    for (const text of ['', '  ', 'x'.repeat(10_001), 'Hi {user-name}', 'from { Channel Name }', 5 as any]) assert.equal((await reply('t1', text)).status, 400, String(text).slice(0, 30));
    assert.equal((await h.send('POST', '/api/comments/t1/reply', { text: 'Hi' })).status, 400, 'without what the page has seen');
  });
  assert.deepEqual([posted(), units], [[], 0]);
});

test('a saved comment keeps only its ID here; opening the list reads it anew and says which ones are gone', async (t) => {
  const { h, threads, cost } = await app(t, [thread('t1', 'Keep me'), thread('t2', 'Me too', { video: 'otherrrrrrr' })]);
  for (const c of threads) assert.equal((await h.send('POST', '/api/comments/saved', { id: c.id, videoId: c.video })).status, 200);
  await h.send('POST', '/api/comments/saved', { id: 't1', videoId: VIDEO }); // twice is once
  const [{ body: kept }, free] = await cost(() => h.get('/api/comments/kept'));
  assert.deepEqual([kept.saved.map((s: any) => [s.id, s.videoId]), kept.templates, free], [[['t2', 'otherrrrrrr'], ['t1', VIDEO]], [], 0]);
  threads[0].text = 'Edited';
  threads.splice(1, 1); // deleted on YouTube
  const { body } = await h.get('/api/comments/saved');
  assert.deepEqual(body.channel, { id: channel.id, title: 'Agent Desk' });
  assert.deepEqual(body.saved.map((s: any) => [s.id, s.comment?.text ?? null, s.comment?.subscribers]), [['t2', null, undefined], ['t1', 'Edited', 2000]]);
  assert.deepEqual((await h.send('DELETE', '/api/comments/saved?id=t2')).body.saved.map((s: any) => s.id), ['t1']);
  for (const wrong of [{}, { id: 'a b', videoId: VIDEO }, { id: 't1', videoId: 'short' }]) assert.equal((await h.send('POST', '/api/comments/saved', wrong)).status, 400);
});

test('templates are for one video or for all, and can be changed and removed', async (t) => {
  const { h } = await app(t, []);
  await h.send('POST', '/api/comments/templates', { text: ' Thanks {user-name}! ', videoId: null });
  const { body } = await h.send('POST', '/api/comments/templates', { text: 'See {channel name}', videoId: VIDEO });
  assert.deepEqual(body.templates.map((x: any) => [x.text, x.videoId]), [['Thanks {user-name}!', null], ['See {channel name}', VIDEO]]);
  const [first, second] = body.templates;
  const changed = await h.send('POST', '/api/comments/templates/' + first.id, { text: 'Welcome', videoId: VIDEO });
  assert.deepEqual(changed.body.templates.map((x: any) => [x.id, x.text, x.videoId]), [[first.id, 'Welcome', VIDEO], [second.id, 'See {channel name}', VIDEO]]);
  assert.deepEqual((await h.send('DELETE', '/api/comments/templates/' + first.id)).body.templates.map((x: any) => x.id), [second.id]);
  assert.equal((await h.send('POST', '/api/comments/templates/' + first.id, { text: 'Back', videoId: null })).status, 404);
  for (const wrong of [{}, { text: ' ', videoId: null }, { text: 'x', videoId: 'short' }, { text: 'x' }, { text: 'x'.repeat(10_001), videoId: null }]) assert.equal((await h.send('POST', '/api/comments/templates', wrong)).status, 400);
});

test('saved comments and templates belong to the channel they were made for', async (t) => {
  const { h, google } = await app(t, [thread('t1', 'Hi')]);
  await h.send('POST', '/api/comments/saved', { id: 't1', videoId: VIDEO });
  const { body } = await h.send('POST', '/api/comments/templates', { text: 'Thanks', videoId: null });
  google.mine = other;
  await connectChannel(h);
  assert.deepEqual((await h.get('/api/comments/kept')).body, { saved: [], templates: [] });
  assert.equal((await h.send('DELETE', '/api/comments/templates/' + body.templates[0].id)).status, 404);
  google.mine = channel;
  await connectChannel(h);
  assert.deepEqual((await h.get('/api/comments/kept')).body, body);
});

test('only the owner can reply, save comments or change templates; a member reads them', async (t) => {
  const who = { email: '' }, google = fakeGoogle(who), youtube = fakeYouTube([channel, sam]), comments = fakeComments([thread('t1', 'Hi')], channel);
  const h = await startTestApp({ env: AUTH_ENV, now: NOW, fixtures: (url, init) => google(url) ?? comments(url, init) ?? youtube(url, init) });
  t.after(h.close);
  who.email = 'member@gmail.com';
  const cookie = sessionCookie(await signIn(h))!;
  const as = (method: string, path: string, body?: object) => h.raw(path, { method, headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body) });
  for (const [method, path, body] of [
    ['POST', '/api/comments/t1/reply', { text: 'Hi', seen: [] }], ['POST', '/api/comments/saved', { id: 't1', videoId: VIDEO }], ['DELETE', '/api/comments/saved?id=t1'],
    ['POST', '/api/comments/templates', { text: 'Hi', videoId: null }], ['POST', '/api/comments/templates/1', { text: 'Hi', videoId: null }], ['DELETE', '/api/comments/templates/1'],
  ] as [string, string, object?][]) assert.equal((await as(method, path, body)).status, 403, `${method} ${path}`);
  for (const path of ['/api/comments', '/api/comments/kept', '/api/comments/saved', '/api/comments/t1/replies']) assert.equal((await as('GET', path)).status, 200, path);
});
