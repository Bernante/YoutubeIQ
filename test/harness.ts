import type { AddressInfo } from 'node:net';
import { createApp, type AppDeps } from '../server/app.ts';

export const TEST_ENV = {
  YOUTUBE_API_KEY: 'test-youtube-key',
  TELEGRAM_BOT_TOKEN: 'test-bot-token',
  TELEGRAM_CHAT_ID: 'test-chat-id',
};

export type FetchCall = { url: string; init?: RequestInit };

/** Stand-in for global fetch: answers from saved JSON by URL prefix, records every call. */
export function fakeFetch(fixtures: Record<string, unknown> = {}) {
  const calls: FetchCall[] = [];
  const telegram: unknown[] = [];
  const fetch = async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    calls.push({ url, init });
    if (url.startsWith('https://api.telegram.org/')) {
      telegram.push(init?.body ? JSON.parse(String(init.body)) : null);
      return Response.json({ ok: true, result: {} });
    }
    const key = Object.keys(fixtures).find((prefix) => url.startsWith(prefix));
    if (key === undefined) return new Response(`no fixture for ${url}`, { status: 404 });
    return Response.json(fixtures[key]);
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

export async function startTestApp(opts: {
  env?: Record<string, string | undefined>;
  now?: string;
  fixtures?: Record<string, unknown>;
  webRoot?: string;
} = {}) {
  const clock = fakeClock(opts.now ?? '2026-12-18T12:00:00Z');
  const net = fakeFetch(opts.fixtures);
  const deps: AppDeps = {
    env: opts.env ?? TEST_ENV,
    dbPath: ':memory:',
    now: clock.now,
    fetch: net.fetch,
    webRoot: opts.webRoot,
  };
  const app = createApp(deps);
  await new Promise<void>((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const { port } = app.server.address() as AddressInfo;
  const url = `http://127.0.0.1:${port}`;
  return {
    app,
    url,
    clock,
    calls: net.calls,
    telegram: net.telegram,
    raw: (path: string) => globalThis.fetch(url + path),
    get: async (path: string) => {
      const res = await globalThis.fetch(url + path);
      return { status: res.status, body: await res.json() as any };
    },
    close: () => app.close(),
  };
}
