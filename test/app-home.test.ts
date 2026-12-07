import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const jobScript = fileURLToPath(new URL('../server/job.ts', import.meta.url));

/** Runs `node server/job.ts <name>` as the server's timers do, with only the given environment. */
function runJob(name: string, env: Record<string, string>) {
  return new Promise<{ code: number; output: string }>((resolve) => {
    execFile(process.execPath, ['--disable-warning=ExperimentalWarning', jobScript, name], { env: { PATH: process.env.PATH ?? '', ...env } },
      (err, stdout, stderr) => resolve({ code: err ? Number(err.code ?? 1) : 0, output: stdout + stderr }));
  });
}

test('on the server, .env and the database come from YOUTUBEIQ_HOME, which stays put while code releases change', async (t) => {
  const home = mkdtempSync(join(tmpdir(), 'yiq-home-'));
  t.after(() => rmSync(home, { recursive: true, force: true }));
  writeFileSync(join(home, '.env'), 'YOUTUBE_API_KEY=k\nTELEGRAM_BOT_TOKEN=t\nTELEGRAM_CHAT_ID=c\nAGENT_DESK_HANDLE=@agentdesk\n');

  // With no channels tracked, the hourly job needs no network.
  const run = await runJob('hourly', { YOUTUBEIQ_HOME: home });
  assert.equal(run.code, 0, run.output);
  assert.match(run.output, /hourly: ok/);

  const dbFile = join(home, 'data', 'youtubeiq.db');
  assert.ok(existsSync(dbFile), 'the database is created in YOUTUBEIQ_HOME/data');
  const db = new DatabaseSync(dbFile);
  t.after(() => db.close());
  assert.equal((db.prepare("SELECT status FROM job_runs WHERE name = 'hourly'").get() as any).status, 'ok');
});
