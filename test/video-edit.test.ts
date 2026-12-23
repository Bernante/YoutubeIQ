import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changes, edit, rebase, restart, startEditing, undo } from '../web/src/video-edit.ts';

const opened = { title: 'Old', description: 'Words', tags: ['ai'] };
const picture = { type: 'image/png', base64: 'AA==', url: 'data:image/png;base64,AA==' };

test('Undo goes back step by step; typing without a pause in one field is one step', () => {
  let e = startEditing(opened);
  e = edit(e, { title: 'Ol' }, 0);
  e = edit(e, { title: 'O' }, 500);
  e = edit(e, { title: 'On' }, 3000);
  e = edit(e, { description: 'W' }, 3100);
  e = edit(e, { tags: ['ai', 'mcp'] });
  e = edit(e, { tags: ['ai', 'mcp', 'n8n'] });
  const back: unknown[] = [];
  while (e.past.length) { e = undo(e); back.push([e.draft.title, e.draft.description, e.draft.tags.length]); }
  assert.deepEqual(back, [['On', 'W', 2], ['On', 'W', 1], ['On', 'Words', 1], ['O', 'Words', 1], ['Old', 'Words', 1]]);
  assert.equal(undo(e), e);
});

test('Reset is a step too, so it can be undone', () => {
  const typed = edit(edit(startEditing(opened), { title: 'New' }, 0), { picture });
  const reset = edit(typed, { ...opened, picture: null });
  assert.deepEqual([changes(opened, typed.draft), changes(opened, reset.draft), changes(opened, undo(reset).draft)], [['title', 'thumbnail'], [], ['title', 'thumbnail']]);
});

test('when YouTube changed meanwhile, my changed fields stay mine and the others follow YouTube', () => {
  const draft = edit(startEditing(opened), { title: 'Mine', picture }).draft;
  assert.deepEqual(rebase(opened, draft, { title: 'Theirs', description: 'From Studio', tags: ['new'] }), { title: 'Mine', description: 'From Studio', tags: ['new'], picture });
  const after = restart(rebase(opened, draft, { title: 'Theirs', description: 'From Studio', tags: ['new'] }));
  assert.equal(undo(after).draft.description, 'From Studio', 'Undo never goes back to what was on YouTube before');
});
