import { test } from 'node:test';
import assert from 'node:assert/strict';
import { place, titleOf, whyLatest } from '../web/src/feed-text.ts';

test('the mark on the bar stands in the part of its verdict', () => {
  assert.deepEqual([0, 0.375, 1, 3, 50].map((x) => Math.round(place(x))), [2, 17, 50, 98, 98]);
  assert.ok(place(0.74) < 100 / 3 && place(0.76) > 100 / 3 && place(1.24) < 200 / 3 && place(1.26) > 200 / 3);
});

test('the words under my latest video name what the verdict rests on', () => {
  const video = { id: 'x', title: 'T', thumbnail: null, publishedAt: '', views: 600, checkedAt: '' };
  assert.equal(whyLatest({ video, ageHours: 30, verdict: 'over', times: 2, usual: 300, compared: 6 }, String), '2x your usual 300 views at the same age (30 hours), from 6 earlier videos of the same kind.');
  assert.match(whyLatest({ video, ageHours: 100, verdict: 'average', times: 1, usual: 1_300, compared: 9 }, String), /1,300 views at the same age \(4 days\)/);
  assert.match(whyLatest({ video, ageHours: 5, verdict: 'early', readyAt: 'noon' }, String), /^Too early .* shortly after noon/);
});

test('the heading of a card about missing details says what to add', () => {
  const card = (...kinds: ('tags' | 'description')[]) => titleOf({ id: 1, kind: 'details', madeAt: '', video: { id: 'x', title: 'T', thumbnail: null }, fixes: kinds.map((kind) => ({ kind, text: '' })) });
  assert.deepEqual([card('tags'), card('description'), card('description', 'tags')], ['Add missing tags', 'Write a longer description', 'Add tags and a longer description']);
});
