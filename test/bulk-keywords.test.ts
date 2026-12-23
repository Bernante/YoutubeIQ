import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addKeywords } from '../server/keyword-list.ts';
import { bestOf, bulkCsv, costText, type BulkRow } from '../web/src/bulk-keywords.ts';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeVideo } from './fake-youtube.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const ch = fakeChannel(1, '@someone');
/** One result, 10 days old, that names no keyword: demand is its views, competition 33.2 (docs/calibration.md). */
const results = (...keywords: string[]): Record<string, FakeVideo[]> =>
  Object.fromEntries(keywords.map((k) => [k, [fakeVideo(ch, '2026-12-08T12:00:00.000Z', { views: 240_000, title: 'Something else' })]]));
const bulk = (...keywords: string[]) => '/api/keywords/bulk?' + keywords.map((k) => 'terms=' + encodeURIComponent(k)).join('&');
const searchCalls = (h: { calls: { url: string }[] }) => h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length;
const topics = (n: number) => Array.from({ length: n }, (_, i) => `topic ${i + 1}`);

test('opening several keywords says which ones cost a search and spends nothing', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: results('claude code', 'ai agents', 'n8n') }) });
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code'); // scored today
  await h.get('/api/rank?video=MzwYKfSxToU&keyword=ai%20agents'); // its search is kept too, so its score is free
  const calls = h.calls.length;

  const { status, body } = await h.get(bulk(' Claude  Code ', 'ai agents', 'n8n', 'claude code'));
  assert.equal(status, 200);
  assert.deepEqual(body.rows.map((r: any) => [r.keyword, r.words, r.score?.demand ?? null, r.free]), [
    ['claude code', 2, 240_000, true],
    ['ai agents', 2, null, true],
    ['n8n', 1, null, false],
  ]);
  assert.equal(body.searches.left, 98);
  assert.equal(h.calls.length, calls);
});

test('confirming scores every keyword, in the given order; opening them again is free', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: results('claude code', 'ai agents') }) });
  t.after(h.close);
  const { status, body } = await h.send('POST', '/api/keywords/bulk', { keywords: ['AI agents', 'claude code'], cost: 2 });
  assert.equal(status, 200);
  assert.deepEqual(body.rows.map((r: any) => [r.keyword, r.score.demand, r.score.competition, r.free, r.error]), [
    ['ai agents', 240_000, 33.2, true, null],
    ['claude code', 240_000, 33.2, true, null],
  ]);
  assert.equal(body.searches.left, 98);

  const again = await h.get(bulk('ai agents', 'claude code'));
  assert.deepEqual(again.body.rows.map((r: any) => r.score.demand), [240_000, 240_000]);
  assert.equal(searchCalls(h), 2);
});

test("when the day's searches run out halfway, finished and free keywords have scores and the rest say why", async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: results(...topics(98), 'one', 'two', 'three', 'four') }) });
  t.after(h.close);
  for (const topic of topics(98)) await h.get('/api/keywords?q=' + encodeURIComponent(topic));

  const { status, body } = await h.send('POST', '/api/keywords/bulk', { keywords: ['one', 'two', 'three', 'four', 'topic 1'], cost: 2 });
  assert.equal(status, 200);
  assert.deepEqual(body.rows.map((r: any) => [r.keyword, r.score !== null]), [['one', true], ['two', true], ['three', false], ['four', false], ['topic 1', true]]);
  assert.match(body.rows[2].error, /All 100 keyword searches for today are used/);
  assert.equal(body.rows[3].error, body.rows[2].error);
  assert.equal(body.searches.left, 0);
  assert.equal(searchCalls(h), 100);
});

test('one keyword that YouTube fails does not stop the others, and gives its search back', async (t) => {
  const fake = fakeKeywords({ results: results('good') });
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => url.pathname === '/youtube/v3/search' && url.searchParams.get('q') === 'broken' ? new Response('{"error":{"code":500}}', { status: 500 }) : fake(url, init),
  });
  t.after(h.close);
  const { status, body } = await h.send('POST', '/api/keywords/bulk', { keywords: ['broken', 'good'], cost: 2 });
  assert.equal(status, 200);
  assert.deepEqual(body.rows.map((r: any) => [r.keyword, r.score !== null, r.error !== null]), [['broken', false, true], ['good', true, false]]);
  assert.equal(body.searches.left, 99);
});

test('a click never spends more than the page showed: when the cost has grown since, nothing is spent and the new cost comes back', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: results('claude code', 'ai agents') }) });
  t.after(h.close);
  await h.get('/api/rank?video=MzwYKfSxToU&keyword=claude%20code'); // free to score, for 24 hours
  h.clock.advance(25 * 3_600_000);

  const stale = await h.send('POST', '/api/keywords/bulk', { keywords: ['claude code', 'ai agents'], cost: 1 });
  assert.equal(stale.status, 200);
  assert.equal(stale.body.costChanged, true);
  assert.deepEqual(stale.body.rows.map((r: any) => [r.score, r.free]), [[null, false], [null, false]]);
  assert.equal(searchCalls(h), 1); // only the rank check's

  const agreed = await h.send('POST', '/api/keywords/bulk', { keywords: ['claude code', 'ai agents'], cost: 2 });
  assert.equal(agreed.body.costChanged, false);
  assert.equal(searchCalls(h), 3);
  assert.equal((await h.send('POST', '/api/keywords/bulk', { keywords: ['n8n'] })).status, 400); // no cost agreed
});

test('at most 10 keywords, and at least one; a refused list spends nothing', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: results(...topics(11)) }) });
  t.after(h.close);
  assert.equal((await h.get(bulk(...topics(10), 'Topic 1'))).status, 200); // 10 different ones
  for (const keywords of [topics(11), [], [' '], 'claude', [1], undefined]) {
    const refused = await h.send('POST', '/api/keywords/bulk', { keywords, cost: 10 });
    assert.equal(refused.status, 400, JSON.stringify(keywords));
    assert.match(refused.body.error, /1 to 10 keywords/);
  }
  assert.equal((await h.get(bulk(...topics(11)))).status, 400);
  assert.equal(searchCalls(h), 0);
});

test('Enter or comma adds keywords as chips: tidied, without repeats, at most 10, and what does not fit stays typed', () => {
  assert.deepEqual(addKeywords([], '  Claude   Code '), { keywords: ['claude code'], rest: '' });
  assert.deepEqual(addKeywords(['claude code'], 'AI agents, claude code,, n8n\nmake.com'), { keywords: ['claude code', 'ai agents', 'n8n', 'make.com'], rest: '' });
  assert.deepEqual(addKeywords(topics(9), 'topic 3, ten, eleven, twelve'), { keywords: [...topics(9), 'ten'], rest: 'eleven, twelve' });
});

const score = (demand: number, competition: number, overall: number, rare = false) => ({ demand, competition, overall, rare }) as NonNullable<BulkRow['score']>;
const compared: BulkRow[] = [
  { keyword: 'claude code', words: 2, score: score(500_000, 51.8, 70.6), free: true, error: null },
  { keyword: 'odd phrase', words: 2, score: score(900_000, 20, 32, true), free: true, error: null },
  { keyword: 'n8n', words: 1, score: null, free: false, error: 'All used.' },
];

test('Compare marks the best of each number: most views, least competition, highest overall; rarely searched counts as 0 views', () => {
  assert.deepEqual(bestOf(compared), { demand: 500_000, competition: 20, overall: 70.6 });
  assert.equal(bestOf(compared.slice(0, 1)), null); // nothing to compare with
  assert.equal(bestOf(compared.slice(1)), null);
});

test('Export has a row for every keyword, and says why one has no score', () => {
  assert.deepEqual(bulkCsv(compared), [
    ['Keyword', 'Views per month', 'Competition', 'Overall', 'Number of words', 'Note'],
    ['claude code', '500000', '51.8', '70.6', '2', ''],
    ['odd phrase', '0', '20', '32', '2', 'Rarely searched'],
    ['n8n', '', '', '', '1', 'All used.'],
  ]);
  assert.equal(bulkCsv([{ ...compared[2], error: null }])[1][5], 'No score yet');
});

const row = (keyword: string, state: 'scored' | 'free' | 'new'): BulkRow =>
  ({ keyword, words: 1, score: state === 'scored' ? score(1, 1, 1) : null, free: state !== 'new', error: null });

test('before the click the page says how many keywords were not searched and what they cost', () => {
  assert.equal(costText([row('a', 'scored'), row('b', 'free'), row('c', 'new'), row('d', 'new')], 87),
    '2 of these 4 keywords were not searched in the last 24 hours. Scoring them uses 2 of the 87 searches left today.');
  assert.equal(costText([row('a', 'new')], 1), 'This keyword was not searched in the last 24 hours. Scoring it uses the last search left today.');
  assert.match(costText([row('a', 'new'), row('b', 'new')], 2), /uses all 2 searches left today\.$/);
  assert.equal(costText([row('a', 'scored'), row('b', 'free')], 0), 'All of these keywords were searched in the last 24 hours, so their scores are free.');
  assert.equal(costText([row('a', 'new'), row('b', 'new'), row('c', 'new')], 1),
    'These 3 keywords were not searched in the last 24 hours. Only 1 search is left today, so 2 keywords stay without a score.');
  assert.equal(costText([row('a', 'new'), row('b', 'free')], 0),
    '1 of these 2 keywords was not searched in the last 24 hours. No searches are left today, so 1 keyword stays without a score.');
});
