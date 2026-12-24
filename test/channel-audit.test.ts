import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z', DAY = 86_400_000;
const AUDIT = '/api/audit', REFRESH = AUDIT + '/refresh';
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
const mine: FakeChannel = { ...fakeChannel(1, '@agentdesk', 'Agent Desk'), subs: 1000 };
const other: FakeChannel = { ...fakeChannel(2, '@other', 'Other'), subs: 1000 };
const daysAgo = (days: number) => new Date(Date.parse(NOW) - days * DAY).toISOString();

const TAGS = Array.from({ length: 10 }, (_, i) => `tag ${i}`);
const TEXT = 'About AI agents. '.repeat(20) + '\n0:00 Start\n1:00 Middle\n5:00 End';
/** A video that passes every check, with 2% engagement. */
const good = (channel: FakeChannel, days: number, extra: Partial<FakeVideo> = {}) =>
  fakeVideo(channel, daysAgo(days), { title: '10 Claude Skills You Need Today', description: TEXT, tags: TAGS, views: 100, likes: 1, comments: 1, ...extra });
/** One good video a week for 10 weeks, the last one 2 days ago. */
const weekly = (channel: FakeChannel) => Array.from({ length: 10 }, (_, i) => good(channel, 2 + 7 * i));

type Report = (q: URLSearchParams) => unknown;
async function app(t: TestContext, videos: FakeVideo[], opts: { report?: Report; google?: { ended?: boolean }; channels?: FakeChannel[] } = {}) {
  const youtube = fakeYouTube(opts.channels ?? [mine, other], videos);
  const h = await startTestApp({
    env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' }, now: NOW,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') {
        return opts.google?.ended ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      }
      if (url.origin + url.pathname === REPORTS) return opts.report?.(url.searchParams);
      return youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + mine.id)) : url, init);
    },
  });
  t.after(h.close);
  return h;
}
type App = Awaited<ReturnType<typeof app>>;
const used = async (h: App) => (await h.app.quota.status()).used;
const category = (body: any, key: string) => body.categories.find((c: any) => c.key === key);
const points = (body: any) => Object.fromEntries(body.categories.map((c: any) => [c.key, c.points]));

/** YouTube Analytics with 28 days of numbers up to 18 December and other ones for the 28 days before. */
const NOW_FROM = '2026-11-21';
function reports(over: { [dimension: string]: Report } = {}): Report {
  const answer = (names: string[], rows: unknown[][]) => ({ columnHeaders: names.map((name) => ({ name })), rows });
  return (q) => {
    const by = q.get('dimensions') ?? 'none', now = q.get('startDate') === NOW_FROM;
    if (over[by]) return over[by](q);
    if (by === 'day') {
      return answer(['day', ...q.get('metrics')!.split(',')], Array.from({ length: 56 }, (_, i) => [
        new Date(Date.parse('2026-12-18') - i * DAY).toISOString().slice(0, 10), ...(i < 28 ? [10, 8, 20, 2, 1, 3, 1, 0, 50] : [5, 4, 5, 1, 0, 3, 0, 0, 40]),
      ]));
    }
    if (by === 'insightTrafficSourceType') return answer([by, 'views'], now ? [['YT_SEARCH', 200], ['END_SCREEN', 30], ['SHORTS', 50]] : [['YT_SEARCH', 100], ['END_SCREEN', 20], ['PLAYLIST', 20]]);
    if (by === 'insightTrafficSourceDetail') return answer([by, 'views'], now ? [['claude skills', 90], ['ai agents', 30]] : [['claude skills', 60]]);
    if (by === 'video') return answer([by, 'views', 'averageViewPercentage'], []);
    if (by === 'none') return answer(['cardImpressions', 'cardClicks'], [now ? [400, 24] : [200, 12]]);
    return undefined;
  };
}

test('each category gives its points, the number they came from and its rule; the score is their share', async (t) => {
  const h = await app(t, weekly(mine));
  const { status, body } = await h.get(AUDIT);
  assert.equal(status, 200);
  assert.deepEqual(body.categories.map((c: any) => [c.key, c.points, c.of]), [
    ['consistency', 20, 20], ['seo', 20, 20], ['engagement', 17, 25], ['viewsPerSubscriber', 20, 20], ['recency', 15, 15],
  ]);
  assert.match(category(body, 'consistency').number, /8 of the last 8 weeks/);
  assert.match(category(body, 'seo').number, /40 of 40 checks.*10 newest/);
  assert.match(category(body, 'engagement').number, /^2%.*20 likes and comments.*1,000 views/);
  assert.match(category(body, 'viewsPerSubscriber').number, /^10%.*100 views.*1,000 subscribers/);
  assert.match(category(body, 'recency').number, /2 days ago/);
  assert.ok(body.categories.every((c: any) => c.rule.length > 20 && c.note === null));
  assert.deepEqual([body.score, body.wins, body.videos], [92, [], []]);
  assert.deepEqual([body.channel.title, body.channel.subscribers, body.channel.isMine, body.channel.lastVideoAt], ['Agent Desk', 1000, true, new Date(daysAgo(2)).toISOString()]);
});

test('weaker numbers give fewer points', async (t) => {
  const h = await app(t, [good(mine, 20, { likes: 0 }), good(mine, 22, { likes: 0 }), good(mine, 36, { views: 40, likes: 0, comments: 0 })]);
  const { body } = await h.get(AUDIT);
  assert.match(category(body, 'consistency').number, /3 of the last 6 weeks/, 'only weeks since the first video count');
  assert.match(category(body, 'recency').number, /20 days ago/);
  assert.deepEqual(points(body), { consistency: 10, seo: 20, engagement: 7, viewsPerSubscriber: 20, recency: 6 }); // 3/6, 0.83% of 3%, 10%, 15 to 30 days
});

test('too little data says so and is left out of the score, never shown as 0', async (t) => {
  const small = { ...mine, subs: 19 };
  const h = await app(t, [good(small, 12, { views: 60 }), good(small, 20, { views: 70 })], { channels: [small] });
  const { body } = await h.get(AUDIT);
  assert.deepEqual(points(body), { consistency: null, seo: 20, engagement: 25, viewsPerSubscriber: null, recency: 11 });
  assert.match(category(body, 'consistency').note, /Too little data.*20 days ago.*28 days/);
  assert.match(category(body, 'viewsPerSubscriber').note, /Too little data.*19 subscribers.*100/);
  assert.deepEqual([category(body, 'consistency').number, category(body, 'viewsPerSubscriber').number], [null, null]);
  assert.equal(body.score, 93); // 56 of the 60 points that can be judged
  assert.match(body.scoreNote, /3 of 5 categories.*can't be judged/);

  const quiet = await app(t, [good(small, 12, { views: 9 })], { channels: [small] });
  const few = (await quiet.get(AUDIT)).body;
  assert.deepEqual([few.score, points(few).engagement], [null, null]);
  assert.match(category(few, 'engagement').note, /Too little data: 9 views.*100/);
  assert.match(few.scoreNote, /Too little data/);
});

test('a channel without public videos, or with hidden subscribers and likes, gets words instead of numbers', async (t) => {
  const none = (await (await app(t, [good(mine, 3, { privacy: 'private' })])).get(AUDIT)).body;
  assert.deepEqual([none.score, none.channel.lastVideoAt, none.videos, Object.values(points(none)).filter((p) => p !== null)], [null, null, [], []]);
  assert.ok(none.categories.every((c: any) => /no public video/i.test(c.note)));
  const hidden = (await (await app(t, weekly(mine).map((v) => ({ ...v, likes: null })))).get(AUDIT)).body;
  assert.match(category(hidden, 'engagement').note, /likes.*hidden/i);
});

test('quick wins say what to do first and what it brings; videos list what to improve', async (t) => {
  const videos = weekly(mine);
  Object.assign(videos[0], { tags: ['one', 'two'], description: 'Short.' });
  Object.assign(videos[1], { tags: [] });
  Object.assign(videos[2], { durationSec: 60, description: 'About AI agents. '.repeat(20) }); // a Short needs no chapters
  const { body } = await (await app(t, videos)).get(AUDIT);
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.fixes.map((f: any) => f.kind)]), [[videos[0].id, ['description', 'tags', 'chapters']], [videos[1].id, ['tags']]]);
  assert.match(body.videos[0].fixes[0].text, /6 characters/);
  assert.match(body.videos[0].fixes[1].text, /2 tags/);
  assert.match(body.videos[1].fixes[0].text, /No tags/);
  assert.deepEqual(body.wins.map((w: any) => [w.kind, w.gain]), [['tags', 1], ['description', 1], ['chapters', 1]]); // 2, 1 and 1 of 39 checks, of 20 points
  assert.match(body.wins[0].text, /tags.*2 of the 10 newest/);
});

test('an old last upload is a quick win', async (t) => {
  const { body } = await (await app(t, weekly(mine).slice(2))).get(AUDIT); // the last one 16 days ago
  assert.deepEqual([body.wins[0].kind, body.wins[0].gain], ['recency', 9]);
  assert.match(body.wins[0].text, /Publish a video.*16 days ago/);
});

test('the last 28 days against the 28 before: numbers, traffic, search terms and cards, and end screens as far as Google tells', async (t) => {
  const h = await app(t, weekly(mine), { report: reports() });
  await connectChannel(h);
  const { last28 } = (await h.get(AUDIT)).body;
  assert.equal(last28.notice, null);
  assert.deepEqual([last28.connected, last28.start, last28.end, last28.beforeStart, last28.beforeEnd], [true, '2026-11-21', '2026-12-18', '2026-10-24', '2026-11-20']);
  assert.deepEqual(last28.numbers, {
    views: { now: 280, before: 140, change: 100 }, minutes: { now: 560, before: 140, change: 300 },
    subscribersGained: { now: 56, before: 28, change: 100 }, subscribersLost: { now: 28, before: 0, change: null },
    averageViewPercentage: { now: 50, before: 40, change: 25 }, averageViewDuration: { now: 120, before: 60, change: 100 },
  });
  assert.deepEqual(last28.traffic.rows, [
    { name: 'YT_SEARCH', now: 200, before: 100, change: 100 }, { name: 'SHORTS', now: 50, before: null, change: null },
    { name: 'END_SCREEN', now: 30, before: 20, change: 50 }, { name: 'PLAYLIST', now: null, before: 20, change: null },
  ]);
  assert.deepEqual(last28.searches.rows, [{ name: 'claude skills', now: 90, before: 60, change: 50 }, { name: 'ai agents', now: 30, before: null, change: null }]);
  assert.deepEqual(last28.cards, { shown: { now: 400, before: 200, change: 100 }, clicks: { now: 24, before: 12, change: 100 } });
  assert.deepEqual(last28.endScreens.views, { now: 30, before: 20, change: 50 });
  assert.match(last28.endScreens.note, /don't offer.*clicks/);
  const asked = h.calls.filter((c) => c.url.startsWith(REPORTS)).map((c) => new URL(c.url).searchParams);
  assert.equal(asked.filter((q) => q.get('startDate') === '2026-10-24' && q.get('endDate') === '2026-11-20').length, 3, 'traffic, searches and cards of the 28 days before');
  assert.equal(asked.find((q) => q.get('metrics')?.startsWith('card'))?.has('dimensions'), false);
});

test('28 days without views, or nothing before them, say so instead of showing 0', async (t) => {
  const empty = () => ({ columnHeaders: [] });
  const none = await app(t, weekly(mine), { report: empty });
  await connectChannel(none);
  const first = (await none.get(AUDIT)).body.last28;
  assert.equal(first.numbers, null);
  assert.match(first.notice, /no views/i);

  const fresh = reports();
  const h = await app(t, [good(mine, 10)], { report: (q) => {
    const answer = fresh(q) as { rows: unknown[][] };
    if (q.get('dimensions') === 'day') answer.rows = answer.rows.slice(0, 10);
    else if (q.get('startDate') !== NOW_FROM) answer.rows = [];
    if (!q.has('dimensions')) answer.rows = [[0, 0]];
    return answer;
  } });
  await connectChannel(h);
  const { last28 } = (await h.get(AUDIT)).body;
  assert.deepEqual(last28.numbers.views, { now: 100, before: null, change: null });
  assert.match(last28.notice, /nothing to compare/i);
  assert.deepEqual(last28.cards, { shown: { now: null, before: null, change: null }, clicks: { now: null, before: null, change: null } });
});

test('when my first video came out during the 28 days before, the page is told they were not full', async (t) => {
  const h = await app(t, weekly(mine).slice(0, 6), { report: reports() }); // the first one 37 days ago, on 13 November
  await connectChannel(h);
  assert.match((await h.get(AUDIT)).body.last28.notice, /first video came out on 2026-11-13.*not full/);
});

test('small numbers get no percentage', async (t) => {
  const usual = reports();
  const h = await app(t, weekly(mine), { report: (q) => (q.get('dimensions') === 'insightTrafficSourceType'
    ? { columnHeaders: [{ name: 'insightTrafficSourceType' }, { name: 'views' }], rows: [['YT_SEARCH', q.get('startDate') === NOW_FROM ? 9 : 2]] } : usual(q)) });
  await connectChannel(h);
  assert.deepEqual((await h.get(AUDIT)).body.last28.traffic.rows, [{ name: 'YT_SEARCH', now: 9, before: 2, change: null }]);
});

test("one report Google refuses says so and leaves the others; it isn't kept", async (t) => {
  let refuse = true;
  const usual = reports();
  const h = await app(t, weekly(mine), { report: (q) => (refuse && !q.has('dimensions') ? Response.json({ error: { message: 'The query is not supported.' } }, { status: 400 }) : usual(q)) });
  await connectChannel(h);
  const { last28 } = (await h.get(AUDIT)).body;
  assert.match(last28.cards.error, /YouTube Analytics/);
  assert.equal(last28.traffic.rows.length, 4);
  refuse = false;
  assert.equal((await h.get(AUDIT)).body.last28.cards.clicks.now, 24);
});

test('a video watched much less far than my others of its kind is on the list; too few videos to compare says so', async (t) => {
  const videos = weekly(mine);
  const watched = (share: (i: number) => number, views = 60) => reports({ video: () => ({
    columnHeaders: ['video', 'views', 'averageViewPercentage'].map((name) => ({ name })), rows: videos.map((v, i) => [v.id, views, share(i)]),
  }) });
  const h = await app(t, videos, { report: watched((i) => (i === 3 ? 20 : 40)) });
  await connectChannel(h);
  const { body } = await h.get(AUDIT);
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.fixes.map((f: any) => f.kind)]), [[videos[3].id, ['retention']]]);
  assert.match(body.videos[0].fixes[0].text, /20%.*40%/);
  assert.equal(body.retentionNote, null);

  const few = await app(t, videos, { report: watched((i) => (i === 3 ? 20 : 40), 5) });
  await connectChannel(few);
  const thin = (await few.get(AUDIT)).body;
  assert.deepEqual(thin.videos, []);
  assert.match(thin.retentionNote, /Too little data/);
});

test("any public channel can be checked by handle, link or ID, with what only its owner can see named as missing", async (t) => {
  const h = await app(t, [...weekly(mine), ...weekly(other).slice(0, 5)], { report: reports() });
  await connectChannel(h);
  for (const channel of ['@other', 'https://www.youtube.com/@Other', other.id]) {
    const { status, body } = await h.get(`${AUDIT}?channel=${encodeURIComponent(channel)}`);
    assert.deepEqual([status, body.channel.title, body.channel.isMine, body.last28, body.categories.length], [200, 'Other', false, null, 5], channel);
    assert.match(body.missing, /watch time.*retention.*traffic sources.*search terms.*end screens?.*cards?/i);
  }
  const own = (await h.get(`${AUDIT}?channel=${mine.id}`)).body;
  assert.deepEqual([own.channel.isMine, own.last28.connected, own.missing], [true, true, null]);
  assert.equal((await h.get(AUDIT + '?channel=@nobody')).status, 404);
  assert.equal((await h.get(AUDIT + '?channel=' + encodeURIComponent('two words'))).status, 400);
});

test('a busy channel is judged by the weeks its 50 newest videos cover', async (t) => {
  const { body } = await (await app(t, Array.from({ length: 60 }, (_, i) => good(other, i / 3)))).get(AUDIT + '?channel=@other');
  assert.match(category(body, 'consistency').number, /3 of the last 3 weeks.*50 newest/);
  assert.equal(points(body).consistency, 20);
});

test('it costs 3 units, is free again for a day, and Refresh reads it anew', async (t) => {
  const videos = weekly(mine), h = await app(t, videos);
  const first = (await h.get(AUDIT)).body;
  assert.deepEqual([await used(h), first.units], [3, 3]);
  videos[0].tags = [];
  h.clock.advance(3_600_000);
  assert.deepEqual((await h.get(AUDIT)).body.videos, []);
  assert.equal(await used(h), 3);
  const { status, body } = await h.send('POST', REFRESH, {});
  assert.deepEqual([status, body.videos.length, await used(h)], [200, 1, 6]);
  assert.deepEqual((await h.get(AUDIT)).body, body);
});

test('a change published from the drawer shows in the audit at once', async (t) => {
  const videos = weekly(mine);
  videos[0].tags = [];
  const h = await app(t, videos, { report: reports() });
  await connectChannel(h);
  assert.equal((await h.get(AUDIT)).body.videos.length, 1);
  const { title, description, tags } = (await h.get('/api/optimize/videos/' + videos[0].id)).body;
  const sent = await h.send('POST', `/api/optimize/videos/${videos[0].id}/publish`, { opened: { title, description, tags }, wanted: { title, description, tags: TAGS } });
  assert.deepEqual([sent.status, sent.body.published], [200, true]);
  assert.deepEqual((await h.get(AUDIT)).body.videos, []);
});

test('without a connection, or once Google ended it or I removed it, the audit has the public part and says why', async (t) => {
  const google: { ended?: boolean } = {}, h = await app(t, weekly(mine), { report: reports(), google });
  const before = (await h.get(AUDIT)).body;
  assert.deepEqual([before.score, before.last28], [92, { connected: false }]);
  assert.match(before.retentionNote, /connect/i);
  await connectChannel(h);
  assert.equal((await h.get(AUDIT)).body.last28.connected, true);
  google.ended = true;
  h.clock.advance(2 * 3_600_000);
  const ended = (await h.send('POST', REFRESH, {})).body;
  assert.deepEqual([ended.score, ended.last28], [92, { connected: false, reconnect: true }]);
  await h.send('DELETE', '/api/analytics/connection');
  assert.deepEqual((await h.get(AUDIT)).body.last28, { connected: false });
  assert.ok(!JSON.stringify(await h.app.store.all('SELECT * FROM keyword_cache')).includes('claude skills'));
});

test('members can open and refresh the audit', async (t) => {
  const google = fakeGoogle({ email: 'member@gmail.com' }), youtube = fakeYouTube([mine], weekly(mine));
  const h = await startTestApp({ env: AUTH_ENV, now: NOW, fixtures: (url, init) => google(url) ?? youtube(url, init) });
  t.after(h.close);
  const headers = { cookie: sessionCookie(await signIn(h))!, 'content-type': 'application/json' };
  assert.equal((await h.raw(AUDIT, { headers })).status, 200);
  assert.equal((await h.raw(REFRESH, { method: 'POST', headers, body: '{}' })).status, 200);
});

test("when Google can't be reached at all, the public part still comes", async (t) => {
  const h = await app(t, weekly(mine), { report: () => { throw new TypeError('fetch failed'); } });
  await connectChannel(h);
  const { status, body } = await h.get(AUDIT);
  assert.deepEqual([status, body.score, body.last28.connected], [200, 92, true]);
  assert.match(body.last28.error, /could not be reached/);
});

test('low retention names the kind of video it could not be checked for', async (t) => {
  const videos = weekly(mine).map((v, i) => (i < 3 ? { ...v, durationSec: 60 } : v));
  const h = await app(t, videos, { report: reports({ video: () => ({
    columnHeaders: ['video', 'views', 'averageViewPercentage'].map((name) => ({ name })), rows: videos.map((v, i) => [v.id, i < 3 ? 5 : 60, 40]),
  }) }) });
  await connectChannel(h);
  assert.match((await h.get(AUDIT)).body.retentionNote, /Too little data.*Shorts/);
});

test('hidden likes and comments that are off are named next to the engagement rate', async (t) => {
  const videos = weekly(mine);
  videos[0].likes = null;
  Object.assign(videos[1], { comments: null });
  const { number } = category((await (await app(t, videos)).get(AUDIT)).body, 'engagement');
  assert.match(number, /900 views/);
  assert.match(number, /1 of the 10 newest videos hides its likes/);
  assert.match(number, /1 has comments turned off/);
});

test('a channel read by its handle is free by its link and ID too, also for forgetting my own', async (t) => {
  const h = await app(t, [...weekly(mine), ...weekly(other)]);
  await h.get(AUDIT + '?channel=@other');
  await h.get(`${AUDIT}?channel=https://www.youtube.com/channel/${other.id}`);
  assert.equal(await used(h), 3);
});

test('a tiny share is not rounded to 0%', async (t) => {
  const big = { ...other, subs: 1_000_000 };
  const { body } = await (await app(t, weekly(big), { channels: [big] })).get(AUDIT + '?channel=@other');
  assert.match(category(body, 'viewsPerSubscriber').number, /^less than 0\.1%/);
});
