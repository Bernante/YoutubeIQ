import { spawn } from 'node:child_process';
import { bootApp, projectRoot } from './boot.ts';

const PORT = 4545;
const app = bootApp({ webRoot: projectRoot + 'dist' });

// 127.0.0.1 only: a personal tool, never reachable from the network.
app.server.listen(PORT, '127.0.0.1', () => {
  const url = `http://localhost:${PORT}`;
  console.log(`youtubeIQ running at ${url}`);
  // Open the page in the default browser (Windows only; this tool runs on the user's laptop).
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore' }).unref();
});
