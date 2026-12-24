import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BestTime } from '../server/best-time.ts';
import { headline, outcome, slotText, verdict } from '../web/src/best-time-text.ts';

const slot = (day: number, hour: number, times: number | null, videos: number, peak = false, channels = ['One', 'Two']) => ({ day, hour, videos, better: 0, channels, times, peak });
const map = (cells: BestTime['tracked']['cells']) => ({ videos: 0, channels: 2, cells, note: '' });
const best = (used: 'mine' | 'tracked', mine: BestTime['tracked']['cells'], tracked: BestTime['tracked']['cells']) =>
  ({ used, mine: { ...map(mine), needed: 10, left: { young: 0, uncounted: 0, fewOfKind: 0 } }, tracked: map(tracked) });

test('a time of the map in words', () => {
  assert.deepEqual([slotText({ day: 3, hour: 18 }), slotText({ day: 0, hour: 0 }), slotText({ day: 6, hour: 9 }), slotText({ day: 1, hour: 21 })],
    ['Wednesday, 6 PM to 9 PM', 'Sunday, 12 AM to 3 AM', 'Saturday, 9 AM to 12 PM', 'Monday, 9 PM to 12 AM']);
});

test('the page names the peaks, or says that none stands out or that there is too little data', () => {
  assert.equal(headline([slot(3, 18, 3, 24, true), slot(1, 9, 1, 24)]), 'Best time: Wednesday, 6 PM to 9 PM.');
  assert.equal(headline([slot(3, 18, 3, 24, true), slot(1, 9, 2, 24, true)]), 'Best times: Monday, 9 AM to 12 PM; Wednesday, 6 PM to 9 PM.');
  assert.match(headline([slot(3, 18, 1.4, 5)]), /^No time stands out/);
  assert.match(headline([slot(3, 18, null, 2)]), /^Too little data/);
});

test('a planned time is marked as peak or not, with its score, how many videos that rests on and whose', () => {
  const b = best('mine', [slot(3, 18, 1.5, 12, true, ['Agent Desk'])], [slot(3, 18, 1, 9), slot(1, 9, 0.8, 1), slot(2, 9, 0.8, 7)]);
  assert.deepEqual(verdict(b, '2026-12-30T10:00:00Z'), { mark: 'peak', short: 'Peak time', long: 'Peak time, score 75 of 100: 1.5 times the usual views, from 12 videos of yours.' });
  assert.deepEqual(verdict(b, '2026-12-29T01:00:00Z'), { mark: 'other', short: 'Not a peak time', long: 'Not a peak time, score 40 of 100: 0.8 times the usual views, from 7 videos of 2 channels you follow. That can be chance.' });
  assert.deepEqual(verdict(best('tracked', [], [slot(1, 9, null, 1)]), '2026-12-28T01:00:00Z'), { mark: 'unknown', short: 'Peak unknown', long: 'Too little data to say whether this is a peak time.' });
});

test('the Calendar says in one line whether there are peak times, and whose videos say so', () => {
  assert.equal(outcome(best('tracked', [], [slot(3, 18, 3, 24, true)])), 'Best time: Wednesday, 6 PM to 9 PM, going by the channels you follow. A star marks a plan at a peak time.');
  const own = 'going by your own videos, and by the channels you follow where you have too few.';
  assert.equal(outcome(best('mine', [slot(3, 18, 1, 24)], [slot(3, 18, 3, 24, true)])), `No peak time is known yet, ${own}`);
  assert.equal(outcome(best('mine', [slot(3, 18, 1, 24)], [slot(1, 9, 3, 24, true)])), `Best time: Monday, 9 AM to 12 PM, ${own} A star marks a plan at a peak time.`);
});
