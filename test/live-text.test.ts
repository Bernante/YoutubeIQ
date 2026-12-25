import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { LiveStats } from '../server/live-stats.ts';
import { about, shown, valueOf } from '../web/src/live-text.ts';

const missing = { views: null, why: 'collecting' as const, since: '2026-12-24T16:15:00.000Z', ready: '2026-12-26T16:15:00.000Z' };
const stats: LiveStats = {
  show: ['views60m', 'views48h', 'subscribers'], exact: false, step: 15, followed: true, videos: 8, checkedAt: '2026-12-25T06:15:00.000Z', paused: null,
  numbers: {
    views60m: { views: 22, from: '2026-12-25T05:15:00.000Z', to: '2026-12-25T06:15:00.000Z', leftOut: 0, bars: [], top: [] }, views48h: missing, views7d: { views: null, why: 'late' },
    watch7d: { minutes: 91, start: '2026-12-16', end: '2026-12-22', days: [] }, subscribers: { count: 16, at: '2026-12-25T04:00:00.000Z', days: [] },
  },
};

test('a number shows exact or rounded, and watch time in hours and minutes', () => {
  assert.deepEqual([shown('views7d', 1_234, true), shown('views7d', 1_234, false), shown('views60m', -3, true)], ['1,234', '1.2K', '-3']);
  assert.deepEqual([shown('watch7d', 45, false), shown('watch7d', 91, true), shown('watch7d', 91, false), shown('watch7d', 90_000, false)], ['45 min', '1 h 31 min', '1.5 h', '1.5K h']);
  assert.deepEqual([valueOf('views60m', stats), valueOf('views48h', stats), valueOf('watch7d', stats), valueOf('subscribers', stats)], [22, null, 91, 16]);
});

test('every number says what it covers: the times in Manila, the 15-minute steps, and that watch time is late', () => {
  const views = about('views60m', stats).join(' ');
  assert.match(views, /^Dec 25, 1:15 PM to Dec 25, 2:15 PM, the last check\./);
  assert.match(views, /15-minute steps from the public view counts of your newest videos, 50 at most/);
  assert.match(about('watch7d', stats)[0], /^Dec 16 to Dec 22: .* 2 to 3 days late/);
  assert.match(about('subscribers', stats)[0], /^As YouTube showed it on Dec 25, 12:00 PM/);
});

test('a missing number says why, and when it comes', () => {
  const say = (name: Parameters<typeof about>[0], change: Partial<LiveStats> = {}, numbers: Partial<LiveStats['numbers']> = {}) => about(name, { ...stats, ...change, numbers: { ...stats.numbers, ...numbers } }).join(' ');
  assert.match(say('views48h'), /first one of this period was on Dec 25, 12:15 AM\. The number comes on Dec 27, 12:15 AM\..*15-minute steps/);
  assert.match(say('views48h', { paused: '2026-12-26T08:00:00.000Z' }), /Dec 27, 12:15 AM at the earliest\. The checks wait/);
  assert.match(say('views7d', { checkedAt: null }), /no check yet/);
  assert.match(say('views48h', {}, { views48h: { views: 5, from: missing.since, to: missing.ready, leftOut: 7, bars: [], top: [] } }), /Not in it: 7 views of videos that came out earlier/);
  assert.match(say('views7d', { followed: false }), /Connect your channel/);
  assert.match(say('views7d', { videos: 0 }), /no public video/);
  assert.match(say('views60m', { paused: '2026-12-26T08:00:00.000Z' }, { views60m: { views: null, why: 'late' } }), /last check was on Dec 25, 2:15 PM.*wait until Dec 26, 4:00 PM/);
  assert.match(say('watch7d', {}, { watch7d: { minutes: null, connected: false } }), /not connected to Google/);
  assert.match(say('watch7d', {}, { watch7d: { minutes: null, error: 'Quota' } }), /No watch time just now: Quota/);
});
