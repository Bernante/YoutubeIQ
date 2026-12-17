import { test } from 'node:test';
import assert from 'node:assert/strict';
import { filterKeywords, NO_FILTERS } from '../web/src/keyword-filters.ts';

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
