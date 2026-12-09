import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { migrate } from '../server/store.ts';
import { startTestApp, tempDir } from './harness.ts';

test('migrating a database that is up to date applies nothing and keeps its data', async (t) => {
  const dataDir = join(tempDir('yiq-mig-'), 'pglite');
  const first = await startTestApp({ dataDir });
  await first.send('POST', '/api/keywords/saved', { keyword: 'claude code' });
  await first.close();

  const again = await startTestApp({ dataDir }); // opening runs the migrations a second time
  t.after(again.close);

  assert.deepEqual(await migrate(again.app.store), []);
  assert.deepEqual((await again.get('/api/keywords/saved')).body.keywords.map((k: { keyword: string }) => k.keyword), ['claude code']);
});
