import { createLiveHandler } from '../server/vercel.ts';

// Vercel's scheduler calls this every 15 minutes (vercel.json); it has no public address.
export default createLiveHandler({ env: process.env, now: () => new Date(), fetch: globalThis.fetch });
