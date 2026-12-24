import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fileName, longDay, noun } from '../web/src/win.ts';

test('a milestone in words, and the name of its picture', () => {
  assert.deepEqual([noun('subscribers', 1), noun('views', 100), noun('hours', 1000)], ['subscriber', 'views', 'hours watched']);
  assert.equal(longDay('2026-12-06'), 'Dec 6, 2026');
  assert.equal(fileName({ channel: 'Agent Desk', kind: 'views', at: 1000, on: null }), 'agent-desk-1000-views.png');
  assert.equal(fileName({ channel: 'Café / ∞', kind: 'hours', at: 1, on: null }), 'cafe-1-hour-watched.png');
});
