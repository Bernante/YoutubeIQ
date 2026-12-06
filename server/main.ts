import { spawn } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.ts';
import { ConfigError } from './config.ts';

const PORT = 4545;
const projectRoot = fileURLToPath(new URL('..', import.meta.url));
const envFile = projectRoot + '.env';

if (existsSync(envFile)) process.loadEnvFile(envFile);
mkdirSync(projectRoot + 'data', { recursive: true });

let app;
try {
  app = createApp({
    env: process.env,
    dbPath: projectRoot + 'data/youtubeiq.db',
    now: () => new Date(),
    fetch: globalThis.fetch,
    webRoot: projectRoot + 'dist',
  });
} catch (err) {
  if (!(err instanceof ConfigError)) throw err;
  console.error(`youtubeIQ did not start. ${err.message}`);
  process.exit(1);
}

// 127.0.0.1 only: a personal tool, never reachable from the network.
app.server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`youtubeIQ running at ${url}`);
  // Open the page in the default browser (Windows only; this tool runs on the user's laptop).
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
});
