import { test } from 'node:test';
import assert from 'node:assert/strict';
import { growthText, ranked, visibleRows } from '../web/src/leaderboard.ts';

test('growth reads like vidIQ: whole percents from 10, one decimal under it, times from 1,000%', () => {
  assert.deepEqual([124.1, -10, -9.5, -56.5, 1000, 1893.2].map(growthText), ['124%', '10%', '9.5%', '57%', '11×', '20×']);
});

test('ranking: highest first, channels without a number last in their given order', () => {
  const rows = [{ id: 'me', v: null }, { id: 'a', v: 5 }, { id: 'b', v: null }, { id: 'c', v: 9 }];
  assert.deepEqual(ranked(rows, (r) => r.v).map((r) => r.id), ['c', 'a', 'me', 'b']);
});

test('a long list shows the top 5 and the rows around mine, with a gap for the rest', () => {
  assert.deepEqual(visibleRows(4, 3), [0, 1, 2, 3]);
  assert.deepEqual(visibleRows(13, 10), [0, 1, 2, 3, 4, null, 9, 10, 11, null]);
  assert.deepEqual(visibleRows(8, 7), [0, 1, 2, 3, 4, 5, 6, 7]); // a gap of one row is shown, not cut
  assert.deepEqual(visibleRows(7, -1), [0, 1, 2, 3, 4, null]);
});
