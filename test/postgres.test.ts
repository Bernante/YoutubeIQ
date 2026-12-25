import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import net from 'node:net';
import { openStore } from '../server/store.ts';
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
  const h = await startTestApp({ env: { ...TEST_ENV, DATABASE_URL: pg.url }, mine: null });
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
  const run = await runScript('server/job.ts', { ...TEST_ENV, DATABASE_URL: pg.url }, ['daily']); // no channels: no YouTube calls
  assert.equal(run.code, 0, run.out);
  assert.match(run.out, /daily: ok/);
  // An open connection would keep the job alive until the 20 s idle timeout closed it.
  assert.ok(Date.now() - started < 15_000, `took ${Date.now() - started} ms`);
  const h = await startTestApp({ env: { ...TEST_ENV, DATABASE_URL: pg.url } });
  t.after(h.close);
  assert.deepEqual((await h.get('/api/jobs')).body.runs.map((r: { name: string }) => r.name), ['daily']);
});

test('a scheduled job that cannot reach DATABASE_URL says so in one line, without a stack trace', async () => {
  const pg = await startPostgresServer();
  await pg.close();

  const run = await runScript('server/job.ts', { ...TEST_ENV, DATABASE_URL: pg.url }, ['hourly']);

  assert.equal(run.code, 1);
  assert.match(run.out, /hourly: failed\. Could not connect to the database in DATABASE_URL/);
  assert.doesNotMatch(run.out, /\n\s+at /);
});

/** A pipe to the database that counts how many questions are on the way at once (Postgres wire format: type, length, body). */
async function countingProxy(to: URL) {
  let open = 0, most = 0;
  const reader = (first: boolean, on: (type: string) => void) => {
    let rest = Buffer.alloc(0);
    return (data: Buffer) => {
      rest = Buffer.concat([rest, data]);
      for (;;) {
        const head = first ? 0 : 1; // the client's first message has no type letter
        if (rest.length < head + 4) return;
        const size = head + rest.readInt32BE(head);
        if (rest.length < size) return;
        if (!first) on(String.fromCharCode(rest[0]));
        first = false;
        rest = rest.subarray(size);
      }
    };
  };
  const server = net.createServer((client) => {
    const db = net.connect(Number(to.port), to.hostname);
    const asked = reader(true, (type) => { if (type === 'Q' || type === 'S') most = Math.max(most, ++open); });
    const answered = reader(false, (type) => { if (type === 'Z') open = Math.max(0, open - 1); }); // ready for the next question
    client.on('data', (d) => { asked(d); db.write(d); }).on('close', () => db.destroy()).on('error', () => {});
    db.on('data', (d) => { answered(d); client.write(d); }).on('close', () => client.destroy()).on('error', () => {});
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = new URL(to);
  url.hostname = '127.0.0.1';
  url.port = String((server.address() as net.AddressInfo).port);
  return { url: url.href, most: () => most, close: () => new Promise((resolve) => server.close(resolve)) };
}

test('questions asked at the same moment reach the database one by one: Supabase\'s pooler never answers the rest of a batch', async (t) => {
  const pg = await startPostgresServer();
  const proxy = await countingProxy(new URL(pg.url));
  const store = openStore(undefined, proxy.url);
  t.after(async () => { await store.close(); await proxy.close(); await pg.close(); });

  const rows = await Promise.all([1, 2, 3, 4].map(() => store.get<{ n: number }>('SELECT 1 AS n')));
  assert.deepEqual(rows.map((r) => r?.n), [1, 1, 1, 1]);
  const ask = (q: Pick<typeof store, 'get'>, n: number) => q.get<{ n: number }>('SELECT $1::int AS n', [n]).then((r) => r?.n);
  const mixed = await Promise.all([ask(store, 1), store.transaction((tx) => Promise.all([ask(tx, 2), ask(tx, 3)])), ask(store, 4)]);
  assert.deepEqual(mixed, [1, [2, 3], 4]);
  await assert.rejects(store.get('SELECT no_such_column'));
  assert.equal(await ask(store, 5), 5); // a failed question doesn't hold up the next
  assert.equal(proxy.most(), 1);
});
