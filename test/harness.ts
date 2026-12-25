import assert from 'node:assert/strict';
import http from 'node:http';
import { after } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { AddressInfo } from 'node:net';
import { actAs } from '../server/accounts.ts';
import { createApp, type AppDeps } from '../server/app.ts';
import { migratedDatabase } from '../server/store.ts';
import { fakeChannel } from './fake-youtube.ts';
import { PGlite, type PGliteInterface } from '@electric-sql/pglite';

const tempDirs: string[] = [];
// Registered at load, so it runs after every test in the file: Windows can't delete a folder whose database is still open.
after(() => { for (const dir of tempDirs) rmSync(dir, { recursive: true, force: true }); });

const vidiqCalls: string[] = [];
// Checked after every test file, because the server catches many failed requests.
after(() => assert.deepEqual(vidiqCalls, [], 'youtubeIQ is independent of vidIQ (DECISIONS #31): the server must never ask vidiq.com'));

/** A fresh temp folder, deleted once the whole test file is done. */
export function tempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

export const TEST_ENV = {
  YOUTUBE_API_KEY: 'test-youtube-key',
  TELEGRAM_BOT_TOKEN: 'test-bot-token',
  TELEGRAM_CHAT_ID: 'test-chat-id',
};

/** Answers a request with a JSON body, a Response, or undefined (= 404); may return a Promise of those. */
export type Responder = (url: URL, init?: RequestInit) => unknown;

export type FetchCall = { url: string; init?: RequestInit };

/** Stand-in for global fetch: answers from saved JSON (by URL prefix, or a Responder), records every call. */
export function fakeFetch(fixtures: Record<string, unknown> | Responder = {}) {
  const calls: FetchCall[] = [];
  const telegram: unknown[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    if (/(^|\.)vidiq\.com$/i.test(new URL(url).hostname)) vidiqCalls.push(url);
    if (url.startsWith('https://api.telegram.org/')) {
      telegram.push(init?.body ? JSON.parse(String(init.body)) : null);
      // A Responder may answer Telegram too (e.g. to make sends fail); otherwise every send succeeds.
      const answer = typeof fixtures === 'function' ? await fixtures(new URL(url), init) : undefined;
      if (answer !== undefined) return answer instanceof Response ? answer : Response.json(answer);
      return Response.json({ ok: true, result: {} });
    }
    const body = await (typeof fixtures === 'function'
      ? fixtures(new URL(url), init)
      : fixtures[Object.keys(fixtures).find((prefix) => url.startsWith(prefix)) ?? '']);
    if (body === undefined) return new Response(`no fixture for ${url}`, { status: 404 });
    return body instanceof Response ? body : Response.json(body);
  };
  return { fetch: fetch as typeof globalThis.fetch, calls, telegram };
}

/** A clock tests can move: starts at `start`, moves only when told to. */
export function fakeClock(start: string | Date) {
  let t = new Date(start).getTime();
  return {
    now: () => new Date(t),
    set: (d: string | Date) => { t = new Date(d).getTime(); },
    advance: (ms: number) => { t += ms; },
  };
}

/** What /api/me says of the default channel while nothing was read of it yet. */
export const SHOWN = { id: fakeChannel(1, '').id, title: '@agentdesk', handle: '@agentdesk', thumbnail: null };
/** Somebody's own channel in tests where all other channels are competitors. */
export const OWN = fakeChannel(99, '@own', 'My Own Channel');

export async function startTestApp(opts: {
  env?: Record<string, string | undefined>;
  now?: string;
  fixtures?: Record<string, unknown> | Responder;
  webRoot?: string;
  /** A PGlite database folder, to reopen across app restarts; default: a fresh in-memory database. */
  dataDir?: string;
  /** The channel that is everybody's own from the start, without a Google connection; null: nobody connected one yet. */
  mine?: { id: string; handle: string } | null;
  /** A fake database size for the daily job's size check. */
  databaseBytes?: () => Promise<number>;
} = {}) {
  const clock = fakeClock(opts.now ?? '2026-12-18T12:00:00Z');
  const net = fakeFetch(opts.fixtures);
  let env: Record<string, string | undefined> = opts.env ?? TEST_ENV;
  // `npm run test:postgres`: every in-memory test runs through the network client instead (see startPostgresServer).
  const pg = process.env.YIQ_TEST_DB === 'postgres' && !opts.dataDir && !env.DATABASE_URL ? await startPostgresServer() : undefined;
  if (pg) env = { ...env, DATABASE_URL: pg.url };
  const deps: AppDeps = {
    env,
    dataDir: opts.dataDir,
    now: clock.now,
    fetch: net.fetch,
    webRoot: opts.webRoot,
    databaseBytes: opts.databaseBytes,
  };
  let app: ReturnType<typeof createApp>;
  try {
    app = createApp(deps);
  } catch (err) {
    await pg?.close(); // a settings error: nothing else will close it
    throw err;
  }
  const { mine = fakeChannel(1, '@agentdesk') } = opts;
  if (mine) {
    for (const email of env.OWNER_EMAIL ? `${env.OWNER_EMAIL},${env.ALLOWED_EMAILS ?? ''}`.split(',').map((e) => e.trim().toLowerCase()).filter(Boolean) : ['']) {
      await app.store.run('INSERT INTO accounts (email, channel_id, handle, linked_at) VALUES ($1, $2, $3, $4) ON CONFLICT DO NOTHING', [email, mine.id, mine.handle, clock.now().toISOString()]);
    }
  }
  app.server.keepAliveTimeout = 60_000; // a test that works for 5 seconds between two requests lost its connection (ECONNRESET)
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  return {
    app,
    url,
    clock,
    calls: net.calls,
    /** Runs `work` for the person at this app without sign-in, for calls that don't come in over HTTP. */
    asMe: <T>(work: () => T): T => actAs({ key: '', owner: true, channel: mine && { id: mine.id, handle: mine.handle } }, work),
    telegram: net.telegram,
    /** Raw HTTP request (node:http, so tests can set any header, including Host). */
    raw: (path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}) =>
      new Promise<{ status: number; headers: Headers; setCookies: string[]; text: () => Promise<string> }>((resolve, reject) => {
        const req = http.request(url + path, { method: init.method ?? 'GET', headers: init.headers }, (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(c)).on('end', () => resolve({
            status: res.statusCode ?? 0,
            headers: new Headers(Object.entries(res.headers).map(([k, v]) => [k, String(v)])),
            setCookies: res.headers['set-cookie'] ?? [],
            text: async () => Buffer.concat(chunks).toString('utf8'),
          }));
        });
        req.on('error', reject);
        req.end(init.body);
      }),
    send: async (method: string, path: string, body?: unknown) => {
      const res = await globalThis.fetch(url + path, {
        method,
        headers: body === undefined ? {} : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const text = await res.text();
      return { status: res.status, body: text ? JSON.parse(text) : null };
    },
    get: async (path: string) => {
      const res = await globalThis.fetch(url + path);
      return { status: res.status, body: await res.json() as any };
    },
    close: async () => { await app.close(); await pg?.close(); },
  };
}

/**
 * A fresh migrated database served over the Postgres network protocol, standing in for Supabase: an app given its
 * `url` as DATABASE_URL uses the network client. `db` is the database behind it, `stats()` its open connections.
 */
export async function startPostgresServer(opts: { empty?: boolean } = {}) {
  const { PGLiteSocketServer } = await import('@electric-sql/pglite-socket');
  const db: PGliteInterface = opts.empty ? new PGlite() : await migratedDatabase();
  const server = new PGLiteSocketServer({ db: db as PGlite, port: 0 });
  await server.start();
  return {
    db,
    url: `postgres://postgres:postgres@${server.getServerConn()}/postgres`,
    stats: () => server.getStats(),
    close: async () => { await server.stop(); await db.close(); },
  };
}
