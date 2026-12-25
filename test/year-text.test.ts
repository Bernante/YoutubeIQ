import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { YearInReview } from '../server/year.ts';
import { journeyOf, slidesOf, words } from '../web/src/year-text.ts';

const months = (views: (number | null)[], uploads: number[]) => Array.from({ length: 12 }, (_, i) => ({ month: `2026-${String(i + 1).padStart(2, '0')}`, views: views[i] ?? 0, uploads: uploads[i] ?? 0 }));
const zeros = Array(11).fill(0);
const year = (over: Partial<YearInReview> = {}): YearInReview => ({
  channel: { title: 'Agent Desk', handle: '@agentdesk', thumbnail: null }, year: 2026, years: [2026], connected: true, why: null, counted: { start: '2026-01-01', end: '2026-12-22' },
  numbers: { views: 15_805, hours: 120, gained: 21, lost: 2, best: { month: '2026-12', views: 15_805 } }, months: months([...zeros, 15_805], [...zeros, 8]),
  video: { id: 'MzwYKfSxToU', title: 'Ten skills', thumbnail: null, views: 9000, hours: 1 }, videoNote: null, uploads: { total: 8, long: 1, shorts: 7, until: '2026-12-25' },
  journey: { first: null, count: 0, counted: true, views: [], best: [] }, ...over,
});
const slide = (y: YearInReview, key: string) => slidesOf(y).find((s) => s.key === key)!;

test('a slide for views, watch time, subscribers, best video, best month and uploads, and one with all of it', () => {
  assert.deepEqual(slidesOf(year()).map((s) => s.key), ['views', 'watch-time', 'subscribers', 'best-video', 'best-month', 'uploads', 'my-year']);
  const said = Object.fromEntries(slidesOf(year()).map((s) => [s.key, [s.big, s.unit, ...s.lines]]));
  assert.deepEqual(said, {
    views: ['15,805', 'views', 'Jan 1 to Dec 22, 2026'],
    'watch-time': ['120', 'hours watched', 'About 5 days without a break', 'Jan 1 to Dec 22, 2026'],
    subscribers: ['+19', 'subscribers', '21 joined, 2 left', 'Jan 1 to Dec 22, 2026'],
    'best-video': ['9,000', 'views', '1 hour watched, Jan 1 to Dec 22, 2026'],
    'best-month': ['December', '15,805 views', 'The only month with views', 'Jan 1 to Dec 22, 2026'],
    uploads: ['8', 'videos published', '1 long video, 7 Shorts', 'Jan 1 to Dec 25, 2026'],
    'my-year': ['', '', 'Jan 1 to Dec 22, 2026', 'Videos published: to Dec 25, 2026'],
  });
  assert.deepEqual(slide(year(), 'my-year').rows, [['Views', '15,805'], ['Hours watched', '120'], ['Subscribers', '+19'], ['Videos published', '8'], ['Best month', 'December']]);
});

test('an empty year has no best video or best month, and nothing is made up', () => {
  const empty = year({ numbers: { views: 0, hours: 0, gained: 0, lost: 0, best: null }, months: months([], []), video: null, uploads: { total: 0, long: 0, shorts: 0, until: '2026-12-25' } });
  assert.deepEqual(slidesOf(empty).map((s) => [s.key, s.big, s.unit]), [['views', '0', 'views'], ['watch-time', '0', 'hours watched'], ['subscribers', '0', 'subscribers'], ['uploads', '0', 'videos published'], ['my-year', '', '']]);
  assert.deepEqual([slide(empty, 'subscribers').lines[0], slide(empty, 'uploads').lines[0]], ['Nobody joined or left', 'No public video came out']);
  const alone = year({ connected: false, why: 'x', counted: null, numbers: null, video: null });
  assert.deepEqual(slidesOf(alone).map((s) => s.key), ['uploads']);
});

test('a lost subscriber more than won is a minus, and one of something is one', () => {
  const y = year({ numbers: { views: 1, hours: 0.5, gained: 1, lost: 3, best: { month: '2026-11', views: 1 } }, months: months([5, ...zeros], []), uploads: { total: 1, long: 0, shorts: 1, until: '2026-12-25' } });
  assert.deepEqual([slide(y, 'subscribers').big, slide(y, 'views').unit, slide(y, 'uploads').unit, slide(y, 'uploads').lines[0]], ['−2', 'view', 'video published', '1 Short']);
  assert.deepEqual(slide(y, 'watch-time').lines, ['Jan 1 to Dec 22, 2026']);
});

test('a slide in words, for who cannot see it: the months are in it', () => {
  assert.equal(words(slide(year(), 'uploads')), 'Uploads in 2026. 8 videos published. 1 long video, 7 Shorts. Jan 1 to Dec 25, 2026. December: 8.');
});

test('the journey goes by day; what has no day comes after, and what has not happened last', () => {
  const y = year({ journey: { first: { id: 'MzwYKfSxToU', title: 'Hello', day: '2026-12-06' }, count: 2600, counted: true, views: [{ at: 100, reached: true, on: '2026-12-05' }, { at: 1000, reached: true, on: null }, { at: 10_000, reached: false, on: null }], best: [{ day: '2026-12-20', views: 700 }, { day: '2026-12-10', views: 300 }] } });
  assert.deepEqual(journeyOf(y).map((s) => [s.when, s.what, s.detail]), [
    ['Dec 6, 2026', 'First video', 'Hello'], // the first thing that happened, whatever the clocks say
    ['Dec 5, 2026', 'First 100 views', null],
    ['Dec 10, 2026', 'Second best day', '300 views'],
    ['Dec 20, 2026', 'Best day so far', '700 views'],
    ['Day not known', 'First 1,000 views', null],
    ['Not yet', 'First 10,000 views', '2,600 so far'],
  ]);
  const none = year({ journey: { first: null, count: null, counted: false, views: [{ at: 100, reached: false, on: null }], best: [] } });
  assert.deepEqual(journeyOf(none).map((s) => [s.when, s.what, s.detail]), [['Not yet', 'First video', 'No public video on the channel'], ['Not yet', 'First 100 views', null]]);
});
