import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Queries } from '../server/store.ts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startTestApp, tempDir } from './harness.ts';

test('a transaction that fails leaves nothing behind', async (t) => {
  const { app, close } = await startTestApp();
  t.after(close);

  await assert.rejects(
    app.store.transaction(async (tx) => {
      await tx.run('INSERT INTO quota_ledger (day, units) VALUES ($1, $2)', ['2026-12-18', 100]);
      throw new Error('boom');
    }),
    /boom/,
  );

  assert.equal(await app.store.get('SELECT units FROM quota_ledger WHERE day = $1', ['2026-12-18']), undefined);
});

test('a conditional update reports when it changed nothing, and the old access sees the same data', async (t) => {
  const { app, get, close } = await startTestApp(); // clock: 2026-12-18T12:00Z = Pacific 2026-12-18
  t.after(close);
  const addUnderCap = 'INSERT INTO quota_ledger (day, units) VALUES ($1, $2) ON CONFLICT (day) DO UPDATE SET units = quota_ledger.units + excluded.units WHERE quota_ledger.units + excluded.units <= $3';

  assert.equal(await app.store.run(addUnderCap, ['2026-12-18', 9000, 10000]), 1);
  assert.equal(await app.store.run(addUnderCap, ['2026-12-18', 2000, 10000]), 0);
  assert.equal((await get('/api/quota')).body.used, 9000);
});

test('all rows come back in query order, with a placeholder used twice', async (t) => {
  const { app, close } = await startTestApp();
  t.after(close);
  for (const [day, units] of [['2026-12-16', 5], ['2026-12-17', 7], ['2026-12-18', 5]] as const) {
    await app.store.run('INSERT INTO quota_ledger (day, units) VALUES ($1, $2)', [day, units]);
  }

  assert.deepEqual(
    await app.store.all('SELECT day FROM quota_ledger WHERE units = $1 OR units = $1 + 2 ORDER BY day DESC', [5]),
    [{ day: '2026-12-18' }, { day: '2026-12-17' }, { day: '2026-12-16' }],
  );
});

test('a transaction commits on success, and other callers do not join a transaction that fails', async (t) => {
  const { app, close } = await startTestApp();
  t.after(close);
  const insert = 'INSERT INTO quota_ledger (day, units) VALUES ($1, $2)';

  await app.store.transaction((tx) => tx.run(insert, ['2026-12-16', 1]));
  let release!: () => void;
  let opened!: () => void;
  const open = new Promise<void>((resolve) => { opened = resolve; });
  const failing = app.store.transaction(async (tx) => {
    await tx.run(insert, ['2026-12-17', 2]);
    opened();
    await new Promise<void>((resolve) => { release = resolve; });
    throw new Error('boom');
  });
  await open;
  const other = app.store.run(insert, ['2026-12-18', 3]); // sent while the transaction is open
  await new Promise((resolve) => setImmediate(resolve));
  release();
  await assert.rejects(failing, /boom/);
  await other;

  assert.deepEqual(await app.store.all('SELECT day FROM quota_ledger ORDER BY day'), [{ day: '2026-12-16' }, { day: '2026-12-18' }]);
});

test('using the store itself inside a transaction fails at once instead of hanging', { timeout: 2000 }, async (t) => {
  const { app, close } = await startTestApp();
  t.after(close);

  await assert.rejects(app.store.transaction(() => app.store.get('SELECT 1')), /use tx/);
  await assert.rejects(app.store.transaction(() => app.store.transaction(async () => {})), /use tx/);
  assert.deepEqual(await app.store.get('SELECT 1 AS one'), { one: 1 }); // the store still works afterwards
});

test('tx stops working once its transaction has ended', async (t) => {
  const { app, close } = await startTestApp();
  t.after(close);
  let kept!: Queries;
  await app.store.transaction(async (tx) => { kept = tx; });

  await assert.rejects(kept.run('INSERT INTO quota_ledger (day, units) VALUES ($1, $2)', ['2026-12-18', 1]), /ended/);
  assert.equal(await app.store.get('SELECT units FROM quota_ledger'), undefined);
});

test('a failed transaction reports its own error even when the transaction is already gone', async (t) => {
  const { app, close } = await startTestApp();
  t.after(close);

  await assert.rejects(app.store.transaction(async (tx) => {
    await tx.run('ROLLBACK'); // stands in for SQLite ending the transaction itself (disk full, I/O error)
    throw new Error('the real problem');
  }), /the real problem/);
  assert.deepEqual(await app.store.get('SELECT 1 AS one'), { one: 1 });
});

test('a database folder that fails to open is not left locked, so the next try reports the real problem again', async (t) => {
  const notAFolder = join(tempDir('yiq-bad-'), 'file');
  writeFileSync(notAFolder, 'not a database folder');
  const { app, close } = await startTestApp({ dataDir: notAFolder, mine: null });
  t.after(close);

  const problem = () => app.store.get('SELECT 1').then(() => 'opened', (err) => String(err?.message ?? err));
  assert.notEqual(await problem(), 'opened');
  assert.doesNotMatch(await problem(), /open in another/);
});
