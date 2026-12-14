import type http from 'node:http';
import { createApp, type AppDeps } from './app.ts';
import { ConfigError, databaseUrl } from './config.ts';

/**
 * The Vercel function: every /api, /auth and page request runs the laptop server's own request handler. Each request
 * gets its own app and database connection, given back when the response ends, because a frozen function would
 * otherwise hold a Supabase pooler connection. Settings are checked once, when the function starts.
 */
export function createVercelHandler(deps: Omit<AppDeps, 'dataDir'>) {
  if (!databaseUrl(deps.env)) throw new ConfigError('Missing in Vercel settings: DATABASE_URL (the Supabase pooler address).');
  createApp(deps); // settings check only: no connection opens until the first query
  return (req: http.IncomingMessage, res: http.ServerResponse) => new Promise<void>((resolve) => {
    const app = createApp(deps);
    res.once('close', () => void app.store.close().catch((err) => console.error(err)).finally(resolve));
    app.handle(req, res);
  });
}
