import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startPostgresServer, startTestApp, tempDir } from './harness.ts';
import { appClient } from './mcp-client.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00.000Z', HOUR = 3_600_000, DAY = 24 * HOUR;
const before = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString();
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const ENV = { ...AUTH_ENV, TOKEN_KEY: 'a-test-token-key-that-is-long-enough-123', OWNER_EMAIL: 'ada@gmail.com', ALLOWED_EMAILS: 'ben@gmail.com, cleo@gmail.com' };
const ADA = 'ada@gmail.com', BEN = 'ben@gmail.com', CLEO = 'cleo@gmail.com';

/** Two made-up channels, each with a competitor. */
const garden = fakeChannel(11, '@gardendays', 'Garden Days'), chess = fakeChannel(12, '@chesslab', 'Chess Lab');
const rake = fakeChannel(21, '@rakeandhoe', 'Rake and Hoe'), rook = fakeChannel(22, '@rookends', 'Rook Ends');
const about = (channel: FakeChannel, tag: string, title: string) => Array.from({ length: 6 }, (_, i) => fakeVideo(channel, before((40 + i) * DAY), { title: `${title} ${i + 1}`, tags: [tag], views: 1_000, likes: 20 }));

function videos(): FakeVideo[] {
  return [
    ...about(garden, 'growing tomatoes', 'Growing tomatoes'), ...about(chess, 'chess openings', 'Chess openings'), ...about(rake, 'growing tomatoes', 'My beds'), ...about(rook, 'chess openings', 'My games'),
    fakeVideo(garden, before(3 * DAY), { id: 'gardenhidde', title: 'Secret garden', privacy: 'private' }),
    fakeVideo(chess, before(3 * DAY), { id: 'chesshidden', title: 'Secret gambit', privacy: 'private' }),
  ];
}

/**
 * Google and YouTube for many people at once: a token opens only the channel it was made for. `picks`: the channel each
 * email chooses at Google. `down`: channels whose uploads can't be read.
 */
function world() {
  const who = { email: '' }, picks: Record<string, FakeChannel> = { [ADA]: garden, [BEN]: chess };
  const google = { picking: garden as FakeChannel | null, down: new Set<string>(), ended: new Set<string>() };
  const all = videos(), channels = [garden, chess, rake, rook], people = fakeGoogle(who), youtube = fakeYouTube(channels, all);
  const fixtures = async (url: URL, init?: RequestInit): Promise<unknown> => {
    const form = new URLSearchParams(String(init?.body ?? '')), opens = new Headers(init?.headers).get('authorization')?.replace('Bearer open-', '');
    if (url.href === 'https://oauth2.googleapis.com/token') {
      if (form.get('redirect_uri')?.endsWith('/auth/callback')) return people(url);
      const channel = form.get('refresh_token')?.replace('keep-', '') ?? google.picking?.id ?? 'none';
      if (google.ended.has(channel)) return Response.json({ error: 'invalid_grant' }, { status: 400 });
      return { access_token: 'open-' + channel, refresh_token: 'keep-' + channel, expires_in: 3599, scope: SCOPES };
    }
    if (url.href === 'https://oauth2.googleapis.com/revoke') return {};
    if (url.origin === 'https://youtubeanalytics.googleapis.com') return url.searchParams.get('dimensions') !== 'insightTrafficSourceDetail' ? { columnHeaders: [], rows: [] } : { columnHeaders: [{ name: 'insightTrafficSourceDetail' }, { name: 'views' }, { name: 'estimatedMinutesWatched' }], rows: [[`only ${opens}`, 9, 5]] };
    if (url.hostname === 'suggestqueries.google.com') { const q = url.searchParams.get('q')!; return [q, Array.from({ length: 10 }, (_, i) => (i ? `${q} idea ${i}` : q)), [], {}]; }
    if (url.pathname === '/youtube/v3/search') {
      const found = /tomato/.test(url.searchParams.get('q')!) ? rake : rook;
      return { pageInfo: { totalResults: 5 }, items: all.filter((v) => v.channelId === found.id).map((v) => ({ id: { videoId: v.id }, snippet: { channelId: found.id } })) };
    }
    if (url.pathname === '/youtube/v3/playlistItems' && google.down.has('UC' + url.searchParams.get('playlistId')!.replace(/^UU(LF|SH)?/, ''))) return Response.json({ error: { message: 'backendError' } }, { status: 500 });
    if (url.searchParams.get('mine')) return youtube(new URL(url.href.replace('mine=true', 'id=' + opens)), init);
    return youtube(url, init) ?? people(url);
  };
  return { who, picks, google, videos: all, fixtures };
}

type World = ReturnType<typeof world>;
type App = Awaited<ReturnType<typeof startTestApp>>;
const page = () => { const webRoot = tempDir('yiq-web-'); mkdirSync(webRoot, { recursive: true }); writeFileSync(join(webRoot, 'index.html'), 'the app'); return webRoot; };

async function start(t: TestContext, w = world(), opts: Parameters<typeof startTestApp>[0] = {}) {
  const h = await startTestApp({ now: NOW, env: ENV, mine: null, fixtures: w.fixtures, ...opts });
  t.after(h.close);
  return { h, w };
}

/** Signs `email` in; `as` sends JSON as that person. */
async function person(h: App, w: World, email: string) {
  w.who.email = email;
  const cookie = sessionCookie(await signIn(h))!;
  const send = async (app: App, method: string, path: string, body?: unknown) => {
    const res = await app.raw(path, { method, headers: { cookie, ...(method === 'POST' ? { 'content-type': 'application/json' } : {}) }, body: method === 'POST' ? JSON.stringify(body ?? {}) : undefined });
    const text = await res.text();
    return { status: res.status, body: text && res.headers.get('content-type')?.includes('json') ? JSON.parse(text) : text };
  };
  const as = (method: string, path: string, body?: unknown) => send(h, method, path, body);
  const connect = async () => {
    w.google.picking = w.picks[email] ?? null;
    const answer = await connectChannel(h, cookie);
    await h.app.settled();
    return answer;
  };
  return { cookie, as, send, connect, get: async (path: string) => (await as('GET', path)).body };
}

/** Ada with Garden Days and Ben with Chess Lab, both connected. */
async function both(t: TestContext, opts: Parameters<typeof start>[2] = {}) {
  const { h, w } = await start(t, world(), opts);
  const ada = await person(h, w, ADA), ben = await person(h, w, BEN);
  assert.equal((await ada.connect()).back.status, 302);
  assert.equal((await ben.connect()).back.status, 302);
  return { h, w, ada, ben };
}
const titles = (list: { title: string }[]) => list.map((x) => x.title);

test('the first visit after signing in goes straight on to Google, with that email filled in, and only once', async (t) => {
  const { h, w } = await start(t, world(), { webRoot: page() });
  const ada = await person(h, w, ADA);
  const first = await h.raw('/', { headers: { cookie: ada.cookie } });
  assert.equal(first.status, 302);
  const to = new URL(first.headers.get('location')!);
  assert.deepEqual([to.origin + to.pathname, to.searchParams.get('login_hint'), to.searchParams.get('prompt'), to.searchParams.get('scope'), to.searchParams.get('access_type')],
    ['https://accounts.google.com/o/oauth2/v2/auth', ADA, 'consent', SCOPES.split(' ').join(' '), 'offline']);
  const cancelled = await h.raw(`/api/analytics/callback?error=access_denied&state=${to.searchParams.get('state')}`, { headers: { cookie: `${ada.cookie}; ${first.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0]}` } });
  const said = await cancelled.text();
  assert.match(said, /You cancelled at Google/);
  assert.match(said, /href="\/"/);

  const again = await h.raw('/', { headers: { cookie: ada.cookie } });
  assert.deepEqual([again.status, await again.text()], [200, 'the app']);
  assert.deepEqual(await ada.get('/api/me'), { email: ADA, role: 'owner', channel: null });
  const refused = await ada.as('POST', '/api/channels', { input: '@rakeandhoe' });
  assert.deepEqual([refused.status, refused.body.error], [409, 'Connect your YouTube channel first, in Channel Settings.']);
  for (const path of ['/api/feed', '/api/channels', '/api/drafts', '/api/keywords/for-you', '/api/keywords/saved', '/api/keywords/rising?scope=niche', '/api/live-stats', '/api/setup', '/api/analytics/connection', '/api/channels/suggested', '/api/videos', '/api/outliers', '/api/most-viewed']) {
    assert.equal((await ada.as('GET', path)).status, 200, path);
  }

  // What the version before this one writes until the deploy is through belongs to nobody yet.
  await h.app.store.exec(`INSERT INTO drafts (title, description, tags, updated_at) VALUES ('Not mine', '', '[]', '${NOW}'); INSERT INTO for_you_ideas (keyword, topic, updated_at) VALUES ('not mine', 'x', '${NOW}');`);
  assert.doesNotMatch(JSON.stringify([await ada.get('/api/drafts'), await ada.get('/api/keywords/for-you'), await ada.get('/api/keywords/rising?scope=niche')]), /not mine/i);

  const { to: byHand, back } = await ada.connect();
  assert.equal(byHand.searchParams.get('login_hint'), ADA);
  assert.match(byHand.searchParams.get('prompt')!, /select_account/);
  assert.deepEqual([back.status, back.headers.get('location')], [302, '/']);
  assert.equal((await h.raw('/', { headers: { cookie: ada.cookie } })).status, 200);
  assert.equal((await ada.get('/api/me')).channel.title, 'Garden Days');
});

test('nobody is sent to Google where a channel cannot be connected', async (t) => {
  const { h, w } = await start(t, world(), { webRoot: page(), env: { ...ENV, TOKEN_KEY: undefined } });
  const ada = await person(h, w, ADA);
  assert.equal((await h.raw('/', { headers: { cookie: ada.cookie } })).status, 200);
});

test('two accounts signed in at once each see only their own channel, on two server processes too', async (t) => {
  const pg = await startPostgresServer();
  const env = { ...ENV, DATABASE_URL: pg.url };
  const { h, w, ada, ben } = await both(t, { env });
  const { h: second } = await start(t, w, { env });
  t.after(pg.close); // last: the apps close first

  await ada.as('POST', '/api/channels', { input: '@rakeandhoe' });
  await ben.as('POST', '/api/channels', { input: '@rookends' });
  for (const [p, name] of [[ada, 'garden'], [ben, 'chess']] as const) {
    await p.as('POST', '/api/drafts', { draft: { title: `A ${name} draft`, description: '', tags: [] }, plannedAt: null });
    await p.as('POST', '/api/keywords/saved', { keyword: name + ' ideas' });
    await p.as('POST', '/api/settings/niche-keywords', { keywords: [name] });
    await p.as('POST', '/api/settings/live-stats', { show: name === 'garden' ? ['views60m', 'views48h', 'views7d'] : ['views48h', 'views7d', 'watch7d'], exact: name === 'garden' });
    await p.as('POST', '/api/comments/templates', { text: `Thanks from ${name}`, videoId: null });
  }
  await h.app.jobs.run('hourly');

  const seen = async (p: typeof ada, app: App) => {
    const read = async (path: string) => { const { status, body } = await p.send(app, 'GET', path); assert.equal(status, 200, path); return body; };
    const [me, channels, topics, saved, niche, rising, drafts, mine, miles, audit, best, live, terms, videos, year, feed, kept, compared] = await Promise.all([
      '/api/me', '/api/channels', '/api/keywords/for-you', '/api/keywords/saved', '/api/settings/niche-keywords', '/api/keywords/rising?scope=niche', '/api/drafts', '/api/optimize/videos', '/api/milestones', '/api/audit', '/api/best-time',
      '/api/live-stats', '/api/keywords/top-search-terms', '/api/videos', '/api/year', '/api/feed', '/api/comments/kept', '/api/competitors'].map(read));
    return {
      me: me.channel.title, channels: titles(channels.channels), topics: topics.topics, ideas: topics.ideas.every((i: any) => i.keyword.startsWith(topics.topics[0])), saved: saved.keywords.map((k: any) => k.keyword), niche: niche.keywords,
      rising: rising.keywords.map((k: any) => k.keyword).filter((k: string) => /ideas$/.test(k)), drafts: drafts.drafts.map((d: any) => d.title), secret: titles(mine.videos).filter((x) => /Secret/.test(x)),
      about: [miles.channel.title, audit.channel.title, feed.latest.video.title.slice(0, 5)], best: best.videos ?? null, exact: live.exact, terms: terms.terms.map((x: any) => x.term), videos: [...new Set(videos.videos.map((v: any) => v.channelTitle))].sort(), year: JSON.stringify(year).includes('Chess'), kept: kept.templates.map((x: any) => x.text),
      compared: compared.channels.map((c: any) => c.title),
    };
  };
  const garden1 = { me: 'Garden Days', channels: ['Garden Days', 'Rake and Hoe'], topics: ['growing tomatoes'], ideas: true, saved: ['garden ideas'], niche: ['garden'], rising: ['garden ideas'], drafts: ['A garden draft'], secret: ['Secret garden'], about: ['Garden Days', 'Garden Days', 'Growi'], exact: true, terms: ['only ' + garden.id], videos: ['Garden Days', 'Rake and Hoe'], year: false, kept: ['Thanks from garden'] };
  const chess1 = { me: 'Chess Lab', channels: ['Chess Lab', 'Rook Ends'], topics: ['chess openings'], ideas: true, saved: ['chess ideas'], niche: ['chess'], rising: ['chess ideas'], drafts: ['A chess draft'], secret: ['Secret gambit'], about: ['Chess Lab', 'Chess Lab', 'Chess'], exact: false, terms: ['only ' + chess.id], videos: ['Chess Lab', 'Rook Ends'], year: true, kept: ['Thanks from chess'] };
  for (const app of [h, second]) {
    const answers = await Promise.all([seen(ada, app), seen(ben, app), seen(ada, app), seen(ben, app)]);
    answers.forEach((answer, i) => assert.partialDeepStrictEqual(answer, i % 2 ? chess1 : garden1));
  }
});

test('nobody can read, change or upload to the channel of somebody else, also when they know its IDs', async (t) => {
  const { h, w, ada, ben } = await both(t);
  const draft = (await ada.as('POST', '/api/drafts', { draft: { title: 'Mine alone', description: '', tags: [] }, plannedAt: null })).body;
  const job = (await ada.as('POST', '/api/ai/chapters', { transcript: '0:00 a\n0:20 b\n0:45 c' })).body.id;
  const template = (await ada.as('POST', '/api/comments/templates', { text: 'Thanks', videoId: null })).body.templates[0].id;
  await ada.as('POST', '/api/channels', { input: '@rakeandhoe' });
  await h.app.store.run("INSERT INTO feed_cards (event, kind, made_at, data, channel_id) VALUES ('milestone:views:100', 'milestone', $1, $2, $3)", [NOW, JSON.stringify({ channel: 'Garden Days', metric: 'views', at: 100, on: '2026-12-19' }), garden.id]);
  await h.app.store.run("INSERT INTO video_versions (video_id, kind, replaced_at, changed, title, description, tags, channel_id) VALUES ('gardenhidde', 'details', $1, '[]', 'Old secret title', '', '[]', $2)", [NOW, garden.id]);
  await h.app.store.run("INSERT INTO idea_runs (id, channel_id, job_id, kind, made_at, settled) VALUES (71, $1, 0, 'daily', $2, 1)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO video_ideas (id, run_id, channel_id, title, angle, why, phrase, type, sources) VALUES (72, 71, $1, 'Secret garden idea', '', '', '', 'long', '[]')", [garden.id]);
  await h.app.store.run("INSERT INTO blueprints (id, channel_id, job_id, kind, about, type, content, version, made_at) VALUES (73, $1, 0, 'own', 'Secret garden plan', 'long', '{}', 1, $2)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO chats (id, channel_id, title, made_at, used_at) VALUES (74, $1, 'Secret garden chat', $2, $2)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO chat_turns (chat_id, question, mode, picks, state, asked_at) VALUES (74, 'Secret garden question', 'regular', '[]', 'asks', $1)", [NOW]);
  await h.app.store.run("INSERT INTO chat_projects (id, channel_id, name, made_at) VALUES (75, $1, 'Secret garden project', $2)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO chat_files (id, channel_id, name, kind, data, cut, made_at) VALUES (76, $1, 'Secret garden file', 'text', 'x', 0, $2)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO coach_skills (id, channel_id, name, description, instructions, is_on, version, changed_at) VALUES (77, $1, 'Secret garden skill', 'x', 'x', 0, 1, $2)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO reviews (id, channel_id, name, made_at, changed_at) VALUES (78, $1, 'Secret garden review', $2, $2)", [garden.id, NOW]);
  await h.app.store.run("INSERT INTO review_versions (id, review_id, number, video_id, made_at) VALUES (79, 78, 1, 'gardenhidde', $1), (80, 78, 2, 'gardenhidde', $1)", [NOW]);
  await h.app.store.run("INSERT INTO review_notes (id, version_id, at_second, text, picture, made_at) VALUES (81, 79, 1, 'Secret garden note', '/9j/', $1)", [NOW]);
  const card = (await ada.get('/api/feed')).cards.find((c: any) => c.kind === 'milestone').id, version = (await ada.get('/api/optimize/videos/gardenhidde/history'));
  assert.match(JSON.stringify(version), /Old secret title/);

  const writes = () => h.calls.filter((c) => (c.init?.method ?? 'GET') !== 'GET' && /googleapis\.com\/(upload|youtube)/.test(c.url)).length, written = writes();
  const file = { name: 'a.mp4', size: 10, type: 'video/mp4', modified: 1 }, now = { title: 'Taken over', description: '', tags: [] };
  for (const [method, path, body] of [
    ['POST', `/api/drafts/${draft.id}`, { seen: draft.version, draft: now, plannedAt: null }], ['DELETE', `/api/drafts/${draft.id}`], ['GET', `/api/drafts/${draft.id}/picture`],
    ['POST', `/api/drafts/${draft.id}/upload`, { seen: draft.version, file, goPublic: 'never' }], ['POST', `/api/drafts/${draft.id}/upload/check`], ['POST', `/api/drafts/${draft.id}/upload/finish`], ['POST', `/api/drafts/${draft.id}/upload/stop`],
    ['POST', `/api/feed/cards/${card}/dismissed`], ['DELETE', `/api/channels/${rake.id}`], ['DELETE', `/api/comments/templates/${template}`], ['GET', '/api/videos/gardenhidde/transcript'],
    ['GET', '/api/optimize/videos/gardenhidde'], ['GET', '/api/optimize/videos/gardenhidde/history/1/picture'], ['POST', '/api/optimize/videos/gardenhidde/publish', { opened: now, wanted: { ...now, title: 'New' } }],
    ['POST', '/api/optimize/videos/gardenhidde/schedule', { opened: before(0), at: before(-DAY) }], ['GET', `/api/ai/jobs/${job}`], ['POST', '/api/ai/ideas/72', { state: 'dismissed' }], ['POST', '/api/ai/ideas', { like: 72 }],
    ['GET', '/api/ai/blueprints/73'], ['DELETE', '/api/ai/blueprints/73'], ['POST', '/api/ai/blueprints/73', { seen: 1, content: { title: '', titles: [], hook: '', outline: '', description: '', tags: [], thumbnail: '' } }], ['POST', '/api/ai/blueprint', { kind: 'idea', id: '72' }],
    ['GET', '/api/ai/chats/74'], ['POST', '/api/ai/chats/74', { text: 'And?' }], ['DELETE', '/api/ai/chats/74'], ['POST', '/api/ai/chats/74/stop', {}], ['POST', '/api/ai/chats/74/again', {}], ['POST', '/api/ai/chats/74/searches', { allowed: true }], ['POST', '/api/ai/chats/74/proposals', { turn: 1, ids: ['x'], what: 'accept' }],
    ['POST', '/api/ai/chats/74/details', { title: 'Taken over' }], ['POST', '/api/ai/chats/74/share', { private: true }], ['DELETE', '/api/ai/chats/74/share'], ['POST', '/api/ai/chat-projects/75', { name: 'Taken over' }], ['DELETE', '/api/ai/chat-projects/75'],
    ['DELETE', '/api/ai/chat-files/76'], ['POST', '/api/ai/chat-skills/77', { on: true }], ['DELETE', '/api/ai/chat-skills/77'], ['POST', '/api/ai/chats', { text: 'Hi', files: [76] }], ['POST', '/api/ai/chats', { text: 'Hi', project: 75 }],
    ['POST', '/api/ai/video-review', { draft: draft.id, file: { seconds: 5, sheets: [{ file: 76, times: [0] }], changes: { every: 1, times: [] } } }], ['POST', '/api/ai/video-review', { video: 'gardenhidde' }],
    ['GET', '/api/reviews/78'], ['POST', '/api/reviews/78', { name: 'Taken over' }], ['DELETE', '/api/reviews/78'], ['POST', '/api/reviews/78/versions', { video: 'gardenhidde' }], ['DELETE', '/api/reviews/78/versions/79'],
    ['POST', '/api/reviews/78/notes', { version: 79, at: 1, text: 'x' }], ['POST', '/api/reviews/78/notes/81', { done: true }], ['DELETE', '/api/reviews/78/notes/81'], ['GET', '/api/reviews/78/notes/81/picture'], ['POST', '/api/reviews/78/share', { days: 7 }], ['DELETE', '/api/reviews/78/share'],
  ] as [string, string, unknown?][]) {
    const { status, body: answer } = await ben.as(method, path, body);
    assert.ok(status >= 400 && status < 500, `${method} ${path}: ${status}`);
    assert.doesNotMatch(JSON.stringify(answer), /Secret garden|Mine alone|Old secret/, path);
  }
  assert.deepEqual((await ben.as('GET', '/api/optimize/videos/gardenhidde/history')).body?.versions ?? [], []);
  assert.equal(writes(), written, 'nothing was sent to YouTube');
  assert.deepEqual(await h.app.store.all('SELECT state FROM chat_turns'), [{ state: 'asks' }]);
  assert.deepEqual([(await ben.get('/api/reviews')).reviews, (await ada.get('/api/reviews')).reviews.map((r: any) => [r.name, r.versions, r.notes, r.open, r.shared])], [[], [['Secret garden review', 2, 1, 1, false]]]);
  const mine = (await ada.get('/api/drafts')).drafts;
  assert.deepEqual([titles(mine), titles((await ada.get('/api/channels')).channels), (await ada.get('/api/comments/kept')).templates.length], [['Mine alone'], ['Garden Days', 'Rake and Hoe'], 1]);

  // Every call with a sign-in used the one of the person who asked.
  await ben.as('DELETE', '/api/analytics/connection');
  assert.deepEqual([(await ben.get('/api/analytics/connection')).connected, (await ada.get('/api/analytics/connection')).connected], [false, true]);
  assert.deepEqual((await ada.get('/api/keywords/top-search-terms')).terms[0].term, 'only ' + garden.id);
  assert.deepEqual(await ben.get('/api/keywords/top-search-terms'), { connected: false });
  assert.equal((await ben.get('/api/me')).channel.title, 'Chess Lab', 'the channel stays, without its private data');
  assert.ok(w.videos.length);
});

test('connecting belongs to the account that started it', async (t) => {
  const { h, w } = await start(t);
  const ada = await person(h, w, ADA), ben = await person(h, w, BEN);
  const begun = await h.raw('/api/analytics/connect', { headers: { cookie: ada.cookie } });
  const state = new URL(begun.headers.get('location')!).searchParams.get('state'), cookie = begun.setCookies[0].split(';')[0];
  const back = await h.raw(`/api/analytics/callback?code=c&state=${state}`, { headers: { cookie: `${ben.cookie}; ${cookie}` } });
  assert.equal(back.status, 400);
  assert.match(await back.text(), /signed in with another account/);
  assert.deepEqual([(await ada.get('/api/me')).channel, (await ben.get('/api/me')).channel], [null, null]);
});

test('several people connecting at the same moment each get their own channel', async (t) => {
  const { h, w } = await start(t);
  const ada = await person(h, w, ADA), ben = await person(h, w, BEN), cleo = await person(h, w, CLEO);
  const begin = async (p: typeof ada) => { const r = await h.raw('/api/analytics/connect', { headers: { cookie: p.cookie } }); return { state: new URL(r.headers.get('location')!).searchParams.get('state'), cookie: `${p.cookie}; ${r.setCookies[0].split(';')[0]}` }; };
  const [a, b, c] = [await begin(ada), await begin(ben), await begin(cleo)];
  const finish = (s: typeof a, channel: FakeChannel) => { w.google.picking = channel; return h.raw(`/api/analytics/callback?code=c&state=${s.state}`, { headers: { cookie: s.cookie } }); };
  assert.equal((await finish(a, garden)).status, 302);
  // The other two come back together, for the same channel.
  assert.deepEqual((await Promise.all([finish(b, chess), finish(c, chess)])).map((r) => r.status), [302, 302]);
  await h.app.settled();
  assert.deepEqual([(await ada.get('/api/me')).channel.title, (await ben.get('/api/me')).channel.title, (await cleo.get('/api/me')).channel.title], ['Garden Days', 'Chess Lab', 'Chess Lab']);
});

test('two emails with the same channel share its data, each with a connection of its own', async (t) => {
  const { h, w, ada } = await both(t);
  w.picks[CLEO] = garden;
  const cleo = await person(h, w, CLEO);
  await ada.as('POST', '/api/drafts', { draft: { title: 'Shared', description: '', tags: [] }, plannedAt: null });
  await ada.get('/api/keywords/top-search-terms');
  await cleo.connect();
  assert.deepEqual(titles((await cleo.get('/api/drafts')).drafts), ['Shared']);
  await h.app.jobs.run('hourly');
  const terms = async (p: typeof ada) => (await p.get('/api/feed')).cards.some((c: any) => c.kind === 'terms');
  assert.deepEqual([await terms(ada), await terms(cleo)], [true, true]);
  const revoked = () => h.calls.filter((c) => c.url.endsWith('/revoke')).length;
  await ada.as('DELETE', '/api/analytics/connection');
  assert.equal(revoked(), 0, 'ending it at Google would end the other one too');
  assert.deepEqual([(await ada.get('/api/analytics/connection')).connected, (await cleo.get('/api/analytics/connection')).connected], [false, true]);
  assert.deepEqual([await terms(ada), await terms(cleo)], [false, true], 'private cards show only with a connection of one\'s own');
  await cleo.as('DELETE', '/api/analytics/connection');
  assert.equal(revoked(), 1);
  assert.doesNotMatch(JSON.stringify(await h.app.store.all('SELECT * FROM keyword_cache')), new RegExp('only ' + garden.id), 'the private data went with the last connection');
});

test('switching to another channel keeps what belongs to each, for that account only', async (t) => {
  const { h, w, ada, ben } = await both(t);
  await ada.as('POST', '/api/channels', { input: '@rakeandhoe' });
  await ada.as('POST', '/api/keywords/saved', { keyword: 'garden ideas' });
  w.picks[ADA] = chess;
  assert.equal((await ada.connect()).back.headers.get('location'), '/#/channel-settings');
  assert.deepEqual([titles((await ada.get('/api/channels')).channels), (await ada.get('/api/keywords/saved')).keywords], [['Chess Lab'], []]);
  await ben.as('POST', '/api/channels', { input: '@rookends' });
  assert.deepEqual(titles((await ada.get('/api/channels')).channels), ['Chess Lab', 'Rook Ends'], 'the same channel as Ben now');
  w.picks[ADA] = garden;
  await ada.connect();
  assert.deepEqual([titles((await ada.get('/api/channels')).channels), (await ada.get('/api/keywords/saved')).keywords.length], [['Garden Days', 'Rake and Hoe'], 1]);
  assert.equal((await ben.get('/api/me')).channel.title, 'Chess Lab');
  assert.ok(h.url);
});

test('removing a competitor takes it from my channel only; its videos go when nobody follows it any more', async (t) => {
  const { h, ada, ben } = await both(t);
  for (const p of [ada, ben]) assert.equal((await p.as('POST', '/api/channels', { input: '@rookends' })).body.status, 'added');
  await h.app.jobs.run('hourly');
  const stored = async () => Number((await h.app.store.get<{ n: number }>('SELECT count(*) AS n FROM videos WHERE channel_id = $1', [rook.id]))!.n);
  assert.equal((await ada.as('DELETE', '/api/channels/' + rook.id)).status, 204);
  assert.deepEqual([titles((await ada.get('/api/channels')).channels), titles((await ben.get('/api/channels')).channels), await stored()], [['Garden Days'], ['Chess Lab', 'Rook Ends'], 6]);
  assert.equal((await ada.as('DELETE', '/api/channels/' + rook.id)).status, 404);
  assert.equal((await ben.as('DELETE', '/api/channels/' + rook.id)).status, 204);
  assert.equal(await stored(), 0);
  assert.equal((await ben.as('DELETE', '/api/channels/' + chess.id)).status, 400, 'my own channel is no competitor');
});

test('somebody else\'s own channel can be my competitor, and stays counted when I remove it', async (t) => {
  const { ada, ben } = await both(t);
  assert.equal((await ada.as('POST', '/api/channels', { input: '@chesslab' })).body.status, 'added');
  assert.deepEqual((await ada.get('/api/channels')).channels.map((c: any) => [c.title, c.isMine]), [['Chess Lab', false], ['Garden Days', true]]);
  assert.equal((await ada.as('DELETE', '/api/channels/' + chess.id)).status, 204);
  assert.ok((await ben.get('/api/videos')).videos.length > 0);
});

test('a channel somebody just connected has its videos, counts, topics, ideas and suggested competitors at once', async (t) => {
  const { h, w } = await start(t);
  const ada = await person(h, w, ADA);
  await ada.connect();
  assert.equal((await ada.get('/api/videos')).videos.length, 6);
  const forYou = await ada.get('/api/keywords/for-you');
  assert.deepEqual([forYou.topics, forYou.custom, forYou.ideas.length > 0], [['growing tomatoes'], false, true]);
  assert.deepEqual(titles((await ada.get('/api/channels')).channels), ['Garden Days'], 'no competitors are built in');
  assert.deepEqual(titles((await ada.get('/api/channels/suggested')).channels), ['Rake and Hoe']);
  assert.ok((await ada.get('/api/keywords/limit')).used <= 10);
});

test('the jobs run for every connected channel; one that fails does not stop the others, and says whose it is', async (t) => {
  const { h, w, ada, ben } = await both(t);
  await ada.as('POST', '/api/channels', { input: '@rakeandhoe' });
  await ben.as('POST', '/api/channels', { input: '@rookends' });
  await h.app.jobs.run('hourly');
  h.clock.advance(HOUR);
  w.videos.push(fakeVideo(rake, before(HOUR), { title: 'Tomato record', views: 8_000, likes: 200 }), fakeVideo(rook, before(HOUR), { title: 'Rook record', views: 9_000, likes: 200 }), fakeVideo(garden, before(HOUR), { title: 'My own hit', views: 9_000, likes: 200 }));
  assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
  assert.deepEqual((h.telegram as { text: string }[]).map((m) => m.text.split('\n').slice(0, 2)).sort(), [['Outlier 8.0x, for Garden Days', 'Tomato record'], ['Outlier 9.0x, for Chess Lab', 'Rook record']]);
  const cards = async (p: typeof ada) => (await p.get('/api/feed')).cards.filter((c: any) => c.kind === 'breakout').map((c: any) => c.video.title);
  assert.deepEqual([await cards(ada), await cards(ben)], [['Tomato record'], ['Rook record']]);

  assert.deepEqual([(await h.app.liveStats.check()).units, (await ada.get('/api/live-stats')).checkedAt, (await ben.get('/api/live-stats')).checkedAt], [4, '2026-12-20T21:00:00.000Z', '2026-12-20T21:00:00.000Z']);

  h.clock.advance(DAY);
  w.google.ended.add(garden.id); // Google ended Ada's connection, and her uploads can't be read
  w.google.down.add(garden.id);
  const daily = await h.app.jobs.run('daily');
  assert.match(daily.detail!, /@gardendays/);
  const listed = await ben.get('/api/optimize/videos');
  assert.deepEqual([listed.updatedAt, titles(listed.videos).includes('Secret gambit')], ['2026-12-21T21:00:00.000Z', true]);
});

test('an email that lost its access is left out of the jobs', async (t) => {
  const pg = await startPostgresServer();
  const { h, w, ada } = await both(t, { env: { ...ENV, DATABASE_URL: pg.url } });
  w.picks[CLEO] = garden;
  const cleo = await person(h, w, CLEO);
  await cleo.connect();
  const { h: later } = await start(t, w, { env: { ...ENV, DATABASE_URL: pg.url, ALLOWED_EMAILS: '' } });
  t.after(pg.close);
  assert.equal((await h.app.liveStats.check()).units, 4);
  later.clock.advance(HOUR);
  assert.equal((await later.app.liveStats.check()).units, 1);
  // Cleo has Ada's channel too, but doesn't count any more: Ada's connection is the last one.
  assert.equal((await ada.send(later, 'DELETE', '/api/analytics/connection')).status, 204);
  assert.equal(later.calls.filter((c) => c.url.endsWith('/revoke')).length, 1);
  later.clock.advance(7 * DAY);
  await later.app.jobs.run('daily');
  assert.doesNotMatch(JSON.stringify(later.telegram), /reconnect/);
});

test('a member manages the own channel like the owner; who may sign in and the AI stay with the owner', async (t) => {
  const { ada, ben } = await both(t);
  assert.equal((await ben.as('POST', '/api/settings/topics', { topics: ['endgames'] })).status, 200);
  assert.deepEqual([(await ben.get('/api/keywords/for-you')).topics, (await ada.get('/api/keywords/for-you')).topics], [['endgames'], ['growing tomatoes']]);
  assert.equal((await ben.as('POST', '/api/keywords/for-you/run')).status, 200);
  for (const [method, path] of [['GET', '/api/team'], ['POST', '/api/ai/topics'], ['GET', '/api/ai/worker'], ['GET', '/api/ai/title-runs'], ['GET', '/api/ai/scripts'], ['DELETE', '/api/ai/scripts/1'], ['DELETE', '/api/ai/styles/1'], ['GET', '/api/ai/comment-scans'], ['POST', '/api/ai/comment-scans'], ['POST', '/api/ai/comment-labels'], ['GET', '/api/ai/comment-replies']]) assert.equal((await ben.as(method, path)).status, 403, path);
});

test('the channel analysis belongs to the channel, and to the owner only', async (t) => {
  const { w, ada, ben } = await both(t), of = async () => (await ada.get('/api/ai/analysis')).lines.map((l: { text: string }) => l.text);
  assert.equal((await ada.as('POST', '/api/ai/analysis/lines', { section: 'positioning', text: 'Tomatoes on small balconies' })).status, 201);
  const [line] = (await ada.get('/api/ai/analysis')).lines;
  for (const [method, path] of [['GET', ''], ['POST', ''], ['POST', '/lines'], ['POST', '/lines/' + line.id]] as const) assert.equal((await ben.as(method, '/api/ai/analysis' + path, { removed: true })).status, 403, path);
  w.picks[ADA] = chess;
  await ada.connect();
  assert.deepEqual([await of(), (await ada.as('POST', '/api/ai/analysis/lines/' + line.id, { removed: true })).status], [[], 404]);
  w.picks[ADA] = garden;
  await ada.connect();
  assert.deepEqual(await of(), ['Tomatoes on small balconies']);
});

test('without sign-in there is the channel connected last here, and none before that', async (t) => {
  const w = world();
  const { h } = await start(t, w, { env: { ...ENV, PUBLIC_URL: undefined, OWNER_EMAIL: undefined, YOUTUBE_OAUTH_CLIENT_ID: 'desk', YOUTUBE_OAUTH_CLIENT_SECRET: 'secret' } });
  assert.deepEqual((await h.get('/api/me')).body, { email: null, role: 'owner', channel: null });
  for (const channel of [garden, chess]) {
    w.google.picking = channel;
    assert.equal((await connectChannel(h)).to.searchParams.get('login_hint'), null);
    await h.app.settled();
    assert.equal((await h.get('/api/me')).body.channel.title, channel.title);
  }
});

test('an app reads for the account that allowed it: its own channel, and with the rights it has on the site', async (t) => {
  const { h, w, ada, ben } = await both(t);
  await h.app.store.run("INSERT INTO idea_runs (id, channel_id, job_id, kind, made_at, settled) VALUES (71, $1, 0, 'daily', $2, 1), (72, $3, 0, 'daily', $2, 1)", [garden.id, NOW, chess.id]);
  await h.app.store.run("INSERT INTO video_ideas (run_id, channel_id, title, angle, why, phrase, type, sources) VALUES (71, $1, 'Secret garden idea', '', '', '', 'long', '[]'), (72, $2, 'Secret chess idea', '', '', '', 'long', '[]')", [garden.id, chess.id]);
  await ada.as('POST', '/api/drafts', { draft: { title: 'Secret garden draft', description: '', tags: [] }, plannedAt: null });
  const cleo = await person(h, w, CLEO); // signed in, without a channel
  const connect = async (cookie: string) => { const app = appClient(h, { cookie }), { access } = await app.connect(); return { names: async () => (await app.rpc(access, 'tools/list')).result.tools.map((x: { name: string }) => x.name) as string[], tool: (name: string, args?: object) => app.tool(access, name, args) }; };
  const [owner, member, none] = [await connect(ada.cookie), await connect(ben.cookie), await connect(cleo.cookie)];

  assert.match(JSON.stringify([await owner.tool('my_videos'), await owner.tool('calendar'), await owner.tool('daily_ideas')]), /Secret garden"[\s\S]*Secret garden draft[\s\S]*Secret garden idea/);
  const own = JSON.stringify([await member.tool('my_videos'), await member.tool('my_analytics'), await member.tool('calendar'), await member.tool('competitors'), await member.tool('channel_audit')]);
  assert.match(own, /Secret gambit/);
  assert.match(own, new RegExp('only ' + chess.id));
  assert.doesNotMatch(own, new RegExp('garden|' + garden.id, 'i'));
  assert.deepEqual(await member.tool('video', { id: 'gardenhidde' }), { failed: true, data: { notAvailable: 'This is no video of the channel or of a channel it follows.' } });

  // The pages with these are the owner's on the site: for a member there are no such tools.
  const more = await owner.names(), fewer = await member.names();
  assert.deepEqual(more.filter((name) => !fewer.includes(name)), ['content_gaps', 'daily_ideas']);
  for (const name of ['content_gaps', 'daily_ideas']) assert.equal((await member.tool(name)).error!.code, -32602);

  for (const name of ['my_videos', 'outliers', 'competitor_growth']) assert.match((await none.tool(name)).data.notAvailable, /No YouTube channel is connected/);
});
