import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, type Responder } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube } from './fake-youtube.ts';
import { connect, ENV, fakeVidiq, vidiqFixture } from './fake-vidiq.ts';

// Real vidIQ replies (2026-12-19). vidIQ's own Videos page for "claude code" showed the same videos in the same order
// with the same scores that day: 3.1x, >100x, 1.8x, 27x, 7.2x, 3.4x, 39x, 2.4x, then a blurred row of 4 (Free plan).
const LONG = vidiqFixture('vidiq_outliers');
const SHORT = vidiqFixture('vidiq_outliers_short');
const THUMBS = vidiqFixture('vidiq_similar_thumbnails');
const TRENDING = vidiqFixture('vidiq_trending_videos');
const BALANCE = vidiqFixture('vidiq_balance'); // Free plan
const NOW = '2026-12-19T12:00:00Z';

async function connectedApp(plan = 'Free', youtube: Responder = () => undefined) {
  const balance = structuredClone(BALANCE);
  balance._meta.widgetData.planName = plan;
  const vidiq = fakeVidiq({ tools: { vidiq_balance: balance, vidiq_similar_thumbnails: THUMBS, vidiq_trending_videos: TRENDING } });
  vidiq.state.tools.vidiq_outliers = (args: { contentType?: string }) => args.contentType === 'short' ? SHORT : LONG;
  const h = await startTestApp({ env: ENV, now: NOW, fixtures: async (url, init) => (await vidiq.responder(url, init)) ?? youtube(url, init) });
  await connect(h, vidiq);
  /** The calls that cost credits. */
  const calls = () => vidiq.state.calls.filter((c) => !['vidiq_balance', 'vidiq_user_channels', 'vidiq_update_competitors'].includes(c.name));
  return { h, vidiq, calls };
}

test('a phrase shows vidIQ\'s outliers with vidIQ\'s scores, in the order of vidIQ\'s page, and spends no YouTube search', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  const { status, body } = await h.get('/api/outliers/search?kind=video&q=Claude%20Code');
  assert.equal(status, 200);
  assert.deepEqual(body.videos.map((v: any) => [v.id, v.outlierScore]), [
    ['zCGvb5j_M1c', 3.09], ['OUbEeJOxjyw', 146.35], ['M4AEsP5EX4Y', 1.78], ['Z56ytTmJZJM', 27.15], ['GruN1EOV1Pw', 7.19], ['KXoIQO1Gbzw', 3.43],
    ['ygKtDSX0yDE', 39.05], ['QKYSvbMkkak', 2.42], ['QIvkVLxKcs0', 13.84], ['SKQbX9K-y90', 6.36], ['D9PeIjFbOKE', 7.74], ['8uaNGwVTMdU', 4.61],
  ]);
  assert.deepEqual([body.source, body.free, body.open], ['vidiq', true, 8]);
  assert.deepEqual(body.videos[0], {
    id: 'zCGvb5j_M1c', title: "The Ultimate Beginner's Guide to Claude Code", channelId: 'UCWZwfV3ICOt3uEPpW6hYK4g', channelTitle: 'AI Foundations',
    channelSubscribers: 378_000, publishedAt: '2026-12-18T18:46:59.000Z', durationSec: 1860, isShort: false,
    thumbnail: 'https://i.ytimg.com/vi/zCGvb5j_M1c/maxresdefault.jpg', views: 10_354, likes: null, comments: null, vph: 779.56,
    outlierScore: 3.09, likelyAd: false, engagementRate: 0.013, match: 1, tracked: false,
  });
  // Like vidIQ's page: the past 6 months.
  assert.deepEqual(calls(), [{ name: 'vidiq_outliers', args: { contentType: 'long', publishedWithin: 'sixMonths', limit: 50, language: 'en', keyword: 'claude code' } }]);
  assert.ok(!h.calls.some((c) => c.url.includes('googleapis.com')), 'no YouTube search');
});

test('Shorts: the past 3 months, 10 open cards and one blurred row of 5 on Free', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  const { body } = await h.get('/api/outliers/search?kind=short&q=claude%20code');
  assert.deepEqual([body.videos.length, body.open, body.videos.every((v: any) => v.isShort)], [15, 10, true]);
  assert.deepEqual(calls()[0].args, { contentType: 'short', publishedWithin: 'threeMonths', limit: 100, language: 'en', keyword: 'claude code' });
});

test('on Free, filters and sorts are locked as on vidIQ: they change nothing and cost nothing more', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  const plain = (await h.get('/api/outliers/search?kind=video&q=claude%20code')).body;
  const filtered = (await h.get('/api/outliers/search?kind=video&q=claude%20code&minScore=13&minViews=100000&sort=vph&exact=1')).body;
  assert.deepEqual(filtered, plain);
  assert.equal(calls().length, 1);
});

test('on a paid plan every card is open, and filters and sorts go to vidIQ', async (t) => {
  const { h, calls } = await connectedApp('Boost');
  t.after(h.close);
  const all = (await h.get('/api/outliers/search?kind=video&q=claude%20code')).body;
  assert.deepEqual([all.videos.length, all.open, all.free], [27, 27, false]); // 27 of vidIQ's 50 are from its 4 countries
  await h.get('/api/outliers/search?kind=video&q=claude%20code&minScore=5&minViews=1000&minVph=2&minSubs=10000&maxSubs=99999&exact=1&sort=score');
  assert.deepEqual(calls()[1].args, {
    contentType: 'long', publishedWithin: 'sixMonths', limit: 50, language: 'en', keyword: 'claude code',
    minOutlierScore: 5, minViews: 1000, minVph: 2, minSubscribers: 10_000, maxSubscribers: 99_999, requireAllTitleTerms: true, sort: 'breakoutScore',
  });
  // Dates and length have no exact input: vidIQ gets the smallest window that covers them, the rest is cut here.
  const recent = (await h.get('/api/outliers/search?kind=video&q=claude%20code&from=2026-12-01&maxSec=239')).body;
  assert.equal(calls()[2].args.publishedWithin, 'thisMonth');
  assert.ok(recent.videos.length < 27 && recent.videos.every((v: any) => v.publishedAt >= '2026-12-01' && v.durationSec <= 239));
  await h.get('/api/outliers/search?kind=video&q=claude%20code&from=2020-01-01');
  assert.equal(calls()[3].args.publishedWithin, 'allTime');
});

test('without a phrase, the tabs show vidIQ\'s outliers for the topics of my channel', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  await h.send('POST', '/api/settings/topics', { topics: ['AI Agents', 'Claude Code'] });
  assert.equal((await h.get('/api/outliers/search?kind=video')).body.videos.length, 12);
  assert.equal(calls()[0].args.keyword, 'AI Agents, Claude Code');
});

test("without a phrase or picks of my own, the lists use vidIQ's own words for my channel", async (t) => {
  const { h, vidiq, calls } = await connectedApp();
  t.after(h.close);
  vidiq.state.web['/pyapi/auto_competitors'] = { competitors: [], niche: 'AI Automation Tutorials', sub_niche: 'Artificial Intelligence Tools, Open Source Software' };
  await h.get('/api/outliers/search?kind=video');
  assert.equal(calls()[0].args.keyword, 'Artificial Intelligence Tools, Open Source Software');
  assert.deepEqual(vidiq.state.webCalls.map((c) => [c.url, c.body]), [['/pyapi/auto_competitors?limit=20', { channel_id: 'UCpbgloPu2UqmfGUVGLj4VXQ' }]]);

  await h.send('POST', '/api/settings/topics', { topics: ['Claude Code'] });
  await h.get('/api/outliers/search?kind=video');
  assert.equal(calls()[1].args.keyword, 'Claude Code');
});

test('the Thumbnails tab asks vidIQ for pictures that match the phrase', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  const { body } = await h.get('/api/outliers/search?kind=video&by=thumbnail&q=shocked%20face');
  assert.deepEqual(calls(), [{ name: 'vidiq_similar_thumbnails', args: { description: 'shocked face', limit: 50 } }]);
  assert.deepEqual([body.videos.length, body.open, body.videos[0].id], [12, 8, 'Xoa27XrAHEU']); // the first result is from Norway
});

test('Similar thumbnails lists vidIQ\'s look-alikes of one video, from any country', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  const { body } = await h.get('/api/outliers/similar?video=MzwYKfSxToU');
  assert.deepEqual(calls(), [{ name: 'vidiq_similar_thumbnails', args: { videoId: 'MzwYKfSxToU', limit: 50 } }]);
  assert.deepEqual([body.videos[0].id, body.videos[0].outlierScore, body.videos.length, body.open], ['dWp7BX_BowE', 6.62, 12, 8]);
  assert.equal((await h.get('/api/outliers/similar?video=nope')).status, 400);
  assert.equal(calls().length, 1);
});

test('Trending lists vidIQ\'s fastest videos of the past 7 days, all of them on Free', async (t) => {
  const { h, calls } = await connectedApp();
  t.after(h.close);
  const { body } = await h.get('/api/trending?kind=video&q=ignored%20on%20free');
  assert.deepEqual(calls(), [{ name: 'vidiq_trending_videos', args: { videoFormat: 'long', videoTitleLanguage: 'en', videoPublishedAfter: '2026-12-12', sortBy: 'vph', limit: 50 } }]);
  assert.deepEqual([body.videos.length, body.free], [12, true]);
  const { id, vph, views, likes, thumbnail, outlierScore, isShort } = body.videos[1];
  assert.deepEqual({ id, vph, views, likes, thumbnail, outlierScore, isShort }, {
    id: 'ICA0FzFn1eE', vph: 1111595.6285082498, views: 108_917_845, likes: 792_476, thumbnail: 'https://i.ytimg.com/vi/ICA0FzFn1eE/hqdefault.jpg', outlierScore: null, isShort: false,
  });
  await h.get('/api/trending?kind=short');
  assert.equal(calls()[1].args.videoFormat, 'short');
  assert.equal((await h.get('/api/trending?kind=all')).status, 400);
});

test('on a paid plan the Trending search, period, channel size and sort go to vidIQ', async (t) => {
  const { h, calls } = await connectedApp('Boost');
  t.after(h.close);
  await h.get('/api/trending?kind=video&q=Claude&period=48h&minSubs=10000&maxSubs=99999&sort=views');
  assert.deepEqual(calls()[0].args, {
    videoFormat: 'long', videoTitleLanguage: 'en', videoPublishedAfter: '2026-12-17', sortBy: 'viewCount', limit: 50,
    titleQuery: 'claude', subscriberCountMin: 10_000, subscriberCountMax: 99_999,
  });
});

test('without vidIQ: similar thumbnails and trending are empty and say why; no phrase shows the tracked channels', async (t) => {
  const h = await startTestApp({ env: ENV, fixtures: () => undefined });
  t.after(h.close);
  const notice = "vidIQ not connected: numbers are youtubeIQ's own";
  assert.deepEqual((await h.get('/api/outliers/similar?video=MzwYKfSxToU')).body, { videos: [], updatedAt: null, notice: 'Connect vidIQ in Settings to see this list.' });
  assert.deepEqual((await h.get('/api/trending?kind=video')).body, { videos: [], updatedAt: null, notice: 'Connect vidIQ in Settings to see this list.' });
  assert.deepEqual((await h.get('/api/outliers/search?kind=video')).body, { videos: [], updatedAt: null, notice });
});

test('tracked videos show vidIQ\'s score while a vidIQ reply holds it; listing them and the hourly job cost no credits', async (t) => {
  const ch = fakeChannel(1, '@a');
  const uploads = [1_000, 2_000, 3_000, 4_000, 9_000].map((views, i) =>
    fakeVideo(ch, new Date(Date.parse(NOW) - (i + 1) * 86_400_000).toISOString(), { views, likes: views / 50, ...(i === 4 ? { id: 'zCGvb5j_M1c' } : {}) }));
  const { h, calls } = await connectedApp('Free', fakeYouTube([ch], uploads));
  t.after(h.close);
  await h.send('POST', '/api/channels', { input: ch.id });
  await h.app.jobs.run('hourly');
  const score = async () => (await h.get('/api/outliers')).body.videos.find((v: any) => v.id === 'zCGvb5j_M1c').outlierScore;
  assert.equal(await score(), 3); // our own: 9,000 / median 3,000
  assert.equal(calls().length, 0);
  await h.get('/api/outliers/search?kind=video&q=claude%20code');
  assert.equal(await score(), 3.09);
  h.clock.advance(25 * 3_600_000);
  assert.equal(await score(), 3);
  assert.equal(calls().length, 1);
});

test('on Free, cards past the open ones stay blurred even when vidIQ has few results', async (t) => {
  const { h, vidiq } = await connectedApp();
  t.after(h.close);
  const few = structuredClone(LONG);
  few._meta.widgetData.videos = few._meta.widgetData.videos.filter((v: any) => v.channelCountry === 'US').slice(0, 10);
  vidiq.state.tools.vidiq_outliers = few;
  const { body } = await h.get('/api/outliers/search?kind=video&q=rare%20phrase');
  assert.deepEqual([body.videos.length, body.open], [10, 8]);
});

test('on a paid plan a thumbnail search sends vidIQ the filters its tool takes', async (t) => {
  const { h, calls } = await connectedApp('Boost');
  t.after(h.close);
  await h.get('/api/outliers/search?kind=video&by=thumbnail&q=shocked%20face&minViews=1000&minSubs=10000&maxSubs=99999&minScore=2');
  assert.deepEqual(calls()[0].args, { description: 'shocked face', limit: 50, minViews: 1000, minSubscribers: 10_000, maxSubscribers: 99_999 });
});

test('a cached vidIQ reply without a video list does not break the tracked list', async (t) => {
  const { h, vidiq } = await connectedApp();
  t.after(h.close);
  vidiq.state.tools.vidiq_outliers = { content: [] };
  assert.equal((await h.get('/api/outliers/search?kind=video&q=odd')).status, 502);
  assert.equal((await h.get('/api/outliers')).status, 200);
});
