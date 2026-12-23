import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countries, filterChannels, NO_CHANNEL_FILTERS, type ChannelFilters } from '../web/src/channel-filters.ts';

const NOW = Date.parse('2026-12-18T12:00:00Z');
const channel = (title: string, subscribers: number | null, views: number, avgViews: number | null, country: string | null, createdAt: string) => ({ title, subscribers, views, avgViews, country, createdAt });
const rows = [
  channel('new', 9_999, 50_000, 5_000, 'US', '2026-07-01T00:00:00Z'), channel('young', 10_000, 1_000_000, 10_000, 'GB', '2026-01-10T00:00:00Z'),
  channel('older', 99_999, 9_000_000, 99_999, 'US', '2024-12-01T00:00:00Z'), channel('old', 1_000_000, 80_000_000, 100_000, null, '2015-05-05T00:00:00Z'),
  channel('hidden', null, 2_000, null, null, '2023-01-01T00:00:00Z'),
];
const kept = (filters: Partial<ChannelFilters>) => filterChannels(rows, { ...NO_CHANNEL_FILTERS, ...filters }, NOW).map((c) => c.title);

test('no filters keep every channel', () => assert.equal(kept({}).length, 5));

test('the Subscribers filter leaves out channels that hide the number', () => {
  assert.deepEqual([kept({ subs: 's' }), kept({ subs: 'm' }), kept({ subs: 'l' }), kept({ subs: 'xl' })], [['new'], ['young', 'older'], [], ['old']]);
});

test('Views and Avg. views keep channels with at least that many', () => {
  assert.deepEqual(kept({ minViews: 1_000_000 }), ['young', 'older', 'old']);
  assert.deepEqual(kept({ minAvgViews: 100_000 }), ['old']);
  assert.deepEqual(kept({ minAvgViews: 10_000 }), ['young', 'older', 'old']);
});

test('Country offers only the countries found, by name; a channel without one passes only while it is off', () => {
  assert.deepEqual(countries(rows), [['GB', 'United Kingdom'], ['US', 'United States']]);
  assert.deepEqual(kept({ country: 'US' }), ['new', 'older']);
});

test('Channel age counts from the day the channel was made', () => {
  assert.deepEqual([kept({ age: 'half' }), kept({ age: 'year' }), kept({ age: 'three' }), kept({ age: 'more' })], [['new'], ['new', 'young'], ['older'], ['old', 'hidden']]);
});

test('filters work together', () => assert.deepEqual(kept({ country: 'US', minViews: 100_000 }), ['older']));
