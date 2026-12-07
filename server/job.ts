// Entry point for the scheduler (systemd timers on the server, Task Scheduler on the laptop):
//   node server/job.ts hourly|daily|backup
import { bootApp } from './boot.ts';
import { JOB_NAMES, type JobName } from './jobs.ts';

const name = process.argv[2] as JobName;
if (!JOB_NAMES.includes(name)) {
  console.error(`Usage: node server/job.ts ${JOB_NAMES.join('|')}`);
  process.exit(2);
}

const app = bootApp();
const result = await app.jobs.run(name);
console.log(`${name}: ${result.status}, ${result.units} units${result.detail ? `\n${result.detail}` : ''}`);
await app.close();
process.exitCode = result.status === 'error' ? 1 : 0;
