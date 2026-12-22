import { createHourlyHandler } from '../server/vercel.ts';

// Vercel's scheduler calls this every hour (vercel.json); it has no public address.
export default createHourlyHandler({ env: process.env, now: () => new Date(), fetch: globalThis.fetch });
