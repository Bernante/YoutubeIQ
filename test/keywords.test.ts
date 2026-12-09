import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { startTestApp, tempDir, type Responder } from './harness.ts';
import { fakeChannel, fakeVideo, fakeYouTube, type FakeVideo } from './fake-youtube.ts';

const DAY = 86_400_000;
const NOW = '2026-12-18T12:00:00.000Z';
const daysBefore = (d: number) => new Date(Date.parse(NOW) - d * DAY).toISOString();
const SUGGEST = 'https://suggestqueries.google.com/complete/search';

const ch = fakeChannel(1, '@someone');

type Fake = { suggestions?: Record<string, string[]>; suggestFails?: boolean; results?: Record<string, FakeVideo[]> };

/** YouTube's autocomplete + search.list (top results per phrase), on top of the usual videos.list fake. */
function fakeKeywords(opts: Fake): Responder {
  const all = Object.values(opts.results ?? {}).flat();
  const youtube = fakeYouTube([ch], all);
  return (url, init) => {
    if (url.origin + url.pathname === SUGGEST) {
      if (opts.suggestFails) return new Response('down', { status: 503 });
      const q = url.searchParams.get('q')!;
      return [q, opts.suggestions?.[q] ?? [], [], {}];
    }
    if (url.pathname === '/youtube/v3/search') {
      const found = opts.results?.[url.searchParams.get('q')!] ?? [];
      return { pageInfo: { totalResults: found.length * 1000 }, items: found.map((v) => ({ id: { kind: 'youtube#video', videoId: v.id } })) };
    }
    return youtube(url, init);
  };
}

// Worked example (docs/keywords-rea.md, ticket 08):
// A: 10 days old, 240,000 views; counts as 1 month, so 240,000 views/month.
// B: 100 days old (3.285 months), 1,000,000 views, so 304,375 views/month. Demand = 544,375.
// Volume = 100 * ln(544,375) / ln(5,000,000) = 85.6.
// Competition = 68 - 9 * log10(55 days avg age) + 4 * log10(620,000 avg views / (55 * 24) h) + 5 * 0 fresh = 63.0.
// Overall = 0.6 * 85.6 + 0.4 * (100 - 63.0) = 66.2.
const exampleResults = () => [
  fakeVideo(ch, daysBefore(10), { views: 240_000 }),
  fakeVideo(ch, daysBefore(100), { views: 1_000_000 }),
];

test('searching a topic scores it from its top results and lists YouTube autocomplete ideas', async (t) => {
  const h = await startTestApp({
    now: NOW,
    fixtures: fakeKeywords({
      suggestions: { 'claude code': ['claude code', 'claude code tutorial', 'claude code vs codex'] },
      results: { 'claude code': exampleResults() },
    }),
  });
  t.after(h.close);

  const { status, body } = await h.get('/api/keywords?q=claude%20code');
  assert.equal(status, 200);
  assert.deepEqual(body.keyword, {
    keyword: 'claude code', words: 2, results: 2000, topViews: 1_240_000,
    demand: 544_375, volume: 85.6, competition: 63, overall: 66.2, updatedAt: NOW,
  });
  // Ideas are not scored until clicked (each score is one search), like vidIQ's "-".
  assert.deepEqual(body.ideas, [
    { keyword: 'claude code tutorial', words: 3, score: null },
    { keyword: 'claude code vs codex', words: 4, score: null },
  ]);
});

test('when YouTube autocomplete is down, the typed phrase is still scored, with no ideas', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ suggestFails: true, results: { 'claude code': exampleResults() } }) });
  t.after(h.close);
  const { status, body } = await h.get('/api/keywords?q=claude%20code');
  assert.equal(status, 200);
  assert.equal(body.keyword.overall, 66.2);
  assert.deepEqual(body.ideas, []);
});

test('fresh uploads and faster views raise competition; total views alone do not', async (t) => {
  // Same ages, ten times the views each: views per hour rises, so competition rises (4 * log10(10) = +4).
  // Same views but five days old instead of 100: younger and fresher, so competition rises a lot more.
  const base = () => [fakeVideo(ch, daysBefore(100), { views: 50_000 }), fakeVideo(ch, daysBefore(100), { views: 50_000 })];
  const faster = () => [fakeVideo(ch, daysBefore(100), { views: 500_000 }), fakeVideo(ch, daysBefore(100), { views: 500_000 })];
  const fresh = () => [fakeVideo(ch, daysBefore(5), { views: 50_000 }), fakeVideo(ch, daysBefore(5), { views: 50_000 })];
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: { base: base(), faster: faster(), fresh: fresh() } }) });
  t.after(h.close);
  const comp = async (q: string) => (await h.get('/api/keywords?q=' + q)).body.keyword.competition;
  const [b, f, n] = [await comp('base'), await comp('faster'), await comp('fresh')];
  assert.equal(f - b, 4);
  assert.ok(n > f, `fresh ${n} should beat faster ${f}`);
});

test('a repeat search within 24 hours comes from the cache and costs no units; after 24 hours it is fetched again', async (t) => {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results: { 'claude code': exampleResults() } }) });
  t.after(h.close);
  const used = async () => (await h.get('/api/quota')).body.used;
  const searches = () => h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length;

  await h.get('/api/keywords?q=claude%20code');
  assert.equal(await used(), 101); // search.list 100 + videos.list 1

  h.clock.advance(3 * 3_600_000);
  const again = await h.get('/api/keywords?q=Claude%20%20Code'); // same keyword, other spelling
  assert.equal(again.body.keyword.updatedAt, NOW);
  assert.equal(await used(), 101);

  h.clock.advance(20 * 3_600_000); // 23 h: still cached (a new Pacific day, so count calls, not today's units)
  await h.get('/api/keywords?q=claude%20code');
  assert.equal(searches(), 1);

  h.clock.advance(2 * 3_600_000); // 25 h
  await h.get('/api/keywords?q=claude%20code');
  assert.equal(searches(), 2);
});

test('ideas already scored in the last 24 hours show their score; the rest stay unscored', async (t) => {
  const h = await startTestApp({
    now: NOW,
    fixtures: fakeKeywords({
      suggestions: { 'claude code': ['claude code tutorial', 'claude code vs codex'] },
      results: { 'claude code': exampleResults(), 'claude code tutorial': exampleResults() },
    }),
  });
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code%20tutorial'); // clicking an idea searches it
  const { body } = await h.get('/api/keywords?q=claude%20code');
  assert.deepEqual(body.ideas.map((i: any) => [i.keyword, i.score?.overall ?? null]), [
    ['claude code tutorial', 66.2],
    ['claude code vs codex', null],
  ]);
});

test('50 keyword searches a Pacific day: the 51st is refused, cached repeats still work, and it resets at midnight', async (t) => {
  const results: Record<string, FakeVideo[]> = {};
  for (let i = 1; i <= 52; i++) results['topic ' + i] = exampleResults();
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results }) });
  t.after(h.close);

  assert.deepEqual((await h.get('/api/keywords/limit')).body, { used: 0, limit: 50, left: 50, resetsAt: '2026-12-19T08:00:00.000Z' });
  for (let i = 1; i <= 50; i++) {
    const res = await h.get('/api/keywords?q=topic%20' + i);
    assert.equal(res.status, 200, 'search ' + i);
    assert.equal(res.body.searchesLeft, 50 - i);
  }
  const refused = await h.get('/api/keywords?q=topic%2051');
  assert.equal(refused.status, 429);
  assert.match(refused.body.error, /50 keyword searches/);
  assert.equal(h.calls.filter((c) => c.url.includes('/youtube/v3/search')).length, 50); // refused before spending units

  assert.equal((await h.get('/api/keywords?q=topic%201')).status, 200); // a cached repeat costs nothing, so it is allowed

  h.clock.set('2026-12-19T08:00:00.000Z'); // midnight Pacific
  const next = await h.get('/api/keywords?q=topic%2051');
  assert.equal(next.status, 200);
  assert.equal(next.body.searchesLeft, 49);
});

test('two searches at once for the 50th search: only one gets through', async (t) => {
  const results: Record<string, FakeVideo[]> = {};
  for (let i = 1; i <= 51; i++) results['topic ' + i] = exampleResults();
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords({ results }) });
  t.after(h.close);
  for (let i = 1; i <= 49; i++) assert.equal((await h.get('/api/keywords?q=topic%20' + i)).status, 200);

  const both = await Promise.all([h.get('/api/keywords?q=topic%2050'), h.get('/api/keywords?q=topic%2051')]);
  assert.deepEqual(both.map((r) => r.status).sort(), [200, 429]);
  assert.equal((await h.get('/api/keywords/limit')).body.used, 50);
});

test('a search that YouTube fails gives its count back', async (t) => {
  const fake = fakeKeywords({ results: { 'topic 1': exampleResults() } });
  const h = await startTestApp({
    now: NOW,
    fixtures: (url, init) => url.pathname === '/youtube/v3/search' && url.searchParams.get('q') === 'broken'
      ? new Response('{"error":{"code":500}}', { status: 500 })
      : fake(url, init),
  });
  t.after(h.close);

  assert.equal((await h.get('/api/keywords?q=broken')).status, 502);
  assert.equal((await h.get('/api/keywords/limit')).body.used, 0);
  assert.equal((await h.get('/api/keywords?q=topic%201')).body.searchesLeft, 49);
});

test('saved keywords keep their last score and survive a restart and the 30-day cleanup; unsave removes them', async (t) => {
  const dataDir = join(tempDir('yiq-kw-'), 'pglite');
  const fixtures = fakeKeywords({ results: { 'claude code': exampleResults() } });
  const first = await startTestApp({ now: NOW, dataDir, fixtures });
  t.after(first.close); // closed here, not inline, so a failed assertion can't leave the server running
  await first.get('/api/keywords?q=claude%20code');
  assert.equal((await first.send('POST', '/api/keywords/saved', { keyword: ' Claude Code ' })).status, 201);
  assert.equal((await first.send('POST', '/api/keywords/saved', { keyword: 'n8n tutorial' })).status, 201); // never searched: no score yet
  await first.close(); // the database folder opens in one app at a time

  const later = await startTestApp({ now: '2027-02-01T12:00:00.000Z', dataDir, fixtures }); // 45 days on
  t.after(later.close);
  await later.app.jobs.run('daily'); // includes the 30-day cleanup
  const { body } = await later.get('/api/keywords/saved');
  assert.deepEqual(body.keywords.map((k: any) => [k.keyword, k.words, k.score?.overall ?? null, k.score?.updatedAt ?? null]), [
    ['n8n tutorial', 2, null, null],
    ['claude code', 2, 66.2, NOW], // newest saved first; score shows when it was fetched
  ]);

  assert.equal((await later.send('DELETE', '/api/keywords/saved?keyword=claude%20code')).status, 204);
  assert.deepEqual((await later.get('/api/keywords/saved')).body.keywords.map((k: any) => k.keyword), ['n8n tutorial']);
});

test('saving needs a keyword', async (t) => {
  const h = await startTestApp({ now: NOW });
  t.after(h.close);
  assert.equal((await h.send('POST', '/api/keywords/saved', { keyword: '  ' })).status, 400);
});
