import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterKeywords, NO_FILTERS, shownPercent } from '../web/src/keyword-filters.ts';

const row = (keyword: string, demand: number, competition: number, rare = false) => ({ keyword, words: keyword.split(' ').length, score: { demand, competition, rare } });
const rows = [
  row('claude code', 2_000_000, 63.8), row('claude code for beginners', 100_000, 39.99), row('n8n tutorial', 99_999, 10),
  row('ai agents', 500_000, 40), row('odd phrase', 900_000, 5, true), { keyword: 'not scored', words: 2, score: null },
];
const kept = (filters: Partial<typeof NO_FILTERS>) => filterKeywords(rows, { ...NO_FILTERS, ...filters }).map((r) => r.keyword);

test('no filters keep every keyword', () => assert.equal(kept({}).length, 6));

test("Gems are vidIQ's: 100,000 or more and competition at most 39.99", () => {
  assert.deepEqual(kept({ gems: true }), ['claude code for beginners']);
});

test('demand, competition and word count filters; unscored keywords pass only the word count', () => {
  assert.deepEqual(kept({ minDemand: 1_000_000 }), ['claude code']);
  assert.deepEqual(kept({ minDemand: 1_000 }), ['claude code', 'claude code for beginners', 'n8n tutorial', 'ai agents']); // rarely searched counts as 0
  assert.deepEqual(kept({ maxCompetition: 19.99 }), ['n8n tutorial', 'odd phrase']);
  assert.deepEqual(kept({ maxWords: 3 }), ['claude code', 'n8n tutorial', 'ai agents', 'odd phrase', 'not scored']);
});

test("Rising's growth is shown as the real percent, rounded in steps that grow with it", () => {
  assert.deepEqual([12.3, 300, 423.7, 805.0067, 1454.4786, 43_210, 1_234_560].map(shownPercent), ['12%', '300%', '424%', '810%', '1,500%', '43,000%', '1,200,000%']);
  assert.deepEqual([-50, -805.0067, -775, 0, -0.2].map(shownPercent), ['-50%', '-810%', '-780%', '0%', '0%']); // the same steps below zero
});

test("Rising's growth filter keeps keywords that grew at least that much; one without growth fails it", () => {
  const rising = [{ ...row('a', 1, 1), growth: 120 }, { ...row('b', 1, 1), growth: 30 }, { ...row('c', 1, 1), growth: null }];
  assert.deepEqual(filterKeywords(rising, { ...NO_FILTERS, minGrowth: 50 }).map((r) => r.keyword), ['a']);
  assert.deepEqual(filterKeywords(rising, NO_FILTERS).map((r) => r.keyword), ['a', 'b', 'c']);
});
