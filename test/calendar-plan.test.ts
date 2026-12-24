import { test } from 'node:test';
import assert from 'node:assert/strict';
import { at, board, dayOf, dropTime, monthDays, onDay, step, timeOf, toItems, weekDays, type Item } from '../web/src/calendar.ts';
import type { VideoDraft } from '../server/drafts.ts';

const draft = (id: number, more: Partial<VideoDraft> = {}): VideoDraft => ({ id, idea: false, title: `Draft ${id}`, description: '', tags: [], plannedAt: null, picture: false, version: 1, updatedAt: '2026-12-20T00:00:00Z', upload: null, ...more });
const video = (id: string, visibility: 'public' | 'unlisted' | 'private' | 'scheduled', publishAt: string | null = null, more: object = {}) => ({ id, title: id, visibility, publishedAt: '2026-12-10T10:00:00Z', publishAt, thumbnail: null, upcoming: false, ...more });
const upload = (videoId: string | null, goesPublicAt: string | null = null) => ({ file: { name: 'a.mp4', size: 1, type: 'video/mp4', modified: 1 }, startedAt: '2026-12-20T00:00:00Z', goesPublicAt, videoId });
const NOW = new Date('2026-12-24T06:30:00Z'); // 14:30 in Manila

test('days and times are those of Manila, whatever the clock of this computer', () => {
  assert.deepEqual([dayOf('2026-12-24T15:59:00Z'), dayOf('2026-12-24T16:00:00Z'), timeOf('2026-12-24T16:05:00Z')], ['2026-12-24', '2026-12-25', '00:05']);
  assert.equal(at('2026-12-25', '00:05'), '2026-12-24T16:05:00.000Z');
});

test('a month is whole weeks that begin on Sunday, and so is a week', () => {
  const december = monthDays('2026-12-24'), february = monthDays('2026-02-01');
  assert.deepEqual([december[0], december.at(-1), december.length], ['2026-11-29', '2027-01-02', 35]);
  assert.deepEqual([february[0], february.at(-1), february.length], ['2026-02-01', '2026-02-28', 28]);
  assert.deepEqual(weekDays('2026-12-31'), ['2026-12-27', '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
});

test('the arrows go one month, week or day, and never skip a short month', () => {
  assert.deepEqual([step('month', '2027-01-31', 1), step('month', '2027-01-31', -1), step('week', '2026-12-31', 1), step('day', '2027-01-01', -1)], ['2027-02-01', '2026-12-01', '2027-01-07', '2026-12-31']);
});

test('published and scheduled come from YouTube, ideas and drafts from us; private videos without a time are only counted', () => {
  const { items, hidden } = toItems(
    [video('out', 'public'), video('friends', 'unlisted'), video('next', 'scheduled', '2026-12-28T09:00:00Z'), video('premiere', 'scheduled', '2026-12-29T09:00:00Z', { upcoming: true }), video('rough', 'private')],
    [draft(1, { idea: true }), draft(2, { plannedAt: '2026-12-26T09:00:00Z' })],
  );
  assert.deepEqual(items.map((i) => [i.title, i.stage, i.at, i.fixed]), [
    ['out', 'published', '2026-12-10T10:00:00Z', 'It is already published.'], ['friends', 'published', '2026-12-10T10:00:00Z', 'It is already published.'],
    ['next', 'scheduled', '2026-12-28T09:00:00Z', null], ['premiere', 'scheduled', '2026-12-29T09:00:00Z', 'Change the time of a premiere or live stream in YouTube Studio.'],
    ['Draft 1', 'idea', null, null], ['Draft 2', 'draft', '2026-12-26T09:00:00Z', null],
  ]);
  assert.equal(hidden, 1);
});

test('a draft whose file is on its way stays where it was confirmed, and shows once when YouTube has the video', () => {
  const { items, hidden } = toItems([video('uploaded', 'private'), video('timed', 'scheduled', '2026-12-28T09:00:00Z')], [
    draft(1, { plannedAt: '2026-12-26T09:00:00Z', upload: upload(null, '2026-12-27T09:00:00Z') }), draft(2, { upload: upload('uploaded') }), draft(3, { upload: upload('timed') }),
  ]);
  assert.deepEqual(items.map((i) => [i.title, i.at, i.fixed !== null]), [['timed', '2026-12-28T09:00:00Z', false], ['Draft 1', '2026-12-27T09:00:00Z', true], ['Draft 2', null, true]]);
  assert.equal(hidden, 0);
});

const item = (time: string | null): Item => toItems([], [draft(1, { plannedAt: time })]).items[0];

test('dropping on a day keeps the time of day, or takes noon; on an hour it takes that hour', () => {
  assert.deepEqual(dropTime(item(at('2026-12-26', '17:45')), '2026-12-28', null, NOW), { at: at('2026-12-28', '17:45') });
  assert.deepEqual(dropTime(item(null), '2026-12-28', null, NOW), { at: at('2026-12-28', '12:00') });
  assert.deepEqual(dropTime(item(at('2026-12-26', '17:45')), '2026-12-28', 9, NOW), { at: at('2026-12-28', '09:00') });
});

test('a drop never plans the past: today takes the next full hour, an earlier day or hour is refused', () => {
  assert.deepEqual(dropTime(item(null), '2026-12-24', null, NOW), { at: at('2026-12-24', '15:00') });
  assert.deepEqual(dropTime(item(null), '2026-12-24', null, new Date('2026-12-24T06:57:00Z')), { at: at('2026-12-24', '16:00') }); // 3 minutes ahead is too late for YouTube
  for (const [day, hour, now] of [['2026-12-23', null, NOW], ['2026-12-24', 14, NOW], ['2026-12-24', null, new Date('2026-12-24T15:30:00Z')]] as const) {
    assert.match((dropTime(item(null), day, hour, now) as { error: string }).error, /has passed/, `${day} ${hour}`);
  }
});

test('dropping something where it already is changes nothing', () => {
  const there = item(at('2026-12-26', '17:45'));
  assert.deepEqual([dropTime(there, '2026-12-26', null, NOW), dropTime(there, '2026-12-26', 17, NOW)], [null, null]);
});

test('a day lists its videos by time; the board shows plans by their time, those without one last, and the newest published first', () => {
  const { items } = toItems([video('old', 'public'), video('new', 'public', null, { publishedAt: '2026-12-26T01:00:00Z' })],
    [draft(1), draft(2, { plannedAt: at('2026-12-26', '18:00') }), draft(3, { plannedAt: at('2026-12-26', '08:00') })]);
  assert.deepEqual(onDay(items, '2026-12-26').map((i) => i.title), ['Draft 3', 'new', 'Draft 2']);
  assert.deepEqual(board(items, 'draft').map((i) => i.title), ['Draft 3', 'Draft 2', 'Draft 1']);
  assert.deepEqual(board(items, 'published').map((i) => i.title), ['new', 'old']);
});
