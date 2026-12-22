import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp } from './harness.ts';
import { fakeChannel, fakeKeywords, fakeVideo, type FakeKeywords } from './fake-youtube.ts';

const NOW = '2026-12-18T12:00:00.000Z';
const video = fakeVideo(fakeChannel(1, '@someone'), '2026-12-10T00:00:00Z', { views: 240_000 });
const LETTERS = [...'abcdefghijklmnopqrstuvwxyz'];
/** Autocomplete answers for a phrase + every letter: nothing, except what `known` gives. */
const letters = (phrase: string, known: Record<string, string[]>) => Object.fromEntries(LETTERS.map((l) => [`${phrase} ${l}`, known[l] ?? []]));

async function setup(opts: FakeKeywords) {
  const h = await startTestApp({ now: NOW, fixtures: fakeKeywords(opts) });
  const list = async (tab: string, q = 'Claude%20%20Code') => (await h.get(`/api/keywords/list?q=${q}&tab=${tab}`)).body;
  const asked = () => h.calls.filter((c) => c.url.includes('/complete/search')).map((c) => new URL(c.url).searchParams.get('q'));
  return { h, list, asked, words: async (tab: string) => (await list(tab)).rows.map((r: any) => r.keyword) };
}

test('Related is the autocomplete of the phrase, under the phrase itself, without repeats', async (t) => {
  const { h, list } = await setup({ suggestions: { 'claude code': ['claude code', 'Claude Code tutorial', 'claude code  tutorial', 'claude code vs codex'] } });
  t.after(h.close);
  assert.deepEqual(await list('related'), { rows: [
    { keyword: 'claude code', words: 2, score: null }, { keyword: 'claude code tutorial', words: 3, score: null }, { keyword: 'claude code vs codex', words: 4, score: null },
  ], incomplete: false });
});

test('Matching terms ask the phrase with each letter after it and keep ideas that hold every word', async (t) => {
  const { h, words, asked } = await setup({ suggestions: {
    'claude code': ['claude code', 'claude code tutorial'],
    ...letters('claude code', { a: ['claude code agents', 'code with claude app', 'cloud code academy'], t: ['claude code tutorial', 'claude code tips'] }),
  } });
  t.after(h.close);
  assert.deepEqual(await words('matching'), ['claude code', 'claude code tutorial', 'claude code agents', 'code with claude app', 'claude code tips']);
  assert.deepEqual(asked(), ['claude code', ...LETTERS.map((l) => 'claude code ' + l)]);
});

test('Questions ask question words before the phrase and keep ideas that start with one', async (t) => {
  const { h, words } = await setup({ suggestions: {
    'how claude code': ['how claude code works', 'how to use claude code'], 'what claude code': ['what is claude code', 'claude code what is it'],
    'why claude code': [], 'when claude code': [], 'can claude code': ['can claude code make apps', 'how to use claude code'], 'is claude code': ['is claude code free'],
  } });
  t.after(h.close);
  assert.deepEqual(await words('questions'), ['claude code', 'how claude code works', 'how to use claude code', 'what is claude code', 'can claude code make apps', 'is claude code free']);
});

test('lists use no search and no units, are kept 24 hours, and show a score only for what was searched', async (t) => {
  const { h, list, asked } = await setup({
    suggestions: { 'claude code': ['claude code tutorial'], ...letters('claude code', { v: ['claude code vs codex'] }), 'claude code tutorial': [] },
    results: { 'claude code tutorial': [video] },
  });
  t.after(h.close);
  await h.get('/api/keywords?q=claude%20code%20tutorial');
  const before = [(await h.get('/api/quota')).body.used, (await h.get('/api/keywords/limit')).body.used];
  const scored = async () => (await list('matching')).rows.map((r: any) => [r.keyword, r.score !== null]);
  assert.deepEqual(await scored(), [['claude code', false], ['claude code tutorial', true], ['claude code vs codex', false]]);
  const requests = asked().length;
  await scored();
  assert.equal(asked().length, requests);
  assert.deepEqual([(await h.get('/api/quota')).body.used, (await h.get('/api/keywords/limit')).body.used], before);
  h.clock.advance(25 * 3_600_000);
  await scored();
  assert.equal(asked().length, requests * 2 - 1); // the first count holds the search's own autocomplete too
});

test('when autocomplete fails for some letters the rest still shows, says so, and is asked again next time', async (t) => {
  const suggestions: Record<string, string[]> = { 'claude code': ['claude code tutorial'], ...letters('claude code', { b: ['claude code basics'] }) };
  delete suggestions['claude code c'];
  const { h, list } = await setup({ suggestions });
  t.after(h.close);
  const first = await list('matching');
  assert.deepEqual([first.rows.length, first.incomplete], [3, true]);
  suggestions['claude code c'] = ['claude code course'];
  const second = await list('matching');
  assert.deepEqual([second.rows.at(-1).keyword, second.incomplete], ['claude code course', false]);
});

test('an unknown list or an empty phrase is refused', async (t) => {
  const { h } = await setup({});
  t.after(h.close);
  assert.equal((await h.get('/api/keywords/list?q=ai&tab=other')).status, 400);
  assert.equal((await h.get('/api/keywords/list?q=%20&tab=matching')).status, 400);
});
