import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changedFields, chaptersIn, checks, problems, tidyTags, toPublish, used, type Details } from '../server/video-text.ts';

const video = (over: Partial<Details> = {}): Details => ({ title: 'Claude Skills Explained Simply', description: '', tags: [], ...over });
const oks = (list: { ok: boolean }[]) => list.map((c) => c.ok);

test('counts characters as YouTube does: tags with the gaps between them, and quotes around a tag with a space', () => {
  assert.deepEqual([used(video({ title: 'Go 🚀' }), 'title'), used(video({ tags: [] }), 'tags')], [4, 0]);
  assert.equal(used(video({ tags: ['ai', 'claude code', 'mcp'] }), 'tags'), 20); // 2 + 1 + "claude code" (13) + 1 + 3
});

test('says what YouTube would refuse, per field, and nothing when it can be published', () => {
  assert.deepEqual(problems(video()), []);
  assert.deepEqual(problems(video({ title: '  ' })).map((p) => p.text), ['The title is empty.']);
  assert.deepEqual(problems(video({ title: 'x'.repeat(101), description: 'y'.repeat(5002), tags: ['a <b>'] })), [
    { field: 'title', text: "The title is 1 character over YouTube's limit of 100." },
    { field: 'description', text: "The description is 2 characters over YouTube's limit of 5,000." },
    { field: 'tags', text: "The tags can't have < or > in them." },
  ]);
  assert.match(problems(video({ tags: ['t'.repeat(101)] }))[0].text, /drops tags of more than 100 characters/);
  assert.deepEqual(problems(video({ title: 'x'.repeat(100), description: 'y'.repeat(5000), tags: Array(5).fill('z'.repeat(99)) })).map((p) => p.field), []); // 5 x 99 + 4 = 499
});

test('empty tags and repeats go, as YouTube drops them', () => {
  assert.deepEqual(tidyTags([' AI ', 'ai', '', 'claude  code']), ['AI', 'claude code']);
});

test('only changed fields are tidied before publishing, so nothing else changes by itself', () => {
  const opened = video({ title: 'Old ', tags: ['two  spaces'] });
  assert.deepEqual(toPublish(opened, { ...opened, description: 'New ' }), { ...opened, description: 'New ' });
  assert.deepEqual(toPublish(opened, { title: ' New ', description: '', tags: ['a ', 'A'] }), { title: 'New', description: '', tags: ['a'] });
});

test('finds which fields changed', () => {
  assert.deepEqual(changedFields(video(), video()), []);
  assert.deepEqual(changedFields(video({ tags: ['a'] }), video({ title: 'New', tags: ['b'] })), ['title', 'tags']);
});

test('reads the chapters of a description', () => {
  const text = 'About skills, at 10:30 pm.\n\n0:00 Intro\n• 1:05 - What is a skill?\n(1:02:03) The end\n12:3 no\nMeet at 5:00';
  assert.deepEqual(chaptersIn(text), [{ at: 0, title: 'Intro' }, { at: 65, title: 'What is a skill?' }, { at: 3723, title: 'The end' }]);
});

test('the checklists: title length, description length and keyword, tags, chapters', () => {
  const none = checks(video({ title: 'Claude' }), 600);
  assert.deepEqual([oks(none.title), oks(none.description), oks(none.tags), oks(none.chapters)], [[false], [false, false], [false, false], [false, false, false]]);

  const tags = Array.from({ length: 10 }, (_, i) => `claude code tips number ${i}`);
  const good = checks(video({ description: 'Learn Claude Code tips number 3 today.\n' + 'More. '.repeat(50) + '\n0:00 Intro\n0:30 Skills\n5:00 End', tags }), 600);
  assert.deepEqual([oks(good.title), oks(good.description), oks(good.tags), oks(good.chapters)], [[true], [true, true], [true, true], [true, true, true]]);
  assert.match(good.description[1].text, /"claude code tips number 3"/);

  const late = checks(video({ description: 'x'.repeat(200) + ' claude', tags: ['claude'] }), 600);
  assert.equal(late.description[1].ok, false, 'a keyword after the first 200 characters does not count');
});

test('chapters that are too short, out of order or past the end are pointed out', () => {
  const third = (description: string, sec = 600) => checks(video({ description }), sec).chapters[2];
  assert.deepEqual(third('0:00 A\n0:05 B\n1:00 C'), { ok: false, text: 'In order, each at least 10 seconds long (look at 0:00 A)' });
  assert.match(third('0:00 A\n2:00 B\n1:00 C').text, /2:00 B/);
  assert.match(third('0:00 A\n2:00 B\n9:55 C').text, /9:55 C/);
});
