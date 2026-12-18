import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeVideo } from './fake-youtube.ts';

const DAY = 86_400_000;
const NOW = '2026-12-18T12:00:00.000Z'; // 04:00 in Pacific time: day 2026-12-18

const other = fakeChannel(2, '@other');
const ten = (q: string) => [q, ...Array.from({ length: 9 }, (_, i) => `${q} idea ${i}`)];
const old = (views: number) => fakeVideo(other, '2026-01-01T00:00:00Z', { views });

/** A world where each keyword's search results are the given videos, whose views the test changes day by day. */
async function setup(results: Record<string, FakeVideo[]>) {
  const suggestions = Object.fromEntries(Object.keys(results).map((q) => [q, ten(q)]));
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ channels: [other], results, suggestions }) });
  /** One daily run, then the clock moves to the next day. */
  const day = async (change: () => void = () => {}) => {
    change();
    const run = await h.app.jobs.run('daily');
    assert.equal(run.status, 'ok', run.detail ?? '');
    h.clock.advance(DAY);
  };
  const rising = async (query = '') => (await h.get('/api/keywords/rising' + query)).body;
  return { h, day, rising };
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

test('Rising is sorted by growth, high to low, and filters by source: Saved, For you topic, Searched', async (t) => {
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
  const only = async (source: string) => (await rising('?source=' + source)).keywords.map((r: any) => r.keyword);
  assert.deepEqual(await only('saved'), ['claude code']);
  assert.deepEqual(await only('for-you'), ['ai agents', 'ai agents idea 0']);
  assert.deepEqual(await only('searched'), ['n8n tutorial']);
  assert.equal((await h.get('/api/keywords/rising?source=monthly')).status, 400);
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
  assert.equal(run.units, 1); // 50 videos: one videos.list
  assert.deepEqual(asked.filter((p) => p.startsWith('/youtube/')), ['/youtube/v3/videos']);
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
  assert.equal(keywords[0].since, '2026-12-27'); // the last run (day 39) kept 30 days: from day 9
  assert.equal(keywords[1].score.keyword, 'ai agents'); // Saved keeps its score after the cache is cleaned
});

test('a Saved keyword never searched is listed, waiting for its first search', async (t) => {
  const { h, rising } = await setup({});
  t.after(h.close);
  await h.send('POST', '/api/keywords/saved', { keyword: 'Claude Skills' }); // e.g. bookmarked from Top Search Terms
  const run = await h.app.jobs.run('daily');
  assert.equal(run.units, 0);
  assert.deepEqual((await rising('?source=saved')).keywords.map((r: any) => [r.keyword, r.growth, r.needsSearch, r.score]),
    [['claude skills', null, true, null]]);
});
