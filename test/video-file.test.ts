import { test } from 'node:test';
import assert from 'node:assert/strict';
import { changesIn, frameTimes, layout, lookTimes, soundOf, stamp } from '../web/src/video-file.ts';

test('the first sheet of frames is the opening, the others go evenly to the end', () => {
  const [opening, ...rest] = frameTimes(60);
  assert.deepEqual(opening, [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5]);
  assert.deepEqual([rest.length, rest[0].length, rest[0][0], rest[1].at(-1)], [2, 12, 8.3, 59.9]);
  assert.ok(rest.flat().every((x, i, all) => !i || x > all[i - 1]));
  assert.ok(frameTimes(3).flat().every((x) => x < 3), 'none lies after the end of a very short video');
  assert.equal(frameTimes(3).flat().length, new Set(frameTimes(3).flat()).size);
});

test('the time on a frame is the one the AI gets', () => {
  assert.deepEqual([0, 1.95, 2.03, 2.5, 59.9, 75].map(stamp), ['0:00', '0:01.95', '0:02.03', '0:02.5', '0:59.9', '1:15']);
});

test('the picture is looked at twice a second, in a long video at most 240 times', () => {
  assert.deepEqual([lookTimes(3).every, lookTimes(3).times], [0.5, [0, 0.5, 1, 1.5, 2, 2.5]]);
  assert.deepEqual([lookTimes(600).every, lookTimes(600).times.length], [2.5, 240]);
});

test('a change is a look where much of the picture is different', () => {
  const black = new Uint8ClampedArray(16).fill(0), white = new Uint8ClampedArray(16).fill(255), nearly = Uint8ClampedArray.from(black, (_, i) => (i < 4 ? 40 : 0));
  assert.deepEqual(changesIn([black, black, white, white, black, nearly], 0.5), { every: 0.5, times: [1, 2] });
});

test('the sound: when it starts, where it is quiet, how loud the opening is', () => {
  const rate = 100, tone = (seconds: number, level: number) => Array.from({ length: seconds * rate }, (_, i) => (i % 2 ? level : -level));
  const { startsAt, quiet, opening, usual } = soundOf(Float32Array.from([...tone(1, 0), ...tone(4, 0.1), ...tone(2, 0.00001), ...tone(3, 0.1)]), rate);
  assert.deepEqual([startsAt, quiet], [1, [{ from: 0, to: 1 }, { from: 5, to: 7 }]]);
  assert.deepEqual([opening, usual], [-21.8, -21.5]);
  assert.deepEqual(soundOf(new Float32Array(300), rate), { quiet: [{ from: 0, to: 3 }], opening: -100, usual: -100 }, 'a silent video starts nowhere');
});

test('the frames of an upright video stand in more columns, so each sheet stays small enough for the AI', () => {
  assert.deepEqual(layout(1080, 1920), { columns: 6, width: 261, height: 464 });
  assert.deepEqual(layout(1920, 1080), { columns: 4, width: 392, height: 221 });
});
