import { test } from 'node:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.ts';
import { TEST_ENV, startTestApp } from './harness.ts';

for (const key of Object.keys(TEST_ENV)) {
  test(`app refuses to start when ${key} is missing`, () => {
    const env = { ...TEST_ENV, [key]: undefined };
    assert.throws(
      () => createApp({ env, dbPath: ':memory:', now: () => new Date(), fetch }),
      (err: Error) => err.message.includes(key),
    );
  });
}

test('quota status starts at 0 of 10,000 for the current Pacific day', async (t) => {
  const h = await startTestApp({ now: '2026-12-18T12:00:00Z' }); // 04:00 PST
  t.after(h.close);
  const { status, body } = await h.get('/api/quota');
  assert.equal(status, 200);
  assert.deepEqual(body, { used: 0, limit: 10000, day: '2026-12-18', resetsAt: '2026-12-19T08:00:00.000Z' });
});

test('each paid call adds its unit cost to today\'s count', async (t) => {
  const h = await startTestApp();
  t.after(h.close);
  await h.app.quota.charge(1);
  await h.app.quota.charge(1);
  await h.app.quota.charge(100);
  const { body } = await h.get('/api/quota');
  assert.equal(body.used, 102);
});

test('paid calls are refused with "quota used up" once they would pass 10,000', async (t) => {
  const h = await startTestApp();
  t.after(h.close);
  await h.app.quota.charge(9_950);
  await assert.rejects(h.app.quota.charge(100), /quota used up/);
  await h.app.quota.charge(50); // exactly 10,000 is still allowed
  await assert.rejects(h.app.quota.charge(1), /quota used up/);
  const { body } = await h.get('/api/quota');
  assert.equal(body.used, 10_000); // refused calls are not counted
});

test('two paid calls at once near the limit: only one gets through', async (t) => {
  const h = await startTestApp();
  t.after(h.close);
  await h.app.quota.charge(9_950);
  const results = await Promise.allSettled([h.app.quota.charge(40), h.app.quota.charge(40)]);
  assert.deepEqual(results.map((r) => r.status).sort(), ['fulfilled', 'rejected']);
  assert.equal((await h.get('/api/quota')).body.used, 9_990);
});

test('the count resets at midnight Pacific time, in winter (PST) and summer (PDT)', async (t) => {
  const cases = [
    { before: '2026-12-19T07:59:59Z', after: '2026-12-19T08:00:00Z', day: '2026-12-19', resetsAt: '2026-12-20T08:00:00.000Z' },
    { before: '2026-07-02T06:59:59Z', after: '2026-07-02T07:00:00Z', day: '2026-07-02', resetsAt: '2026-07-03T07:00:00.000Z' },
  ];
  for (const c of cases) {
    const h = await startTestApp({ now: c.before });
    t.after(h.close);
    await h.app.quota.charge(10_000);
    assert.equal((await h.get('/api/quota')).body.used, 10_000);
    h.clock.set(c.after);
    assert.deepEqual((await h.get('/api/quota')).body, { used: 0, limit: 10000, day: c.day, resetsAt: c.resetsAt });
    await h.app.quota.charge(1); // a new day has room again
  }
});

test('serves the built page and its files, and nothing outside the build folder', async (t) => {
  const webRoot = mkdtempSync(join(tmpdir(), 'yiq-web-'));
  mkdirSync(join(webRoot, 'assets'));
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>youtubeIQ</title>');
  writeFileSync(join(webRoot, 'assets', 'app.js'), 'console.log(1)');
  const h = await startTestApp({ webRoot });
  t.after(async () => { await h.close(); rmSync(webRoot, { recursive: true }); });

  const page = await h.raw('/');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type') ?? '', /text\/html/);
  assert.match(await page.text(), /youtubeIQ/);

  const js = await h.raw('/assets/app.js');
  assert.equal(js.status, 200);
  assert.match(js.headers.get('content-type') ?? '', /javascript/);

  assert.equal((await h.raw('/assets/missing.js')).status, 404);
  assert.equal((await h.raw('/%2e%2e/%2e%2e/package.json')).status, 404);
  assert.equal((await h.raw('/api/nope')).status, 404);
});
