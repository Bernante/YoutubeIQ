import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { BestTime } from '../server/best-time.ts';
import { headline, outcome, slotText, standIn, verdict } from '../web/src/best-time-text.ts';

const slot = (day: number, hour: number, times: number | null, videos: number, peak = false, channels = ['One', 'Two']) => ({ day, hour, videos, better: 0, channels, times, peak });
const map = (cells: BestTime['tracked']['cells'], enough = true) => ({ videos: cells.length, channels: 2, cells, enough, note: '' });
const best = (used: 'mine' | 'tracked', mine: BestTime['tracked']['cells'], tracked: BestTime['tracked']['cells']) =>
  ({ used, mine: { ...map(mine), needed: 10, left: { ads: 0, young: 0, uncounted: 0, fewOfKind: 0 } }, tracked: map(tracked) });

test('a time of the map in words', () => {
  assert.deepEqual([slotText({ day: 3, hour: 18 }), slotText({ day: 0, hour: 0 }), slotText({ day: 6, hour: 9 }), slotText({ day: 1, hour: 21 })],
    ['Wednesday, 6 PM to 9 PM', 'Sunday, 12 AM to 3 AM', 'Saturday, 9 AM to 12 PM', 'Monday, 9 PM to 12 AM']);
});

test('the page names the peaks, or says that none stands out or that there is too little data', () => {
  assert.equal(headline(map([slot(3, 18, 3, 24, true), slot(1, 9, 1, 24)])), 'Best time: Wednesday, 6 PM to 9 PM.');
  assert.equal(headline(map([slot(3, 18, 3, 24, true), slot(1, 9, 2, 24, true)])), 'Best times: Monday, 9 AM to 12 PM; Wednesday, 6 PM to 9 PM.');
  assert.match(headline(map([slot(3, 18, 1.4, 5)])), /^No time stands out/);
  assert.match(headline(map([slot(3, 18, 5, 3)], false)), /^Too little data/);
});

test('a planned time is marked as peak or not, with its score, how many videos that rests on and whose', () => {
  const b = best('mine', [slot(3, 18, 1.5, 12, true, ['Agent Desk'])], [slot(3, 18, 1, 9), slot(1, 9, 0.8, 1), slot(2, 9, 0.8, 7)]);
  assert.deepEqual(verdict(b, '2026-12-30T10:00:00Z'), { mark: 'peak', short: 'Peak time', long: 'Peak time, score 75 of 100: 1.5 times the usual views, from 12 videos of yours.' });
  assert.deepEqual(verdict(b, '2026-12-29T01:00:00Z'), { mark: 'other', short: 'Not a peak time', long: 'Not a peak time, score 40 of 100: 0.8 times the usual views, from 7 videos of 2 channels you follow. A peak gets at least 1.25 times the usual views.' });
  assert.match(verdict(best('tracked', [], [slot(1, 9, 1.6, 4)]), '2026-12-28T01:00:00Z').long, /^Not a peak time, score 80 .* That can be luck\.$/);
  assert.deepEqual(verdict(best('tracked', [], [slot(1, 9, null, 1)]), '2026-12-28T01:00:00Z'), { mark: 'unknown', short: 'Peak unknown', long: 'Too little data to say whether this is a peak time.' });
});

test('the Calendar says in one line whether there are peak times, and whose videos say so', () => {
  assert.equal(outcome(best('tracked', [], [slot(3, 18, 3, 24, true)])), 'Best time: Wednesday, 6 PM to 9 PM, going by the channels you follow. A star marks a plan at a peak time.');
  const own = 'going by your own videos, and by the channels you follow where you have too few.';
  assert.equal(outcome(best('mine', [slot(3, 18, 1, 24)], [slot(3, 18, 3, 24, true)])), `No peak time is known yet, ${own}`);
  assert.equal(outcome(best('mine', [slot(3, 18, 1, 24)], [slot(1, 9, 3, 24, true)])), `Best time: Monday, 9 AM to 12 PM, ${own} A star marks a plan at a peak time.`);
});

test('nothing is said about channels I follow when there are none to go by', () => {
  assert.equal(outcome(best('tracked', [], [])), 'No peak time is known yet: there are too few videos of yours, and none of channels you follow to go by.');
  assert.equal(outcome(best('mine', [slot(3, 18, 1, 24)], [])), 'No peak time is known yet, going by your own videos.');
  assert.equal(standIn(best('mine', [slot(3, 18, 1, 24)], [])), null);
});

test('beside my own map stands what the followed channels say where I have too few videos', () => {
  const b = best('mine', [slot(3, 18, 1, 24), slot(1, 9, null, 1)], [slot(3, 18, 3, 24, true), slot(1, 9, 2, 24, true)]);
  assert.equal(standIn(b), 'Where you have too few videos, the score below and the Calendar go by the channels you follow. Best time: Monday, 9 AM to 12 PM.');
  assert.equal(standIn(best('tracked', [], [slot(1, 9, 2, 24, true)])), null);
});
