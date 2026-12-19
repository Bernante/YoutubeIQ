import { test } from 'node:test';
import http from 'node:http';
import assert from 'node:assert/strict';
import type { AddressInfo } from 'node:net';
import { createVercelHandler } from '../server/vercel.ts';
import { ConfigError } from '../server/config.ts';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fakeClock, fakeFetch, startPostgresServer, startTestApp, tempDir, TEST_ENV } from './harness.ts';
import { AUTH_ENV } from './fake-google.ts';

/** The Vercel function entry, served on a local port with a Postgres server standing in for Supabase. */
async function startEntry(env: Record<string, string | undefined> = {}, webRoot?: string) {
  const pg = await startPostgresServer();
  const handler = createVercelHandler({
    env: { ...TEST_ENV, DATABASE_URL: pg.url, ...env },
    now: fakeClock('2026-12-18T12:00:00Z').now,
    fetch: fakeFetch().fetch,
    webRoot,
  });
  const server = http.createServer(handler);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  return {
    pg,
    url,
    close: async () => { await new Promise((resolve) => server.close(resolve)); await pg.close(); },
  };
}

test('an /api route through the Vercel entry answers as through the server', async (t) => {
  const entry = await startEntry();
  t.after(entry.close);
  const server = await startTestApp();
  t.after(server.close);
  const viaEntry = await fetch(entry.url + '/api/quota');
  assert.equal(viaEntry.status, 200);
  assert.deepEqual(await viaEntry.json(), (await server.get('/api/quota')).body);
});

test('the Vercel entry gives its database connection back when a request ends', async (t) => {
  const entry = await startEntry();
  t.after(entry.close);
  assert.equal((await fetch(entry.url + '/api/channels')).status, 200);
  // Well inside the store's 20 s idle timeout: only the end of the request can have closed it.
  const deadline = Date.now() + 2_000;
  while (entry.pg.stats().activeConnections > 0 && Date.now() < deadline) await new Promise((r) => setTimeout(r, 50));
  assert.equal(entry.pg.stats().activeConnections, 0);
});

/** Production settings: the public address, so Google sign-in is on. */
const PRODUCTION = { ...AUTH_ENV, VERCEL_ENV: 'production' };

test('an /auth route through the Vercel entry answers as through the server', async (t) => {
  const entry = await startEntry(PRODUCTION);
  t.after(entry.close);
  const server = await startTestApp({ env: AUTH_ENV });
  t.after(server.close);
  const viaEntry = await fetch(entry.url + '/auth/login', { redirect: 'manual' });
  const viaServer = await server.raw('/auth/login');
  assert.equal(viaEntry.status, 302);
  const google = (location: string) => { const to = new URL(location); to.searchParams.delete('state'); return to.href; };
  assert.equal(google(viaEntry.headers.get('location')!), google(viaServer.headers.get('location')!));
});

test('a page route through the Vercel entry shows the sign-in page to a stranger, as the server does', async (t) => {
  const webRoot = tempDir('yiq-web-');
  writeFileSync(join(webRoot, 'index.html'), '<!doctype html><title>dashboard</title>');
  const entry = await startEntry(PRODUCTION, webRoot);
  t.after(entry.close);
  const server = await startTestApp({ env: AUTH_ENV, webRoot });
  t.after(server.close);
  const viaEntry = await fetch(entry.url + '/');
  assert.equal(viaEntry.status, 200);
  const page = await viaEntry.text();
  // vidIQ's sign-in card (app.vidiq.com/auth/login, measured 2026-12-19): title, subtitle, Continue with Google.
  assert.match(page, /Welcome to youtubeIQ/);
  assert.match(page, /Sign in or sign up/);
  assert.match(page, /<a [^>]*href="\/auth\/login"[^>]*>[\s\S]*Continue with Google[\s\S]*?<\/a>/);
  assert.equal(page, await (await server.raw('/')).text());
});

/** GET with a chosen Host header (fetch can't set one). */
function getAs(url: string, host: string) {
  return new Promise<{ status: number; body: string }>((resolve, reject) => {
    http.get(url, { headers: { host } }, (res) => {
      const chunks: Buffer[] = [];
      res.on('data', (c) => chunks.push(c)).on('end', () => resolve({ status: res.statusCode ?? 0, body: Buffer.concat(chunks).toString('utf8') }));
    }).on('error', reject);
  });
}

/** What Vercel reports on a branch preview: its own addresses, which change with every push. */
const PREVIEW = { VERCEL_ENV: 'preview', VERCEL_URL: 'youtubeiq-abc123-team.vercel.app', VERCEL_BRANCH_URL: 'youtubeiq-git-try-team.vercel.app' };

test('a preview answers at its own Vercel addresses with sign-in off (Vercel login guards it), even if PUBLIC_URL is set', async (t) => {
  const entry = await startEntry({ ...AUTH_ENV, ...PREVIEW });
  t.after(entry.close);
  for (const host of [PREVIEW.VERCEL_URL, PREVIEW.VERCEL_BRANCH_URL]) {
    const me = await getAs(entry.url + '/api/me', host);
    assert.equal(me.status, 200, host);
    assert.deepEqual(JSON.parse(me.body), { email: null, role: 'owner' });
  }
  assert.equal((await getAs(entry.url + '/api/me', 'evil.example')).status, 403);
});

/** Starts the entry with test settings plus `env`, for the startup checks (no request is sent). */
const entryWith = (env: Record<string, string | undefined>) => () => createVercelHandler({
  env: { ...TEST_ENV, DATABASE_URL: 'postgres://u:p@db.example:6543/postgres', ...env }, now: () => new Date(), fetch: fakeFetch().fetch,
});

test('live on Vercel, youtubeIQ refuses to start with sign-in off: no public address, or a localhost one', () => {
  assert.throws(entryWith({ VERCEL_ENV: 'production' }), (err) => err instanceof ConfigError && /PUBLIC_URL/.test(err.message));
  assert.throws(entryWith({ VERCEL_ENV: 'production', PUBLIC_URL: 'http://localhost:4545' }), ConfigError);
  // Vercel's environment name missing or unknown: still on Vercel (VERCEL=1), so still live.
  assert.throws(entryWith({ VERCEL: '1' }), ConfigError);
  assert.throws(entryWith({ VERCEL: '1', VERCEL_ENV: 'staging' }), ConfigError);
  assert.doesNotThrow(entryWith(PRODUCTION));
  assert.doesNotThrow(entryWith({ VERCEL: '1', ...PREVIEW }));
});

test('the Vercel entry refuses to start without DATABASE_URL (it has no database of its own)', () => {
  assert.throws(entryWith({ ...PRODUCTION, DATABASE_URL: undefined }), (err) => err instanceof ConfigError && /DATABASE_URL/.test(err.message));
});
