import { existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { ConfigError } from './config.ts';

export const projectRoot = fileURLToPath(new URL('..', import.meta.url));

/**
 * The folder holding .env and data/. On the server it is YOUTUBEIQ_HOME (/opt/youtubeiq), which stays put while each
 * deploy brings a new release folder of code; on the laptop it is the project folder itself.
 */
function appHome(): string {
  const home = process.env.YOUTUBEIQ_HOME?.trim();
  return home ? join(home, '/') : projectRoot;
}

/** Loads .env from the app's home folder into process.env (settings already set win); returns that folder. */
export function loadEnv(): string {
  const home = appHome();
  const envFile = home + '.env';
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  return home;
}

/** Real-world wiring shared by the server and the scheduled jobs: .env, the data/ folder, live fetch and clock. */
export function bootApp(opts: { webRoot?: string } = {}) {
  const home = loadEnv();
  mkdirSync(home + 'data', { recursive: true });
  try {
    return createApp({
      env: process.env,
      dataDir: home + 'data/pglite',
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
