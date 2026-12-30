import { test } from 'node:test';
import assert from 'node:assert/strict';
import { effect, noChanges, thumbnails } from '../web/src/looks.ts';

const NONE = { changes: [], thumbnail: null, since: { title: '2026-12-10', thumbnail: '2026-12-12' } }, day = (iso: string) => iso;

test('what a change did: up, down, the same, or too little to say', () => {
  assert.deepEqual([1234, -12, 0, null].map((vphChange) => effect({ vphChange })), [
    { text: 'Views per hour up 1,234% after this change', tone: 'mint' }, { text: 'Views per hour down 12% after this change', tone: 'red' },
    { text: 'Views per hour the same after this change', tone: 'grey' }, { text: 'Too few view checks or views to say what it did', tone: 'grey' },
  ]);
});

test('"no changes since" counts from when both were watched', () => {
  assert.equal(noChanges(NONE, day), 'No changes seen since 2026-12-12.');
  assert.match(noChanges({ ...NONE, since: { title: null, thumbnail: null } }, day)!, /hasn't looked/);
});

test('thumbnails: newest first, named by their number and kind of file', () => {
  assert.deepEqual(thumbnails('x', NONE), []);
  const changes = [{ kind: 'thumbnail' as const, changedAt: '2026-12-20', before: 'data:image/webp;base64,YQ==', after: 'data:image/jpeg;base64,Yg==', vphChange: null }];
  assert.deepEqual(thumbnails('x', { ...NONE, thumbnail: 'data:image/jpeg;base64,Yg==', changes }).map((t) => [t.until, t.file]), [[null, 'x-thumbnail-2.jpg'], ['2026-12-20', 'x-thumbnail-1.webp']]);
});
