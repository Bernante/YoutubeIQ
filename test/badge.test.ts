import { test } from 'node:test';
import assert from 'node:assert/strict';
import { agoFrom, badgeTone, engagementLabel, outlierText, shortNumber, vphText } from '../web/src/score.ts';

test('outlier badge colour by score: grey under 2x, mint to 5x, amber to 13x, soft red from 13x', () => {
  const cases: [number, string][] = [
    [0.4, 'grey'], [1.99, 'grey'], [2, 'mint'], [3.5, 'mint'], [4.99, 'mint'],
    [5, 'amber'], [5.3, 'amber'], [12.99, 'amber'], [13, 'red'], [86, 'red'],
  ];
  for (const [score, tone] of cases) assert.equal(badgeTone(score), tone, String(score));
});

// Texts read on vidIQ's cards for these exact values (app.vidiq.com, 2026-12-19).
test('scores, views per hour, views and subscribers read as on vidIQ\'s cards', () => {
  assert.deepEqual([3.09, 146.35, 1.78, 27.15, 7.19, 39.05, 12.2, 8.83, 0.68].map(outlierText), ['3.1x', '>100x', '1.8x', '27x', '7.2x', '39x', '12x', '8.8x', '0.68x']);
  assert.deepEqual([779.56, 497.54, 18.4, 5.32, 1.06].map(vphText), ['780 VPH', '498 VPH', '18 VPH', '5.3 VPH', '1.1 VPH']);
  assert.deepEqual([0.27, null].map(vphText), [null, null]); // vidIQ leaves the pill out under 1
  assert.deepEqual([10_354, 2_004_940, 2_862, 378_000, 157, 1_116].map(shortNumber), ['10K', '2M', '2.9K', '378K', '157', '1.1K']);
});

// The rule matched all 61 cards read on vidIQ that day: a month from 26 days on.
test('ages are rounded and never in weeks, as on vidIQ', () => {
  const now = Date.parse('2026-12-19T10:30:00Z');
  const cases = [['2026-12-18T18:46:59Z', '16 hours ago'], ['2026-11-26T12:00:00Z', '23 days ago'], ['2026-12-03T12:00:00Z', '16 days ago'], ['2026-11-20T10:30:00Z', '1 month ago'], ['2026-12-18T09:30:00Z', '1 day ago'], ['2026-01-10T12:00:00Z', '1 year ago'],
    ['2026-10-30T12:00:00Z', '2 months ago'], ['2026-11-09T12:00:00Z', '1 month ago'], ['2026-09-20T12:00:00Z', '3 months ago'], ['2024-12-18T12:00:00Z', '2 years ago']];
  for (const [iso, text] of cases) assert.equal(agoFrom(iso, now), text, iso);
});

test('engagement in vidIQ\'s words', () => {
  assert.deepEqual([0.002, 0.01, 0.013, 0.019, 0.021, 0.027].map(engagementLabel), ['Bad', 'Bad', 'Average', 'Average', 'Good', 'Good']);
});
