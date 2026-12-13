import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { projectRoot } from '../server/boot.ts';
import { startPostgresServer, startTestApp, tempDir, TEST_ENV } from './harness.ts';

test('with DATABASE_URL set, the app keeps its data in that Postgres server', async (t) => {
  const pg = await startPostgresServer();
  t.after(pg.close);
  const env = { ...TEST_ENV, DATABASE_URL: pg.url };
  const first = await startTestApp({ env });
  assert.equal((await first.send('POST', '/api/keywords/saved', { keyword: 'claude code' })).status, 201);
  await first.close();

  // Without DATABASE_URL each app gets its own empty database: the keyword survives only in the server's.
  const again = await startTestApp({ env });
  t.after(again.close);
  assert.deepEqual((await again.get('/api/keywords/saved')).body.keywords.map((k: { keyword: string }) => k.keyword), ['claude code']);
});

test('a database server that cannot be reached gives an error naming DATABASE_URL', async (t) => {
  const pg = await startPostgresServer();
  await pg.close(); // its port now refuses connections
  const h = await startTestApp({ env: { ...TEST_ENV, DATABASE_URL: pg.url } });
  t.after(h.close);

  await assert.rejects(h.app.store.get('SELECT 1'), /Could not connect to the database in DATABASE_URL/);
});

/** Runs a project command the way npm does, with only the given settings (no laptop .env). Async: this process serves the database. */
function runScript(script: string, env: Record<string, string>, args: string[] = []) {
  return new Promise<{ code: number; out: string }>((resolve) => {
    execFile(process.execPath, ['--disable-warning=ExperimentalWarning', script, ...args], {
      cwd: projectRoot, timeout: 60_000,
      env: { PATH: process.env.PATH ?? '', SYSTEMROOT: process.env.SYSTEMROOT ?? '', YOUTUBEIQ_HOME: tempDir('yiq-home-'), ...env },
    }, (err, stdout, stderr) => resolve({ code: err ? (typeof err.code === 'number' ? err.code : 1) : 0, out: stdout + stderr }));
  });
}

test('npm run migrate brings the database in DATABASE_URL up to date and says what it applied', async (t) => {
  const pg = await startPostgresServer({ empty: true });
  t.after(pg.close);

  const first = await runScript('server/migrate.ts', { DATABASE_URL: pg.url });
  assert.equal(first.code, 0, first.out);
  assert.match(first.out, /Applied 001_schema\.sql/);

  const again = await runScript('server/migrate.ts', { DATABASE_URL: pg.url });
  assert.equal(again.code, 0, again.out);
  assert.match(again.out, /already up to date/);
  const h = await startTestApp({ env: { ...TEST_ENV, DATABASE_URL: pg.url } });
  t.after(h.close);
  assert.equal((await h.get('/api/quota')).status, 200);
});

test('npm run migrate without DATABASE_URL says what to set', async () => {
  const run = await runScript('server/migrate.ts', {});
  assert.equal(run.code, 1);
  assert.match(run.out, /DATABASE_URL/);
});

test('a scheduled job on DATABASE_URL logs its run and ends at once, giving its connection back', async (t) => {
  const pg = await startPostgresServer();
  t.after(pg.close);

  const started = Date.now();
  const run = await runScript('server/job.ts', { ...TEST_ENV, DATABASE_URL: pg.url }, ['hourly']); // no channels: no YouTube calls
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /hourly: ok/);
  // An open connection would keep the job alive until the 20 s idle timeout closed it.
  assert.ok(Date.now() - started < 15_000, `took ${Date.now() - started} ms`);
  const h = await startTestApp({ env: { ...TEST_ENV, DATABASE_URL: pg.url } });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/jobs')).body.runs.map((r: { name: string }) => r.name), ['hourly']);
});

test('a scheduled job that cannot reach DATABASE_URL says so in one line, without a stack trace', async () => {
  const pg = await startPostgresServer();
  await pg.close();

  const run = await runScript('server/job.ts', { ...TEST_ENV, DATABASE_URL: pg.url }, ['hourly']);

  assert.equal(run.code, 1);
  assert.match(run.out, /hourly: failed\. Could not connect to the database in DATABASE_URL/);
  assert.doesNotMatch(run.out, /\n\s+at /);
});
