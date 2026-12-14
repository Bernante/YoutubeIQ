import type http from 'node:http';
import { createApp, type AppDeps } from './app.ts';
import { ConfigError, databaseUrl } from './config.ts';

/** Stops the function at start on a bad or missing setting, instead of failing on every request. */
function checkSettings(deps: Omit<AppDeps, 'dataDir'>) {
  if (!databaseUrl(deps.env)) throw new ConfigError('Missing in Vercel settings: DATABASE_URL (the Supabase pooler address).');
  createApp(deps).store.close().catch(() => {}); // createApp checks every other setting; its database is never opened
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
