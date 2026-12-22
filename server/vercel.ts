import type http from 'node:http';
import { createApp, type AppDeps } from './app.ts';
import { ConfigError, databaseUrl } from './config.ts';

/** Stops the function at start on a bad or missing setting, instead of failing on every request. */
function checkSettings(deps: Omit<AppDeps, 'dataDir'>) {
  if (!databaseUrl(deps.env)) throw new ConfigError('Missing in Vercel settings: DATABASE_URL (the Supabase pooler address).');
  createApp(deps).store.close().catch(() => {}); // createApp checks every other setting; its database is never opened
}

/**
 * The function Vercel's scheduler calls every hour (`schedules` in vercel.json). Its `schedule/v1beta` trigger makes it
 * private: it has no address on the internet, so there is no secret to check.
 */
export function createHourlyHandler(deps: Omit<AppDeps, 'dataDir'>) {
  checkSettings(deps);
  return async (_req: http.IncomingMessage, res: http.ServerResponse) => {
    const app = createApp(deps), started = Date.now(), cpu = process.cpuUsage();
    let result: object = { status: 'error' }, ok = false;
    try {
      const run = await app.jobs.startHourly();
      result = run;
      ok = run.status !== 'error';
      const { user, system } = process.cpuUsage(cpu); // the free plan has 4 CPU hours a month
      console.log(`hourly: ${run.status}, ${run.units} units, ${Date.now() - started} ms, ${Math.round((user + system) / 1000)} ms CPU${run.detail ? `\n${run.detail}` : ''}`);
    } catch (err) {
      console.error(err);
    } finally {
      await app.store.close().catch((err) => console.error(err));
    }
    res.writeHead(ok ? 200 : 500, { 'content-type': 'application/json; charset=utf-8' }).end(JSON.stringify(result));
  };
}

/** The Vercel function: runs the laptop server's own request handler for every /api, /auth and page request. */
export function createVercelHandler(deps: Omit<AppDeps, 'dataDir'>) {
  checkSettings(deps);
  return (req: http.IncomingMessage, res: http.ServerResponse) => new Promise<void>((resolve) => {
    // A frozen function must not hold a Supabase pooler connection: each request opens its own and closes it at the end.
    // shortcut: a whole app per request (fine for a few users), keep one app per instance if requests get slow.
    const app = createApp(deps);
    res.once('close', () => void app.store.close().catch((err) => console.error(err)).finally(resolve));
    app.handle(req, res);
  });
}
