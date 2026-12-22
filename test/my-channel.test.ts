import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, TEST_ENV } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-20T20:00:00Z'; // noon Pacific
const ENV = { ...TEST_ENV, YOUTUBE_OAUTH_CLIENT_ID: 'desk-client.apps.googleusercontent.com', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' };
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const channel = fakeChannel(1, '@agentdesk');

/** An app whose Google connection answers every YouTube Analytics report with `report`. */
async function app(t: { after: (fn: () => unknown) => void }, report?: unknown, opts: { now?: string; connected?: boolean; comments?: (q: URLSearchParams) => unknown; videos?: FakeVideo[] } = {}) {
  const youtube = fakeYouTube([channel], opts.videos ?? [fakeVideo(channel, '2026-12-10T00:00:00Z', { id: 'mineeeeeeee', views: 50 })]);
  const google = { revoked: false };
  const h = await startTestApp({
    env: ENV, now: opts.now ?? NOW,
    fixtures: (url, init) => {
      if (url.href === 'https://oauth2.googleapis.com/token') {
        return google.revoked ? Response.json({ error: 'invalid_grant' }, { status: 400 }) : { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3599 };
      }
      if (url.pathname === '/youtube/v3/commentThreads') return opts.comments?.(url.searchParams);
      return url.origin + url.pathname === REPORTS ? (typeof report === 'function' ? report() : report) : youtube(url, init);
    },
  });
  t.after(h.close);
  if (opts.connected !== false) {
    const start = await h.raw('/api/analytics/connect');
    const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
    const cookie = start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0];
    await h.raw(`/api/analytics/callback?code=google-code&state=${state}`, { headers: { cookie } });
  }
  const asked = () => new URL(h.calls.findLast((c) => c.url.startsWith(REPORTS))!.url).searchParams;
  return { h, asked, google };
}

const DAY = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const METRICS = ['views', 'engagedViews', 'estimatedMinutesWatched', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares', 'averageViewPercentage'];
const headers = (dimension: string, metrics: string[]) => [
  { name: dimension, dataType: 'STRING', columnType: 'DIMENSION' }, ...metrics.map((name) => ({ name, dataType: 'INTEGER', columnType: 'METRIC' })),
];
/** Daily rows up to and including `last`: `row(daysBefore)` gives the numbers of one day. */
const daily = (last: string, days: number, row: (daysBefore: number) => number[]) => ({
  columnHeaders: headers('day', METRICS), rows: Array.from({ length: days }, (_, i) => [dayOf(Date.parse(last) - i * DAY), ...row(i)]),
});

test('analytics compares the last 28 days with the 28 before, ending at the last day YouTube has counted', async (t) => {
  // Counted up to the 18th (YouTube runs about 2 days late): 28 days of 10 views, then older days of 5.
  const { h, asked } = await app(t, daily('2026-12-18', 57, (i) => (i < 28 ? [10, 8, 20, 2, 1, 3, 1, 0, 50] : [5, 4, 5, 1, 0, 3, 0, 0, 40])));
  const { status, body } = await h.get('/api/my-channel/analytics');
  assert.deepEqual([status, body.connected, body.start, body.end], [200, true, '2026-11-21', '2026-12-18']);
  assert.deepEqual(body.current, {
    views: 280, engagedViews: 224, minutes: 560, subscribersGained: 56, subscribersLost: 28, likes: 84, comments: 28, shares: 0,
    averageViewDuration: 120, averageViewPercentage: 50,
  });
  assert.equal(body.previous.views, 140);
  assert.deepEqual(body.change, {
    views: 100, engagedViews: 100, minutes: 300, subscribersGained: 100, subscribersLost: null, likes: 0, comments: null, shares: null,
    averageViewDuration: 100, averageViewPercentage: 25,
  });
  assert.equal(body.viewsChangeFrom, 'views');
  assert.equal(body.days.length, 28);
  assert.deepEqual([body.days[0].day, body.days[27].day], ['2026-11-21', '2026-12-18']);
  assert.deepEqual(Object.fromEntries(asked()), {
    ids: 'channel==MINE', startDate: '2026-10-23', endDate: '2026-12-20', dimensions: 'day', metrics: METRICS.join(','), sort: 'day', maxResults: '59',
  });
  assert.equal((await h.get('/api/my-channel/analytics?days=3')).status, 400);
});

test('a comparison across 27 August 2026 uses engaged views, because YouTube counts views differently since then', async (t) => {
  // Views doubled on the day of the change, engaged views did not move.
  const { h } = await app(t, daily('2026-09-23', 58, (i) => (i < 28 ? [20, 10, 20, 0, 0, 0, 0, 0, 50] : [10, 10, 20, 0, 0, 0, 0, 0, 50])), { now: '2026-09-25T20:00:00Z' });
  const { body } = await h.get('/api/my-channel/analytics?days=28');
  assert.deepEqual([body.current.views, body.previous.views], [560, 280], 'the totals are still YouTube\'s views');
  assert.deepEqual([body.change.views, body.viewsChangeFrom], [0, 'engagedViews']);
  assert.deepEqual([body.change.averageViewDuration, body.change.averageViewPercentage], [null, null], 'averages per view cannot be compared');
});

test('a channel with no views yet gets empty days and no percentages, not an error', async (t) => {
  const { h } = await app(t, { columnHeaders: headers('day', METRICS) }); // YouTube leaves out "rows" without data
  const { status, body } = await h.get('/api/my-channel/analytics?days=7');
  assert.deepEqual([status, body.end, body.current.views, body.current.averageViewDuration, body.change.views, body.days], [200, '2026-12-17', 0, null, null, []]);
});

test('traffic sources are listed by views', async (t) => {
  const { h, asked } = await app(t, {
    columnHeaders: headers('insightTrafficSourceType', ['views', 'engagedViews', 'estimatedMinutesWatched']), rows: [['YT_SEARCH', 40, 30, 95.5], ['SHORTS', 90, 60, 20]],
  });
  assert.deepEqual((await h.get('/api/my-channel/traffic?days=7')).body, { connected: true, traffic: [
    { from: 'SHORTS', views: 90, engagedViews: 60, minutes: 20 }, { from: 'YT_SEARCH', views: 40, engagedViews: 30, minutes: 95.5 },
  ] });
  assert.deepEqual([asked().get('startDate'), asked().get('endDate')], ['2026-12-14', '2026-12-20']);
});

test('without a Google connection, or when Google ended it, the reply says so instead of showing zeros', async (t) => {
  const none = await app(t, undefined, { connected: false });
  for (const path of ['analytics', 'traffic', 'video-numbers', 'curve?video=mineeeeeeee']) assert.deepEqual((await none.h.get('/api/my-channel/' + path)).body, { connected: false });
  assert.deepEqual((await none.h.get('/api/analytics/connection')).body, { connected: false });

  const ended = await app(t);
  assert.deepEqual((await ended.h.get('/api/analytics/connection')).body, { connected: true, connectedAt: '2026-12-20T20:00:00.000Z' });
  ended.google.revoked = true;
  ended.h.clock.advance(2 * 3_600_000); // past the access token's hour
  for (const path of ['analytics', 'traffic', 'video-numbers', 'curve?video=mineeeeeeee']) {
    assert.deepEqual((await ended.h.get('/api/my-channel/' + path)).body, { connected: false, reconnect: true }, path);
  }
  assert.deepEqual((await ended.h.get('/api/analytics/connection')).body, { connected: false, reconnect: true });
});

test('each video has its own YouTube Analytics numbers, most views first, with the title of the ones we follow', async (t) => {
  const metrics = ['views', 'engagedViews', 'estimatedMinutesWatched', 'averageViewDuration', 'averageViewPercentage', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares'];
  const { h, asked } = await app(t, { columnHeaders: headers('video', metrics), rows: [
    ['otherrrrrrr', 5, 4, 2, 24, 40, 0, 0, 1, 0, 0], ['mineeeeeeee', 40, 30, 95.5, 143, 23.9, 3, 1, 6, 2, 1],
  ] });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  await h.app.jobs.run('hourly');
  const { status, body } = await h.get('/api/my-channel/video-numbers?days=28');
  assert.deepEqual([status, body.connected, body.videos.map((v: any) => [v.id, v.title])], [200, true, [['mineeeeeeee', (await h.get('/api/videos/mineeeeeeee')).body.title], ['otherrrrrrr', null]]]);
  assert.match(body.missing, /without a title are private or deleted/);
  const { title, thumbnail, publishedAt, ...numbers } = body.videos[0];
  assert.deepEqual(numbers, {
    id: 'mineeeeeeee', views: 40, engagedViews: 30, minutes: 95.5, averageViewDuration: 143, averageViewPercentage: 23.9,
    subscribersGained: 3, subscribersLost: 1, likes: 6, comments: 2, shares: 1,
  });
  assert.deepEqual(Object.fromEntries(asked()), {
    ids: 'channel==MINE', startDate: '2026-11-23', endDate: '2026-12-20', dimensions: 'video', metrics: metrics.join(','), sort: '-views', maxResults: '200',
  });
});

test("video numbers name my public videos without following the channel, and still come when YouTube's units are used up", async (t) => {
  const { h } = await app(t, { columnHeaders: headers('video', ['views']), rows: [['mineeeeeeee', 40]] });
  const named = (await h.get('/api/my-channel/video-numbers')).body;
  assert.deepEqual([named.videos[0].publishedAt, named.missing], ['2026-12-10T00:00:00Z', null]);
  await h.app.quota.charge(10_000 - (await h.app.quota.status()).used);
  const { status, body } = await h.get('/api/my-channel/video-numbers');
  assert.deepEqual([status, body.videos[0].views, body.videos[0].title], [200, 40, null]);
  assert.match(body.missing, /units are used up/);
});

test('the retention curve says how many viewers are left at each point of one video', async (t) => {
  const { h, asked } = await app(t, { columnHeaders: headers('elapsedVideoTimeRatio', ['audienceWatchRatio', 'relativeRetentionPerformance']), rows: [[0.02, 0.8, 0.6], [0.01, 1.2, 0.55]] });
  assert.deepEqual((await h.get('/api/my-channel/curve?video=https://youtu.be/mineeeeeeee')).body, {
    connected: true, points: [{ at: 0.01, watching: 1.2, comparedToOthers: 0.55 }, { at: 0.02, watching: 0.8, comparedToOthers: 0.6 }],
  });
  assert.deepEqual([asked().get('filters'), asked().get('dimensions'), asked().get('metrics'), asked().get('endDate')],
    ['video==mineeeeeeee', 'elapsedVideoTimeRatio', 'audienceWatchRatio,relativeRetentionPerformance', '2026-12-20']);
  assert.equal((await h.get('/api/my-channel/curve')).status, 400);
});

test('a video without a retention curve says why instead of showing an empty one', async (t) => {
  const { h } = await app(t, { columnHeaders: headers('elapsedVideoTimeRatio', ['audienceWatchRatio', 'relativeRetentionPerformance']) });
  const { body } = await h.get('/api/my-channel/curve?video=mineeeeeeee');
  assert.deepEqual(body.points, []);
  assert.match(body.notice, /too few views/);
});

test("Google's own words are shown when it refuses a report for another reason than the API being off", async (t) => {
  const { h } = await app(t, () => Response.json({ error: { code: 403, message: 'Forbidden' } }, { status: 403 }));
  const { status, body } = await h.get('/api/my-channel/curve?video=mineeeeeeee');
  assert.deepEqual([status, body.error], [502, 'YouTube Analytics refused: Forbidden']);
});

test('my public videos come from YouTube, newest first, 50 at a time, and the page is told what is missing', async (t) => {
  const videos = Array.from({ length: 51 }, (_, i) => fakeVideo(channel, new Date(Date.parse('2026-10-01T00:00:00Z') + i * DAY).toISOString(), { id: `mine${String(i).padStart(7, '0')}`, views: i, tags: ['ai'] }));
  videos.push(fakeVideo(channel, '2026-12-24T00:00:00Z', { id: 'premiereeee', upcoming: true }));
  const { h } = await app(t, undefined, { connected: false, videos });
  const first = (await h.get('/api/my-channel/videos')).body;
  assert.deepEqual([first.videos.length, first.videos[0].id, first.videos[0].views, first.videos[0].type, first.videos[0].tags], [49, 'mine0000050', 50, 'long', ['ai']]);
  assert.match(first.missing, /Private, unlisted and scheduled videos/);
  const second = (await h.get('/api/my-channel/videos?pageToken=' + first.nextPageToken)).body;
  assert.deepEqual([second.videos.map((v: any) => v.id), second.nextPageToken], [['mine0000001', 'mine0000000'], null]);
  assert.equal((await h.get('/api/quota')).body.used, 6, 'the channel, its uploads and the videos: 3 units a page until the channel is followed');
});

/** A comment as YouTube's API sends it. */
const comment = (id: string, text: string, extra: object = {}) => ({ id, snippet: {
  videoId: 'mineeeeeeee', textDisplay: text, authorDisplayName: '@viewer', authorProfileImageUrl: 'https://yt3.example/v.jpg', authorChannelId: { value: 'UCviewer' },
  likeCount: 2, publishedAt: '2026-12-19T10:00:00Z', updatedAt: '2026-12-19T10:00:00Z', ...extra,
} });

test("my channel's comments come with their replies; one video's can be sorted by relevance", async (t) => {
  const asked: Record<string, string>[] = [];
  const { h } = await app(t, undefined, { connected: false, comments: (q) => {
    asked.push(Object.fromEntries(q));
    return { nextPageToken: 'more', items: [{ id: 't1', snippet: { videoId: 'mineeeeeeee', totalReplyCount: 7, topLevelComment: comment('t1', 'How do I start?') },
      replies: { comments: [comment('t1.a', 'Like this', { authorChannelId: { value: channel.id }, updatedAt: '2026-12-19T12:00:00Z' })] } }] };
  } });
  const viewer = { author: '@viewer', authorImage: 'https://yt3.example/v.jpg', likes: 2, publishedAt: '2026-12-19T10:00:00Z' };
  assert.deepEqual((await h.get('/api/my-channel/comments')).body, { nextPageToken: 'more', comments: [{
    id: 't1', videoId: 'mineeeeeeee', text: 'How do I start?', ...viewer, authorChannelId: 'UCviewer', edited: false, replyCount: 7,
    replies: [{ id: 't1.a', videoId: 'mineeeeeeee', text: 'Like this', ...viewer, authorChannelId: channel.id, edited: true }],
  }] });
  await h.get('/api/my-channel/comments?video=mineeeeeeee&order=relevance&pageToken=more');
  const common = { part: 'snippet,replies', maxResults: '100', textFormat: 'plainText', key: 'test-youtube-key' };
  assert.deepEqual(asked, [
    { ...common, allThreadsRelatedToChannelId: channel.id, order: 'time' }, { ...common, videoId: 'mineeeeeeee', order: 'relevance', pageToken: 'more' },
  ]);
  for (const wrong of ['order=best', 'order=relevance', 'video=nope']) assert.equal((await h.get('/api/my-channel/comments?' + wrong)).status, 400, wrong);
});

test('a video with comments turned off says so; an unknown one is not found', async (t) => {
  const refuse = { status: 403, reason: 'commentsDisabled' };
  const { h } = await app(t, undefined, { connected: false, comments: () => Response.json({ error: { message: 'no', errors: [{ reason: refuse.reason }] } }, { status: refuse.status }) });
  assert.deepEqual((await h.get('/api/my-channel/comments?video=mineeeeeeee')).body, { comments: [], nextPageToken: null, notice: 'Comments are turned off here.' });
  Object.assign(refuse, { status: 404, reason: 'videoNotFound' });
  assert.equal((await h.get('/api/my-channel/comments?video=mineeeeeeee')).status, 404);
});

test("a video's captions say which permission they need", async (t) => {
  const { h } = await app(t);
  const { status, body } = await h.get('/api/videos/mineeeeeeee/transcript');
  assert.deepEqual([status, body.lines], [200, null]);
  assert.match(body.missing, /wider Google permission/);
});

test('the best time to post is our own estimate from hourly view gains, in my time zone', async (t) => {
  // Three videos get 100 views an hour from 19:00 to 22:00 in Manila (11:00 to 14:00 UTC), and 10 in every other hour.
  const videos = [1, 2, 3].map((n) => fakeVideo(channel, '2026-12-20T18:00:00Z', { id: `mine000000${n}` }));
  const { h } = await app(t, undefined, { connected: false, videos });
  const audience = async (q = '?timezone=Asia/Manila') => (await h.get('/api/my-channel/audience' + q)).body;
  assert.match((await audience()).note, /add your channel on Competitors/);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  await h.app.jobs.run('hourly');
  const hours = async (count: number) => {
    for (let i = 0; i < count; i++) {
      const hour = h.clock.now().getUTCHours();
      h.clock.advance(3_600_000);
      for (const v of videos) v.views += hour >= 11 && hour < 14 ? 100 : 10;
      await h.app.jobs.run('hourly');
    }
  };
  await hours(30);
  const early = await audience();
  assert.deepEqual([early.estimate, early.status, early.bestHour, early.hours], [true, 'too-little-data', null, []]);
  assert.match(early.note, /Too little data/);

  await hours(66);
  const ready = await audience();
  assert.deepEqual([ready.estimate, ready.status, ready.timezone, ready.bestHour, ready.hours.length], [true, 'ready', 'Asia/Manila', 19, 24]);
  // A day brings 510 views, 21.25 an hour: 100 is 4.7 times that, 10 is 0.5 times.
  assert.deepEqual([18, 19, 21, 22].map((hour) => ready.hours[hour]), [{ hour: 18, activity: 0.5 }, { hour: 19, activity: 4.7 }, { hour: 21, activity: 4.7 }, { hour: 22, activity: 0.5 }]);
  assert.match(ready.note, /Our own estimate/);
  assert.equal((await audience('')).bestHour, 11, 'UTC when no time zone is given');
  assert.equal((await h.get('/api/my-channel/audience?timezone=Mars/Base')).status, 400);
});

test('an audience that is as busy at every hour gets no best hour, also while the videos slow down with age', async (t) => {
  const videos = [1, 2, 3].map((n) => fakeVideo(channel, '2026-12-20T19:00:00Z', { id: `mine000000${n}` }));
  const { h } = await app(t, undefined, { connected: false, videos });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  await h.app.jobs.run('hourly');
  for (let age = 1; age <= 96; age++) {
    h.clock.advance(3_600_000);
    for (const v of videos) v.views += Math.round(20_000 / age);
    await h.app.jobs.run('hourly');
  }
  const { status, bestHour, hours, note } = (await h.get('/api/my-channel/audience')).body;
  assert.deepEqual([status, bestHour, hours.length], ['no-clear-hour', null, 24]);
  assert.ok(hours.every((x: any) => x.activity >= 0.9 && x.activity <= 1.1), JSON.stringify(hours));
  assert.match(note, /No hour stands out/);
});

test('checks hours apart are not used for the best time to post', async (t) => {
  const videos = [1, 2, 3].map((n) => fakeVideo(channel, '2026-12-20T18:00:00Z', { id: `mine000000${n}` }));
  const { h } = await app(t, undefined, { connected: false, videos });
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  for (let i = 0; i < 20; i++) {
    await h.app.jobs.run('hourly');
    h.clock.advance(8 * 3_600_000);
    for (const v of videos) v.views += 1000;
  }
  const { status, basis } = (await h.get('/api/my-channel/audience')).body;
  assert.deepEqual([status, basis], ['too-little-data', { videos: 0, views: 0, hours: 0 }]);
});
