// Entry point for the scheduler (Task Scheduler on the laptop; online, .github/workflows/jobs.yml, but the hourly job is
// started by Vercel, api/hourly.ts):
//   node server/job.ts hourly|daily|for-you   (the nightly backup is .github/workflows/backup.yml)
//   node server/job.ts hourly --if-late       GitHub's backup start: only when Vercel's starts stay away
import { bootApp } from './boot.ts';
import { JOB_NAMES, type JobName } from './jobs.ts';
import { DatabaseBusyError } from './store.ts';

const name = process.argv[2] as JobName;
if (!JOB_NAMES.includes(name)) {
  console.error(`Usage: node server/job.ts ${JOB_NAMES.join('|')}`);
  process.exit(2);
}

const app = bootApp();
try {
  const result = name === 'hourly' && process.argv[3] === '--if-late' ? await app.jobs.startHourly({ ifLate: true }) : await app.jobs.run(name);
  console.log(`${name}: ${result.status}, ${result.units} units${result.detail ? `\n${result.detail}` : ''}`);
  process.exitCode = result.status === 'error' ? 1 : 0;
} catch (err) {
  // On the laptop the open server holds the database and runs the jobs itself (server/main.ts).
  if (err instanceof DatabaseBusyError) {
    console.log(`${name}: skipped, the youtubeIQ server is open and runs this job itself.`);
  } else {
    console.error(`${name}: failed. ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
} finally {
  await app.close();
}
