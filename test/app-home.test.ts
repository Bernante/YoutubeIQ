import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from '../server/store.ts';
import { startTestApp, tempDir } from './harness.ts';

const jobScript = fileURLToPath(new URL('../server/job.ts', import.meta.url));

/** Runs `node server/job.ts <name>` as the server's timers do, with only the given environment. */
function runJob(name: string, env: Record<string, string>) {
  return new Promise<{ code: number; output: string }>((resolve) => {
    execFile(process.execPath, ['--disable-warning=ExperimentalWarning', jobScript, name], { env: { PATH: process.env.PATH ?? '', ...env } },
      (err, stdout, stderr) => resolve({ code: err ? Number(err.code ?? 1) : 0, output: stdout + stderr }));
  });
}

test('on the server, .env and the database come from YOUTUBEIQ_HOME, which stays put while code releases change', async (t) => {
  const home = tempDir('yiq-home-');
  writeFileSync(join(home, '.env'), 'YOUTUBE_API_KEY=k\nTELEGRAM_BOT_TOKEN=t\nTELEGRAM_CHAT_ID=c\nAGENT_DESK_HANDLE=@agentdesk\n');

  // With no channels tracked, the hourly job needs no network.
  const run = await runJob('hourly', { YOUTUBEIQ_HOME: home });
  assert.equal(run.code, 0, run.output);
  assert.match(run.output, /hourly: ok/);

  const dataDir = join(home, 'data', 'pglite');
  assert.ok(existsSync(dataDir), 'the database is created in YOUTUBEIQ_HOME/data');
  const store = openStore(dataDir);
  t.after(() => store.close());
  assert.equal((await store.get<{ status: string }>("SELECT status FROM job_runs WHERE name = 'hourly'"))?.status, 'ok');
});

test('while the server has the laptop database open, a scheduled job skips instead of opening it too', async (t) => {
  const home = tempDir('yiq-busy-');
  writeFileSync(join(home, '.env'), 'YOUTUBE_API_KEY=k\nTELEGRAM_BOT_TOKEN=t\nTELEGRAM_CHAT_ID=c\nAGENT_DESK_HANDLE=@agentdesk\n');
  const server = await startTestApp({ dataDir: join(home, 'data', 'pglite') });
  t.after(server.close);
  await server.get('/api/jobs'); // the database opens on first use

  const run = await runJob('hourly', { YOUTUBEIQ_HOME: home });
  assert.equal(run.code, 0, run.output);
  assert.match(run.output, /hourly: skipped/);
  assert.deepEqual((await server.get('/api/jobs')).body.runs, [], 'the job wrote nothing');
});
