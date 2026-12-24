import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { UploadCheck } from '../server/drafts.ts';
import { fromField, sameFile, sendFile, toField, uploadUnits } from '../web/src/upload.ts';

const DONE: UploadCheck = { state: 'arrived', videoId: 'v' };
const at = (received: number): UploadCheck => ({ state: 'sending', received, session: 'https://up' });

/** Runs an upload of 10 bytes against `checks` (an Error: that check fails); `put` says how each send ends. */
async function run(checks: (UploadCheck | Error)[], put: () => Promise<void> = async () => {}, signal = new AbortController().signal) {
  const sent: string[] = [], waits: number[] = [], progress: number[] = [];
  const work = sendFile({
    file: new Blob(['0123456789']), signal, onProgress: (n) => progress.push(n),
    check: async () => { const next = checks.length > 1 ? checks.shift()! : checks[0]; if (next instanceof Error) throw next; return next; },
    put: async (_session, part, from) => { sent.push(`${from}:${await part.text()}`); await put(); },
    wait: async (ms) => { waits.push(ms); },
  });
  return { result: await work.catch((e: Error) => e), sent, waits, progress };
}

test('an upload sends the whole file, then asks our server what YouTube has', async () => {
  const { result, sent, waits } = await run([at(0), DONE]);
  assert.deepEqual([result, sent, waits], [DONE, ['0:0123456789'], [1000]]);
});

test('it goes on from the byte YouTube has, and waits longer after each try that brought nothing', async () => {
  const broken = async () => { throw new Error('connection lost'); };
  const { result, sent, waits, progress } = await run([at(4), at(4), at(4), at(7), new Error('502'), DONE], broken);
  assert.deepEqual([result, sent, waits], [DONE, ['4:456789', '4:456789', '4:456789', '7:789'], [1000, 2000, 4000, 1000, 2000]]);
  assert.deepEqual(progress, [4, 4, 4, 7]);
});

test('it gives up after six tries without progress, with the last reason; it can be continued', async () => {
  const { result, sent, waits } = await run([at(4)], async () => { throw new Error('YouTube answered 503'); });
  assert.ok(result instanceof Error);
  assert.match(result.message, /YouTube answered 503/);
  assert.deepEqual([sent.length, waits], [6, [1000, 2000, 4000, 8000, 16000]]);
  const offline = await run([new Error("Can't reach YouTube")]);
  assert.match((offline.result as Error).message, /Can't reach YouTube/);
});

test('a failed upload is not tried again, and leaving stops it', async () => {
  const failed: UploadCheck = { state: 'failed', error: 'too many videos' };
  assert.deepEqual((await run([at(0), failed])).result, failed);
  const leave = new AbortController();
  const { sent } = await run([at(0)], async () => { leave.abort(); throw new Error('aborted'); }, leave.signal);
  assert.equal(sent.length, 1);
});

test('only the very same file can continue an upload', () => {
  const begun = { name: 'a.mp4', size: 5, type: 'video/mp4', modified: 7 };
  assert.equal(sameFile(begun, { name: 'a.mp4', size: 5, lastModified: 7 }), true);
  for (const other of [{ name: 'a.mp4', size: 6, lastModified: 7 }, { name: 'a.mp4', size: 5, lastModified: 8 }, { name: 'b.mp4', size: 5, lastModified: 7 }]) assert.equal(sameFile(begun, other), false);
});

test('the units shown before an upload count what is really done for it', () => {
  const price = { uploadsADay: 100, start: 1, look: 1, schedule: 50, thumbnail: 50 };
  assert.deepEqual([[false, false], [false, true], [true, false], [true, true]].map(([picture, goesPublic]) => uploadUnits(price, { picture }, goesPublic)), [1, 52, 52, 102]);
});

test('the date field of a planned time is on the clock of Manila, as in the Calendar', () => {
  assert.deepEqual([toField('2026-12-22T09:30:00.000Z'), fromField('2026-12-22T17:30')], ['2026-12-22T17:30', '2026-12-22T09:30:00.000Z']);
  assert.equal(fromField(toField('2026-12-22T09:30:00.000Z')), '2026-12-22T09:30:00.000Z');
  assert.deepEqual([toField(null), fromField('')], ['', null]);
});
