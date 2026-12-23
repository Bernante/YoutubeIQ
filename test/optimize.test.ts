import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const LIST = '/api/optimize/videos', REFRESH = LIST + '/refresh';
const channel = fakeChannel(1, '@agentdesk', 'Agent Desk');
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const daysAgo = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();

const everyKind = (): FakeVideo[] => [
  fakeVideo(channel, daysAgo(10), { id: 'publiccccc1', title: '10 Claude Skills You Need Today', views: 50 }),
  fakeVideo(channel, daysAgo(9), { id: 'shortttttt1', title: 'WAIT FOR THIS!!', durationSec: 45, views: 900 }),
  fakeVideo(channel, daysAgo(8), { id: 'privateeee1', privacy: 'private' }),
  fakeVideo(channel, daysAgo(7), { id: 'unlisteddd1', privacy: 'unlisted' }),
  fakeVideo(channel, daysAgo(6), { id: 'scheduleddd', privacy: 'private', publishAt: '2026-12-24T09:00:00Z' }),
];

/** An app that follows my channel; `google` is what the stand-in Google does. */
async function app(t: TestContext, videos = everyKind(), google: { ended?: boolean; onUploads?: () => Promise<unknown> } = {}) {
  const youtube = fakeYouTube([channel], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: NOW,
    fixtures: async (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') {
        return google.ended ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      }
      if (url.pathname === '/youtube/v3/playlistItems') await google.onUploads?.();
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channel.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  return h;
}
type App = Awaited<ReturnType<typeof app>>;
const used = async (h: App) => (await h.app.quota.status()).used;
const ids = (body: any) => body.videos.map((v: any) => v.id);

test('without the wider permission the list has my public videos, newest first, and says what is missing', async (t) => {
  const h = await app(t);
  const { status, body } = await h.get(LIST);
  assert.deepEqual([status, ids(body), body.updatedAt], [200, ['shortttttt1', 'publiccccc1'], '2026-12-20T20:00:00.000Z']);
  assert.match(body.missing, /^Private, unlisted and scheduled videos are not in this list\. .*Channel Settings/);
  assert.deepEqual([body.videos[1].title, body.videos[1].views, body.videos[1].visibility, body.videos[1].type, body.videos[0].type], ['10 Claude Skills You Need Today', 50, 'public', 'long', 'short']);
});

test('with the permission every video is listed, newest first, scheduled ones by the day they go public; longer lists take more pages', async (t) => {
  const older = Array.from({ length: 60 }, (_, i) => fakeVideo(channel, daysAgo(20 + i), { id: `older${String(i).padStart(6, '0')}` }));
  const h = await app(t, [...everyKind(), ...older]);
  await connectChannel(h);
  const { body } = await h.get(LIST);
  assert.deepEqual([body.missing, body.videos.length, body.units], [null, 65, 4]);
  assert.deepEqual(body.videos.slice(0, 6).map((v: any) => [v.id, v.visibility, v.publishAt]), [
    ['scheduleddd', 'scheduled', '2026-12-24T09:00:00Z'], ['unlisteddd1', 'unlisted', null], ['privateeee1', 'private', null],
    ['shortttttt1', 'public', null], ['publiccccc1', 'public', null], ['older000000', 'public', null],
  ]);
});

test('opening the page again costs nothing; Refresh reads the videos again and costs what the page says', async (t) => {
  const videos = everyKind(), h = await app(t, videos);
  const first = (await h.get(LIST)).body;
  videos[0].views = 80;
  h.clock.advance(3 * DAY);
  const before = await used(h);
  assert.deepEqual((await h.get(LIST)).body, first, 'the kept list, with its date');
  assert.equal(await used(h), before);
  const { status, body } = await h.send('POST', REFRESH, {});
  assert.deepEqual([status, body.videos.find((v: any) => v.id === 'publiccccc1').views, body.updatedAt], [200, 80, '2026-12-23T20:00:00.000Z']);
  assert.deepEqual([await used(h) - before, first.units], [2, 2]);
  assert.deepEqual((await h.get(LIST)).body, body);
});

test('the daily job reads the list, also after connecting again, and its log counts those units', async (t) => {
  const videos = everyKind(), h = await app(t, videos);
  await h.get(LIST);
  await connectChannel(h); // forgets the list of before
  h.clock.advance(DAY);
  videos[0].views = 80;
  const before = await used(h);
  const run = await h.app.jobs.run('daily');
  assert.deepEqual([run.status, run.units], ['ok', await used(h) - before]);
  const spent = await used(h), { body } = await h.get(LIST);
  assert.deepEqual([body.videos.length, body.videos[4].views, body.updatedAt], [5, 80, '2026-12-21T20:00:00.000Z']);
  assert.equal(await used(h), spent, 'the page finds it ready');
});

test('once Google ended the access, the page shows only the public videos and says to reconnect', async (t) => {
  const google: { ended?: boolean } = {}, h = await app(t, everyKind(), google);
  await connectChannel(h);
  await h.get(LIST);
  google.ended = true;
  h.clock.advance(2 * 3_600_000);
  await h.get('/api/my-channel/videos'); // finds out
  const { body } = await h.get(LIST);
  assert.deepEqual(ids(body), ['shortttttt1', 'publiccccc1']);
  assert.match(body.missing, /no longer works.*Re-authenticate/);
  const spent = await used(h);
  await h.get(LIST);
  assert.equal(await used(h), spent);
});

test('a scheduled video whose day has come is read again, once', async (t) => {
  const videos = everyKind(), h = await app(t, videos);
  await connectChannel(h);
  await h.get(LIST);
  const later = videos.find((v) => v.id === 'scheduleddd')!;
  later.privacy = later.publishAt = undefined;
  h.clock.set('2026-12-24T09:30:00Z');
  const { body } = await h.get(LIST);
  assert.equal(body.videos.find((v: any) => v.id === 'scheduleddd').visibility, 'public');
  const spent = await used(h);
  await h.get(LIST);
  assert.equal(await used(h), spent);
});

test('connecting reads the list again; removing the connection forgets the private videos, also those just on their way', async (t) => {
  const google: { onUploads?: () => Promise<unknown> } = {}, h = await app(t, everyKind(), google);
  assert.equal((await h.get(LIST)).body.videos.length, 2);
  await connectChannel(h);
  assert.equal((await h.get(LIST)).body.videos.length, 5);
  await h.send('DELETE', '/api/analytics/connection');
  assert.deepEqual(ids((await h.get(LIST)).body), ['shortttttt1', 'publiccccc1']);
  await connectChannel(h);
  google.onUploads = () => { google.onUploads = undefined; return h.send('DELETE', '/api/analytics/connection'); };
  assert.deepEqual(ids((await h.send('POST', REFRESH, {})).body), ['shortttttt1', 'publiccccc1']);
  assert.ok(!JSON.stringify(await h.app.store.all('SELECT * FROM keyword_cache')).includes('privateeee1'));
});

test('each title has its score and why; there is no thumbnail score yet', async (t) => {
  const h = await app(t);
  const [short, long] = (await h.get(LIST)).body.videos;
  assert.deepEqual([long.titleScore.score, short.titleScore.score], [100, 27]); // 75 of 75, and 10 + 0 + 10 of 75
  assert.deepEqual(short.titleScore.rules.map((r: any) => [r.rule, r.points, r.of]), [['length', 10, 30], ['number', 0, 15], ['clarity', 10, 30]]);
  assert.match(short.titleScore.rules[2].why, /capitals, more than one ! or \?/);
  assert.deepEqual([long.thumbnailScore, long.description], [null, undefined]);
});

test('a video on the wrong tab can be moved, stays moved after a refresh, and can be moved back', async (t) => {
  const h = await app(t);
  await h.get(LIST);
  const type = async () => (await h.get(LIST)).body.videos.find((v: any) => v.id === 'publiccccc1').type;
  assert.deepEqual(await h.send('POST', LIST + '/publiccccc1/type', { type: 'short' }), { status: 200, body: { id: 'publiccccc1', type: 'short' } });
  assert.equal(await type(), 'short');
  await h.send('POST', REFRESH, {});
  assert.equal(await type(), 'short');
  await h.send('POST', LIST + '/publiccccc1/type', { type: 'long' });
  assert.equal(await type(), 'long');
  assert.equal((await h.send('POST', LIST + '/publiccccc1/type', { type: 'film' })).status, 400);
  assert.equal((await h.send('POST', LIST + '/notmyvideo1/type', { type: 'short' })).status, 404);
});

test('when YouTube cannot be asked, Refresh says so and the kept list stays', async (t) => {
  let down = false;
  const h = await app(t, everyKind(), { onUploads: async () => { if (down) throw new Error('offline'); } });
  const first = (await h.get(LIST)).body;
  down = true;
  assert.equal((await h.send('POST', REFRESH, {})).status, 502);
  assert.deepEqual((await h.get(LIST)).body, first);
});

test('a member sees and refreshes the list, but only the owner moves videos', async (t) => {
  const who = { email: 'member@gmail.com' }, google = fakeGoogle(who), youtube = fakeYouTube([channel], everyKind());
  const h = await startTestApp({ env: AUTH_ENV, now: NOW, fixtures: (url, init) => google(url) ?? youtube(url, init) });
  t.after(h.close);
  const headers = { cookie: sessionCookie(await signIn(h))!, 'content-type': 'application/json' };
  assert.equal((await h.raw(LIST, { headers })).status, 200);
  assert.equal((await h.raw(REFRESH, { method: 'POST', headers, body: '{}' })).status, 200);
  assert.equal((await h.raw(LIST + '/publiccccc1/type', { method: 'POST', headers, body: '{"type":"short"}' })).status, 403);
});
