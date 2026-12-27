import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeCharts, type FakeVideo } from './fake-youtube.ts';

const DAY = 86_400_000;
const NOW = '2026-12-18T12:00:00.000Z'; // 04:00 in Pacific time: day 2026-12-18

const other = fakeChannel(2, '@other');
const ten = (q: string) => [q, ...Array.from({ length: 9 }, (_, i) => `${q} idea ${i}`)];
const old = (views: number) => fakeVideo(other, '2026-01-01T00:00:00Z', { views, language: 'en' });

/** A world where each keyword's search results are the given videos, whose views the test changes day by day. */
async function setup(results: Record<string, FakeVideo[]>, charts?: FakeCharts) {
  const suggestions = Object.fromEntries(Object.keys(results).map((q) => [q, ten(q)]));
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ channels: [other], results, suggestions, charts }) });
  /** One day: the hourly job (it pulls the charts), the daily run, then the clock moves to the next day. */
  const day = async (change: () => void = () => {}) => {
    change();
    await h.app.jobs.run('hourly');
    const run = await h.app.jobs.run('daily');
    assert.equal(run.status, 'ok', run.detail ?? '');
    h.clock.advance(DAY);
  };
  // Niche keywords: the ones we follow. All keywords (vidIQ's default) come from the trending charts.
  const rising = async (query = '') => (await h.get('/api/keywords/rising?scope=niche' + query.replace('?', '&'))).body;
  const all = async (query = '') => (await h.get('/api/keywords/rising' + query)).body;
  return { h, day, rising, all };
}

test('growth is the views the top 10 gained in the last 7 days against the 7 days before, as a real percent', async (t) => {
  const a = old(1_000), b = old(50_000);
  const { h, day, rising } = await setup({ 'claude code': [a, b] });
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code');

  // Days 0-7: a gains 100 a day, b nothing. Days 8-14: a gains 300 a day, b 100. Before: 700; last 7 days: 2,800.
  for (let d = 0; d <= 14; d++) await day(() => { if (d > 0) { a.views += d <= 7 ? 100 : 300; b.views += d <= 7 ? 0 : 100; } });

  const [row] = (await rising()).keywords;
  assert.equal(row.keyword, 'claude code');
  assert.equal(row.growth, 300); // (2,800 - 700) / 700 * 100
  assert.equal(row.since, '2026-12-18');
});

test('a keyword with under 14 days of snapshots has no growth yet and says since when it is collecting', async (t) => {
  const a = old(1_000);
  const { h, day, rising } = await setup({ 'n8n tutorial': [a] });
  t.after(h.close);
  assert.deepEqual((await rising()).keywords, []); // nothing searched yet: nothing to follow
  await h.get('/api/keywords?q=n8n%20tutorial');

  for (let d = 0; d < 14; d++) await day(() => { a.views += 500; });
  const [row] = (await rising()).keywords;
  assert.deepEqual([row.keyword, row.growth, row.collecting, row.since], ['n8n tutorial', null, true, '2026-12-18']);
  assert.ok(row.score.demand > 0); // Demand and Competition come from its keyword scores

  await day(() => { a.views += 500; }); // the 15th snapshot: 14 days back is now known
  const [ready] = (await rising()).keywords;
  assert.deepEqual([ready.growth, ready.collecting], [0, false]); // same speed both weeks
});

test('Niche keywords are Saved, For you ideas and searched ones, sorted by growth, high to low', async (t) => {
  const agents = old(10_000), claude = old(10_000), n8n = old(10_000);
  const { h, day, rising } = await setup({ 'ai agents': [agents], 'ai agents idea 0': [], 'claude code': [claude], 'n8n tutorial': [n8n] });
  t.after(h.close);
  await h.send('POST', '/api/settings/topics', { topics: ['AI agents'] }); // For you: its first 2 ideas, scored nightly
  await h.get('/api/keywords?q=claude%20code');
  await h.send('POST', '/api/keywords/saved', { keyword: 'claude code' });
  await h.get('/api/keywords?q=n8n%20tutorial');

  // Views a day, week 1 then week 2: ai agents 100 -> 400 (+300 %), claude code 100 -> 200 (+100 %), n8n 100 -> 100 (0 %).
  for (let d = 0; d <= 14; d++) {
    await day(() => {
      if (!d) return;
      const week1 = d <= 7;
      agents.views += week1 ? 100 : 400;
      claude.views += week1 ? 100 : 200;
      n8n.views += 100;
    });
  }

  const all = (await rising()).keywords.map((r: any) => [r.keyword, r.source, r.growth, r.words]);
  assert.deepEqual(all, [
    ['ai agents', 'for-you', 300, 2],
    ['claude code', 'saved', 100, 2],
    ['n8n tutorial', 'searched', 0, 2],
    ['ai agents idea 0', 'for-you', null, 4], // no videos: nothing to measure
  ]);
  assert.equal((await rising()).keywords[0].topic, 'AI agents');
  for (const bad of ['scope=mine', 'period=month', 'language=xx', 'period=year']) {
    assert.equal((await h.get('/api/keywords/rising?' + bad)).status, 400, bad); // Monthly needs 60 days of counts (#7)
  }
});

test('the daily snapshot costs 1 unit per 50 videos (each video once) and never a search', async (t) => {
  const tops = Array.from({ length: 5 }, () => Array.from({ length: 10 }, () => old(1_000)));
  const results = Object.fromEntries(tops.map((videos, i) => [`keyword ${i}`, videos]));
  results['keyword 5'] = tops[0]; // the same top 10 as keyword 0: not asked for twice
  const { h, rising } = await setup(results);
  t.after(h.close);
  for (const q of Object.keys(results)) await h.get('/api/keywords?q=' + encodeURIComponent(q));

  const before = h.calls.length;
  const run = await h.app.jobs.run('daily');
  const asked = h.calls.slice(before).map((c) => new URL(c.url).pathname);
  assert.deepEqual(asked.filter((p) => p.startsWith('/youtube/')), ['/youtube/v3/channels', '/youtube/v3/videos', '/youtube/v3/channels', '/youtube/v3/commentThreads']); // 50 videos: one videos.list
  assert.equal(run.units, 4); // the others: my own channel, which isn't counted here, the numbers of channels the Feed may suggest, and its comments
  assert.equal((await rising()).keywords.length, 6);
});

test('snapshots and top 10s follow the 30-day cleanup: a Saved keyword not searched for 30 days waits for a new search', async (t) => {
  const a = old(1_000), b = old(1_000), c = old(1_000);
  const { h, day, rising } = await setup({ 'claude code': [a], 'ai agents': [b], 'n8n tutorial': [c] });
  t.after(h.close);
  for (const q of ['claude code', 'ai agents']) {
    await h.get('/api/keywords?q=' + encodeURIComponent(q));
    await h.send('POST', '/api/keywords/saved', { keyword: q });
  }
  await h.get('/api/keywords?q=n8n%20tutorial');

  for (let d = 0; d < 40; d++) {
    if (d === 20) await h.get('/api/keywords?q=claude%20code'); // searched again: its new top 10 is good for 30 more days
    await day(() => { a.views += 100; b.views += 100; c.views += 100; });
  }
  const { keywords } = await rising();
  const rows = keywords.map((r: any) => [r.keyword, r.source, r.growth, r.needsSearch]);
  assert.deepEqual(rows, [
    ['claude code', 'saved', 0, false],
    ['ai agents', 'saved', null, true], // its top 10 is 40 days old: YouTube's rule says delete, and it would be stale
  ]); // n8n tutorial was only searched, 40 days ago: gone
  assert.equal(keywords[0].since, '2026-12-18'); // followed since its first search; counts before day 9 are cleaned
  assert.equal(keywords[1].score.keyword, 'ai agents'); // Saved keeps its score after the cache is cleaned
});

test('a Saved keyword never searched is listed, waiting for its first search', async (t) => {
  const { h, rising } = await setup({});
  t.after(h.close);
  await h.send('POST', '/api/keywords/saved', { keyword: 'Claude Skills' }); // e.g. bookmarked from Top Search Terms
  const run = await h.app.jobs.run('daily');
  assert.equal(run.units, 2); // my own channel, which isn't counted here, and its comments
  assert.deepEqual((await rising()).keywords.map((r: any) => [r.keyword, r.growth, r.needsSearch, r.score]),
    [['claude skills', null, true, null]]);
});

test('All keywords are tags shared by 2+ videos on the trending charts, with scores from those videos and no search', async (t) => {
  const v1 = old(1_000), v2 = old(50_000), v3 = old(9_000);
  v1.tags = ['Claude Code', 'AI']; v2.tags = ['claude code']; v3.tags = ['minecraft', 'ai'];
  const lone = old(5_000); lone.tags = ['only once'];
  const { h, day, all, rising } = await setup({}, { all: [v1, v2, lone], 28: [v3], 24: [] });
  t.after(h.close);

  for (let d = 0; d <= 14; d++) await day(() => { if (d > 0) { v1.views += d <= 7 ? 100 : 300; v2.views += d <= 7 ? 0 : 100; v3.views += 100; } });

  const body = await all();
  assert.deepEqual(body.keywords.map((r: any) => [r.keyword, r.growth, r.words]), [
    ['claude code', 300, 2], // (2,800 - 700) / 700 * 100, the real percent
    ['ai', 100, 1], // v1 + v3: 700 + 700 the week before, 2,100 + 700 now
  ]);
  assert.ok(body.keywords[0].score.demand > 0);
  assert.equal(body.keywords[0].score.keyword, 'claude code');
  assert.deepEqual((await rising()).keywords, []); // Niche keywords: nothing saved or searched

  const units = (await h.get('/api/keywords/limit')).body.used;
  assert.equal(units, 0); // no keyword search spent
});

test('Daily compares the last day with the day before; VPH is the last day\'s views per hour, against 7 days before', async (t) => {
  const a = old(1_000), b = old(1_000);
  a.tags = b.tags = ['ai agents'];
  const { h, day, all } = await setup({}, { all: [a, b], 28: [], 24: [] });
  t.after(h.close);
  // a gains 240 a day (10 an hour), then 960 on the last day (40 an hour); b gains nothing.
  for (let d = 0; d <= 14; d++) await day(() => { if (d > 0) a.views += d < 14 ? 240 : 960; });

  const [daily] = (await all('?period=day')).keywords;
  assert.equal(daily.growth, 300); // 960 against 240
  const [weekly] = (await all()).keywords;
  assert.equal(weekly.growth, 42.9); // 6 x 240 + 960 = 2,400 against 7 x 240 = 1,680
  assert.deepEqual([weekly.vph, weekly.vphGrowth], [40, 300]); // 40 an hour against 10 a week ago
  assert.equal(weekly.history.length, 15);
  assert.deepEqual(weekly.history[0], { day: '2026-12-18', vph: null, videos: 0 }); // no count the day before
  assert.deepEqual(weekly.history.slice(-2).map((x: any) => x.vph), [10, 40]);
});

test('All keywords filter by language (English unless picked) and topic (YouTube category), and list the top topics', async (t) => {
  const tech = [old(1_000), old(1_000)], fun = [old(1_000), old(1_000)], spanish = [old(1_000), old(1_000)];
  for (const v of tech) { v.tags = ['claude code']; v.categoryId = '28'; }
  for (const v of fun) { v.tags = ['funny cats']; v.categoryId = '24'; }
  for (const v of spanish) { v.tags = ['recetas']; v.categoryId = '24'; v.language = 'es-419'; }
  const { h, day, all } = await setup({}, { all: [...tech, ...fun, ...spanish], 28: [], 24: [] });
  t.after(h.close);
  await day();

  const names = async (query = '') => (await all(query)).keywords.map((r: any) => r.keyword);
  assert.deepEqual(await names(), ['claude code', 'funny cats']);
  assert.deepEqual(await names('?language=es'), ['recetas']);
  assert.deepEqual(await names('?language=all'), ['claude code', 'funny cats', 'recetas']);
  assert.deepEqual(await names('?topic=28'), ['claude code']);
  assert.deepEqual((await all('?language=all')).topics, [
    { id: '24', name: 'Entertainment', count: 2 }, { id: '28', name: 'Science & Technology', count: 1 },
  ]);
  assert.equal((await all()).keywords[0].topic, 'Science & Technology');
});
