import { fileURLToPath } from 'node:url';
import { createVercelHandler } from '../server/vercel.ts';

// vercel.json sends every /api/*, /auth/* and page request here; the built files under /assets are served by Vercel.
export default createVercelHandler({
  env: process.env,
  now: () => new Date(),
  fetch: globalThis.fetch,
  webRoot: fileURLToPath(new URL('../dist', import.meta.url)),
});
