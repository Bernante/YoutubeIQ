import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', OLD = '2026-12-22T09:00:00Z', NEW = '2026-12-24T10:00:00.000Z', MINUTE = 60_000;
const LIST = '/api/optimize/videos', ID = 'scheduleddd';
const channel = fakeChannel(1, '@agentdesk', 'Agent Desk'), stranger = fakeChannel(2, '@other');
const ANALYTICS = 'https://www.googleapis.com/auth/yt-analytics.readonly', MANAGE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const TEXT = { title: 'Ten Claude Skills', description: 'What each one does', tags: ['claude'] };

type Google = { scope?: string; onWrite?: () => unknown };

/** An app with my channel on a stand-in Google and YouTube; no real video can be reached. */
async function app(t: TestContext, google: Google = {}) {
  const videos: FakeVideo[] = [
    fakeVideo(channel, '2026-12-18T10:00:00Z', { id: ID, title: 'Next one', privacy: 'private', publishAt: OLD, embeddable: false, statsViewable: true, license: 'creativeCommon' }),
    fakeVideo(channel, '2026-12-10T10:00:00Z', { id: 'publiccccc1' }),
    fakeVideo(channel, '2026-12-11T10:00:00Z', { id: 'privateeee1', privacy: 'private' }),
    fakeVideo(channel, '2026-12-12T10:00:00Z', { id: 'premiereee1', upcoming: true }),
    fakeVideo(stranger, '2026-12-11T10:00:00Z', { id: 'strangerrr1', privacy: 'private', publishAt: OLD }),
  ];
  const youtube = fakeYouTube([channel, stranger], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: NOW,
    fixtures: async (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: google.scope ?? `${ANALYTICS} ${MANAGE}` };
      if (url.origin === 'https://www.googleapis.com' && (init?.method ?? 'GET') !== 'GET') {
        const answer = await google.onWrite?.();
        if (answer) return answer;
      }
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channel.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  const writes = () => h.calls.filter((c) => c.url.startsWith('https://www.googleapis.com/') && (c.init?.method ?? 'GET') !== 'GET');
  const move = (body: object, id = ID) => h.send('POST', `${LIST}/${id}/schedule`, body);
  const listed = async () => (await h.get(LIST)).body.videos.find((v: any) => v.id === ID);
  return { h, video: videos[0], writes, move, listed, used: async () => (await h.app.quota.status()).used };
}

test('an idea is a plan of its own; it becomes a draft, and saving it elsewhere keeps what it is', async (t) => {
  const { h, used } = await app(t), before = await used();
  const idea = (await h.send('POST', '/api/drafts', { draft: { title: 'Agents for bakers', description: '', tags: [] }, plannedAt: null, idea: true })).body;
  const draft = (await h.send('POST', '/api/drafts', { draft: TEXT, plannedAt: null })).body;
  assert.deepEqual([idea.idea, draft.idea], [true, false]);
  const planned = (await h.send('POST', `/api/drafts/${idea.id}`, { seen: idea.version, draft: idea, plannedAt: NEW })).body;
  assert.deepEqual([planned.idea, planned.plannedAt, planned.title], [true, NEW, 'Agents for bakers']);
  const turned = (await h.send('POST', `/api/drafts/${idea.id}`, { seen: planned.version, draft: idea, plannedAt: NEW, idea: false })).body;
  assert.equal(turned.idea, false);
  assert.deepEqual((await h.get('/api/drafts')).body.drafts.map((d: any) => d.idea), [false, false]);
  assert.equal((await h.send('POST', '/api/drafts', { draft: TEXT, plannedAt: null, idea: 'yes' })).status, 400);
  assert.equal(await used(), before);
});

test('moving a scheduled video tells YouTube the new time for 51 units, keeps it private and its other settings, and the list follows', async (t) => {
  const { h, video, move, listed, used, writes } = await app(t);
  await connectChannel(h);
  await h.get(LIST);
  const before = await used();
  const { status, body } = await move({ opened: OLD, publishAt: '2026-12-24T18:00:00+08:00' });
  assert.deepEqual([status, body], [200, { moved: true, publishAt: NEW }]);
  assert.equal(await used() - before, 51);
  assert.deepEqual([video.privacy, video.publishAt, video.embeddable, video.statsViewable, video.license], ['private', NEW, false, true, 'creativeCommon']);
  assert.equal(writes().length, 1);
  assert.deepEqual([(await listed()).publishAt, (await listed()).visibility], [NEW, 'scheduled']);
  assert.equal(await used() - before, 51, 'the list was not read anew');
});

test('a time somebody set on YouTube meanwhile is not overwritten, and the same move twice is one move', async (t) => {
  const { h, video, move, listed, writes } = await app(t);
  await connectChannel(h);
  await h.get(LIST);
  video.publishAt = '2026-12-23T09:00:00Z';
  assert.deepEqual((await move({ opened: OLD, publishAt: NEW })).body, { moved: false, publishAt: '2026-12-23T09:00:00Z' });
  assert.equal((await listed()).publishAt, '2026-12-23T09:00:00Z');
  assert.equal(writes().length, 0);
  video.publishAt = '2026-12-24T10:00:00Z'; // an earlier try did arrive, only its answer got lost
  assert.deepEqual((await move({ opened: OLD, publishAt: NEW })).body, { moved: true, publishAt: NEW });
  assert.equal(writes().length, 0);
});

test('YouTube is never given a time that is past or about to come, and a video about to go public stays as it is', async (t) => {
  const { h, video, move, writes } = await app(t);
  await connectChannel(h);
  const at = (minutes: number) => new Date(Date.parse(NOW) + minutes * MINUTE).toISOString();
  for (const publishAt of [at(-60), at(4), 'tomorrow', null, undefined]) assert.equal((await move({ opened: OLD, publishAt })).status, 400, String(publishAt));
  assert.equal((await move({ publishAt: NEW })).status, 400, 'the page must say which time it showed');
  video.publishAt = at(4); // taking it back now could make a video private that is public a moment later
  const late = await move({ opened: at(4), publishAt: NEW });
  assert.equal(late.status, 400);
  assert.match(late.body.error, /goes public within 5 minutes/);
  assert.deepEqual([video.publishAt, writes().length], [at(4), 0]);
});

test('only my own scheduled videos move: no public or private one, no premiere, no other channel', async (t) => {
  const { h, move, writes } = await app(t);
  await connectChannel(h);
  for (const id of ['publiccccc1', 'privateeee1', 'premiereee1']) {
    const { status, body } = await move({ opened: OLD, publishAt: NEW }, id);
    assert.equal(status, 400, id);
    assert.match(body.error, id === 'premiereee1' ? /premiere or live stream.*YouTube Studio/ : /not scheduled/);
  }
  for (const id of ['strangerrr1', 'nosuchvideo']) assert.equal((await move({ opened: OLD, publishAt: NEW }, id)).status, 404);
  assert.equal(writes().length, 0);
});

test('without the wider permission nothing moves, and the answer says what is missing', async (t) => {
  const { h, move, writes, used } = await app(t, { scope: ANALYTICS });
  for (const said of [/not connected to Google.*Channel Settings/, /permission to manage your YouTube videos.*Re-authenticate/]) {
    const before = await used(), { status, body } = await move({ opened: OLD, publishAt: NEW });
    assert.deepEqual([status, await used()], [403, before]);
    assert.match(body.error, said);
    await connectChannel(h);
  }
  assert.equal(writes().length, 0);
});

test('when the answer gets lost, the next look at the list asks YouTube what is true', async (t) => {
  const google: Google = {};
  const { h, video, move, listed } = await app(t, google);
  await connectChannel(h);
  await h.get(LIST);
  google.onWrite = () => { video.publishAt = NEW; return Response.json({ error: { message: 'Backend Error' } }, { status: 503 }); };
  assert.equal((await move({ opened: OLD, publishAt: NEW })).status, 502);
  assert.equal((await listed()).publishAt, NEW);
});

test('a member sees the plan but moves nothing', async (t) => {
  const h = await startTestApp({ env: AUTH_ENV, now: NOW, fixtures: fakeGoogle({ email: 'member@gmail.com' }) });
  t.after(h.close);
  const cookie = sessionCookie(await signIn(h))!;
  assert.equal((await h.raw('/api/drafts', { headers: { cookie } })).status, 200);
  const res = await h.raw(`${LIST}/${ID}/schedule`, { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: JSON.stringify({ opened: OLD, publishAt: NEW }) });
  assert.equal(res.status, 403);
});
