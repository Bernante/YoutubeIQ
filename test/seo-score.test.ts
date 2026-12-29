import { test } from 'node:test';
import assert from 'node:assert/strict';
import { seoScore } from '../server/seo-score.ts';

const TAGS = ['claude code', ...Array.from({ length: 11 }, (_, i) => `another longer tag number ${i}`)];
const full = {
  title: 'Claude Code for beginners: 5 first steps', tags: TAGS,
  description: `Learn Claude Code in one sitting.\n\n${'What this video is about. '.repeat(14)}\n\n0:00 Start\n1:00 Install\n2:00 First steps`,
};
const failed = (s: ReturnType<typeof seoScore>) => s.checks.filter((c) => !c.ok).map((c) => c.of);

test('everything in place gives 100, nothing at all gives 0', () => {
  assert.deepEqual([seoScore(full, 600).score, failed(seoScore(full, 600))], [100, []]);
  assert.equal(seoScore({ title: 'Hi', description: '', tags: [] }, 600).score, 0);
});

test('each check that fails takes its own points, and the points of all make 100', () => {
  const points = (change: object) => seoScore({ ...full, ...change }, 600).score;
  assert.equal(points({ title: 'Claude Code' }), 85);
  assert.equal(points({ title: 'Five first steps for beginners' }), 80);
  assert.equal(points({ description: 'Learn Claude Code.\n0:00 Start\n1:00 Install\n2:00 First steps' }), 85);
  assert.equal(points({ description: full.description.replace('Learn Claude Code', 'Learn it') }), 85);
  assert.equal(points({ description: full.description.replace('0:00 Start', '') }), 85);
  assert.equal(points({ tags: TAGS.slice(0, 9) }), 90);
  assert.equal(points({ tags: ['claude code', ...'abcdefghijk'] }), 90);
  assert.equal(seoScore(full, 600).checks.reduce((all, c) => all + c.of, 0), 100);
});

test('a Short, or a video of unknown length, is not judged by chapters', () => {
  const plain = { ...full, description: full.description.split('0:00')[0] };
  assert.equal(seoScore(plain, 600).score, 85);
  for (const seconds of [45, 0]) assert.deepEqual([seoScore(plain, seconds).score, seoScore(plain, seconds).checks.length], [100, 6]);
  assert.equal(seoScore({ ...plain, title: 'Five first steps for beginners' }, 45).score, 76, '65 of 85');
});

test('the checklist says what it found, in numbers', () => {
  const texts = seoScore({ title: 'Claude Code', description: 'About claude code', tags: ['Claude Code'] }, 45).checks.map((c) => c.text);
  assert.deepEqual(texts, [
    'Title of 20 to 60 characters: it has 11', 'One of its tags in the title: "Claude Code"', 'Description of more than 300 characters: it has 17',
    'One of its tags in the first 200 characters of the description: "Claude Code"', '10 tags or more: it has 1', 'More than 200 characters of tags: it has 13',
  ]);
});
