import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Badge } from '../../server/extension-badges.ts';
import { csvRows, fits, NONE, pageScores, PRESETS, sorted, usualLikes, type Filters, type Row } from '../src/filter-rules.ts';

const NOW = Date.parse('2026-12-31T12:00:00Z'), ago = (days: number) => new Date(NOW - days * 86_400_000).toISOString();
let n = 0;
/** 1,000 views, 20 likes, 10 minutes, 10 days old, score 1, unless said otherwise. */
const row = (extra: Partial<Badge> = {}, card: Partial<Row> = {}): Row => {
  const id = 'video' + String(++n).padStart(6, '0'), short = card.short ?? false;
  return { id, title: 'A video', short, badge: { id, channelId: 'UC1', channelTitle: 'One', vph: 5, since: 'published', outlier: 1, subscribers: 50_000, views: 1_000, likes: 20, comments: 3, short, seconds: 600, ad: false, publishedAt: ago(10), checkedAt: ago(0), ...extra }, ...card };
};
const fit = (it: Row, filters: Partial<Filters>) => fits(it, { ...NONE, ...filters }, { now: NOW, usualLikes: 0.02 });

test('each filter lets through what it says, up to its edges', () => {
  const cases: [Partial<Filters>, Partial<Badge>, Partial<Badge>][] = [
    [{ views: '1000' }, { views: 1_000 }, { views: 999 }], [{ vph: '50' }, { vph: 50 }, { vph: 49 }], [{ vph: '1' }, { vph: 1 }, { vph: null }],
    [{ score: '2' }, { outlier: 2 }, { outlier: 1.99 }], [{ score: '2' }, { outlier: 9 }, { outlier: null }],
    [{ subs: 'small' }, { subscribers: 9_999 }, { subscribers: 10_000 }], [{ subs: 'mid' }, { subscribers: 99_999 }, { subscribers: 100_000 }], [{ subs: 'huge' }, { subscribers: 1_000_000 }, { subscribers: null }],
    [{ length: 'short' }, { seconds: 239 }, { seconds: 240 }], [{ length: 'mid' }, { seconds: 1_200 }, { seconds: 1_201 }], [{ length: 'long' }, { seconds: 1_201 }, { seconds: 1_200 }],
    [{ date: '7' }, { publishedAt: ago(6.9) }, { publishedAt: ago(7.1) }], [{ date: 'old' }, { publishedAt: ago(181) }, { publishedAt: ago(179) }],
  ];
  for (const [filters, yes, no] of cases) assert.deepEqual([fit(row(yes), filters), fit(row(no), filters)], [true, false], JSON.stringify(filters));
  assert.deepEqual([fit(row({}, { short: true }), { type: 'short' }), fit(row(), { type: 'short' }), fit(row(), { type: 'video' })], [true, false, true]);
  assert.deepEqual(['CLAUDE code', 'code claude', 'laude', 'claude cod x'].map((title) => fit(row({}, { title: 'Learn Claude Code today' }), { title })), [true, true, true, false], 'every word, in any order');
});

test('what is not known yet is neither yes nor no, unless another filter says no already', () => {
  assert.equal(fit(row({}, { badge: null }), { views: '1' }), null);
  assert.equal(fit(row({}, { badge: null, title: 'x' }), { title: 'y', views: '1' }), false);
  assert.equal(fit(row({}, { badge: null }), { type: 'video' }), true, 'needs no numbers');
  assert.equal(fit(row({ outlier: 'ask' }), { score: '2' }), null);
  assert.equal(fit(row({ outlier: 'ask', views: 1 }), { score: '2', views: '10' }), false);
  assert.equal(fit(row({ seconds: null }), { length: 'long' }), null);
});

test('the presets of a channel page', () => {
  const preset = (label: string) => PRESETS.find((p) => p.label === label)!, ok = (label: string, badge: Partial<Badge>) => fit(row(badge), preset(label).filters);
  assert.deepEqual(PRESETS.filter((p) => p.on === 'channel').map((p) => p.label), ['Outliers 2x+', 'Top hits', 'Evergreens', 'Hidden gems', 'Blowing up', 'Recent hits']);
  assert.deepEqual([ok('Outliers 2x+', { outlier: 2 }), ok('Outliers 2x+', { outlier: 1.9 })], [true, false]);
  assert.deepEqual([preset('Top hits').sort, ok('Top hits', { outlier: 1.2 }), ok('Top hits', { outlier: 0.9 })], ['views', true, false]);
  assert.deepEqual([ok('Evergreens', { publishedAt: ago(400), outlier: 1.5 }), ok('Evergreens', { publishedAt: ago(100), outlier: 9 })], [true, false]);
  assert.deepEqual([ok('Hidden gems', { outlier: 0.9, likes: 25 }), ok('Hidden gems', { outlier: 0.9, likes: 24 }), ok('Hidden gems', { outlier: 1, likes: 90 }), ok('Hidden gems', { outlier: 0.5, likes: null })], [true, false, false, false], 'usual here: 20 likes per 1,000 views');
  assert.deepEqual([ok('Blowing up', { vph: 50, publishedAt: ago(29) }), ok('Blowing up', { vph: 50, publishedAt: ago(31) }), ok('Blowing up', { vph: 49, publishedAt: ago(1) })], [true, false, false]);
  assert.deepEqual([ok('Recent hits', { outlier: 1.5, publishedAt: ago(89) }), ok('Recent hits', { outlier: 1.5, publishedAt: ago(91) })], [true, false]);
});

test('sorting: the highest first, what has no number last, the rest as YouTube had it', () => {
  const a = row({ views: 5, outlier: 3, publishedAt: ago(3) }), b = row({ views: 9, outlier: 'ask', publishedAt: ago(1) }), c = row({}, { badge: null }), d = row({ views: 5, outlier: 7, publishedAt: ago(2) }), all = [a, c, b, d];
  const by = (sort: Parameters<typeof sorted>[1]) => sorted(all, sort).map((r) => 'abcd'[[a, b, c, d].indexOf(r)]).join('');
  assert.deepEqual([by(''), by('views'), by('score'), by('newest'), by('oldest')], ['acbd', 'badc', 'dacb', 'bdac', 'adbc']);
});

test("on a channel page the scores come from the videos on it, by the site's own rule", () => {
  // Ten videos of 100 views and one of 710, newest first: the middle one of ten is 100.
  const list = [710, ...Array(10).fill(100)].map((views, i) => row({ views, outlier: 'ask', publishedAt: ago(i + 1) }));
  assert.deepEqual(pageScores(list).map((r) => r.badge!.outlier), [7.1, ...Array(10).fill(1)]);
  assert.equal(pageScores(list.toReversed()).at(-1)!.badge!.outlier, 7.1, 'oldest first is fine too');
  // By popularity the page holds only the best videos: the usual one is not among them.
  const popular = [3, 9, 1, 7, 2, 8, 4, 11, 5, 10, 6].map((i) => list[i - 1]);
  assert.ok(pageScores(popular).every((r) => r.badge!.outlier === 'ask'));
  assert.deepEqual(pageScores([row({ outlier: 4.4 }), ...list]).map((r) => r.badge!.outlier).slice(0, 2), [4.4, 7.1], 'one our server knows stays');
  assert.deepEqual(pageScores(list.slice(0, 4)).map((r) => r.badge!.outlier), Array(4).fill(null), 'fewer than 5: no score');
});

test('the usual like rate is the middle one', () => {
  assert.equal(usualLikes([row({ likes: 10 }), row({ likes: 30 }), row({ likes: 500 }), row({ likes: null }), row({}, { badge: null })]), 0.03);
  assert.equal(usualLikes([]), null);
});

test('the table for a spreadsheet', () => {
  const short = row({ outlier: 'ask', vph: null, subscribers: null, likes: null, seconds: 42 }, { short: true, title: 'S' });
  assert.deepEqual(csvRows([short, row({}, { badge: null, title: 'T' })]), [
    ['Video ID', 'Title', 'Link', 'Type', 'Views', 'VPH', 'Outlier score', 'Channel', 'Subscribers', 'Published', 'Length (seconds)', 'Likes', 'Comments'],
    [short.id, 'S', 'https://www.youtube.com/shorts/' + short.id, 'Short', '1000', '', '', 'One', '', ago(10), '42', '', '3'],
    ['video' + String(n).padStart(6, '0'), 'T', 'https://www.youtube.com/watch?v=video' + String(n).padStart(6, '0'), 'Video', ...Array(9).fill('')],
  ]);
});
