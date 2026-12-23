import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const LIST = '/api/optimize/videos';
const ID = 'publiccccc1', AT = `${LIST}/${ID}`;
const channel = fakeChannel(1, '@agentdesk', 'Agent Desk'), stranger = fakeChannel(2, '@other');
const ANALYTICS = 'https://www.googleapis.com/auth/yt-analytics.readonly', MANAGE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), JPG = Buffer.from('ffd8ffe000104a4649460001', 'hex');
const picture = (bytes: Buffer, type = 'image/png') => ({ type, base64: bytes.toString('base64') });

type Google = { scope?: string; ended?: boolean; onWrite?: () => unknown; onRead?: () => unknown; noPicture?: boolean; picture?: Buffer };

/** An app with my channel on a stand-in Google and YouTube; no real video can be reached. */
async function app(t: TestContext, google: Google = {}) {
  const videos: FakeVideo[] = [
    fakeVideo(channel, '2026-12-10T10:00:00Z', { id: ID, title: 'Old title', description: 'Old words', tags: ['ai'], views: 50, categoryId: '28', language: 'fil', titleLanguage: 'en' }),
    fakeVideo(channel, '2026-12-11T10:00:00Z', { id: 'privateeee1', title: 'Rough cut', privacy: 'private' }),
    fakeVideo(channel, '2026-12-12T10:00:00Z', { id: 'unlisteddd1', privacy: 'unlisted' }),
    fakeVideo(stranger, '2026-12-11T10:00:00Z', { id: 'strangerrr1' }),
  ];
  const youtube = fakeYouTube([channel, stranger], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: NOW,
    fixtures: async (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') {
        return google.ended ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: google.scope ?? `${ANALYTICS} ${MANAGE}` };
      }
      if (url.hostname === 'i.ytimg.com') return google.noPicture ? new Response('', { status: 500 }) : new Response(new Uint8Array(google.picture ?? JPG), { headers: { 'content-type': 'image/jpeg' } });
      const write = (init?.method ?? 'GET') !== 'GET';
      if (url.origin === 'https://www.googleapis.com' && write && google.onWrite) {
        const answer = await google.onWrite();
        if (answer) return answer;
      }
      if (url.pathname === '/youtube/v3/videos' && !write) await google.onRead?.();
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channel.id)) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  const writes = () => h.calls.filter((c) => c.url.startsWith('https://www.googleapis.com/') && (c.init?.method ?? 'GET') !== 'GET');
  return { h, video: videos[0], hidden: videos[1], writes, used: async () => (await h.app.quota.status()).used };
}
const old = { title: 'Old title', description: 'Old words', tags: ['ai'] };
const publish = (h: Awaited<ReturnType<typeof app>>['h'], wanted: object, opened: object = old, at = AT) => h.send('POST', at + '/publish', { opened, wanted: { ...old, ...wanted } });
const history = async (h: Awaited<ReturnType<typeof app>>['h'], at = AT) => (await h.get(at + '/history')).body.versions;

test('opening a video asks YouTube for it fresh, for 1 unit; the costs of changing it come along', async (t) => {
  const { h, video, used } = await app(t);
  await connectChannel(h);
  await h.get(LIST);
  video.title = 'Changed in Studio';
  const before = await used(), { status, body } = await h.get(AT);
  assert.deepEqual([status, body.title, body.description, body.tags, body.visibility, body.views, body.missing], [200, 'Changed in Studio', 'Old words', ['ai'], 'public', 50, null]);
  assert.equal(await used() - before, 1);
  assert.deepEqual(body.units, { details: 51, thumbnail: 51 });
  assert.equal((await h.get(`${LIST}/privateeee1`)).body.title, 'Rough cut');
});

test('without the wider permission a public video opens and says what is missing, and nothing can be published', async (t) => {
  const { h, writes } = await app(t, { scope: ANALYTICS });
  for (const said of [/not connected to Google.*Channel Settings/, /permission to manage your YouTube videos.*Re-authenticate/]) {
    const { status, body } = await h.get(AT);
    assert.deepEqual([status, body.title], [200, 'Old title']);
    assert.match(body.missing, said);
    for (const id of ['privateeee1', 'unlisteddd1']) {
      const hidden = await h.get(`${LIST}/${id}`);
      assert.equal(hidden.status, 404);
      assert.match(hidden.body.error, said);
    }
    for (const refused of [await publish(h, { title: 'New' }), await h.send('POST', AT + '/thumbnail', picture(PNG))]) {
      assert.equal(refused.status, 403);
      assert.match(refused.body.error, said);
    }
    await connectChannel(h);
  }
  assert.deepEqual([writes().length, await history(h)], [0, []]);
});

test('only videos on my channel open or change', async (t) => {
  const { h, writes } = await app(t);
  await connectChannel(h);
  assert.equal((await h.get(`${LIST}/strangerrr1`)).status, 404);
  assert.equal((await h.get(`${LIST}/nosuchvideo`)).status, 404);
  assert.equal((await publish(h, { title: 'New' }, old, `${LIST}/strangerrr1`)).status, 404);
  assert.equal((await h.send('POST', `${LIST}/strangerrr1/thumbnail`, picture(PNG))).status, 404);
  assert.equal(writes().length, 0);
});

test('publishing changes the video for 51 units, keeps its category and languages, and the list shows the new title at once', async (t) => {
  const { h, video, used, writes } = await app(t);
  await connectChannel(h);
  await h.get(LIST);
  const before = await used();
  const { status, body } = await publish(h, { title: ' New title ', tags: ['ai', 'claude code', 'AI', ''] });
  assert.deepEqual([status, body], [200, { published: true, now: { title: 'New title', description: 'Old words', tags: ['ai', 'claude code'] } }]);
  assert.equal(await used() - before, 51);
  assert.deepEqual([video.title, video.description, video.tags, video.categoryId, video.language, video.titleLanguage], ['New title', 'Old words', ['ai', 'claude code'], '28', 'fil', 'en']);
  assert.equal(writes().length, 1);
  const spent = await used(), listed = (await h.get(LIST)).body.videos.find((v: any) => v.id === ID);
  assert.deepEqual([listed.title, listed.titleScore.rules[0].why], ['New title', '9 characters: too short to say what the video gives']);
  assert.equal(await used(), spent);
});

test('the old version is kept with its time and what was replaced, newest first, and can be put back', async (t) => {
  const { h, video } = await app(t);
  await connectChannel(h);
  await publish(h, { title: 'Second' });
  h.clock.advance(40 * DAY);
  await connectChannel(h);
  await h.app.jobs.run('daily'); // deletes YouTube's numbers after 30 days, not my own texts
  await publish(h, { title: 'Third', description: 'New words' }, { ...old, title: 'Second' });
  const versions = await history(h);
  assert.deepEqual(versions.map(({ id, ...v }: any) => v), [
    { kind: 'details', replacedAt: '2027-01-29T20:00:00.000Z', changed: ['title', 'description'], title: 'Second', description: 'Old words', tags: ['ai'] },
    { kind: 'details', replacedAt: '2026-12-20T20:00:00.000Z', changed: ['title'], title: 'Old title', description: 'Old words', tags: ['ai'] },
  ]);
  const { title, description, tags } = versions[1];
  assert.equal((await publish(h, { title, description, tags }, { title: 'Third', description: 'New words', tags: ['ai'] })).body.published, true);
  assert.deepEqual([video.title, video.description, (await history(h)).length], ['Old title', 'Old words', 3]);
});

test('when the video changed on YouTube since it was opened, nothing is published and its text of now comes back', async (t) => {
  const { h, video, writes } = await app(t);
  await connectChannel(h);
  video.tags = ['from studio'];
  const { status, body } = await publish(h, { title: 'New title' });
  assert.deepEqual([status, body], [200, { published: false, now: { title: 'Old title', description: 'Old words', tags: ['from studio'] } }]);
  assert.deepEqual([writes().length, await history(h), video.title], [0, [], 'Old title']);
});

test('what YouTube would refuse, no change, and a wrong body never reach YouTube', async (t) => {
  const { h, used, writes } = await app(t);
  await connectChannel(h);
  const before = await used();
  for (const [wanted, said] of [[{ title: 'x'.repeat(101) }, /over YouTube's limit of 100/], [{ description: 'a > b' }, /< or >/], [{}, /Nothing was changed/], [{ tags: 'ai' }, /tags/], [{ title: 5 }, /title/]] as const) {
    const { status, body } = await publish(h, wanted);
    assert.equal(status, 400);
    assert.match(body.error, said);
  }
  assert.equal((await h.send('POST', AT + '/publish', { wanted: old })).status, 400);
  assert.deepEqual([await used(), writes().length], [before, 0]);
});

test('when YouTube refuses the change, its words are shown and History has no new entry; when the answer got lost, the old version is kept', async (t) => {
  const google: Google = {}, { h } = await app(t, google);
  await connectChannel(h);
  google.onWrite = () => Response.json({ error: { message: 'A title test is running.' } }, { status: 400 });
  const refused = await publish(h, { title: 'New' });
  assert.deepEqual([refused.status, await history(h)], [502, []]);
  assert.match(refused.body.error, /A title test is running/);
  google.onWrite = () => { throw new Error('connection lost'); };
  assert.equal((await publish(h, { title: 'New' })).status, 502);
  assert.deepEqual((await history(h)).map((v: any) => v.title), ['Old title']);
});

test('a new thumbnail is uploaded for 51 units, and the old one is kept to put back', async (t) => {
  const { h, used, writes } = await app(t);
  await connectChannel(h);
  const before = await used();
  assert.deepEqual(await h.send('POST', AT + '/thumbnail', picture(PNG)), { status: 200, body: { published: true } });
  assert.equal(await used() - before, 51);
  const [{ url, init }] = writes();
  assert.deepEqual([url, new Headers(init!.headers).get('content-type'), Buffer.from(init!.body as Uint8Array)],
    [`https://www.googleapis.com/upload/youtube/v3/thumbnails/set?videoId=${ID}&uploadType=media`, 'image/png', PNG]);
  const [version] = await history(h);
  assert.deepEqual([version.kind, version.changed, version.replacedAt], ['thumbnail', ['thumbnail'], '2026-12-20T20:00:00.000Z']);
  const kept = await fetch(`${h.url}${AT}/history/${version.id}/picture`);
  assert.deepEqual([kept.status, kept.headers.get('content-type'), Buffer.from(await kept.arrayBuffer())], [200, 'image/jpeg', JPG]);
  assert.equal((await h.get(`${LIST}/privateeee1/history/${version.id}/picture`)).status, 404, 'only with its own video');
});

test('when the thumbnail changed on YouTube since the video was opened, nothing is uploaded and the one of now comes back', async (t) => {
  const google: Google = {}, { h, writes } = await app(t, google);
  await connectChannel(h);
  const { pictureMark, picture: shown } = (await h.get(AT)).body;
  assert.equal(shown, 'data:image/jpeg;base64,' + JPG.toString('base64'));
  google.picture = Buffer.concat([JPG, Buffer.from('studio')]);
  const { body } = await h.send('POST', AT + '/thumbnail', { ...picture(PNG), opened: pictureMark });
  assert.deepEqual([body.published, body.picture, writes().length, await history(h)], [false, 'data:image/jpeg;base64,' + google.picture.toString('base64'), 0, []]);
  assert.equal((await h.send('POST', AT + '/thumbnail', { ...picture(PNG), opened: body.pictureMark })).body.published, true);
});

test('while YouTube still shows the thumbnail from before my last change, the next one waits, so History stays right', async (t) => {
  const google: Google = {}, { h, writes } = await app(t, google);
  await connectChannel(h);
  const send = () => h.send('POST', AT + '/thumbnail', picture(PNG));
  await send();
  const soon = await send();
  assert.deepEqual([soon.status, writes().length], [502, 1]);
  assert.match(soon.body.error, /Try again in 10 minutes/);
  google.picture = Buffer.concat([JPG, Buffer.from('new')]);
  assert.equal((await send()).body.published, true);
  h.clock.advance(11 * 60_000);
  assert.equal((await send()).body.published, true);
  assert.equal((await history(h)).length, 3);
});

test('a file that is no JPG or PNG, or is too big, is refused; so is any upload when the old thumbnail could not be kept', async (t) => {
  const google: Google = {}, { h, writes } = await app(t, google);
  await connectChannel(h);
  const send = (body: object) => h.send('POST', AT + '/thumbnail', body);
  assert.match((await send(picture(Buffer.from('<svg onload=alert(1)>')))).body.error, /JPG or PNG/);
  assert.match((await send(picture(PNG, 'image/svg+xml'))).body.error, /JPG or PNG/);
  assert.equal((await send({ type: 'image/png' })).status, 400);
  assert.match((await send(picture(Buffer.concat([PNG, Buffer.alloc(3_000_000)])))).body.error, /3 MB/);
  google.noPicture = true;
  const { status, body } = await send(picture(PNG));
  assert.deepEqual([status, writes().length, await history(h)], [502, 0, []]);
  assert.match(body.error, /nothing was changed/);
});

test('removing the connection forgets the versions of private videos, also one just on its way, and keeps the public ones', async (t) => {
  const google: Google = {}, { h, hidden, writes } = await app(t, google);
  await connectChannel(h);
  const rough = { title: 'Rough cut', description: '', tags: [] }, at = `${LIST}/privateeee1`;
  await publish(h, { title: 'New' });
  assert.equal((await publish(h, { ...rough, title: 'Cut two' }, rough, at)).body.published, true);
  assert.equal((await history(h, at)).length, 1);
  google.ended = true;
  h.clock.advance(2 * 3_600_000);
  await h.get(AT); // finds out that Google ended it
  assert.deepEqual([(await history(h, at)).length, (await history(h)).length], [0, 1], 'hidden while there is no access');
  google.ended = false;
  await connectChannel(h);
  assert.equal((await history(h, at)).length, 1);

  await h.send('DELETE', '/api/analytics/connection');
  await connectChannel(h);
  google.onRead = () => { google.onRead = undefined; return h.send('DELETE', '/api/analytics/connection'); };
  const count = writes().length;
  assert.equal((await publish(h, { ...rough, title: 'Cut three' }, { ...rough, title: 'Cut two' }, at)).status, 403);
  await connectChannel(h);
  assert.deepEqual([await history(h, at), (await history(h)).length, writes().length, hidden.title], [[], 1, count, 'Cut two']);
});

test('a member reads the details and the history, but only the owner publishes', async (t) => {
  const google = fakeGoogle({ email: 'member@gmail.com' }), youtube = fakeYouTube([channel], [fakeVideo(channel, '2026-12-10T10:00:00Z', { id: ID })]);
  const h = await startTestApp({ env: AUTH_ENV, now: NOW, fixtures: (url, init) => google(url) ?? youtube(url, init) });
  t.after(h.close);
  const headers = { cookie: sessionCookie(await signIn(h))!, 'content-type': 'application/json' };
  assert.deepEqual([(await h.raw(AT, { headers })).status, (await h.raw(AT + '/history', { headers })).status], [200, 200]);
  for (const route of ['/publish', '/thumbnail']) {
    const res = await h.raw(AT + route, { method: 'POST', headers, body: '{}' });
    assert.deepEqual([res.status, JSON.parse(await res.text()).error], [403, 'Only the owner can do this.']);
  }
});
