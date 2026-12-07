import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../server/app.ts';
import { ConfigError, serverSettings } from '../server/config.ts';
import { startTestApp, TEST_ENV } from './harness.ts';

test('with a public address set, the API answers on that host and still refuses foreign hosts', async (t) => {
  const env = { ...TEST_ENV, PUBLIC_URL: 'https://youtubeiq.duckdns.org', GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret', OWNER_EMAIL: 'owner@gmail.com' };
  const h = await startTestApp({ env });
  t.after(h.close);

  // Accepted hosts get past the host check to the sign-in check (401); foreign hosts stop at the host check (403).
  const viaCaddy = await h.raw('/api/channels', { headers: { host: 'youtubeiq.duckdns.org' } });
  assert.equal(viaCaddy.status, 401);
  const upperCase = await h.raw('/api/channels', { headers: { host: 'YouTubeIQ.DuckDNS.org:443' } });
  assert.equal(upperCase.status, 401);
  const local = await h.raw('/api/channels', { headers: { host: 'localhost:4545' } });
  assert.equal(local.status, 401);

  const foreign = await h.raw('/api/channels', { headers: { host: 'evil.example' } });
  assert.equal(foreign.status, 403);
  const lookalike = await h.raw('/api/channels', { headers: { host: 'youtubeiq.duckdns.org.evil.example' } });
  assert.equal(lookalike.status, 403);
});

test('without a public address, only localhost hosts are accepted, as on the laptop', async (t) => {
  const h = await startTestApp();
  t.after(h.close);
  assert.equal((await h.raw('/api/channels', { headers: { host: 'localhost:4545' } })).status, 200);
  assert.equal((await h.raw('/api/channels', { headers: { host: 'youtubeiq.duckdns.org' } })).status, 403);
});

test('server address settings: laptop defaults, values from .env, and a clear error for bad values', () => {
  assert.deepEqual(serverSettings({}), { host: '127.0.0.1', port: 4545, publicUrl: 'http://localhost:4545' });
  assert.deepEqual(serverSettings({ PORT: '8080' }), { host: '127.0.0.1', port: 8080, publicUrl: 'http://localhost:8080' });
  assert.deepEqual(
    serverSettings({ HOST: '127.0.0.1', PORT: '4545', PUBLIC_URL: 'https://youtubeiq.duckdns.org/' }),
    { host: '127.0.0.1', port: 4545, publicUrl: 'https://youtubeiq.duckdns.org' },
  );
  assert.throws(() => serverSettings({ PORT: 'abc' }), (err: Error) => err instanceof ConfigError && /PORT/.test(err.message));
  assert.throws(() => serverSettings({ PORT: '70000' }), (err: Error) => err instanceof ConfigError && /PORT/.test(err.message));
  assert.throws(() => serverSettings({ PUBLIC_URL: 'youtubeiq.duckdns.org' }), (err: Error) => err instanceof ConfigError && /PUBLIC_URL/.test(err.message));
  assert.throws(() => serverSettings({ PUBLIC_URL: 'ftp://youtubeiq.duckdns.org' }), (err: Error) => err instanceof ConfigError && /PUBLIC_URL/.test(err.message));
});

test('a bad PUBLIC_URL stops the app with a message naming it', () => {
  assert.throws(() => createApp({ env: { ...TEST_ENV, PUBLIC_URL: 'not a url' }, dbPath: ':memory:', now: () => new Date(), fetch: globalThis.fetch }),
    (err: Error) => err instanceof ConfigError && /PUBLIC_URL/.test(err.message));
});
