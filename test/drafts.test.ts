import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeUploads } from './fake-uploads.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', SOON = '2026-12-22T09:00:00.000Z', HOUR = 3_600_000;
const channel = fakeChannel(1, '@agentdesk', 'Agent Desk'), stranger = fakeChannel(2, '@other', 'Somebody else');
const ANALYTICS = 'https://www.googleapis.com/auth/yt-analytics.readonly', MANAGE = 'https://www.googleapis.com/auth/youtube.force-ssl';
const PNG = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
const FILE = { name: 'final.mp4', size: 10, type: 'video/mp4', modified: 1_766_000_000_000 };
const TEXT = { title: 'Ten Claude Skills', description: 'What each one does', tags: ['claude', 'ai agents'] };

type Google = { scope?: string; mine?: string; onWrite?: (url: URL) => unknown };

/** An app with my channel on a stand-in Google and YouTube; no real video can be reached. */
async function app(t: TestContext, google: Google = {}) {
  const videos: FakeVideo[] = [fakeVideo(channel, '2026-12-10T10:00:00Z', { title: 'An old video' })];
  const youtube = fakeYouTube([channel, stranger], videos), uploads = fakeUploads(channel, videos, NOW);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: NOW,
    fixtures: async (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'secret-access', refresh_token: 'secret-refresh', expires_in: 3599, scope: google.scope ?? `${ANALYTICS} ${MANAGE}` };
      if (url.origin === 'https://www.googleapis.com' && (init?.method ?? 'GET') !== 'GET') {
        const answer = await google.onWrite?.(url);
        if (answer) return answer;
      }
      return await uploads.google(url, init) ?? youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + (google.mine ?? channel.id))) : url, init);
    },
  });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  const writes = () => h.calls.filter((c) => c.url.startsWith('https://www.googleapis.com/') && (c.init?.method ?? 'GET') !== 'GET').map((c) => `${c.init!.method} ${new URL(c.url).pathname}`);
  const create = async (more: object = {}) => (await h.send('POST', '/api/drafts', { draft: TEXT, plannedAt: null, ...more })).body;
  const list = async () => (await h.get('/api/drafts')).body.drafts;
  const start = (d: { id: number; version: number }, more: object = {}) => h.send('POST', `/api/drafts/${d.id}/upload`, { seen: d.version, file: FILE, goPublic: 'never', ...more });
  const ask = async (d: { id: number }) => (await h.send('POST', `/api/drafts/${d.id}/upload/check`, {})).body;
  /** As the page does it: ask what has arrived, and finish the video once all of it has. */
  const check = async (d: { id: number }) => {
    const at = await ask(d);
    return at.state === 'arrived' ? (await h.send('POST', `/api/drafts/${d.id}/upload/finish`, {})).body : at;
  };
  const used = async () => (await h.app.quota.status()).used;
  /** The browser's part: sends `count` bytes from `from` on. */
  const send = (session: string, from: number, count: number) => uploads.put(session, new Uint8Array(count), `bytes ${from}-${from + count - 1}/${FILE.size}`);
  return { h, videos, uploads, writes, create, list, start, ask, check, used, send };
}
type App = Awaited<ReturnType<typeof app>>;

/** Uploads all of a new draft; gives the draft, the last check and the video. */
async function uploaded(a: App, draft: object = {}, start: object = {}, picture = false) {
  let d = await a.create(draft);
  if (picture) d = (await a.h.send('POST', `/api/drafts/${d.id}/picture`, { seen: d.version, type: 'image/png', base64: PNG.toString('base64') })).body;
  const { body } = await a.start(d, start);
  a.send(body.session, 0, FILE.size);
  return { d, last: await a.check(d), video: a.videos.at(-1)! };
}

test('a draft holds title, description, tags, thumbnail and planned time, without YouTube and without a connection', async (t) => {
  const { h, create, list, used } = await app(t);
  const before = await used();
  const made = await create({ draft: { title: '', description: 'Idea', tags: ['ai', 'AI', ' '] }, plannedAt: '2026-12-22T17:00:00+08:00' });
  assert.deepEqual([made.title, made.tags, made.plannedAt, made.picture, made.upload], ['', ['ai'], SOON, false, null]);
  const saved = await h.send('POST', `/api/drafts/${made.id}`, { seen: made.version, draft: TEXT, plannedAt: null });
  const pictured = await h.send('POST', `/api/drafts/${made.id}/picture`, { seen: saved.body.version, type: 'image/png', base64: PNG.toString('base64') });
  assert.deepEqual([saved.status, pictured.status], [200, 200]);
  const [d] = await list();
  assert.deepEqual([d.title, d.description, d.tags, d.plannedAt, d.picture, d.updatedAt], [TEXT.title, TEXT.description, TEXT.tags, null, true, '2026-12-20T20:00:00.000Z']);
  const shown = await fetch(`${h.url}/api/drafts/${d.id}/picture`);
  assert.deepEqual([shown.headers.get('content-type'), Buffer.from(await shown.arrayBuffer())], ['image/png', PNG]);
  assert.equal((await h.send('POST', `/api/drafts/${d.id}/picture`, { seen: d.version, remove: true })).body.picture, false);
  assert.equal((await fetch(`${h.url}/api/drafts/${d.id}/picture`)).status, 404);
  assert.equal((await h.send('DELETE', `/api/drafts/${d.id}`)).status, 204);
  assert.deepEqual([await list(), await used()], [[], before]);
});

test('a draft changed in another window is not overwritten, and wrong bodies are refused', async (t) => {
  const { h, create, list } = await app(t);
  const d = await create();
  await h.send('POST', `/api/drafts/${d.id}`, { seen: d.version, draft: { ...TEXT, title: 'From the phone' }, plannedAt: null });
  const late = await h.send('POST', `/api/drafts/${d.id}`, { seen: d.version, draft: { ...TEXT, title: 'From the laptop' }, plannedAt: null });
  assert.equal(late.status, 400);
  assert.match(late.body.error, /changed in another window/);
  assert.equal((await list())[0].title, 'From the phone');
  for (const body of [{ draft: { title: 5 } }, { draft: TEXT, plannedAt: 'tomorrow' }, {}]) assert.equal((await h.send('POST', '/api/drafts', body)).status, 400);
  assert.equal((await h.send('POST', '/api/drafts/999', { seen: 1, draft: TEXT, plannedAt: null })).status, 404);
});

test('an upload starts private, with the texts of the draft, and the browser gets the address of this one upload but never the access token', async (t) => {
  const { h, create, start, uploads, check, send, videos, used, writes, list } = await app(t);
  await connectChannel(h);
  const d = await create({ plannedAt: SOON }), before = await used();
  const res = await h.raw(`/api/drafts/${d.id}/upload`, { method: 'POST', headers: { 'content-type': 'application/json', origin: h.url }, body: JSON.stringify({ seen: d.version, file: FILE, goPublic: 'never' }) });
  const text = await res.text(), { session, received } = JSON.parse(text);
  assert.deepEqual([res.status, received, await used() - before], [200, 0, 1]);
  assert.doesNotMatch(text, /secret/);
  const opened = uploads.sessions.get(session)!;
  assert.deepEqual([opened.meta, opened.size, opened.type, opened.origin], [{ snippet: TEXT, status: { privacyStatus: 'private' } }, 10, 'video/mp4', h.url]);
  assert.doesNotMatch(JSON.stringify(await list()), /upload_id|secret/);
  assert.doesNotMatch(JSON.stringify(await h.app.store.all('SELECT * FROM drafts')), /upload_id/, 'kept encrypted');

  assert.equal(send(session, 0, 10).status, 201);
  const done = await check(d);
  assert.deepEqual(done, { state: 'done', videoId: 'upload00001', publishAt: null, notice: null });
  assert.deepEqual([videos.at(-1)!.privacy, videos.at(-1)!.publishAt, await list()], ['private', undefined, []]);
  assert.equal(await used() - before, 1, 'a private upload without a thumbnail takes no other units');
  assert.deepEqual(writes(), ['POST /upload/youtube/v3/videos', 'PUT /upload/youtube/v3/videos']);
  assert.deepEqual(await check(d), done, 'asking again changes nothing');
  assert.ok((await h.get('/api/optimize/videos')).body.videos.some((v: any) => v.id === 'upload00001'));
});

test('an upload that broke off continues where YouTube has it, also after the page was closed', async (t) => {
  const a = await app(t), { h, create, start, check, send, list, videos } = a;
  await connectChannel(h);
  const d = await create(), { session } = (await start(d)).body;
  assert.deepEqual(await check(d), { state: 'sending', received: 0, session });
  send(session, 0, 4);
  assert.deepEqual(await check(d), { state: 'sending', received: 4, session });
  assert.deepEqual((await list())[0].upload, { file: FILE, goesPublicAt: null, startedAt: '2026-12-20T20:00:00.000Z', videoId: null });
  const again = await start(d);
  assert.equal(again.status, 400);
  assert.match(again.body.error, /already begun/);
  send(session, 4, 6);
  assert.equal((await check(d)).state, 'done');
  assert.equal(videos.length, 2);
  assert.match((await start(d)).body.error, /already on YouTube/);
});

test('once an upload has begun the draft stays as it was confirmed, until the upload is stopped', async (t) => {
  const { h, create, start, send, check, uploads, list } = await app(t);
  await connectChannel(h);
  const d = await create(), { session } = (await start(d)).body;
  const save = () => h.send('POST', `/api/drafts/${d.id}`, { seen: d.version, draft: { ...TEXT, title: 'Other' }, plannedAt: null });
  assert.match((await save()).body.error, /upload has begun/i);
  send(session, 0, 4);
  assert.deepEqual((await h.send('POST', `/api/drafts/${d.id}/upload/stop`, {})).body, { stopped: true });
  assert.deepEqual([(await list())[0].upload, (await save()).status, (await check(d)).state], [null, 200, 'none']);
  assert.equal((await start({ ...d, version: d.version + 1 })).status, 200);
  assert.equal(uploads.sessions.size, 2);
});

test('stopping an upload that had just arrived keeps the video, private, and never makes it public', async (t) => {
  const { h, create, start, send, videos, list, writes } = await app(t);
  await connectChannel(h);
  const d = await create({ plannedAt: SOON }), { session } = (await start(d, { goPublic: 'planned' })).body;
  send(session, 0, 10);
  assert.deepEqual((await h.send('POST', `/api/drafts/${d.id}/upload/stop`, {})).body, { stopped: false, videoId: 'upload00001' });
  assert.deepEqual([videos.at(-1)!.publishAt, (await list())[0].upload.videoId, writes().includes('PUT /youtube/v3/videos')], [undefined, 'upload00001', false]);
});

test('with a time I confirmed, the video is scheduled after the upload, and keeps its other settings', async (t) => {
  const a = await app(t);
  await connectChannel(a.h);
  const before = await a.used();
  const { last, video } = await uploaded(a, { plannedAt: SOON }, { goPublic: 'planned' });
  assert.deepEqual(last, { state: 'done', videoId: video.id, publishAt: SOON, notice: null });
  assert.deepEqual([video.privacy, video.publishAt, video.embeddable, video.statsViewable, video.license], ['private', SOON, true, true, 'youtube']);
  assert.equal(await a.used() - before, 52); // 1 to look at the channel, 1 to read the video, 50 to schedule it
});

test('a planned time alone schedules nothing: only the choice in the confirm step does', async (t) => {
  const a = await app(t);
  await connectChannel(a.h);
  const { last, video } = await uploaded(a, { plannedAt: SOON });
  assert.deepEqual([last.state, video.privacy, video.publishAt], ['done', 'private', undefined]);
  const d = await a.create();
  for (const goPublic of ['planned', 'now', undefined]) assert.equal((await a.start(d, { goPublic })).status, 400, String(goPublic));
  const past = await a.create({ plannedAt: '2026-12-20T20:03:00Z' });
  assert.match((await a.start(past, { goPublic: 'planned' })).body.error, /at least 5 minutes from now/);
});

test('when the time passes before the upload is done, the video stays private and the answer says so', async (t) => {
  const { h, create, start, send, check, videos, list } = await app(t);
  await connectChannel(h);
  const d = await create({ plannedAt: SOON }), { session } = (await start(d, { goPublic: 'planned' })).body;
  h.clock.advance(40 * HOUR);
  send(session, 0, 10);
  const last = await check(d);
  assert.deepEqual([last.state, last.publishAt, videos.at(-1)!.privacy, videos.at(-1)!.publishAt], ['done', null, 'private', undefined]);
  assert.match(last.notice, /stays private/);
  assert.deepEqual(await list(), []);
});

test("a Short's thumbnail waits until YouTube has processed it; a longer video gets it at once", async (t) => {
  const a = await app(t);
  await connectChannel(a.h);
  const { d, last, video } = await uploaded(a, { plannedAt: SOON }, { goPublic: 'planned' }, true);
  const thumbnails = () => a.writes().filter((w) => w === 'POST /upload/youtube/v3/thumbnails/set').length;
  assert.deepEqual([last, thumbnails()], [{ state: 'processing', videoId: video.id, publishAt: SOON, notice: null }, 0]);
  assert.equal((await a.list())[0].upload.videoId, video.id);
  video.processing = undefined;
  const before = await a.used();
  assert.deepEqual([(await a.check(d)).state, thumbnails(), await a.used() - before], ['done', 1, 51]);
  assert.deepEqual(await a.list(), []);

  const long = await a.create(), pictured = (await a.h.send('POST', `/api/drafts/${long.id}/picture`, { seen: long.version, type: 'image/png', base64: PNG.toString('base64') })).body;
  a.send((await a.start(pictured)).body.session, 0, 10);
  a.videos.at(-1)!.durationSec = 700;
  assert.deepEqual([(await a.check(long)).state, thumbnails()], ['done', 2]);
});

test('when scheduling or the thumbnail fails the video stays on YouTube as it is, the draft shows it, and a retry does only the rest', async (t) => {
  const google: Google = {}, a = await app(t, google);
  await connectChannel(a.h);
  google.onWrite = (url) => (url.pathname === '/youtube/v3/videos' ? Response.json({ error: { message: 'Backend Error' } }, { status: 500 }) : undefined);
  const { d, last, video } = await uploaded(a, { plannedAt: SOON }, { goPublic: 'planned' }, true);
  assert.match(last.error, /Backend Error/);
  assert.deepEqual([video.privacy, video.publishAt], ['private', undefined]);
  assert.deepEqual([(await a.list())[0].upload.videoId, (await a.list())[0].upload.goesPublicAt], [video.id, SOON]);
  video.processing = undefined;
  google.onWrite = (url) => (url.pathname.endsWith('/thumbnails/set') ? Response.json({ error: { message: 'Not allowed' } }, { status: 403 }) : undefined);
  assert.match((await a.check(d)).error, /Not allowed/);
  assert.equal(video.publishAt, SOON);
  google.onWrite = undefined;
  const scheduled = a.writes().filter((w) => w === 'PUT /youtube/v3/videos').length;
  assert.equal((await a.check(d)).state, 'done');
  assert.equal(a.writes().filter((w) => w === 'PUT /youtube/v3/videos').length, scheduled);
  assert.equal(a.videos.length, 2);
});

test('asking what has arrived is free and changes nothing on YouTube, and finishing needs the whole file', async (t) => {
  const { h, create, start, send, ask, used, videos, writes } = await app(t);
  await connectChannel(h);
  const d = await create({ plannedAt: SOON }), { session } = (await start(d, { goPublic: 'planned' })).body, before = await used();
  assert.equal((await h.send('POST', `/api/drafts/${d.id}/upload/finish`, {})).status, 400);
  send(session, 0, 10);
  for (let i = 0; i < 3; i++) assert.deepEqual(await ask(d), { state: 'arrived', videoId: 'upload00001' });
  assert.deepEqual([await used() - before, videos.at(-1)!.publishAt, writes().includes('PUT /youtube/v3/videos')], [0, undefined, false]);
});

test('when the answer about a scheduled video got lost, asking again still says when it goes public', async (t) => {
  const a = await app(t);
  await connectChannel(a.h);
  const { d, last } = await uploaded(a, { plannedAt: SOON }, { goPublic: 'planned' });
  assert.deepEqual([last.publishAt, await a.check(d)], [SOON, last]);
});

test('a thumbnail set in Studio meanwhile is kept', async (t) => {
  const a = await app(t);
  await connectChannel(a.h);
  const { d, last, video } = await uploaded(a, {}, {}, true);
  assert.equal(last.state, 'processing');
  Object.assign(video, { processing: undefined, ownThumbnail: true });
  const done = await a.check(d);
  assert.equal(done.state, 'done');
  assert.match(done.notice, /its own thumbnail/);
  assert.ok(!a.writes().includes('POST /upload/youtube/v3/thumbnails/set'));
});

test('a file that has arrived is not forgotten: not by Remove, Stop without a connection, or removing the connection', async (t) => {
  const { h, create, start, send, list, ask } = await app(t);
  await connectChannel(h);
  const d = await create(), { session } = (await start(d)).body;
  const removed = await h.send('DELETE', `/api/drafts/${d.id}`);
  assert.deepEqual([removed.status, (await list()).length], [400, 1]);
  assert.match(removed.body.error, /Stop the upload first/);
  await h.app.store.run("UPDATE analytics_connection SET status = 'revoked'");
  const stop = await h.send('POST', `/api/drafts/${d.id}/upload/stop`, {});
  assert.equal(stop.status, 403);
  assert.match(stop.body.error, /not stopped.*Re-authenticate/);
  await h.app.store.run("UPDATE analytics_connection SET status = 'ok'");
  const planned = await create({ plannedAt: SOON }), other = (await start(planned, { goPublic: 'planned' })).body;
  send(session, 0, 10);
  send(other.session, 0, 10);
  await h.send('DELETE', '/api/analytics/connection');
  assert.deepEqual((await list()).map((x: any) => [x.id, x.upload.videoId]), [[planned.id, 'upload00002']], 'the finished one is on YouTube, not a draft to upload again');
  assert.equal((await ask(planned)).state, 'arrived');
});

test('a video somebody already scheduled or made public in Studio is left as it is', async (t) => {
  const google: Google = {}, a = await app(t, google);
  await connectChannel(a.h);
  google.onWrite = (url) => (url.pathname === '/youtube/v3/videos' ? Response.json({}, { status: 500 }) : undefined);
  const { d, video } = await uploaded(a, { plannedAt: SOON }, { goPublic: 'planned' });
  google.onWrite = undefined;
  video.publishAt = '2026-12-25T09:00:00Z';
  const last = await a.check(d);
  assert.deepEqual([last.state, last.publishAt, video.publishAt], ['done', '2026-12-25T09:00:00Z', '2026-12-25T09:00:00Z']);
  assert.match(last.notice, /changed on YouTube/);
});

test('an upload YouTube has let go, refused or rejected says so, and the draft can start again', async (t) => {
  const { h, create, start, check, uploads, list, send, videos } = await app(t);
  await connectChannel(h);
  const d = await create();
  uploads.sessions.get((await start(d)).body.session)!.gone = true;
  const gone = await check(d);
  assert.deepEqual([gone.state, (await list())[0].upload], ['failed', null]);
  assert.match(gone.error, /YouTube Studio/);
  uploads.sessions.get((await start(d)).body.session)!.error = 'The channel has uploaded too many videos.';
  assert.match((await check(d)).error, /too many videos/);
  const { session } = (await start({ ...d }, {})).body;
  send(session, 0, 10);
  videos.at(-1)!.rejected = 'duplicate';
  assert.equal((await check(d)).state, 'done', 'private, nothing left to do: no reason to look');
});

test('when Google can not be reached a check fails without losing the upload', async (t) => {
  const google: Google = {}, { h, create, start, list } = await app(t, google);
  await connectChannel(h);
  const d = await create();
  await start(d);
  for (const answer of [() => { throw new Error('connection lost'); }, () => Response.json({ error: { message: 'slow down', errors: [{ reason: 'userRateLimitExceeded' }] } }, { status: 403 })]) {
    google.onWrite = answer;
    const { status } = await h.send('POST', `/api/drafts/${d.id}/upload/check`, {});
    assert.deepEqual([status, (await list())[0].upload.file.name], [502, 'final.mp4']);
  }
});

test('what YouTube would refuse, a file that is no video, a draft changed meanwhile and another channel never start an upload', async (t) => {
  const google: Google = {}, { h, create, start, uploads } = await app(t, google);
  await connectChannel(h);
  const refused = async (d: any, more: object, said: RegExp) => {
    const { status, body } = await start(d, more);
    assert.equal(status, 400);
    assert.match(body.error, said);
  };
  await refused(await create({ draft: { ...TEXT, title: ' ' } }), {}, /title is empty/);
  await refused(await create({ draft: { ...TEXT, title: 'x'.repeat(101) } }), {}, /over YouTube's limit/);
  const d = await create();
  for (const file of [undefined, { ...FILE, type: 'image/png' }, { ...FILE, size: 0 }, { ...FILE, size: 300 * 1024 ** 3 }, { ...FILE, size: '10' }]) await refused(d, { file }, /video file|256 GB/);
  await refused({ ...d, version: d.version + 1 }, {}, /changed in another window/);
  google.mine = stranger.id;
  await refused(d, {}, /Somebody else/);
  assert.equal(uploads.sessions.size, 0);
});

test('without the wider permission drafts work, and the page and the upload say what is missing', async (t) => {
  const { h, create, start, writes } = await app(t, { scope: ANALYTICS });
  for (const said of [/not connected to Google.*Channel Settings/, /permission to manage your YouTube videos.*Re-authenticate/]) {
    const d = await create(), res = await start(d);
    assert.equal(res.status, 403);
    assert.match(res.body.error, said);
    assert.match((await h.get('/api/drafts')).body.missing, said);
    await connectChannel(h);
  }
  assert.deepEqual(writes(), []);
});

test('the price of an upload comes with the list, as YouTube has it now', async (t) => {
  const { h } = await app(t);
  await connectChannel(h);
  const { missing, price } = (await h.get('/api/drafts')).body;
  assert.deepEqual([missing, price], [null, { uploadsADay: 100, start: 1, look: 1, schedule: 50, thumbnail: 50 }]);
});

test('removing the connection forgets running uploads and finished ones, and keeps the drafts', async (t) => {
  const a = await app(t), { h, create, start, list } = a;
  await connectChannel(h);
  await uploaded(a);
  const d = await create();
  await start(d);
  await h.send('DELETE', '/api/analytics/connection');
  assert.deepEqual([(await list()).length, (await list())[0].upload], [1, null]);
  assert.equal((await h.app.store.all('SELECT * FROM drafts')).length, 1);
});

test('a member sees the drafts, but only the owner writes, removes or uploads them', async (t) => {
  const google = fakeGoogle({ email: 'member@gmail.com' }), youtube = fakeYouTube([channel]);
  const h = await startTestApp({ env: AUTH_ENV, now: NOW, fixtures: (url, init) => google(url) ?? youtube(url, init) });
  t.after(h.close);
  const headers = { cookie: sessionCookie(await signIn(h))!, 'content-type': 'application/json' };
  assert.equal((await h.raw('/api/drafts', { headers })).status, 200);
  for (const [method, path] of [['POST', ''], ['POST', '/1'], ['DELETE', '/1'], ['POST', '/1/picture'], ['POST', '/1/upload'], ['POST', '/1/upload/check'], ['POST', '/1/upload/finish'], ['POST', '/1/upload/stop']]) {
    assert.equal((await h.raw('/api/drafts' + path, { method, headers, body: method === 'POST' ? '{}' : undefined })).status, 403, method + path);
  }
});

test('a video scheduled after the list was read shows as scheduled there, so the Calendar has it', async (t) => {
  const { h, create, start, send, ask } = await app(t);
  await connectChannel(h);
  const d = await create({ plannedAt: SOON }), { session } = (await start(d, { goPublic: 'planned' })).body;
  send(session, 0, FILE.size);
  const { videoId } = await ask(d);
  const listed = async () => (await h.get('/api/optimize/videos')).body.videos.find((v: any) => v.id === videoId);
  assert.equal((await listed()).visibility, 'private');
  await h.send('POST', `/api/drafts/${d.id}/upload/finish`, {});
  assert.deepEqual([(await listed()).visibility, (await listed()).publishAt], ['scheduled', SOON]);
});
