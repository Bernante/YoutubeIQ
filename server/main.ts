import { spawn } from 'node:child_process';
import { bootApp, projectRoot } from './boot.ts';
import { serverSettings } from './config.ts';
import { DatabaseBusyError } from './store.ts';

// bootApp loads .env first and stops with a clear message if PORT or PUBLIC_URL is invalid (HOST is passed to listen as is).
const app = bootApp({ webRoot: projectRoot + 'dist' });
const { host, port, publicUrl } = serverSettings(process.env);

// A scheduled job may have the laptop database open for a moment: wait for it before taking requests.
for (;;) {
  try {
    await app.store.get('SELECT 1');
    break;
  } catch (err) {
    if (!(err instanceof DatabaseBusyError)) {
      console.error(`youtubeIQ did not start. ${err instanceof Error ? err.message : String(err)}`);
      process.exit(1);
    }
    console.log('Waiting for a scheduled youtubeIQ job to finish...');
    await new Promise((resolve) => setTimeout(resolve, 5_000));
  }
}

/** True when no daily run has started since the last 03:00 (the laptop may have slept through it). */
async function dailyDue(now: Date): Promise<boolean> {
  const last3am = new Date(now);
  last3am.setHours(3, 0, 0, 0);
  if (last3am > now) last3am.setDate(last3am.getDate() - 1);
  const last = (await app.jobs.recentRuns(200)).find((r) => r.name === 'daily');
  return !last || new Date(last.startedAt) < last3am;
}

/**
 * While open, the server holds the database, so it runs the jobs itself and Task Scheduler's runs skip (server/job.ts):
 * hourly on the hour, daily from 03:00.
 */
function onTheHour() {
  const next = new Date();
  next.setHours(next.getHours() + 1, 0, 0, 0);
  setTimeout(async () => {
    try {
      for (const name of ['hourly', 'daily'] as const) {
        if (name === 'daily' && !(await dailyDue(new Date()))) continue;
        const result = await app.jobs.run(name);
        console.log(`${name}: ${result.status}, ${result.units} units`);
      }
    } catch (err) {
      console.error(`Scheduled job failed: ${err instanceof Error ? err.message : String(err)}`);
    }
    onTheHour();
  }, next.getTime() - Date.now());
}

// HOST defaults to 127.0.0.1: this machine only.
app.server.listen(port, host, () => {
  console.log(`youtubeIQ running at ${publicUrl}`);
  onTheHour();
  // Open the page in the default browser (Windows only: the laptop).
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', publicUrl], { detached: true, stdio: 'ignore' }).unref();
});
