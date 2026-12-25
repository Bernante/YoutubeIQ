import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, tempDir } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeChannel, type FakeCharts, type FakeVideo } from './fake-youtube.ts';

const HOUR = 3_600_000;
const NOW = '2026-12-18T12:00:00Z';
const hoursBefore = (h: number) => new Date(Date.parse(NOW) - h * HOUR).toISOString();
const big = fakeChannel(500, '@big', 'Big Channel'); // 500,000 subscribers
const small = fakeChannel(5, '@small', 'Small Channel'); // 5,000 subscribers

async function setup(charts: FakeCharts, opts: { tracked?: FakeChannel[]; videos?: FakeVideo[] } = {}) {
  const { tracked = [], videos = [] } = opts;
  const h = await startTestApp({ now: NOW, fixtures: fakeYouTube([big, small, ...tracked], videos, charts) });
  for (const c of tracked) await h.send('POST', '/api/channels', { input: c.id });
  return h;
}

type App = Awaited<ReturnType<typeof setup>>;
const list = async (h: App, query = '') => (await h.get('/api/most-viewed' + query)).body;
const ids = async (h: App, query = '') => (await list(h, query)).videos.map((v: any) => v.id);

test('the hourly job pulls the US chart; videos are ranked by views gained per hour between two checks', async (t) => {
  const steady = fakeVideo(big, hoursBefore(48), { views: 4_800_000 }); // 100,000 an hour since publishing
  const rising = fakeVideo(small, hoursBefore(10), { views: 10_000 }); // 1,000 an hour since publishing
  const h = await setup({ all: [steady, rising], 28: [], 24: [] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const first = await list(h);
  assert.deepEqual(first.videos.map((v: any) => [v.id, v.vph]), [[steady.id, 100_000], [rising.id, 1_000]]);
  assert.equal(first.updatedAt, new Date(NOW).toISOString());

  steady.views += 20_000;
  rising.views += 500_000;
  h.clock.advance(2 * HOUR);
  await h.app.jobs.run('hourly');
  assert.deepEqual((await list(h)).videos.map((v: any) => [v.id, v.vph, v.views, v.channelTitle, v.channelSubscribers]), [
    [rising.id, 250_000, 510_000, 'Small Channel', 5_000], [steady.id, 10_000, 4_820_000, 'Big Channel', 500_000],
  ]);
});

test('quick filters show one category\'s chart; only all, 28 and 24 exist', async (t) => {
  const [song, gadget, show] = [1, 2, 3].map(() => fakeVideo(big, hoursBefore(5), { views: 5_000 }));
  const h = await setup({ all: [song, gadget], 28: [gadget], 24: [show] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual((await ids(h)).sort(), [song.id, gadget.id]);
  assert.deepEqual(await ids(h, '?category=28'), [gadget.id]);
  assert.deepEqual(await ids(h, '?category=24'), [show.id]);
  assert.equal((await h.get('/api/most-viewed?category=10')).status, 400);
});

test('period counts from the publish time: 7 days unless 48h or 30d is asked', async (t) => {
  const [new1, week, month, old] = [47, 24 * 6, 24 * 29, 24 * 31].map((age) => fakeVideo(big, hoursBefore(age), { views: 1_000_000 }));
  const h = await setup({ all: [old, month, week, new1], 28: [], 24: [] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual(await ids(h), [new1.id, week.id]);
  assert.deepEqual(await ids(h, '?period=48h'), [new1.id]);
  assert.deepEqual(await ids(h, '?period=30d'), [new1.id, week.id, month.id]);
  assert.equal((await h.get('/api/most-viewed?period=6mo')).status, 400);
});

test('filters by channel size, format and words in the title; sorts by views when asked', async (t) => {
  const bigLong = fakeVideo(big, hoursBefore(100), { views: 900_000, title: 'Claude built my app' });
  const smallLong = fakeVideo(small, hoursBefore(1), { views: 50_000, title: 'Top songs' });
  const short = fakeVideo(big, hoursBefore(2), { views: 200_000, durationSec: 40, title: 'My cat' });
  const h = await setup({ all: [bigLong, smallLong, short], 28: [], 24: [] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.deepEqual(await ids(h), [short.id, smallLong.id, bigLong.id]);
  assert.deepEqual(await ids(h, '?sort=views'), [bigLong.id, short.id, smallLong.id]);
  assert.deepEqual(await ids(h, '?maxSubs=9999'), [smallLong.id]);
  assert.deepEqual(await ids(h, '?minSubs=100000'), [short.id, bigLong.id]);
  assert.deepEqual(await ids(h, '?kind=short'), [short.id]);
  assert.deepEqual(await ids(h, '?kind=video'), [smallLong.id, bigLong.id]);
  assert.deepEqual(await ids(h, '?q=' + encodeURIComponent(' claude APP ')), [bigLong.id]);
  assert.equal((await h.get('/api/most-viewed?sort=likes')).status, 400);
});

test('tracked channels\' videos are mixed in and marked, each under its own category, never twice', async (t) => {
  const mine = fakeChannel(7, '@tracked', 'Tracked');
  const both = fakeVideo(mine, hoursBefore(10), { views: 90_000, categoryId: '28' }); // in the chart too
  const tech = fakeVideo(mine, hoursBefore(10), { views: 50_000, categoryId: '28' });
  const vlog = fakeVideo(mine, hoursBefore(10), { views: 10_000, categoryId: '22' });
  const chart = fakeVideo(big, hoursBefore(10), { views: 70_000, categoryId: '28' });
  const h = await setup({ all: [chart, both], 28: [chart, both], 24: [] }, { tracked: [mine], videos: [both, tech, vlog] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  const marked = async (query = '') => (await list(h, query)).videos.map((v: any) => [v.id, v.tracked]);
  assert.deepEqual(await marked(), [[both.id, true], [chart.id, false], [tech.id, true], [vlog.id, true]]);
  assert.deepEqual(await marked('?category=28'), [[both.id, true], [chart.id, false], [tech.id, true]]);
});

for (const [why, charts28] of [['errors', {}], ['is empty', { 28: [] }]] as [string, FakeCharts][]) {
  test(`when a category's chart ${why}, the chart of everything is filtered by the niche keywords, and the answer says so`, async (t) => {
    const ai = fakeVideo(big, hoursBefore(5), { views: 5_000, title: 'This AI agent runs my shop' });
    const tagged = fakeVideo(big, hoursBefore(5), { views: 4_000, title: 'My week', tags: ['Claude'] });
    const rain = fakeVideo(big, hoursBefore(5), { views: 9_000, title: 'Rain in Spain, plain and simple' }); // "ai" only inside words
    const show = fakeVideo(big, hoursBefore(5), { views: 3_000 });
    const h = await setup({ all: [rain, ai, tagged], 24: [show], ...charts28 });
    t.after(h.close);
    assert.equal((await h.app.jobs.run('hourly')).status, 'ok');
    await h.send('POST', '/api/settings/niche-keywords', { keywords: ['ai', 'claude'] });
    const tech = await list(h, '?category=28');
    assert.equal(tech.fallback, true);
    assert.deepEqual(tech.videos.map((v: any) => v.id), [ai.id, tagged.id]);
    assert.equal((await list(h)).fallback, false);
    assert.equal((await list(h, '?category=24')).fallback, false);
  });
}

test('niche keywords can be changed in settings, and stay after a restart', async (t) => {
  const dataDir = tempDir('yiq-niche-');
  const cat = fakeVideo(big, hoursBefore(5), { views: 5_000, title: 'Cat videos' });
  const fixtures = fakeYouTube([big], [], { all: [cat], 24: [] });
  const first = await startTestApp({ now: NOW, dataDir, fixtures });
  try {
    await first.app.jobs.run('hourly');
    assert.deepEqual((await first.get('/api/settings/niche-keywords')).body.keywords, [], 'no niche is built in');
    await first.send('POST', '/api/settings/topics', { topics: ['Claude Code'] });
    assert.deepEqual((await first.get('/api/settings/niche-keywords')).body.keywords, ['claude code'], 'my topics until I choose');
    assert.deepEqual(await ids(first, '?category=28'), []);
    const saved = await first.send('POST', '/api/settings/niche-keywords', { keywords: [' Cat  Videos ', 'cat videos', '', 'c++'] });
    assert.deepEqual([saved.status, saved.body], [200, { keywords: ['cat videos', 'c++'] }]);
    for (const bad of [{ keywords: [' '] }, { keywords: 'cat' }, { keywords: [1] }, {}]) {
      assert.equal((await first.send('POST', '/api/settings/niche-keywords', bad)).status, 400);
    }
  } finally {
    await first.close(); // also after a failed check: an open app keeps the test run alive
  }

  const again = await startTestApp({ now: NOW, dataDir, fixtures });
  t.after(again.close);
  assert.deepEqual((await again.get('/api/settings/niche-keywords')).body.keywords, ['cat videos', 'c++']);
  assert.deepEqual(await ids(again, '?category=28'), [cat.id]);
});

const units = async (h: App) => (await h.get('/api/quota')).body.used;

test('a pull costs 1 unit per 50 chart videos, plus 1 per 50 channels once a day', async (t) => {
  const many = Array.from({ length: 230 }, () => fakeVideo(big, hoursBefore(5), { views: 1_000 }));
  const h = await setup({ all: many, 28: [many[0]], 24: [many[1]] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.equal((await ids(h)).length, 200); // at most 4 pages
  assert.equal(await units(h), 4 + 1 + 1 + 1);
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly');
  assert.equal(await units(h), 7 + 6); // the channel was asked an hour ago
  h.clock.advance(24 * HOUR); // the next Pacific day
  await h.app.jobs.run('hourly');
  assert.equal(await units(h), 7);
});

test('a video that leaves the chart leaves the page; when YouTube fails, the last chart stays', async (t) => {
  const [stays, leaves] = [1, 2].map(() => fakeVideo(big, hoursBefore(5), { views: 5_000 }));
  const own = fakeVideo(small, hoursBefore(5), { views: 1_000 });
  const charts: FakeCharts = { all: [stays, leaves], 28: [], 24: [] };
  const h = await setup(charts, { tracked: [small], videos: [own] }); // its own checks keep working and must not make the chart look fresh
  t.after(h.close);
  await h.app.jobs.run('hourly');
  charts.all = [stays];
  h.clock.advance(HOUR);
  await h.app.jobs.run('hourly');
  assert.deepEqual(await ids(h), [stays.id, own.id]);
  const { updatedAt } = await list(h);

  delete charts.all;
  h.clock.advance(HOUR);
  const run = await h.app.jobs.run('hourly');
  assert.equal(run.status, 'error');
  assert.match(run.detail!, /^Most Viewed: YouTube API error/);
  assert.deepEqual([await ids(h), (await list(h)).updatedAt], [[stays.id, own.id], updatedAt]);
});

test('a category that fails for a moment keeps its last chart, and the job log says so', async (t) => {
  const [song, gadget] = [1, 2].map(() => fakeVideo(big, hoursBefore(5), { views: 5_000 }));
  const youtube = fakeYouTube([big], [], { all: [song], 28: [gadget], 24: [] });
  let down = false;
  const h = await startTestApp({ now: NOW, fixtures: (url, init) =>
    down && url.searchParams.get('videoCategoryId') === '28' ? new Response(null, { status: 503 }) : youtube(url, init) });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  down = true;
  h.clock.advance(HOUR);
  const run = await h.app.jobs.run('hourly');
  assert.deepEqual([run.status, run.detail], ['error', 'Most Viewed, category 28: YouTube API error: HTTP 503']);
  const tech = await list(h, '?category=28');
  assert.deepEqual([tech.videos.map((v: any) => v.id), tech.fallback], [[gadget.id], false]);
  assert.equal((await list(h)).videos[0].vph, 0); // the other charts were still refreshed
});

test('chart videos stay out of Outliers, the Competitors list and Telegram alerts', async (t) => {
  const usual = Array.from({ length: 5 }, () => fakeVideo(big, hoursBefore(5), { views: 1_000, likes: 20 }));
  const hit = fakeVideo(big, hoursBefore(5), { views: 900_000, likes: 20_000 });
  const h = await setup({ all: [...usual, hit], 28: [], 24: [] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  assert.equal((await ids(h)).length, 6);
  assert.deepEqual((await h.get('/api/outliers')).body.videos, []);
  assert.deepEqual((await h.get('/api/videos')).body.videos, []);
  assert.deepEqual(h.telegram, []);
});

test('chart data not refreshed for 30 days is deleted by the daily job; niche keywords are kept', async (t) => {
  const video = fakeVideo(big, hoursBefore(5), { views: 5_000 });
  const h = await setup({ all: [video], 28: [], 24: [] });
  t.after(h.close);
  await h.app.jobs.run('hourly');
  await h.send('POST', '/api/settings/niche-keywords', { keywords: ['cats'] });
  h.clock.advance(29 * 24 * HOUR);
  await h.app.jobs.run('daily');
  assert.notEqual((await list(h)).updatedAt, null);
  h.clock.advance(2 * 24 * HOUR);
  await h.app.jobs.run('daily');
  assert.deepEqual(await list(h), { videos: [], updatedAt: null, fallback: false });
  assert.deepEqual((await h.get('/api/settings/niche-keywords')).body.keywords, ['cats']);
});
