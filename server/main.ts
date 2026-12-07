import { spawn } from 'node:child_process';
import { bootApp, projectRoot } from './boot.ts';
import { serverSettings } from './config.ts';

// bootApp loads .env first and stops with a clear message if PORT or PUBLIC_URL is invalid (HOST is passed to listen as is).
const app = bootApp({ webRoot: projectRoot + 'dist' });
const { host, port, publicUrl } = serverSettings(process.env);

// HOST defaults to 127.0.0.1: this machine only. On the cloud server Caddy forwards PUBLIC_URL to it.
app.server.listen(port, host, () => {
  console.log(`youtubeIQ running at ${publicUrl}`);
  // Open the page in the default browser (Windows only: the laptop).
  if (process.platform === 'win32') spawn('cmd', ['/c', 'start', '', publicUrl], { detached: true, stdio: 'ignore' }).unref();
});
