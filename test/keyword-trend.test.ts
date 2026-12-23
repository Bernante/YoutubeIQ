import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeVideo } from './fake-youtube.ts';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const NOW = '2026-12-18T20:00:00.000Z'; // noon in Pacific time

const other = fakeChannel(2, '@other');
const old = (views: number) => fakeVideo(other, '2026-01-01T00:00:00Z', { views });

/** Each keyword's search results are the given videos; the test changes the lists and their views day by day. */
async function setup(results: Record<string, FakeVideo[]>, extra: FakeVideo[] = []) {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ channels: [other], results, uploads: extra }) });
  /** The daily count, then the clock moves on: a day unless told otherwise. */
  const count = async (change: () => void = () => {}, next = DAY) => {
    change();
    const run = await h.app.jobs.run('daily');
    assert.equal(run.status, 'ok', run.detail ?? '');
    h.clock.advance(next);
  };
  const search = (q: string) => h.get('/api/keywords?q=' + encodeURIComponent(q));
  const trend = async (q: string) => (await h.get('/api/keywords/trend?q=' + encodeURIComponent(q))).body;
  const trending = async () => (await h.get('/api/keywords/trending')).body.trending;
  const searches = () => h.calls.filter((c) => new URL(c.url).pathname === '/youtube/v3/search').length;
  return { h, count, search, trend, trending, searches };
}

test('views per hour is what the top 10 gained between two daily counts, with a line of the days before', async (t) => {
  const a = old(1_000), b = old(50_000);
  const { h, count, search, trend } = await setup({ 'claude code': [a, b] });
  t.after(h.close);
  await search('claude code');
  await count();
  await count(() => { a.views += 240; });
  await count(() => { a.views += 480; b.views += 240; });

  const got = await trend(' Claude  Code ');
  assert.deepEqual([got.keyword, got.vph, got.collecting, got.since], ['claude code', 30, false, '2026-12-18']);
  assert.deepEqual(got.history, [
    { day: '2026-12-18', vph: null, videos: 0 }, { day: '2026-12-19', vph: 10, videos: 2 }, { day: '2026-12-20', vph: 30, videos: 2 },
  ]);
  assert.equal(got.videos, 2);
});

test('without two daily counts it says since when it is collecting; none of it costs a search', async (t) => {
  const a = old(1_000);
  const { h, count, search, trend, searches } = await setup({ 'claude code': [a], 'no videos': [] });
  t.after(h.close);
  const nothing = { since: null, collecting: false, vph: null, vphGrowth: null, videos: 0, history: [] };
  assert.deepEqual(await trend('claude code'), { keyword: 'claude code', ...nothing }); // never searched: not followed
  assert.equal((await h.get('/api/keywords/trend?q=%20')).status, 400);

  await search('claude code');
  await search('no videos');
  const collecting = async () => { const x = await trend('claude code'); return [x.vph, x.collecting, x.since]; };
  assert.deepEqual(await collecting(), [null, true, '2026-12-18']); // searched, before tonight's count
  await count();
  assert.deepEqual(await collecting(), [null, true, '2026-12-18']); // one count
  await count(() => { a.views += 240; });
  assert.deepEqual(await collecting(), [10, false, '2026-12-18']);
  assert.deepEqual(await trend('no videos'), { keyword: 'no videos', ...nothing }); // nothing to count

  assert.equal(searches(), 2); // the two above, no more
});

test('a late or missed daily job does not make views per hour look higher: the real hours between two counts are used', async (t) => {
  const a = old(1_000);
  const { h, count, search, trend } = await setup({ 'claude code': [a] });
  t.after(h.close);
  await search('claude code');
  await count(() => {}, DAY + 6 * HOUR); // the next job runs 6 hours late
  await count(() => { a.views += 300; }, 2 * DAY); // and the one after that not at all
  await count(() => { a.views += 480; });
  assert.deepEqual((await trend('claude code')).history.map((x: any) => [x.day, x.vph]),
    [['2026-12-18', null], ['2026-12-19', 10], ['2026-12-21', 10]]);
});

test('a new top 10 is not growth: each day says how many of the videos it covers, and growth compares the same videos', async (t) => {
  const a = old(1_000), b = old(900_000);
  const results = { 'claude code': [a] };
  const { h, count, search, trend } = await setup(results, [b]);
  t.after(h.close);
  await search('claude code');
  for (let d = 0; d <= 6; d++) await count(() => { a.views += 240; b.views += 24_000; });
  results['claude code'] = [a, b]; // b climbed into the top 10
  await search('claude code');
  for (let d = 7; d <= 9; d++) await count(() => { a.views += 480; b.views += 24_000; });

  const got = await trend('claude code');
  assert.deepEqual(got.history.slice(-3).map((x: any) => [x.vph, x.videos]), [[20, 1], [1_020, 2], [1_020, 2]]);
  assert.deepEqual([got.vph, got.videos], [1_020, 2]);
  assert.equal(got.vphGrowth, 100); // a: 10 an hour, now 20; b was not counted 7 days before
});

test('a video that was out of the top 10 for some days does not put all their views on one day', async (t) => {
  const a = old(1_000), b = old(1_000);
  const results = { 'claude code': [a, b] };
  const { h, count, search, trend } = await setup(results);
  t.after(h.close);
  const day = (list: FakeVideo[]) => async () => { results['claude code'] = list; await search('claude code'); await count(() => { a.views += 240; b.views += 240; }); };
  for (const run of [day([a, b]), day([a, b]), day([a]), day([a]), day([a, b]), day([a, b])]) await run();
  assert.deepEqual((await trend('claude code')).history.map((x: any) => [x.vph, x.videos]), [[null, 0], [20, 2], [10, 1], [10, 1], [10, 1], [20, 2]]);
});

test('the line covers 30 days at most', async (t) => {
  const a = old(1_000);
  const { h, count, search, trend } = await setup({ 'claude code': [a] });
  t.after(h.close);
  for (let d = 0; d < 36; d++) {
    if (d % 20 === 0) await search('claude code');
    await count(() => { a.views += 240; });
  }
  const line = (await trend('claude code')).history.filter((x: any) => x.vph !== null);
  assert.equal(line.length, 30);
  assert.equal(line.at(-1).day, '2027-01-22');
});

test('the trending keyword is the followed one whose views per hour grew most in 7 days, with its score and line', async (t) => {
  const slow = old(1_000), fast = old(1_000), falling = old(1_000);
  const { h, count, search, trending, searches } = await setup({ 'claude code': [slow], 'ai agents': [fast], 'n8n tutorial': [falling] });
  t.after(h.close);
  assert.equal(await trending(), null);
  for (const q of ['claude code', 'ai agents', 'n8n tutorial']) await search(q);
  const days = (n: number, gains: number[]) => Array.from({ length: n }, () => gains);
  for (const [x, y, z] of days(8, [240, 240, 480])) await count(() => { slow.views += x; fast.views += y; falling.views += z; });
  assert.equal(await trending(), null); // 7 days back there was no views per hour yet
  await count(() => { slow.views += 360; fast.views += 720; falling.views += 240; });

  const got = await trending();
  assert.deepEqual([got.keyword, got.growth, got.vph, got.score.keyword], ['ai agents', 200, 30, 'ai agents']);
  assert.deepEqual(got.history.slice(-2), [{ day: '2026-12-25', vph: 10, videos: 1 }, { day: '2026-12-26', vph: 30, videos: 1 }]);
  assert.equal(searches(), 3); // only the three above
});

test('no trending keyword while none of the followed ones grows', async (t) => {
  const a = old(1_000);
  const { h, count, search, trending } = await setup({ 'claude code': [a] });
  t.after(h.close);
  await search('claude code');
  for (let d = 0; d < 10; d++) await count(() => { a.views += d < 8 ? 480 : 240; });
  assert.equal(await trending(), null);
});

test('growth from under 1 view an hour is noise, not a trend', async (t) => {
  const a = old(1_000);
  const { h, count, search, trend, trending } = await setup({ 'claude code': [a] });
  t.after(h.close);
  await search('claude code');
  for (let d = 0; d < 9; d++) await count(() => { a.views += d < 8 ? 1 : 24; });
  const got = await trend('claude code');
  assert.deepEqual([got.vph, got.vphGrowth], [1, null]);
  assert.equal(await trending(), null);
});

test('two counts minutes apart, around midnight, are not compared with each other: a batch of views would look like a flood', async (t) => {
  const a = old(1_000);
  const { h, count, search, trend } = await setup({ 'claude code': [a] });
  t.after(h.close);
  await search('claude code');
  await count(() => {}, 35 * HOUR + 50 * 60_000); // next: 23:50 in Pacific time
  await count(() => { a.views += 358; }, 20 * 60_000); // next: 00:10
  await count(() => { a.views += 5_000; });
  assert.deepEqual((await trend('claude code')).history.map((x: any) => [x.day, x.vph]),
    [['2026-12-18', null], ['2026-12-19', 10], ['2026-12-20', 148]]); // 5,358 views in 36 h 10 min
});

test('a second run on one day that misses a video keeps that video\'s own count time', async (t) => {
  const a = old(1_000), b = old(1_000);
  const { h, count, search, trend } = await setup({ 'claude code': [a, b] });
  t.after(h.close);
  await search('claude code');
  await count(() => {}, 6 * HOUR);
  const id = a.id;
  await count(() => { a.id = 'gone0000000'; }, 18 * HOUR);
  await count(() => { a.id = id; a.views += 240; });
  assert.equal((await trend('claude code')).vph, 10); // 240 views in 24 hours, not in 18
});
