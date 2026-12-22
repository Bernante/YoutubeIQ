import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clock, parseTranscript } from '../server/transcript.ts';

test('a .vtt file: notes, part names and tags are not words that are said', () => {
  assert.deepEqual(parseTranscript('WEBVTT\nKind: captions\n\nintro\n00:00.000 --> 00:02.000 align:start\nhi <c>there</c>\n3:00 pm it is\n\nNOTE a remark\n\ncue-2\n01:15:30.500 --> 01:15:32.000\nlater'),
    [{ at: 0, text: 'hi there 3:00 pm it is' }, { at: 4530, text: 'later' }]);
});

test("a time that is said is not taken for a line's own time", () => {
  assert.deepEqual(parseTranscript('0:05\nwe meet at\n3:00 pm every day\n0:10\nbye\n[75:10] late'),
    [{ at: 5, text: 'we meet at 3:00 pm every day' }, { at: 10, text: 'bye' }, { at: 4510, text: 'late' }]);
});

test('odd input is read quickly', () => {
  const start = Date.now();
  for (const text of ['0:00 a\n' + '<'.repeat(300_000), '1\n'.repeat(150_000), '0:00 --> '.repeat(30_000)]) parseTranscript(text);
  assert.ok(Date.now() - start < 2_000);
});

test('times are written as YouTube reads them', () => {
  assert.deepEqual([0, 75, 3723].map(clock), ['0:00', '1:15', '1:02:03']);
});
