import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel as connect, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z';
const ENV = { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client.apps.googleusercontent.com', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' };
const READ = 'https://www.googleapis.com/auth/yt-analytics.readonly';
const MANAGE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const channel = fakeChannel(1, '@agentdesk', 'Agent Desk'), other = fakeChannel(2, '@other', 'My Other Channel');
const SRT = '1\n00:00:00,000 --> 00:00:04,000\nHello there\n\n2\n00:00:20,500 --> 00:00:24,000\nPart one\n\n3\n00:00:45,000 --> 00:00:50,000\nPart two\n';

type Track = { id: string; trackKind: string; language: string; status?: string; isDraft?: boolean };
type App = Awaited<ReturnType<typeof startTestApp>>;

const open = fakeVideo(channel, '2026-12-10T00:00:00Z', { id: 'publiccccc1', views: 50 });
const mine = (): FakeVideo[] => [
  open,
  fakeVideo(channel, '2026-12-11T00:00:00Z', { id: 'privateeee1', privacy: 'private', language: 'en-US' }),
  fakeVideo(channel, '2026-12-12T00:00:00Z', { id: 'unlisteddd1', privacy: 'unlisted' }),
  fakeVideo(channel, '2026-12-13T00:00:00Z', { id: 'scheduleddd', privacy: 'private', publishAt: '2026-12-24T09:00:00Z' }),
  fakeVideo(other, '2026-12-14T00:00:00Z', { id: 'othervideo1' }),
];

/** Google's side: what the owner ticks (`scopes`), which channel they pick, and whether the access was ended. */
function fakes(google: { scopes?: string; picked?: typeof channel; ended?: boolean; tracks?: Track[]; neverUploaded?: boolean; report?: unknown; dataDown?: boolean; onDownload?: () => Promise<unknown>; /** While my connection reads YouTube, but not while it is made. */ onRead?: () => Promise<unknown> } = {}) {
  const youtube = fakeYouTube([channel, other], mine());
  let codes = 0;
  const fixtures = async (url: URL, init?: RequestInit) => {
    if (url.href === 'https://oauth2.googleapis.com/token') {
      const form = new URLSearchParams(String(init?.body));
      if (form.get('grant_type') === 'authorization_code') return { access_token: 'access-' + ++codes, refresh_token: 'refresh-' + codes, expires_in: 3599, scope: google.scopes ?? `${READ} ${MANAGE}` };
      return google.ended ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'fresh-' + form.get('refresh_token'), expires_in: 3599 };
    }
    if (url.href === 'https://oauth2.googleapis.com/revoke') return {};
    if (url.origin === 'https://youtubeanalytics.googleapis.com') return google.report;
    if (google.dataDown && url.origin === 'https://www.googleapis.com') return new Response('down', { status: 503 });
    if (google.onRead && (url.pathname === '/youtube/v3/playlistItems' || url.searchParams.get('mine') === 'true')) await google.onRead();
    if (url.searchParams.get('mine') === 'true') return youtube(new URL(url.href.replace('mine=true', 'id=' + (google.picked ?? channel).id)), init);
    if (google.neverUploaded && url.pathname === '/youtube/v3/playlistItems') return Response.json({ error: { message: 'playlistNotFound' } }, { status: 404 });
    if (url.pathname === '/youtube/v3/search') return { items: [] };
    if (url.pathname === '/youtube/v3/captions') return { items: (google.tracks ?? []).map(({ id, ...snippet }) => ({ id, snippet: { status: 'serving', isDraft: false, ...snippet } })) };
    if (url.pathname.startsWith('/youtube/v3/captions/')) { await google.onDownload?.(); return new Response(SRT); }
    return youtube(url, init);
  };
  return { google, fixtures };
}

async function app(t: TestContext, google: Parameters<typeof fakes>[0] = {}) {
  const fake = fakes(google);
  const h = await startTestApp({ env: ENV, now: NOW, fixtures: fake.fixtures });
  t.after(h.close);
  return { h, google: fake.google };
}
const ids = (body: any) => body.videos.map((v: any) => v.id);
const used = async (h: App) => (await h.app.quota.status()).used;

test('connecting asks for my Analytics and for managing my videos; the settings say what was allowed and when it runs out', async (t) => {
  const { h } = await app(t);
  const { to, back } = await connect(h);
  assert.equal(to.searchParams.get('scope'), `${READ} ${MANAGE}`);
  assert.equal(back.headers.get('location'), '/#/channel-settings');
  assert.deepEqual((await h.get('/api/analytics/connection')).body, {
    connected: true, connectedAt: '2026-12-20T20:00:00.000Z', endsAt: '2026-12-27T20:00:00.000Z', missing: null,
  });
});

test('an older connection without the permission to manage videos still reads, and the answers name what is missing', async (t) => {
  const { h } = await app(t, { report: { columnHeaders: [{ name: 'video' }, { name: 'views' }], rows: [['publiccccc1', 9], ['privateeee1', 4]] } });
  await connect(h);
  await h.app.store.run('UPDATE analytics_connection SET scopes = $1', [READ]);
  const { body } = await h.get('/api/analytics/connection');
  assert.equal(body.connected, true);
  assert.match(body.missing, /permission to manage your YouTube videos.*Re-authenticate/);
  const list = (await h.get('/api/my-channel/videos')).body;
  assert.deepEqual(ids(list), ['publiccccc1']);
  assert.match(list.missing, /^Private, unlisted and scheduled videos are not in this list\. .*Re-authenticate/);
  const numbers = (await h.get('/api/my-channel/video-numbers')).body;
  assert.deepEqual(numbers.videos.map((v: any) => [v.views, v.title]), [[9, open.title], [4, null]]);
  assert.match(numbers.missing, /private or deleted.*Re-authenticate/);
  const said = (await h.get('/api/videos/privateeee1/transcript')).body;
  assert.equal(said.lines, null);
  assert.match(said.missing, /Re-authenticate/);
});

test('without every box nothing changes: the connection that worked stays', async (t) => {
  const { h, google } = await app(t);
  await connect(h);
  h.clock.advance(3_600_000);
  for (const scopes of [MANAGE, READ]) {
    google.scopes = scopes;
    const { back } = await connect(h);
    assert.equal(back.status, 400);
    assert.match(await back.text(), /every box/);
  }
  assert.equal((await h.get('/api/analytics/connection')).body.connectedAt, '2026-12-20T20:00:00.000Z');
});

const shownAsMine = async (h: App) => (await h.get('/api/channels')).body.channels.filter((c: any) => c.isMine).map((c: any) => c.title);

test('the channel I pick at Google is the one youtubeIQ shows, and I can switch back', async (t) => {
  const { h, google } = await app(t, { picked: other });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  assert.deepEqual(await shownAsMine(h), ['Agent Desk']);
  const { to, back } = await connect(h);
  assert.match(to.searchParams.get('prompt')!, /select_account/);
  assert.deepEqual([back.status, back.headers.get('location')], [302, '/#/channel-settings']);
  assert.deepEqual(await shownAsMine(h), ['My Other Channel']);
  assert.deepEqual(ids((await h.get('/api/optimize/videos')).body), ['othervideo1']);
  assert.equal((await h.get('/api/audit')).body.channel.title, 'My Other Channel');
  assert.equal((await h.get('/api/milestones')).body.channel.title, 'My Other Channel');
  assert.equal((await h.get('/api/videos/publiccccc1/transcript')).status, 400, 'not my channel any more');

  google.picked = channel;
  await connect(h);
  assert.deepEqual(await shownAsMine(h), ['Agent Desk']);
  assert.ok(!ids((await h.get('/api/optimize/videos')).body).includes('othervideo1'));
  assert.equal((await h.get('/api/milestones')).body.channel.title, 'Agent Desk');
});

test('what belongs to a channel waits while another one is mine', async (t) => {
  const { h, google } = await app(t);
  await connect(h);
  const db = h.app.store, draft = (title: string) => h.send('POST', '/api/drafts', { draft: { title, description: '', tags: [] }, plannedAt: null });
  const drafts = async () => (await h.get('/api/drafts')).body.drafts.map((d: any) => d.title);
  const topics = async () => (await h.get('/api/keywords/for-you')).body.topics;
  const cards = async () => (await h.get('/api/feed')).body.cards.map((c: any) => `${c.kind} ${c.channel}`);
  const milestone = (title: string) => db.run("INSERT INTO feed_cards (event, kind, made_at, data) VALUES ('milestone:views:100', 'milestone', $1, $2)", [NOW, JSON.stringify({ channel: title, metric: 'views', at: 100, on: '2026-12-19' })]);
  const id = (await draft('For Agent Desk')).body.id;
  await h.send('POST', '/api/settings/topics', { topics: ['ai agents'] });
  await milestone('Agent Desk');
  await db.run("INSERT INTO video_versions (video_id, kind, replaced_at, changed, title, description, tags, private) VALUES ('privateeee1', 'details', $1, '[]', 'secret', '', '[]', 1)", [NOW]);

  google.picked = other;
  await connect(h);
  assert.deepEqual([await drafts(), await topics(), await cards()], [[], [], []]);
  assert.equal((await h.send('DELETE', `/api/drafts/${id}`)).status, 404, 'an old window cannot touch it either');
  assert.deepEqual(await db.all('SELECT id FROM video_versions'), [], 'private texts go with their connection');
  await draft('For the other');
  await h.send('POST', '/api/settings/topics', { topics: ['funny clips'] });
  await milestone('My Other Channel');

  google.picked = channel;
  await connect(h);
  assert.deepEqual([await drafts(), await topics(), await cards()], [['For Agent Desk'], ['ai agents'], ['milestone Agent Desk']]);
  google.picked = other;
  await connect(h);
  assert.deepEqual([await drafts(), await topics(), await cards()], [['For the other'], ['funny clips'], ['milestone My Other Channel']]);
});

test('what was still being read for the old channel during a switch is not kept for the new one', async (t) => {
  const { h, google } = await app(t, { report: { columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }], rows: [['ai agents', 9]] } });
  await connect(h);
  const swap = async () => { google.onRead = undefined; google.picked = other; await connect(h); };
  google.onRead = swap;
  assert.equal((await h.send('POST', '/api/optimize/videos/refresh', {})).status, 403);
  assert.deepEqual(ids((await h.get('/api/optimize/videos')).body), ['othervideo1']);
  const id = (await h.send('POST', '/api/drafts', { draft: { title: 'For the other', description: '', tags: [] }, plannedAt: null })).body;
  google.onRead = async () => { google.onRead = undefined; google.picked = channel; await connect(h); };
  const file = { name: 'a.mp4', size: 10, type: 'video/mp4', modified: 1 };
  assert.notEqual((await h.send('POST', `/api/drafts/${id.id}/upload`, { seen: id.version, file, goPublic: 'never' })).status, 200);
  assert.deepEqual((await h.app.store.all('SELECT session, file FROM drafts')), [{ session: null, file: null }]);
});

test('a channel that never uploaded can be mine too: empty lists instead of errors', async (t) => {
  const { h } = await app(t, { picked: other, neverUploaded: true });
  await connect(h);
  const { status, body } = await h.get('/api/optimize/videos');
  assert.deepEqual([status, body.videos], [200, []]);
  assert.equal((await h.get('/api/feed')).status, 200);
  assert.equal((await h.get('/api/audit')).status, 200);
  const { status: done, detail } = await h.app.jobs.run('daily');
  assert.equal(done, 'ok', detail ?? '');
  await h.app.store.run('UPDATE channels SET video_count = 0');
  const hourly = await h.app.jobs.run('hourly');
  assert.equal(hourly.status, 'ok', hourly.detail ?? '');
});

test('connecting my channel again leaves everything where it is', async (t) => {
  const { h } = await app(t);
  await connect(h);
  await h.send('POST', '/api/drafts', { draft: { title: 'Stays', description: '', tags: [] }, plannedAt: null });
  assert.equal((await connect(h)).back.status, 302);
  assert.equal((await h.get('/api/drafts')).body.drafts.length, 1);
});

test('when YouTube cannot say which channel I picked, or the account has none, the channel and connection stay', async (t) => {
  const { h, google } = await app(t);
  await connect(h);
  h.clock.advance(3_600_000);
  google.dataDown = true;
  google.picked = other;
  assert.equal((await connect(h)).back.status, 502);
  google.dataDown = false;
  google.picked = fakeChannel(3, '@nobody');
  const { back } = await connect(h);
  assert.equal(back.status, 400);
  assert.match(await back.text(), /no YouTube channel/);
  assert.equal((await h.get('/api/analytics/connection')).body.connectedAt, '2026-12-20T20:00:00.000Z');
  assert.deepEqual(await shownAsMine(h), ['Agent Desk']);
});

test('with the permission my private, unlisted and scheduled videos are listed too, each with its visibility', async (t) => {
  const { h } = await app(t, { report: { columnHeaders: [{ name: 'video' }, { name: 'views' }], rows: [['privateeee1', 4], ['goneeeeeee1', 1]] } });
  await connect(h);
  const { status, body } = await h.get('/api/my-channel/videos');
  assert.deepEqual([status, body.missing], [200, null]);
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.visibility, v.publishAt]), [
    ['scheduleddd', 'scheduled', '2026-12-24T09:00:00Z'], ['unlisteddd1', 'unlisted', null], ['privateeee1', 'private', null], ['publiccccc1', 'public', null],
  ]);
  const numbers = (await h.get('/api/my-channel/video-numbers')).body;
  assert.deepEqual(numbers.videos.map((v: any) => [v.id, typeof v.title]), [['privateeee1', 'string'], ['goneeeeeee1', 'object']]);
  assert.match(numbers.missing, /without a title are deleted/);
});

test('when Google ended the access, the list falls back to the public videos and says to reconnect', async (t) => {
  const { h, google } = await app(t);
  await connect(h);
  google.ended = true;
  h.clock.advance(2 * 3_600_000);
  const { status, body } = await h.get('/api/my-channel/videos');
  assert.deepEqual([status, ids(body)], [200, ['publiccccc1']]);
  assert.match(body.missing, /no longer works.*Re-authenticate/);
  assert.deepEqual((await h.get('/api/analytics/connection')).body, { connected: false, reconnect: true });
});

test('after connecting again in another server process, the old access token is not used any more', async (t) => {
  const { h } = await app(t);
  await connect(h);
  const old = await h.app.store.get<{ refresh_token: string }>('SELECT refresh_token FROM analytics_connection');
  await connect(h);
  await h.get('/api/my-channel/videos');
  // Another process saved a connection of its own: this one still holds the access token of the one before.
  await h.app.store.run('UPDATE analytics_connection SET refresh_token = $1', [old!.refresh_token]);
  await h.get('/api/my-channel/videos');
  const last = h.calls.findLast((c) => c.url.includes('/youtube/v3/playlistItems'))!;
  assert.equal(new Headers(last.init?.headers).get('authorization'), 'Bearer fresh-refresh-1');
});

const TRACKS: Track[] = [
  { id: 'draft', trackKind: 'standard', language: 'en', isDraft: true }, { id: 'spanish', trackKind: 'standard', language: 'es' },
  { id: 'auto', trackKind: 'ASR', language: 'en' }, { id: 'written', trackKind: 'standard', language: 'en' },
];

test("my own video's captions come as timed lines, in the spoken language, and are kept a day because they cost 251 units", async (t) => {
  const { h, google } = await app(t, { tracks: TRACKS });
  await connect(h);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  const before = await used(h);
  const { status, body } = await h.get('/api/videos/privateeee1/transcript');
  assert.deepEqual([status, body.language, body.missing], [200, 'en', null]);
  assert.deepEqual(body.lines, [{ at: 0, text: 'Hello there' }, { at: 20, text: 'Part one' }, { at: 45, text: 'Part two' }]);
  assert.equal(await used(h) - before, 251);
  assert.ok(h.calls.some((c) => c.url.includes('/captions/written?tfmt=srt')));
  await h.get('/api/videos/privateeee1/transcript');
  assert.equal(await used(h) - before, 251, 'the second look is free');

  google.tracks = TRACKS.slice(0, 3);
  h.clock.advance(25 * 3_600_000);
  await h.get('/api/videos/privateeee1/transcript');
  assert.ok(h.calls.some((c) => c.url.includes('/captions/auto?')), "YouTube's automatic captions before a translation");

  // The title is in English, but Tagalog is spoken: the automatic captions know.
  google.tracks = [TRACKS[1], TRACKS[3], { id: 'tagalog', trackKind: 'asr', language: 'tl' }];
  h.clock.advance(25 * 3_600_000);
  assert.equal((await h.get('/api/videos/privateeee1/transcript')).body.language, 'tl');
});

test('a video without captions says so and is looked at again; another channel\'s video is refused before captions are paid for', async (t) => {
  const { h, google } = await app(t);
  await connect(h);
  const none = (await h.get('/api/videos/publiccccc1/transcript')).body;
  assert.equal(none.lines, null);
  assert.match(none.notice, /no captions/);
  google.tracks = TRACKS;
  assert.equal((await h.get('/api/videos/publiccccc1/transcript')).body.lines.length, 3);

  const listed = () => h.calls.filter((c) => c.url.includes('/captions?')).length, before = listed();
  assert.equal((await h.get('/api/videos/othervideo1/transcript')).status, 400);
  assert.equal((await h.get('/api/videos/unknownnnn1/transcript')).status, 404);
  assert.equal(listed(), before);
});

test('chapters read the captions of my own video when no transcript is pasted; my private videos never become title examples', async (t) => {
  const { h } = await app(t, { tracks: TRACKS });
  await connect(h);
  assert.equal((await h.send('POST', '/api/ai/chapters', { video: 'privateeee1' })).status, 202);
  assert.equal((await h.send('POST', '/api/ai/titles', { video: 'publiccccc1' })).status, 202);
  const asked: any[] = [];
  while (await h.app.ai.work(async (q) => { asked.push(JSON.parse(q.user)); throw new Error('enough'); }));
  assert.deepEqual([asked[0].lines.length, asked[0].seconds], [3, 600]);
  assert.deepEqual(asked[1].myBestTitles.map((x: any) => x.title), [open.title]);
});

test('removing the connection deletes the saved sign-in, the captions and what the AI was told of them, and nothing else', async (t) => {
  const { h } = await app(t, { tracks: TRACKS });
  await connect(h);
  await h.get('/api/videos/privateeee1/transcript');
  const own = (await h.send('POST', '/api/ai/chapters', { video: 'privateeee1' })).body.id;
  const pasted = (await h.send('POST', '/api/ai/chapters', { transcript: '0:00 a\n0:20 b\n0:45 c' })).body.id;
  assert.deepEqual([typeof own, typeof pasted], ['number', 'number']);
  assert.equal((await h.send('DELETE', '/api/analytics/connection')).status, 204);
  const revoked = h.calls.find((c) => c.url === 'https://oauth2.googleapis.com/revoke')!;
  assert.equal(new URLSearchParams(String(revoked.init?.body)).get('token'), 'refresh-1');
  assert.deepEqual((await h.app.store.all<{ id: number }>('SELECT id FROM ai_jobs')).map((r) => r.id), [pasted]);
  assert.equal((await h.get('/api/videos/privateeee1/transcript')).body.lines, null);
  for (const table of ['analytics_connection', 'keyword_cache', 'ai_jobs']) {
    const rows = JSON.stringify(await h.app.store.all(`SELECT * FROM ${table}`));
    assert.ok(!/Hello there|privateeee1/.test(rows), table);
  }
  assert.deepEqual(await h.app.store.all('SELECT * FROM analytics_connection'), []);
});

test('captions that arrive after the connection was removed are not kept', async (t) => {
  const { h, google } = await app(t, { tracks: TRACKS });
  await connect(h);
  google.onDownload = () => h.send('DELETE', '/api/analytics/connection');
  assert.equal((await h.send('POST', '/api/ai/chapters', { video: 'privateeee1' })).status, 400);
  assert.deepEqual(await h.app.store.all("SELECT id FROM ai_jobs"), []);
  assert.ok(!JSON.stringify(await h.app.store.all('SELECT * FROM keyword_cache')).includes('Hello there'));
});

test("a private video's captions go to the laptop's AI only, never to Groq", async (t) => {
  const { h } = await app(t, { tracks: TRACKS });
  await connect(h);
  await h.send('POST', '/api/ai/chapters', { video: 'privateeee1' });
  const answer = async () => { throw new Error('asked'); };
  assert.equal(await h.app.ai.work(answer, 'groq'), false);
  await h.send('POST', '/api/ai/chapters', { transcript: '0:00 a\n0:20 b\n0:45 c' });
  assert.equal(await h.app.ai.work(answer, 'groq'), true, 'a pasted transcript may');
  assert.equal(await h.app.ai.work(answer), true);
});

test('a member sees the connection and the videos, but cannot connect or remove', async (t) => {
  const who = { email: 'owner@gmail.com' }, google = fakeGoogle(who), fake = fakes();
  // The app's own sign-in and the channel connection use the same Google address; only the second one asks for my channel.
  const h = await startTestApp({ env: { ...AUTH_ENV, TOKEN_KEY: 'online-token-key-from-vercel-settings-0123456789' }, now: NOW, fixtures: async (url, init) => {
    const signingIn = String(init?.body).includes(encodeURIComponent('/auth/callback'));
    return (signingIn ? google(url) : await fake.fixtures(url, init)) ?? google(url);
  } });
  t.after(h.close);
  const owner = sessionCookie(await signIn(h))!;
  assert.equal((await connect(h, owner)).back.status, 302);
  who.email = 'member@gmail.com';
  const cookie = sessionCookie(await signIn(h))!;
  const as = (method: string, path: string) => h.raw(path, { method, headers: { cookie } });
  assert.equal(JSON.parse(await (await as('GET', '/api/analytics/connection')).text()).connected, true);
  assert.equal(JSON.parse(await (await as('GET', '/api/my-channel/videos')).text()).videos.length, 4);
  for (const [method, path] of [['GET', '/api/analytics/connect'], ['DELETE', '/api/analytics/connection']]) assert.equal((await as(method, path)).status, 403, path);
});
