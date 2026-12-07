import { test } from 'node:test';
import assert from 'node:assert/strict';
import { badgeTone } from '../web/src/score.ts';

test('outlier badge colour by score: grey under 2x, mint to 5x, amber to 13x, soft red from 13x', () => {
  const cases: [number, string][] = [
    [0.4, 'grey'], [1.99, 'grey'], [2, 'mint'], [3.5, 'mint'], [4.99, 'mint'],
    [5, 'amber'], [5.3, 'amber'], [12.99, 'amber'], [13, 'red'], [86, 'red'],
  ];
  for (const [score, tone] of cases) assert.equal(badgeTone(score), tone, String(score));
});
