import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';
import { connect, ENV, fakeVidiq, vidiqFixture, type FakeState } from './fake-vidiq.ts';

// vidIQ's own numbers of one of its videos (2026-12-20), read from the free calls its extension makes on the watch page,
// in the shape the tools publish (tools_list.json). The panel showed: engagement 2.7%, outlier 7.1x, VPH 18.2,
// "Thumbnail change, Jan 13, 2026, VPH up 44%".
const ID = 'oTsIa7hxnzc';
const PUBLISHED = '2025-12-22T13:45:10Z';
const NOW = '2026-12-20T06:20:00Z';
const channel = fakeChannel(1, '@vidiq');

async function app(tools: FakeState['tools'] = {}, opts: { now?: string; connected?: boolean } = {}) {
  const vidiq = fakeVidiq({ tools: {
    vidiq_video_stats: vidiqFixture('vidiq_video_stats'), vidiq_video_change_history: vidiqFixture('vidiq_video_change_history'),
    vidiq_get_videos_by_ids: vidiqFixture('vidiq_get_videos_by_ids'), ...tools,
  } });
  const youtube = fakeYouTube([channel], [fakeVideo(channel, PUBLISHED, { id: ID, views: 222_774 })]);
  const h = await startTestApp({ env: ENV, now: opts.now ?? NOW, fixtures: async (url, init) => (await vidiq.responder(url, init)) ?? youtube(url, init) });
  if (opts.connected !== false) await connect(h, vidiq);
  const calls = (name: string) => vidiq.state.calls.filter((c) => c.name === name).map((c) => c.args);
  return { h, calls };
}

test('the "All" chart shows vidIQ\'s views and VPH since the video was published', async (t) => {
  const { h, calls } = await app();
  t.after(h.close);
  const { status, body } = await h.get(`/api/videos/${ID}/history?period=all`);
  assert.equal(status, 200);
  assert.equal(body.source, 'vidiq');
  assert.equal(body.granularity, 'daily');
  assert.equal(body.points.length, 364);
  assert.deepEqual(body.points.at(-1), { at: '2026-12-20T00:56:30.487Z', views: 222_703, likes: 5507, comments: 613, vph: 19 });
  assert.deepEqual(calls('vidiq_video_stats'), [{ videoId: ID, granularity: 'daily', from: '2025-12-22T13:45:10.000Z' }]);
});

test('each tab asks vidIQ for the window and step vidIQ\'s own chart uses', async (t) => {
  const { h, calls } = await app();
  t.after(h.close);
  const from = '2025-12-22T13:45:10.000Z';
  for (const period of ['24h', '7d', '28d']) assert.equal((await h.get(`/api/videos/${ID}/history?period=${period}`)).status, 200);
  assert.deepEqual(calls('vidiq_video_stats'), [
    { videoId: ID, granularity: 'hourly', from, to: '2025-12-23T16:09:10.000Z' }, // seen in vidIQ's own call
    { videoId: ID, granularity: 'daily', from, to: '2025-12-30T13:45:10.000Z' },
    { videoId: ID, granularity: 'daily', from, to: '2026-01-20T13:45:10.000Z' },
  ]);
  const wrong = await h.get(`/api/videos/${ID}/history?period=1y`);
  assert.deepEqual([wrong.status, wrong.body.error], [400, 'period must be 24h, 7d, 28d or all']);
});

test('"All" is hourly in the first 2 days and monthly from 2 years on', async (t) => {
  const fresh = await app({}, { now: '2025-12-23T20:00:00Z' }), old = await app({}, { now: '2027-12-23T20:00:00Z' });
  t.after(fresh.h.close);
  t.after(old.h.close);
  assert.equal((await fresh.h.get(`/api/videos/${ID}/history`)).body.granularity, 'hourly');
  assert.equal((await old.h.get(`/api/videos/${ID}/history`)).body.granularity, 'monthly');
});

const snapshot = (id: string) => `https://vidiq-video-thumbnails.s3.us-east-1.amazonaws.com/${ID}/${id}.jpg`;

test('changes show what was replaced and how views per hour moved, as vidIQ\'s panel did: up 44%', async (t) => {
  const { h } = await app();
  t.after(h.close);
  const { status, body } = await h.get(`/api/videos/${ID}/changes`);
  assert.equal(status, 200);
  assert.deepEqual(body.changes, [{ // the first thumbnail seen is the start, not a change
    kind: 'thumbnail', changedAt: '2026-01-12T16:51:56Z', abTest: false, vphChange: 44,
    before: snapshot('fb3f15d2-f608-4338-9a9c-102ec22e5f9f'), after: [snapshot('4d9d9b3a-7cd6-4688-b64f-ae595e7b9671')],
  }]);
  // The chart next to it reuses the numbers already paid for.
  await h.get(`/api/videos/${ID}/history?period=all`);
  assert.equal((await h.app.vidiq.spend()).used, 10);
});

test('title changes and thumbnail A/B tests are in the list, newest first', async (t) => {
  const picture = (id: string) => ({ id, ytUrl: 'https://i.ytimg.com/x.jpg', snapshotUrl: snapshot(id) });
  const { h } = await app({ vidiq_video_change_history: { structuredContent: {
    videoId: ID,
    changes: [
      { createdAt: '2026-06-02T00:00:00Z', title: 'Third title', thumbnails: null },
      { createdAt: '2025-12-22T15:00:00Z', title: 'First title', thumbnails: [picture('a')] },
      { createdAt: '2026-06-01T00:00:00Z', title: 'Second title', thumbnails: null },
    ],
    abTests: [{ createdAt: '2026-07-01T00:00:00Z', variants: [picture('b'), picture('c')] }],
  } } });
  t.after(h.close);
  const { changes } = (await h.get(`/api/videos/${ID}/changes`)).body;
  assert.deepEqual(changes.map(({ vphChange, ...c }: { vphChange: unknown }) => c), [
    { kind: 'thumbnail', changedAt: '2026-07-01T00:00:00Z', abTest: true, before: snapshot('a'), after: [snapshot('b'), snapshot('c')] },
    { kind: 'title', changedAt: '2026-06-02T00:00:00Z', abTest: false, before: 'Second title', after: ['Third title'] },
    { kind: 'title', changedAt: '2026-06-01T00:00:00Z', abTest: false, before: 'First title', after: ['Second title'] },
  ]);
});

test('a video that never changed costs no second call; at the daily limit the changes still show, without the VPH effect', async (t) => {
  const same = await app({ vidiq_video_change_history: { structuredContent: { videoId: ID, changes: [], abTests: [] } } });
  t.after(same.h.close);
  assert.deepEqual((await same.h.get(`/api/videos/${ID}/changes`)).body.changes, []);
  assert.equal(same.calls('vidiq_video_stats').length, 0);

  const limited = await app();
  t.after(limited.h.close);
  await limited.h.send('POST', '/api/settings/vidiq-limit', { limit: 5 });
  const { status, body } = await limited.h.get(`/api/videos/${ID}/changes`);
  assert.equal(status, 200);
  assert.deepEqual([body.changes.length, body.changes[0].vphChange, body.notice], [1, null, 'Daily vidIQ credit limit reached.']);
});

test('a video already slowing down is compared with where it was heading', async (t) => {
  // VPH halves every 24 hours before the change: mean 375, heading for 375 x 2^(-0.6 x 72h/24h) = 107.7. After it: 140, so up 30%.
  const point = (hours: number, vph: number) => ({ timestamp: new Date(Date.parse('2026-01-12T16:51:56Z') + hours * 3_600_000).toISOString(), views: 1, likes: 0, comments: 0, vph });
  const { h } = await app({ vidiq_video_stats: { structuredContent: { videoId: ID, data: [
    point(-72, 800), point(-48, 400), point(-24, 200), point(0, 100), point(24, 140), point(48, 140),
  ] } } });
  t.after(h.close);
  assert.equal((await h.get(`/api/videos/${ID}/changes`)).body.changes[0].vphChange, 30);
});

test('a page of cards gets vidIQ\'s VPH, outlier score and engagement in one paid call, and pays only for new cards after that', async (t) => {
  const details = vidiqFixture('vidiq_get_videos_by_ids').structuredContent.videos[0];
  const gone = 'aaaaaaaaaaa';
  const { h, calls } = await app({ vidiq_get_videos_by_ids: ({ videoIds }: { videoIds: string[] }) => ({ structuredContent: {
    videos: videoIds.filter((id) => id !== gone).map((id) => ({ ...details, id })), missingVideoIds: videoIds.filter((id) => id === gone),
  } }) });
  t.after(h.close);
  const first = await h.get(`/api/videos/details?ids=${ID},${gone}`);
  assert.equal(first.status, 200);
  assert.equal(first.body.videos.length, 1, 'a video vidIQ does not know is left out');
  const { id, vph, outlierScore, engagementRate, views, tags } = first.body.videos[0];
  assert.deepEqual({ id, vph, outlierScore, engagementRate, views, tags }, { id: ID, vph: 18.16, outlierScore: 7.14, engagementRate: 0.027, views: 222_774, tags: ['vidiq', 'vidio'] });

  await h.get(`/api/videos/details?ids=${gone},${ID}`); // other order, all known
  const more = await h.get(`/api/videos/details?ids=bbbbbbbbbbb,${ID},${gone}`);
  assert.deepEqual(more.body.videos.map((v: { id: string }) => v.id), ['bbbbbbbbbbb', ID]);
  assert.deepEqual(calls('vidiq_get_videos_by_ids'), [{ videoIds: [gone, ID] }, { videoIds: ['bbbbbbbbbbb'] }]);

  h.clock.advance(61 * 60_000);
  await h.get(`/api/videos/details?ids=${ID}`);
  assert.equal(calls('vidiq_get_videos_by_ids').length, 3, 'asked again after an hour');
});

test('cards already known still get their numbers when the daily limit is reached', async (t) => {
  const { h } = await app();
  t.after(h.close);
  await h.get(`/api/videos/details?ids=${ID}`);
  await h.send('POST', '/api/settings/vidiq-limit', { limit: 5 });
  const { status, body } = await h.get(`/api/videos/details?ids=${ID},bbbbbbbbbbb`);
  assert.deepEqual([status, body.videos.length, body.notice], [200, 1, 'Daily vidIQ credit limit reached.']);
});

test('details take 1 to 50 video IDs', async (t) => {
  const { h } = await app();
  t.after(h.close);
  for (const ids of ['', 'nope', Array.from({ length: 51 }, (_, i) => `video${String(i).padStart(6, '0')}`).join(',')]) {
    assert.equal((await h.get(`/api/videos/details?ids=${ids}`)).status, 400);
  }
});

test('earnings show vidIQ\'s low, middle and high estimate', async (t) => {
  // No free call of vidIQ shows this number: an example in the shape the tool publishes.
  const { h, calls } = await app({ vidiq_video_earnings_estimate: { structuredContent: {
    videoId: ID, isShort: false, format: 'long', durationSeconds: 1929, viewCount: 222_774, channelId: 'UCZLFu8bHbwtnIgWLg5UtINw', channelCountry: 'US',
    mainCategory: 'Education', categorySource: 'video', estimate: { low: 400, mid: 900, high: 1800, currency: 'USD' },
  } } });
  t.after(h.close);
  const { status, body } = await h.get(`/api/videos/${ID}/earnings`);
  assert.deepEqual([status, body], [200, { source: 'vidiq', estimate: { low: 400, mid: 900, high: 1800, currency: 'USD' } }]);
  assert.deepEqual(calls('vidiq_video_earnings_estimate'), [{ videoId: ID }]);
});

test('without vidIQ, tracked videos keep youtubeIQ\'s own numbers and every reply says so', async (t) => {
  const { h } = await app({}, { connected: false });
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: '@vidiq' });
  await h.app.jobs.run('hourly');
  const notice = "vidIQ not connected: numbers are youtubeIQ's own";
  const history = (await h.get(`/api/videos/${ID}/history`)).body;
  assert.deepEqual([history.source, history.notice, history.points.map((p: { views: number }) => p.views)], ['own', notice, [222_774]]);
  const details = (await h.get(`/api/videos/details?ids=${ID},bbbbbbbbbbb`)).body;
  assert.deepEqual([details.notice, details.videos.map((v: { id: string; views: number }) => [v.id, v.views])], [notice, [[ID, 222_774]]]);
  const empty = 'Connect vidIQ in Settings to see this.';
  assert.deepEqual((await h.get(`/api/videos/${ID}/changes`)).body, { source: 'own', changes: [], notice: empty });
  assert.deepEqual((await h.get(`/api/videos/${ID}/earnings`)).body, { source: 'own', estimate: null, notice: empty });
});

test('hourly numbers are kept 1 hour, daily and monthly ones 24 hours', async (t) => {
  const { h, calls } = await app();
  t.after(h.close);
  const both = async () => { for (const p of ['24h', '7d']) await h.get(`/api/videos/${ID}/history?period=${p}`); };
  const steps = () => calls('vidiq_video_stats').map((c) => c.granularity);
  await both();
  h.clock.advance(61 * 60_000);
  await both();
  assert.deepEqual(steps(), ['hourly', 'daily', 'hourly']);
});

test('when the VPH effect comes from old numbers because the daily limit is reached, the reply says so', async (t) => {
  const { h } = await app({}, { now: '2025-12-23T20:00:00Z' }); // under 2 days old: hourly numbers, kept 1 hour
  t.after(h.close);
  await h.send('POST', '/api/settings/vidiq-limit', { limit: 10 });
  assert.equal((await h.get(`/api/videos/${ID}/changes`)).body.notice, undefined);
  h.clock.advance(61 * 60_000);
  const { body } = await h.get(`/api/videos/${ID}/changes`);
  assert.deepEqual([body.changes[0].vphChange, body.notice], [44, 'Daily vidIQ credit limit reached']);
});
