import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';
import { connect, ENV, fakeVidiq, vidiqFixture, type FakeState } from './fake-vidiq.ts';

// Replies in the shape vidIQ's tools publish (tools_list.json): no real reply of these tools has been saved yet.
const MINE = 'UCpbgloPu2UqmfGUVGLj4VXQ'; // the channel in fixtures/vidiq/vidiq_user_channels.json
const NOW = '2026-12-20T20:00:00Z'; // noon Pacific
const ONLY_VIDIQ = 'Connect vidIQ in Settings to see this.';
const LIMIT = 'Daily vidIQ credit limit reached.';

async function app(tools: FakeState['tools'] = {}, opts: { now?: string; connected?: boolean; env?: Record<string, string>; google?: (url: URL) => unknown; web?: FakeState['web'] } = {}) {
  const vidiq = fakeVidiq({ tools, web: opts.web ?? {} });
  const channel = fakeChannel(1, '@agentdesk');
  const youtube = fakeYouTube([channel], [fakeVideo(channel, '2026-12-10T00:00:00Z', { id: 'mineeeeeeee', views: 50 })]);
  const h = await startTestApp({
    env: { ...ENV, ...opts.env }, now: opts.now ?? NOW,
    fixtures: async (url, init) => (await vidiq.responder(url, init)) ?? opts.google?.(url) ?? youtube(url, init),
  });
  if (opts.connected !== false) await connect(h, vidiq);
  const calls = (name: string) => vidiq.state.calls.filter((c) => c.name === name).map((c) => c.args);
  return { h, calls, vidiq: vidiq.state };
}

const DAY = 86_400_000;
const dayOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const METRICS = ['views', 'engagedViews', 'estimatedMinutesWatched', 'subscribersGained', 'subscribersLost', 'likes', 'comments', 'shares', 'averageViewPercentage'];
const headers = (dimension: string, metrics: string[]) => [
  { name: dimension, dataType: 'STRING', columnType: 'DIMENSION' }, ...metrics.map((name) => ({ name, dataType: 'INTEGER', columnType: 'METRIC' })),
];
/** Daily rows up to and including `last`: `row(daysBefore)` gives the numbers of one day. */
const daily = (last: string, days: number, row: (daysBefore: number) => number[]) => ({
  channelId: MINE, startDate: '', endDate: '', columnHeaders: headers('day', METRICS),
  rows: Array.from({ length: days }, (_, i) => [dayOf(Date.parse(last) - i * DAY), ...row(i)]),
});

test('analytics compares the last 28 days with the 28 before, ending at the last day YouTube has counted', async (t) => {
  // Counted up to the 18th (YouTube runs about 2 days late): 28 days of 10 views, then older days of 5.
  const { h, calls } = await app({ vidiq_channel_analytics: { structuredContent: daily('2026-12-18', 57, (i) => (i < 28
    ? [10, 8, 20, 2, 1, 3, 1, 0, 50] : [5, 4, 5, 1, 0, 3, 0, 0, 40])) } });
  t.after(h.close);
  const { status, body } = await h.get('/api/my-channel/analytics');
  assert.equal(status, 200);
  assert.equal(body.source, 'vidiq');
  assert.deepEqual([body.channelId, body.start, body.end], [MINE, '2026-11-21', '2026-12-18']);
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
  assert.deepEqual(calls('vidiq_channel_analytics'), [{
    channelId: MINE, startDate: '2026-10-23', endDate: '2026-12-20', dimensions: ['day'], metrics: METRICS, sort: 'day', maxResults: 59,
  }]);
  assert.equal((await h.get('/api/my-channel/analytics?days=3')).status, 400);
});

test('a comparison across 27 August 2026 uses engaged views, because YouTube counts views differently since then', async (t) => {
  // Views doubled on the day of the change, engaged views did not move.
  const { h } = await app({ vidiq_channel_analytics: { structuredContent: daily('2026-09-23', 58, (i) => (i < 28
    ? [20, 10, 20, 0, 0, 0, 0, 0, 50] : [10, 10, 20, 0, 0, 0, 0, 0, 50])) } }, { now: '2026-09-25T20:00:00Z' });
  t.after(h.close);
  const { body } = await h.get('/api/my-channel/analytics?days=28');
  assert.deepEqual([body.current.views, body.previous.views], [560, 280], 'the totals are still YouTube\'s views');
  assert.deepEqual([body.change.views, body.viewsChangeFrom], [0, 'engagedViews']);
  assert.deepEqual([body.change.averageViewDuration, body.change.averageViewPercentage], [null, null], 'averages per view cannot be compared');
});

/** Google's side: the token endpoint and one YouTube Analytics reply. */
const GOOGLE = { YOUTUBE_OAUTH_CLIENT_ID: 'desk-client.apps.googleusercontent.com', YOUTUBE_OAUTH_CLIENT_SECRET: 'desk-secret' };
const REPORTS = 'https://youtubeanalytics.googleapis.com/v2/reports';
const google = (report: unknown) => (url: URL) => {
  if (url.href === 'https://oauth2.googleapis.com/token') return { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3599 };
  return url.origin + url.pathname === REPORTS ? report : undefined;
};
async function connectGoogle(h: Awaited<ReturnType<typeof app>>['h']) {
  const start = await h.raw('/api/analytics/connect');
  const state = new URL(start.headers.get('location')!).searchParams.get('state')!;
  const cookie = start.setCookies.find((c) => c.startsWith('yiq_connect='))!.split(';')[0];
  await h.raw(`/api/analytics/callback?code=google-code&state=${state}`, { headers: { cookie } });
}

test('without vidIQ, analytics come from our own Google connection; without both, the reply says what to connect', async (t) => {
  const { h } = await app({}, { connected: false, env: GOOGLE, google: google(daily('2026-12-18', 56, () => [10, 8, 20, 1, 0, 1, 1, 0, 50])) });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/my-channel/analytics')).body, { source: 'own', channelId: null, notice: ONLY_VIDIQ, current: null, previous: null, change: null, days: [] });

  await connectGoogle(h);
  const { status, body } = await h.get('/api/my-channel/analytics');
  assert.equal(status, 200);
  assert.deepEqual([body.source, body.current.views, body.change.views, body.notice], ['own', 280, 0, undefined]);
  const asked = new URL(h.calls.find((c) => c.url.startsWith(REPORTS))!.url).searchParams;
  assert.deepEqual([asked.get('ids'), asked.get('dimensions'), asked.get('metrics'), asked.get('startDate')], ['channel==MINE', 'day', METRICS.join(','), '2026-10-23']);
});

test('traffic sources are listed by views', async (t) => {
  const { h, calls } = await app({ vidiq_channel_analytics: { structuredContent: {
    channelId: MINE, startDate: '', endDate: '', columnHeaders: headers('insightTrafficSourceType', ['views', 'engagedViews', 'estimatedMinutesWatched']),
    rows: [['YT_SEARCH', 40, 30, 95.5], ['SHORTS', 90, 60, 20]],
  } } });
  t.after(h.close);
  const { body } = await h.get('/api/my-channel/traffic?days=7');
  assert.deepEqual(body, { source: 'vidiq', channelId: MINE, traffic: [
    { from: 'SHORTS', views: 90, engagedViews: 60, minutes: 20 }, { from: 'YT_SEARCH', views: 40, engagedViews: 30, minutes: 95.5 },
  ] });
  assert.deepEqual([calls('vidiq_channel_analytics')[0].startDate, calls('vidiq_channel_analytics')[0].endDate], ['2026-12-14', '2026-12-20']);
});

test('only a channel connected in vidIQ is answered for, and nothing is paid for another one', async (t) => {
  const { h, calls } = await app({ vidiq_channel_analytics: { structuredContent: daily('2026-12-18', 56, () => [1, 1, 1, 0, 0, 0, 0, 0, 1]) } });
  t.after(h.close);
  assert.equal((await h.get('/api/my-channel/analytics?channel=' + MINE)).status, 200);
  const other = await h.get('/api/my-channel/analytics?channel=UC0000000000000000000001');
  assert.deepEqual([other.status, other.body.error], [400, "This channel isn't connected to vidIQ."]);
  assert.equal(calls('vidiq_channel_analytics').length, 1);

  const none = await app({ vidiq_user_channels: { structuredContent: { channels: [], authenticatedAs: 'owner@example.com' } } });
  t.after(none.h.close);
  assert.equal((await none.h.get('/api/my-channel/analytics')).status, 400);
});

// The reply's shape is real (GET api.vidiq.com/youtube/channels/top-search-terms, 2026-12-20); the terms are made up.
const TERMS = '/youtube/channels/top-search-terms';
const terms = (data: [string, number, number][]) => ({ columns: ['search', 'views', 'watch time'], data, cached: true });

test("Top Search Terms are vidIQ's own list: every row, in vidIQ's order, for no credits, kept an hour", async (t) => {
  const { h, calls, vidiq } = await app({}, { web: { [TERMS]: terms([['claude code', 12, 30], ['agents', 4, 9], ['n8n', 7, 8], ['hooks', 2, 1]]) } });
  t.after(h.close);
  const { status, body } = await h.get('/api/keywords/top-search-terms?days=7');
  assert.equal(status, 200);
  assert.deepEqual(body, { connected: true, source: 'vidiq', days: 7, terms: [
    { term: 'claude code', views: 12, minutes: 30 }, { term: 'agents', views: 4, minutes: 9 }, { term: 'n8n', views: 7, minutes: 8 }, { term: 'hooks', views: 2, minutes: 1 },
  ] });
  // The same dates as vidIQ's page on 2026-12-20: 2026-12-13 to 2026-12-20.
  assert.deepEqual(vidiq.webCalls.map((c) => c.url), [`${TERMS}?yt_channel_id=${MINE}&start=2026-12-13&end=2026-12-20`]);

  h.clock.advance(50 * 60_000);
  await h.get('/api/keywords/top-search-terms?days=7');
  assert.equal(vidiq.webCalls.length, 1);
  h.clock.advance(20 * 60_000);
  await h.get('/api/keywords/top-search-terms?days=7');
  assert.equal(vidiq.webCalls.length, 2);
  assert.deepEqual(calls('vidiq_channel_analytics'), []);
});

const upload = (videoId: string, over: object = {}) => ({
  videoId, title: 'Video ' + videoId, tags: ['ai'], privacyStatus: 'public', uploadStatus: 'processed', publishedAt: '2026-12-10T00:00:00Z', scheduledPublishAt: null,
  videoType: 'long', duration: 'PT10M', thumbnailUrl: 'https://i.ytimg.com/x.jpg', viewCount: 50, likeCount: 2, commentCount: null,
  scheduledStartTime: null, actualStartTime: null, actualEndTime: null, concurrentViewers: null, ...over,
});

test('my videos include private, unlisted and scheduled ones, newest first, 50 per paid page', async (t) => {
  const { h, calls } = await app({ vidiq_user_videos: ({ pageToken }: { pageToken?: string }) => ({ structuredContent: pageToken
    ? { channelId: MINE, videos: [upload('ccccccccccc', { videoType: 'short' })], nextPageToken: null }
    : { channelId: MINE, videos: [upload('aaaaaaaaaaa', { privacyStatus: 'private', scheduledPublishAt: '2026-12-25T00:00:00Z' }), upload('bbbbbbbbbbb')], nextPageToken: 'p2' } }) });
  t.after(h.close);
  const { status, body } = await h.get('/api/my-channel/videos');
  assert.equal(status, 200);
  assert.deepEqual([body.source, body.nextPageToken, body.videos.length], ['vidiq', 'p2', 2]);
  assert.deepEqual(body.videos[0], {
    id: 'aaaaaaaaaaa', title: 'Video aaaaaaaaaaa', tags: ['ai'], privacy: 'private', scheduledAt: '2026-12-25T00:00:00Z', publishedAt: '2026-12-10T00:00:00Z',
    type: 'long', thumbnail: 'https://i.ytimg.com/x.jpg', views: 50, likes: 2, comments: null,
  });
  const second = (await h.get('/api/my-channel/videos?pageToken=p2')).body;
  assert.deepEqual([second.videos[0].type, second.nextPageToken], ['short', null]);
  assert.deepEqual(calls('vidiq_user_videos'), [{ channelId: MINE, limit: 50, order: 'newest' }, { channelId: MINE, limit: 50, order: 'newest', pageToken: 'p2' }]);
});

test('without vidIQ my videos are the public ones youtubeIQ tracks', async (t) => {
  const { h } = await app({}, { connected: false });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@agentdesk' });
  await h.app.jobs.run('hourly');
  const { body } = await h.get('/api/my-channel/videos');
  assert.deepEqual([body.source, body.videos.length, body.nextPageToken], ['own', 1, null]);
  assert.deepEqual([body.videos[0].id, body.videos[0].privacy, body.videos[0].type, body.videos[0].views], ['mineeeeeeee', 'public', 'long', 50]);
  assert.equal(body.notice, "vidIQ not connected: numbers are youtubeIQ's own");
});

test('comments of my channel come newest first with their replies, one paid page at a time; one video can be asked for', async (t) => {
  const thread = { commentId: 'c1', videoId: 'aaaaaaaaaaa', videoTitle: 'A', topComment: { author: '@fan', text: 'Which tool?', likeCount: 1, byChannelOwner: false },
    replyCount: 1, replies: [{ author: '@agentdesklab', text: 'Claude', likeCount: 0, byChannelOwner: true }] };
  const { h, calls } = await app({ vidiq_video_comments: { structuredContent: { comments: [thread], nextPageToken: 'n2' } } });
  t.after(h.close);
  const { body } = await h.get('/api/my-channel/comments');
  assert.deepEqual(body, { source: 'vidiq', comments: [thread], nextPageToken: 'n2' });
  await h.get('/api/my-channel/comments'); // reused
  await h.get('/api/my-channel/comments?pageToken=n2');
  await h.get('/api/my-channel/comments?video=https://youtu.be/aaaaaaaaaaa&order=relevance');
  assert.deepEqual(calls('vidiq_video_comments'), [
    { channelId: MINE, order: 'time', maxResult: 100 }, { channelId: MINE, order: 'time', maxResult: 100, pageToken: 'n2' },
    { videoId: 'aaaaaaaaaaa', order: 'relevance', maxResult: 100 },
  ]);
  h.clock.advance(61 * 60_000);
  await h.get('/api/my-channel/comments');
  assert.equal(calls('vidiq_video_comments').length, 4, 'asked again after an hour');
  assert.equal((await h.get('/api/my-channel/comments?order=likes')).status, 400);
});

test('the view curve shows how fast my videos usually get views', async (t) => {
  const trends = [{ minutesSincePublication: 60, views: { min: 1, max: 90, avg: 20, median: 12, perc30: 5, perc70: 30 } }];
  const { h, calls } = await app({ vidiq_channel_performance_trends: { structuredContent: { channelId: MINE, trends } } });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/my-channel/curve')).body, { source: 'vidiq', curve: trends });
  assert.deepEqual(calls('vidiq_channel_performance_trends'), [{ channelId: MINE }]);
});

const BEST = { timezoneOffset: '+08:00', dayOrder: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'],
  hourlyActivity: Array.from({ length: 7 }, () => Array(24).fill(1)), bestThreeHourWindows: [{ day: 'Friday', startHour: 18, endHour: 21, activityCount: 9 }] };

test('best times to post and the channels my audience follows are kept 24 hours', async (t) => {
  const topChannels = [{ channelId: 'UC1', title: 'Other', thumbnailUrl: null, channelSubscriberCount: 10, audienceSubscriberCount: 3, audienceSubscriberHistory: [] }];
  const { h, calls } = await app({ vidiq_subscriber_insights: { structuredContent: { channelId: MINE, period: '30_days', growthUpdatedAt: null, topChannels, bestTimeToPost: BEST, notes: ['Sampled.'] } } });
  t.after(h.close);
  for (let i = 0; i < 2; i++) {
    const { body } = await h.get('/api/my-channel/audience?timezone=' + encodeURIComponent('+08:00'));
    assert.deepEqual(body, { source: 'vidiq', status: 'ready', bestTimeToPost: BEST, topChannels, notes: ['Sampled.'] });
  }
  assert.deepEqual(calls('vidiq_subscriber_insights'), [{ channelId: MINE, timezoneOffset: '+08:00' }]);
  assert.equal((await h.app.vidiq.spend()).used, 5);
  assert.equal((await h.get('/api/my-channel/audience?timezone=Manila')).status, 400);
});

test('an audience report vidIQ is still making costs nothing and is asked for again', async (t) => {
  let ready = false;
  const { h } = await app({ vidiq_subscriber_insights: () => ({ structuredContent: ready
    ? { channelId: MINE, period: '30_days', topChannels: [], bestTimeToPost: BEST }
    : { channelId: MINE, period: '30_days', reportStatus: 'pending', nextAction: 'retry_later', message: 'Your report is being made.' } }) });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/my-channel/audience')).body, { source: 'vidiq', status: 'pending', bestTimeToPost: null, topChannels: [], notes: ['Your report is being made.'] });
  assert.equal((await h.app.vidiq.spend()).used, 0);
  ready = true;
  assert.equal((await h.get('/api/my-channel/audience')).body.status, 'ready');
  assert.equal((await h.app.vidiq.spend()).used, 5);
});

const START = { structuredContent: { mcpJobId: 'job-1', status: 'inprogress', message: 'Poll it.' } };
const job = (status: string, result: unknown = null, refunded = false, message: string | null = null) =>
  ({ structuredContent: { mcpJobId: 'job-1', toolName: 'vidiq_comment_insights', status, result, refunded, message } });

test('comment insights run as one paid vidIQ job: pending first, then the result, kept 24 hours', async (t) => {
  let done = false;
  const result = { requests: [{ theme: 'Show the prompts', threads: 4 }], notes: ['Read it so.'] };
  const { h, calls } = await app({ vidiq_comment_insights: START, vidiq_job_poll: () => (done ? job('completed', result) : job('inprogress')) });
  t.after(h.close);
  const url = '/api/comment-insights?niche=ai+agents';
  assert.deepEqual((await h.get(url)).body, { source: 'vidiq', status: 'pending', insights: null });
  assert.equal((await h.get(url)).body.status, 'pending');
  done = true;
  for (let i = 0; i < 2; i++) assert.deepEqual((await h.get(url)).body, { source: 'vidiq', status: 'ready', insights: result });
  assert.deepEqual(calls('vidiq_comment_insights'), [{ mode: 'discover', niche: 'ai agents' }]);
  assert.equal(calls('vidiq_job_poll').length, 3, 'a finished job is not asked for again');
  assert.equal((await h.app.vidiq.spend()).used, 5);

  await h.get(url + '&idea=build+an+agent+in+a+day');
  assert.deepEqual(calls('vidiq_comment_insights')[1], { mode: 'validate', niche: 'ai agents', idea: 'build an agent in a day' });
  assert.equal((await h.get('/api/comment-insights')).status, 400);
});

test('a failed insights job says why, gives the credits back and can be started again', async (t) => {
  const { h, calls } = await app({ vidiq_comment_insights: START, vidiq_job_poll: job('failed', null, true, 'No channels match this niche.') });
  t.after(h.close);
  const failed = await h.get('/api/comment-insights?niche=zzz');
  assert.deepEqual([failed.status, failed.body.error], [502, 'vidIQ: No channels match this niche.']);
  assert.equal((await h.app.vidiq.spend()).used, 0);
  await h.get('/api/comment-insights?niche=zzz');
  assert.equal(calls('vidiq_comment_insights').length, 2);
});

test('a transcript comes as timed lines', async (t) => {
  const { h, calls } = await app({ vidiq_video_transcript: { structuredContent: { videoId: 'aaaaaaaaaaa', language: 'en', transcription: '[0:00] Hi there\n[1:05] Second line\ngoes on\n[1:02:03] Late' } } });
  t.after(h.close);
  const { body } = await h.get('/api/videos/aaaaaaaaaaa/transcript');
  assert.deepEqual(body, { source: 'vidiq', language: 'en', lines: [{ at: 0, text: 'Hi there' }, { at: 65, text: 'Second line goes on' }, { at: 3723, text: 'Late' }] });
  assert.deepEqual(calls('vidiq_video_transcript'), [{ videoId: 'aaaaaaaaaaa' }]);
});

test('without vidIQ, what only vidIQ has says so', async (t) => {
  const { h } = await app({}, { connected: false });
  t.after(h.close);
  const own = { source: 'own', notice: ONLY_VIDIQ };
  const get = async (path: string) => (await h.get(path)).body;
  assert.deepEqual(await get('/api/my-channel/comments'), { ...own, comments: [], nextPageToken: null });
  assert.deepEqual(await get('/api/my-channel/curve'), { ...own, curve: [] });
  assert.deepEqual(await get('/api/my-channel/audience'), { ...own, status: 'unavailable', bestTimeToPost: null, topChannels: [], notes: [] });
  assert.deepEqual(await get('/api/comment-insights?niche=ai'), { ...own, status: 'unavailable', insights: null });
  assert.deepEqual(await get('/api/videos/aaaaaaaaaaa/transcript'), { ...own, language: null, lines: [] });
});

test('at the daily limit nothing more is bought', async (t) => {
  const { h, calls } = await app();
  t.after(h.close);
  await h.send('POST', '/api/settings/vidiq-limit', { limit: 0 });
  for (const path of ['/api/my-channel/videos', '/api/my-channel/audience', '/api/comment-insights?niche=ai']) {
    const { status, body } = await h.get(path);
    assert.deepEqual([status, body.error], [502, LIMIT], path);
  }
  assert.deepEqual([...calls('vidiq_user_videos'), ...calls('vidiq_subscriber_insights'), ...calls('vidiq_comment_insights')], []);
});

test('a channel with no views yet gets empty days and no percentages, not an error', async (t) => {
  const { columnHeaders } = daily('2026-12-18', 0, () => []);
  const { h } = await app({}, { connected: false, env: GOOGLE, google: google({ columnHeaders }) }); // YouTube leaves out "rows" without data
  t.after(h.close);
  await connectGoogle(h);
  const { status, body } = await h.get('/api/my-channel/analytics?days=7');
  assert.deepEqual([status, body.end, body.current.views, body.current.averageViewDuration, body.change.views, body.days], [200, '2026-12-17', 0, null, null, []]);
});

test('when vidIQ lets no server read Top Search Terms, they come from Google; without Google the reason shows', async (t) => {
  const blocked = () => new Response('<title>Attention Required! | Cloudflare</title>', { status: 403, headers: { 'content-type': 'text/html' } });
  const { h } = await app({}, { web: { [TERMS]: blocked }, env: GOOGLE, google: google({ columnHeaders: [], rows: [['from google', 5, 1]] }) });
  t.after(h.close);
  const refused = await h.get('/api/keywords/top-search-terms?days=7');
  assert.deepEqual([refused.status, refused.body.error], [502, 'vidIQ answered 403. Try again later.']);
  await connectGoogle(h);
  assert.equal((await h.get('/api/keywords/top-search-terms?days=7')).body.terms[0].term, 'from google');
});

test('a web page read with an ended sign-in gets a fresh one and asks once more', async (t) => {
  const { h, vidiq } = await app({}, { web: { [TERMS]: terms([['claude code', 12, 30]]) } });
  t.after(h.close);
  await h.get('/api/vidiq'); // the channel list is read before the sign-in ends
  vidiq.access.clear();
  assert.equal((await h.get('/api/keywords/top-search-terms?days=7')).body.terms.length, 1);
  assert.deepEqual(vidiq.webCalls.map((c) => c.auth), ['access-1', 'access-2']);
});

test('when vidIQ asks for a fresh sign-in, the page read gets one and asks once more', async (t) => {
  let asked = 0;
  const reply = () => Response.json(terms([['claude code', 12, 30]]), { headers: asked++ ? {} : { 'x-vidiq-auth-refresh-required': 'true' } });
  const { h, vidiq } = await app({}, { web: { [TERMS]: reply } });
  t.after(h.close);
  assert.equal((await h.get('/api/keywords/top-search-terms?days=7')).status, 200);
  assert.deepEqual(vidiq.webCalls.map((c) => c.auth), ['access-1', 'access-2']);
});

test('without a channel at vidIQ and without Google, Top Search Terms say what to connect', async (t) => {
  const { h } = await app({ vidiq_user_channels: { structuredContent: { channels: [], authenticatedAs: 'owner@example.com' } } });
  t.after(h.close);
  const { status, body } = await h.get('/api/keywords/top-search-terms?days=7');
  assert.deepEqual([status, body.error], [400, 'No YouTube channel is connected to vidIQ. Connect it in Channel Settings.']);
});
