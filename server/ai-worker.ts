// The AI on the laptop: `npm run ai-worker`. Answers the AI jobs of the live site with Claude Code, on the owner's own plan,
// until it is closed. scripts/install-ai-worker.ps1 starts it at Windows sign-in. It serves the database in DATABASE_URL,
// else the live one (DATABASE_URL_PRODUCTION in server.env).
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createAiJobs } from './ai-jobs.ts';
import { createTelegram, reason } from './alerts.ts';
import { loadEnv } from './boot.ts';
import { createClaude } from './claude.ts';
import { databaseUrl } from './config.ts';
import { openStore } from './store.ts';

const SEEN_EVERY_MS = 30_000;
const LOOK_EVERY_MS = 5_000;
const OFFLINE_MS = 5 * 60_000;

const log = (text: string) => console.log(`${new Date().toLocaleString()}  ${text}`);
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const serverEnv = loadEnv() + 'server.env';
if (existsSync(serverEnv)) process.loadEnvFile(serverEnv); // settings already there (.env) win
const env = process.env;
const url = databaseUrl(env) ?? env.DATABASE_URL_PRODUCTION?.trim();
if (!url) {
  console.error('The AI worker did not start: DATABASE_URL_PRODUCTION is not in server.env.');
  process.exit(1);
}
const claude = createClaude({ env, cwd: mkdtempSync(join(tmpdir(), 'youtubeiq-ai-')) });
try {
  await claude.checkSignedIn();
} catch (err) {
  console.error(`The AI worker did not start: ${reason(err)}`);
  process.exit(1);
}
const now = () => new Date();
const telegram = createTelegram({ fetch: globalThis.fetch, token: env.TELEGRAM_BOT_TOKEN ?? '', chatId: env.TELEGRAM_CHAT_ID ?? '' });
const ai = createAiJobs({ store: openStore(undefined, url), now, telegram });

let lastContact = Date.now();
let lastTick = Date.now();
async function sayWeAreHere() {
  await ai.seen();
  lastContact = Date.now();
}
setInterval(() => {
  if (Date.now() - lastTick > 2 * SEEN_EVERY_MS) lastContact = Date.now(); // the laptop slept: give the network time to come back
  lastTick = Date.now();
  sayWeAreHere().catch(() => {}); // the main loop reports it
  // After sleep or a lost network the connection can hang for good: stop, and the scheduled task starts a fresh one.
  if (Date.now() - lastContact > OFFLINE_MS) {
    log('No contact with the database for 5 minutes. Stopping.');
    process.exit(1);
  }
}, SEEN_EVERY_MS);

log(`AI worker started (${url === env.DATABASE_URL_PRODUCTION?.trim() ? 'live site' : 'database in DATABASE_URL'}). Close this window or press Ctrl+C to stop.`);
await sayWeAreHere().catch(() => {}); // the site shows it at once
let problem = '';
for (;;) {
  try {
    const did = await ai.work(async (question) => {
      log('Working on a job...');
      return claude.ask(question);
    });
    if (did) log('Job finished.');
    problem = '';
    if (did) continue;
  } catch (err) {
    if (reason(err) !== problem) log(`Problem: ${problem = reason(err)}`);
  }
  await sleep(LOOK_EVERY_MS);
}
