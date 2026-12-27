import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { AUTH_ENV, connectChannel, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { fakeComments, type FakeThread } from './fake-comments.ts';
import { fakeChannel, fakeKeywords, fakeVideo, fakeYouTube, type FakeChannel, type FakeKeywords, type FakeVideo } from './fake-youtube.ts';

const HOUR = 3_600_000, DAY = 24 * HOUR;
const NOW = '2026-12-21T20:00:00.000Z'; // Tuesday, 4 AM in Manila
const before = (ms: number) => new Date(Date.parse(NOW) - ms).toISOString();
const mine = (): FakeChannel => ({ ...fakeChannel(1, '@agentdesk', 'Agent Desk'), subs: 19, views: 900 });

const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const SCOPES = 'https://www.googleapis.com/auth/yt-analytics.readonly https://www.googleapis.com/auth/youtube.force-ssl';
/** `report` answers YouTube Analytics; `known`: channels on YouTube that I don't follow; `fails`: a request that breaks. */
type Options = { report?: (q: URLSearchParams) => unknown; known?: FakeChannel[]; results?: FakeKeywords['results']; threads?: FakeThread[]; fails?: (url: URL) => boolean };

/** An app that follows `channels`; `cards(kind)`: what the Feed shows. */
async function app(t: TestContext, channels: FakeChannel[], videos: FakeVideo[], opts: Options = {}) {
  const all = [...channels, ...(opts.known ?? [])];
  const youtube = fakeYouTube(all, videos), search = fakeKeywords({ channels: all, results: opts.results, uploads: videos }), comments = fakeComments(opts.threads ?? [], channels[0]);
  const h = await startTestApp({
    now: NOW, env: { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' },
    fixtures: (url, init) => {
      if (opts.fails?.(url)) throw new Error('broken');
      if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access', refresh_token: 'refresh', expires_in: 3599, scope: SCOPES };
      if (url.origin + url.pathname === REPORTS) return opts.report?.(url.searchParams);
      if (url.pathname === '/youtube/v3/search' || url.hostname === 'suggestqueries.google.com') return search(url, init);
      return comments(url, init) ?? youtube(url.searchParams.get('mine') ? new URL(url.href.replace('mine=true', 'id=' + channels[0].id)) : url, init);
    },
  });
  t.after(h.close);
  for (const c of channels) await h.send('POST', '/api/channels', { input: c.id });
  const cards = async (kind?: string) => (await h.get('/api/feed')).body.cards.filter((c: any) => !kind || c.kind === kind);
  return { h, cards };
}

/** Six old videos with 1,000 views each, so a new one with 5,000 is a breakout. */
const usual = (channel: FakeChannel) => Array.from({ length: 6 }, (_, i) => fakeVideo(channel, before((40 + i) * DAY), { views: 1_000, likes: 50 }));

test('a breakout video of a competitor makes one card, which leaves after 14 days', async (t) => {
  const rival = fakeChannel(2, '@rival', 'Rival'), me = mine();
  const hit = fakeVideo(rival, before(2 * DAY), { title: 'It took off', views: 5_000, likes: 200 });
  const old = fakeVideo(rival, before(30 * DAY), { views: 9_000, likes: 300 }); // no news any more
  const own = fakeVideo(me, before(2 * DAY), { views: 5_000, likes: 200 });
  const { h, cards } = await app(t, [me, rival], [...usual(rival), hit, old, ...usual(me), own]);
  assert.deepEqual(await cards(), []);

  await h.app.jobs.run('hourly');
  const [card, ...more] = await cards('breakout');
  assert.deepEqual([more.length, card.video.id, card.video.title, card.video.channelTitle, card.video.views, card.video.outlierScore, card.madeAt], [0, hit.id, 'It took off', 'Rival', 5_000, 5, NOW]);

  h.clock.advance(14 * DAY - 1);
  await h.app.jobs.run('hourly');
  assert.equal((await cards('breakout')).length, 1); // the same event makes no second card
  h.clock.advance(1);
  assert.equal((await cards('breakout')).length, 0);
});

test('at most 3 breakout cards a day, the strongest first; the others come the next day', async (t) => {
  const rivals = [2, 3, 4, 5].map((i) => fakeChannel(i, '@rival' + i, 'Rival ' + i));
  const hits = rivals.map((c, i) => fakeVideo(c, before(DAY), { views: 5_000 + 1_000 * i, likes: 200 }));
  const { h, cards } = await app(t, rivals, [...rivals.flatMap(usual), ...hits]);
  await h.app.jobs.run('hourly');
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly');
  assert.deepEqual((await cards()).map((c: any) => c.video.id).sort(), hits.slice(1).map((v) => v.id).sort());
  h.clock.advance(DAY);
  await h.app.jobs.run('hourly');
  assert.deepEqual((await cards())[0].video.id, hits[0].id); // newest first
});

test('a dismissed card stays away, and undo brings it back; a channel I stop tracking takes its cards along', async (t) => {
  const rival = fakeChannel(2, '@rival', 'Rival');
  const { h, cards } = await app(t, [rival], [...usual(rival), fakeVideo(rival, before(DAY), { views: 5_000, likes: 200 })]);
  await h.app.jobs.run('hourly');
  const path = `/api/feed/cards/${(await cards())[0].id}/dismissed`;
  assert.equal((await h.send('POST', path, {})).status, 204);
  await h.app.jobs.run('hourly');
  assert.deepEqual(await cards(), []);
  assert.equal((await h.send('DELETE', path)).status, 204);
  assert.equal((await cards()).length, 1);
  assert.equal((await h.send('POST', '/api/feed/cards/999/dismissed', {})).status, 404);
  await h.send('DELETE', '/api/channels/' + rival.id);
  assert.deepEqual(await cards(), []);
});

const at = (days: number) => new Date(Date.parse(NOW) + days * DAY).toISOString();
/**
 * My channel puts out `earlier` videos, one a day, and then one more on day 10; all are checked every 6 hours. Videos gain
 * `perHour` views an hour, the last one `last`. `until(hours)`: moves on to that age of the last video and gives its card.
 */
async function launches(t: TestContext, opts: { earlier: number; perHour?: number; last: number; short?: boolean }) {
  const me = mine(), videos: FakeVideo[] = [];
  const { h } = await app(t, [me], videos);
  const speed = new Map<string, number>();
  const add = (day: number, perHour: number, over: Partial<FakeVideo> = {}) => { const v = fakeVideo(me, at(day), over); videos.push(v); speed.set(v.id, perHour); return v; };
  for (let i = 0; i < opts.earlier; i++) add(i, opts.perHour ?? 10);
  const last = { video: null as FakeVideo | null };
  const step = async () => {
    const now = h.clock.now().getTime();
    for (const v of videos) v.views = Math.round((speed.get(v.id)! * Math.max(0, now - Date.parse(v.publishedAt))) / HOUR);
    await h.app.jobs.run('hourly');
  };
  const read = async () => (await h.get('/api/feed')).body.latest;
  async function until(hours: number) {
    while (h.clock.now().getTime() < Date.parse(at(10)) + hours * HOUR) {
      await step();
      h.clock.advance(6 * HOUR);
      if (!last.video && h.clock.now().getTime() >= Date.parse(at(10))) last.video = add(10, opts.last, opts.short ? { durationSec: 40 } : {});
    }
    await step();
    return read();
  }
  return { h, until, read, last };
}

for (const [last, verdict, times] of [[20, 'over', 2], [11, 'average', 1.1], [5, 'under', 0.5]] as const) {
  test(`my latest video at ${times} times the usual views of the same age is ${verdict}`, async (t) => {
    const { until, last: added } = await launches(t, { earlier: 6, last });
    const latest = await until(30);
    assert.deepEqual([latest.verdict, latest.times, latest.usual, latest.compared, latest.ageHours, latest.video.views, latest.video.id], [verdict, times, 300, 6, 30, 30 * last, added.video!.id]);
  });
}

test('under 24 hours it is too early to judge my latest video, however well it does', async (t) => {
  const { until } = await launches(t, { earlier: 6, last: 300 });
  const early = await until(18);
  assert.deepEqual([early.verdict, early.readyAt, early.video.views], ['early', at(11), 5_400]);
  assert.equal('times' in early, false);
  assert.equal((await until(24)).verdict, 'over');
});

test('without 5 earlier videos of the same kind, or with hardly any views, my latest video gets no verdict but a reason', async (t) => {
  const few = await (await launches(t, { earlier: 4, last: 20 })).until(30);
  assert.deepEqual([few.verdict, 'times' in few], [null, false]);
  assert.match(few.note, /4 of your earlier long videos .* takes 5/);
  assert.match((await (await launches(t, { earlier: 6, last: 20, short: true })).until(30)).note, /^Too little data: 0 of your earlier Shorts/);
  assert.match((await (await launches(t, { earlier: 6, perHour: 0.1, last: 20 })).until(30)).note, /3 views .* takes 10/);
});

test('a video that is gone from YouTube is not my latest one, and old counts give no verdict', async (t) => {
  const me = mine(), stays = fakeVideo(me, before(3 * DAY), { title: 'Stays', views: 10 }), goes = fakeVideo(me, before(5 * HOUR), { title: 'Goes', views: 10 }), videos = [stays, goes];
  const { h } = await app(t, [me], videos);
  await h.app.jobs.run('hourly');
  const latest = async () => (await h.get('/api/feed')).body.latest;
  assert.deepEqual([(await latest()).video.title, (await latest()).verdict], ['Goes', 'early']);
  h.clock.advance(2 * DAY); // no job ran: nobody knows how it does now
  assert.deepEqual([(await latest()).video.title, (await latest()).verdict], ['Goes', null]);
  assert.match((await latest()).note, /too long ago/);
  videos.pop();
  await h.app.jobs.run('hourly');
  assert.equal((await latest()).video.title, 'Stays');
});

test('without my channel or without a video the Feed says so', async (t) => {
  const { h } = await app(t, [fakeChannel(2, '@rival')], []);
  assert.match((await h.get('/api/feed')).body.latest.note, /Connect your channel in Channel Settings first/);
  const empty = await app(t, [mine()], []);
  assert.deepEqual((await empty.h.get('/api/feed')).body.latest, { video: null, verdict: null, note: 'Your channel has no public video yet.' });
});

/** Runs the daily job once a day for `days` days, `each` changing YouTube's counts before every run. */
async function nights(h: Awaited<ReturnType<typeof app>>['h'], days: number, each: (day: number) => void = () => {}) {
  for (let i = 0; i < days; i++) {
    each(i);
    const run = await h.app.jobs.run('daily');
    assert.equal(run.status, 'ok', run.detail ?? '');
    h.clock.advance(DAY);
  }
}

test('channels that came up in my searches make one card at a time, without the ones I track or dismiss', async (t) => {
  const found = [2, 3, 4].map((i) => fakeChannel(i, '@found' + i, 'Found ' + i)), video = (c: FakeChannel) => fakeVideo(c, before(5 * DAY), { views: 1_000 });
  const results = { 'ai agents': found.flatMap((c) => [video(c), video(c)]), cooking: [] as FakeVideo[] };
  const later = [5, 6, 7].map((i) => fakeChannel(i, '@later' + i, 'Later ' + i));
  results.cooking = later.flatMap((c) => [video(c), video(c)]);
  const { h, cards } = await app(t, [mine()], Object.values(results).flat(), { known: [...found, ...later], results });
  await nights(h, 1);
  assert.deepEqual(await cards('competitors'), []);
  await h.get('/api/keywords?q=ai+agents');
  await nights(h, 1);
  const [card] = await cards('competitors');
  assert.deepEqual(card.channels.map((c: any) => [c.title, c.subscribers, c.tracked, c.why.searches]).sort(), [['Found 2', 2_000, false, ['ai agents']], ['Found 3', 3_000, false, ['ai agents']], ['Found 4', 4_000, false, ['ai agents']]]);

  await h.get('/api/keywords?q=cooking');
  await nights(h, 1);
  assert.equal((await cards('competitors')).length, 1); // the first one is still open
  await h.send('POST', '/api/channels', { input: found[0].id });
  await h.send('POST', '/api/channels/suggested/dismissed', { id: found[1].id });
  assert.deepEqual((await cards('competitors'))[0].channels.map((c: any) => [c.title, c.tracked]).sort(), [['Found 2', true], ['Found 4', false]]);
  await h.send('POST', '/api/channels', { input: found[2].id });
  assert.deepEqual(await cards('competitors'), []); // nothing left to decide
  await nights(h, 1);
  assert.deepEqual((await cards('competitors'))[0].channels.map((c: any) => c.title).sort(), ['Later 5', 'Later 6', 'Later 7']);
});

test('dismissed cards do not use up the suggestions: the next channels follow', async (t) => {
  const found = Array.from({ length: 13 }, (_, i) => fakeChannel(i + 2, '@found' + i, 'Found ' + i)), videos = found.flatMap((c) => [fakeVideo(c, before(5 * DAY)), fakeVideo(c, before(5 * DAY))]);
  const { h, cards } = await app(t, [mine()], videos, { known: found, results: { 'ai agents': videos } });
  await h.get('/api/keywords?q=ai+agents');
  const seen: string[] = [];
  for (let night = 0; night < 4; night++) {
    await nights(h, 1);
    for (const card of await cards('competitors')) {
      seen.push(...card.channels.map((c: any) => c.title));
      await h.send('POST', `/api/feed/cards/${card.id}/dismissed`, {});
    }
  }
  assert.deepEqual([seen.length, new Set(seen).size], [12, 12]); // the 13th waits for two more
});

test('the followed keyword that grew most makes a card once, and slow growth makes none', async (t) => {
  const other = fakeChannel(2, '@other'), old = () => fakeVideo(other, '2026-01-01T00:00:00Z', { views: 10_000 });
  const fast = old(), slow = old();
  const { h, cards } = await app(t, [mine()], [fast, slow], { known: [other], results: { 'claude code': [fast], cooking: [slow] } });
  for (const q of ['claude+code', 'cooking']) await h.get('/api/keywords?q=' + q);
  await nights(h, 8, () => { fast.views += 240; slow.views += 2_400; });
  assert.deepEqual(await cards('keyword'), []); // no count from a week before that one yet
  await nights(h, 2, () => { fast.views += 480; slow.views += 2_640; });
  const [card, ...more] = await cards('keyword');
  assert.deepEqual([more.length, card.keyword, card.vph, card.growth, typeof card.score.overall], [0, 'claude code', 20, 100, 'number']);
  await h.send('POST', `/api/feed/cards/${card.id}/dismissed`, {});
  await nights(h, 1, () => { slow.views += 2_640; }); // now only "cooking" grows, by 10%
  assert.deepEqual(await cards('keyword'), []);
});

const TAGS = Array.from({ length: 10 }, (_, i) => `tag ${i}`), TEXT = 'About AI agents. '.repeat(20);
test('my videos with few tags or a short description make one card a day, and a card goes once the video is fixed', async (t) => {
  const me = mine(), good = fakeVideo(me, before(DAY), { tags: TAGS, description: TEXT });
  const bare = fakeVideo(me, before(2 * DAY), { title: 'Bare' }), short = fakeVideo(me, before(3 * DAY), { title: 'Short', tags: TAGS, description: 'Hi' });
  const videos = [good, bare, short];
  const { h, cards } = await app(t, [me], videos);
  const shown = async () => (await cards('details')).map((c: any) => [c.video.title, c.fixes.map((f: any) => f.text)]);
  await nights(h, 1);
  assert.deepEqual(await shown(), [['Bare', ['No description', 'No tags']]]);
  Object.assign(bare, { tags: TAGS }); // in YouTube Studio
  await nights(h, 1);
  assert.deepEqual(await shown(), [['Short', ['Short description: 2 characters, more than 300 is better']], ['Bare', ['No description']]]);
  Object.assign(bare, { description: TEXT });
  await nights(h, 1);
  assert.deepEqual((await shown()).map(([title]: any) => title), ['Short']);

  // Fixed after last night's look, which is less than a day old: no card from old facts.
  const last = fakeVideo(me, h.clock.now().toISOString(), { title: 'Last' });
  videos.push(last);
  await nights(h, 1);
  await h.send('POST', `/api/feed/cards/${(await cards('details'))[0].id}/dismissed`, {});
  const next = fakeVideo(me, h.clock.now().toISOString(), { title: 'Next' });
  videos.push(next, fakeVideo(me, before(-DAY), { title: 'Other' }));
  await nights(h, 1);
  Object.assign(videos.at(-1)!, { tags: TAGS, description: TEXT });
  h.clock.advance(-10 * 60_000);
  await nights(h, 1);
  assert.equal((await shown()).some(([title]: any) => title === 'Other'), false);
  for (const card of await cards('details')) if (card.video.title !== 'Short') await h.send('POST', `/api/feed/cards/${card.id}/dismissed`, {});

  await connectChannel(h);
  const opened = { title: 'Short', description: 'Hi', tags: TAGS };
  assert.equal((await h.send('POST', `/api/optimize/videos/${short.id}/publish`, { opened, wanted: { ...opened, description: TEXT.trim() } })).body.published, true);
  assert.deepEqual(await shown(), []); // at once
  Object.assign(short, { description: 'Hi' });
  await nights(h, 45);
  assert.deepEqual(await shown(), []); // once per video, however long ago
});

test('from Monday on a recap says what my channel gained in the 7 days before', async (t) => {
  const me = mine();
  const { h, cards } = await app(t, [me], []);
  // Runs on the nights of Dec 22 to Jan 11 in Manila, which are the UTC days Dec 21 to Jan 10.
  await nights(h, 7, () => { me.views += 10; me.subs += 1; });
  assert.deepEqual(await cards('recap'), []); // Monday, Dec 28: no count from 7 days before yet
  await nights(h, 6, () => { me.views += 20; me.subs += 1; });
  assert.deepEqual((await cards('recap')).map((c: any) => [c.from, c.to]), [['2026-12-21', '2026-12-28']]); // so a day later
  await nights(h, 1, () => { me.views += 20; me.subs += 1; me.videos += 2; });
  const [first] = await cards('recap');
  assert.deepEqual([first.from, first.to, first.views, first.subscribers.now, first.uploads.now], ['2026-12-27', '2027-01-03', { now: 140, before: null, change: null }, 7, 2]);
  await nights(h, 7, () => { me.views += 28; });
  const [second, ...more] = await cards('recap');
  assert.deepEqual([more.length, second.views, second.subscribers], [1, { now: 196, before: 140, change: 40 }, { now: 0, before: 7, change: null }]);
});

test('a missed night moves the recap by a day instead of dropping it for the week', async (t) => {
  const me = mine();
  const { h, cards } = await app(t, [me], []);
  await nights(h, 6, () => { me.views += 10; }); // up to the UTC day Dec 26
  h.clock.advance(DAY); // nothing ran on Dec 27, the Sunday the recap would begin with
  me.views += 10;
  await nights(h, 8, () => { me.views += 10; }); // Dec 28 to Jan 4
  assert.deepEqual((await cards('recap')).map((c: any) => [c.from, c.to, c.views.now]), [['2026-12-28', '2027-01-04', 70], ['2026-12-21', '2026-12-28', 70]]);
});

/** YouTube Analytics with search terms and related videos of the last 7 days, and a day-by-day life. */
function analytics(related: [string, number][]) {
  return (q: URLSearchParams) => {
    const names = [...q.get('dimensions')!.split(','), ...q.get('metrics')!.split(',')], answer = (rows: unknown[][]) => ({ columnHeaders: names.map((name) => ({ name })), rows });
    if (q.get('filters') === 'insightTrafficSourceType==RELATED_VIDEO') return answer(related);
    if (q.get('filters') === 'insightTrafficSourceType==YT_SEARCH') return answer([['claude skills', 12, 30], ['ai agents', 4, 6]]);
    if (q.get('dimensions') === 'day') return answer([{ day: '2026-12-15', views: 600, likes: 4, comments: 0, estimatedMinutesWatched: 900, subscribersGained: 19, subscribersLost: 0 }].map((r: any) => names.map((name) => r[name] ?? 0)));
    return answer([]);
  };
}

test('with my Google connection the hourly job makes the cards of YouTube Analytics once a day; they go with the connection', async (t) => {
  const me = { ...mine(), created: '2026-12-01T00:00:00Z' }, other = fakeChannel(2, '@other', 'Other');
  const own = fakeVideo(me, before(10 * DAY), { views: 600 }), next = fakeVideo(other, before(20 * DAY), { title: 'Next to mine' });
  const { h, cards } = await app(t, [me], [own, next], { known: [other], report: analytics([[next.id, 9], [own.id, 5], ['gone0000000', 3]]) });
  await h.app.jobs.run('hourly');
  assert.deepEqual((await cards()).map((c: any) => [c.kind, c.metric, c.at]), [['milestone', 'uploads', 1]]); // public, so without a connection too
  await connectChannel(h);
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly'); // tried already today, but without the connection
  assert.deepEqual((await cards('terms'))[0].terms, [{ term: 'claude skills', views: 12, minutes: 30 }, { term: 'ai agents', views: 4, minutes: 6 }]);
  assert.deepEqual((await cards('related'))[0].videos, [{ id: next.id, title: 'Next to mine', channelTitle: 'Other', thumbnail: `https://i.ytimg.com/${next.id}.jpg`, views: 9 }]);
  assert.deepEqual((await cards('milestone')).map((c: any) => [c.metric, c.at, c.on]).sort(), [['hours', 10, '2026-12-15'], ['subscribers', 10, '2026-12-15'], ['uploads', 1, '2026-12-12'], ['views', 500, '2026-12-15']]);
  const many = (await cards()).length;
  h.clock.advance(DAY);
  await h.app.jobs.run('hourly');
  assert.equal((await cards()).length, many); // the same week, the same milestones

  assert.equal((await h.send('DELETE', '/api/analytics/connection')).status, 204);
  assert.deepEqual((await cards()).map((c: any) => [c.kind, c.metric]).sort(), [['milestone', 'uploads']]);
});

test('a card that fails leaves the job and the other cards alone', async (t) => {
  const me = mine(), rival = fakeChannel(2, '@rival', 'Rival');
  const videos = [fakeVideo(me, before(10 * DAY)), ...usual(rival), fakeVideo(rival, before(DAY), { views: 5_000, likes: 200 })];
  const broken = { on: false };
  const { h, cards } = await app(t, [me, rival], videos, { fails: (url) => broken.on && url.pathname.endsWith('/channels') && url.searchParams.get('id') === me.id }); // how the audit and the milestones ask for my channel
  broken.on = true;
  const hourly = await h.app.jobs.run('hourly');
  assert.equal(hourly.status, 'ok');
  assert.match(hourly.detail!, /^Feed: 1 new card\nFeed, milestones: .*broken/);
  assert.equal((await cards('breakout')).length, 1);
  const daily = await h.app.jobs.run('daily');
  assert.equal(daily.status, 'ok');
  assert.match(daily.detail!, /Feed, missing details: .*broken/);
  assert.deepEqual(h.telegram.filter((m: any) => /failed/.test(m.text)), []);
});

test('comments I did not answer make one card at a time, brought up to date every day; an answer takes them off it', async (t) => {
  const me = mine(), video = fakeVideo(me, before(5 * DAY), { id: 'mineeeeeeee', title: 'Claude Skills', tags: ['a', 'b', 'c', 'd', 'e', 'f'], description: 'x'.repeat(900) });
  const thread = (id: string, text: string, days: number, more: object = {}): FakeThread => ({ id, text, author: '@sam', channelId: 'UCsam', video: video.id, on: me.id, replies: [], at: before(days * DAY).replace('.000Z', 'Z'), ...more });
  const mineToo = { id: 'r', author: me.handle, channelId: me.id, text: 'Yes' };
  const threads = [thread('new', 'Does it work on Windows?', 1), thread('done', 'How?', 1, { replies: [mineToo] }), thread('own', 'Pinned', 1, { channelId: me.id }), thread('nice', 'Nice', 2), thread('old', 'Why?', 20)];
  const { h, cards } = await app(t, [me], [video], { threads });
  await connectChannel(h);
  const daily = async () => { assert.doesNotMatch((await h.app.jobs.run('daily')).detail ?? '', /unanswered/); return (await cards('comments')).map((c: any) => c.waiting.map((w: any) => w.id)); };
  assert.deepEqual(await daily(), [['new', 'nice']]);
  const [card] = await cards('comments');
  assert.deepEqual([card.waiting.map((w: any) => w.asks), card.videos.map((v: any) => [v.id, v.title])], [[true, false], [[video.id, 'Claude Skills']]]);
  assert.doesNotMatch(JSON.stringify(await h.app.store.all('SELECT data FROM feed_cards')), /Windows/, 'what viewers wrote is not kept');

  h.clock.advance(DAY);
  threads.unshift(thread('newer', 'And on a Mac?', 0));
  assert.deepEqual(await daily(), [['newer', 'new', 'nice']], 'the same card');
  assert.equal((await cards('comments'))[0].id, card.id);
  assert.equal((await h.send('POST', '/api/comments/new/reply', { text: 'It does.', seen: [] })).body.posted, true);
  assert.deepEqual((await cards('comments'))[0].waiting.map((w: any) => w.id), ['newer', 'nice']);

  await h.send('POST', `/api/feed/cards/${card.id}/dismissed`, {});
  h.clock.advance(DAY);
  assert.deepEqual(await daily(), [], 'nothing new since');
  threads.unshift(thread('last', 'Hello', -1));
  h.clock.advance(DAY);
  assert.deepEqual(await daily(), [['last']], 'only what is new');
  threads[0].replies.push(mineToo); // answered on YouTube itself
  h.clock.advance(DAY);
  assert.deepEqual(await daily(), []);
});
