import type http from 'node:http';
import { createApp, type AppDeps } from './app.ts';
import { ConfigError, databaseUrl } from './config.ts';
import type { JobResult } from './jobs.ts';

/** Stops the function at start on a bad or missing setting, instead of failing on every request. */
function checkSettings(deps: Omit<AppDeps, 'dataDir'>) {
  if (!databaseUrl(deps.env)) throw new ConfigError('Missing in Vercel settings: DATABASE_URL (the Supabase pooler address).');
  createApp(deps).store.close().catch(() => {}); // createApp checks every other setting; its database is never opened
}

/**
 * A function Vercel's scheduler calls (`schedules` in vercel.json). Its `schedule/v1beta` trigger makes it private: it
 * has no address on the internet, so there is no secret to check.
 */
function createScheduledHandler(name: string, deps: Omit<AppDeps, 'dataDir'>, work: (app: ReturnType<typeof createApp>) => Promise<JobResult>) {
  checkSettings(deps);
  return async (_req: http.IncomingMessage, res: http.ServerResponse) => {
    const app = createApp(deps), started = Date.now(), cpu = process.cpuUsage();
    let result: object = { status: 'error' }, ok = false;
    try {
      const run = await work(app);
      result = run;
      ok = run.status !== 'error';
      // The free plan has 4 CPU hours a month; starting the function counts too.
      const ms = ({ user, system }: NodeJS.CpuUsage) => Math.round((user + system) / 1000);
      console.log(`${name}: ${run.status}, ${run.units} units, ${Date.now() - started} ms, ${ms(process.cpuUsage(cpu))} ms CPU (${ms(process.cpuUsage())} since the function started up)${run.detail ? `\n${run.detail}` : ''}`);
    } catch (err) {
      console.error(err);
    } finally {
      await app.store.close().catch((err) => console.error(err));
    }
    res.writeHead(ok ? 200 : 500, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(result));
  };
}

/** The hourly job. */
export const createHourlyHandler = (deps: Omit<AppDeps, 'dataDir'>) => createScheduledHandler('hourly', deps, (app) => app.jobs.startHourly());
/** The 15-minute check of my videos' views, and of finished reports. */
export const createLiveHandler = (deps: Omit<AppDeps, 'dataDir'>) => createScheduledHandler('live', deps, (app) => app.live());

/** Asks Vercel to run the function until `work` is done, also after its answer is sent (what waitUntil of @vercel/functions does). */
function keepAwake(work: Promise<void>): Promise<void> {
  const vercel = (globalThis as { [key: symbol]: { get?: () => { waitUntil?: (work: Promise<unknown>) => void } | undefined } | undefined })[Symbol.for('@vercel/request-context')];
  vercel?.get?.()?.waitUntil?.(work);
  return work;
}

/** The Vercel function: runs the laptop server's own request handler for every /api, /auth and page request. */
export function createVercelHandler(deps: Omit<AppDeps, 'dataDir'>) {
  checkSettings(deps);
  return (req: http.IncomingMessage, res: http.ServerResponse) => keepAwake(new Promise<void>((resolve) => {
    // A frozen function must not hold a Supabase pooler connection: each request opens its own and closes it at the end.
    // shortcut: a whole app per request (fine for a few users), keep one app per instance if requests get slow.
    const app = createApp(deps);
    res.once('close', () => void app.settled().then(() => app.store.close()).catch((err) => console.error(err)).finally(resolve));
    app.handle(req, res);
  }));
}
