import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { ConfigError } from './config.ts';

export const projectRoot = fileURLToPath(new URL('..', import.meta.url));

/** Real-world wiring shared by the server and the scheduled jobs: .env, the data/ folder, live fetch and clock. */
export function bootApp(opts: { webRoot?: string } = {}) {
  const envFile = projectRoot + '.env';
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  mkdirSync(projectRoot + 'data', { recursive: true });
  try {
    return createApp({
      env: process.env,
      dbPath: projectRoot + 'data/youtubeiq.db',
      now: () => new Date(),
      fetch: globalThis.fetch,
      webRoot: opts.webRoot,
    });
  } catch (err) {
    if (!(err instanceof ConfigError)) throw err;
    console.error(`youtubeIQ did not start. ${err.message}`);
    process.exit(1);
  }
}
