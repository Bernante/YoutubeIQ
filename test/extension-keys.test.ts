import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startTestApp, tempDir } from './harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';

const MINUTE = 60_000, DAY = 24 * 60 * MINUTE;
const VERIFIER = 'v'.repeat(43), sha = (text: string) => createHash('sha256').update(text).digest('base64url');
const WINDOWS = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36';

async function site(t: TestContext, opts: { env?: object; dataDir?: string } = {}) {
  const who = { email: 'owner@gmail.com' };
  const h = await startTestApp({ ...opts, env: { ...AUTH_ENV, ...opts.env }, fixtures: fakeGoogle(who) });
  t.after(h.close);
  const ask = async (method: string, path: string, headers: Record<string, string> = {}, body?: unknown) => {
    const res = await h.raw(path, { method, headers: { ...(body === undefined ? {} : { 'content-type': 'application/json' }), 'user-agent': WINDOWS, ...headers }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await res.text();
    return { status: res.status, headers: res.headers, body: text ? JSON.parse(text) : null };
  };
  const as = async (email: string) => { who.email = email; return { cookie: sessionCookie(await signIn(h))! }; };
  const begin = (session: Record<string, string>, challenge: unknown = sha(VERIFIER)) => ask('POST', '/api/extension/connect', session, { challenge });
  const finish = (code: unknown, verifier: unknown = VERIFIER) => ask('POST', '/api/extension/key', {}, { code, verifier });
  const connect = async (session: Record<string, string>) => (await finish((await begin(session)).body.code)).body.key as string;
  const me = (key: string) => ask('GET', '/api/extension/me', { authorization: `Bearer ${key}` });
  const list = async (session: Record<string, string>) => (await ask('GET', '/api/extension', session)).body;
  return { h, ask, as, begin, finish, connect, me, list };
}

test('one click while signed in gives the extension a key of its own that says whose it is', async (t) => {
  const { h, as, begin, finish, me, list } = await site(t), owner = await as('owner@gmail.com');
  const { status, body: { code } } = await begin(owner);
  assert.equal(status, 201);
  assert.deepEqual((await list(owner)).keys, [], 'not connected before the extension has its key');
  const { status: made, headers, body: { key } } = await finish(code);
  assert.deepEqual([made, headers.get('cache-control')], [201, 'no-store']);
  const answer = await me(key);
  assert.equal(answer.status, 200);
  assert.deepEqual([answer.body.email, answer.body.channel.handle], ['owner@gmail.com', '@agentdesk']);
  assert.match(answer.body.version, /^\d+(\.\d+){1,3}$/);
  assert.deepEqual(await list(owner), { version: answer.body.version, keys: [{ id: 1, browser: 'Chrome on Windows', connectedAt: '2026-12-18T12:00:00.000Z', usedAt: '2026-12-18T12:00:00.000Z' }], badges: { used: 0, limit: 2000, resetsAt: '2026-12-19T08:00:00.000Z' } });
  const kept = JSON.stringify(await h.app.store.all('SELECT * FROM extension_keys'));
  for (const secret of [code, key, VERIFIER]) assert.ok(!kept.includes(secret), 'only hashes are stored');
});

test('only somebody signed in can start it, and only the extension that began gets the key, once and within 2 minutes', async (t) => {
  const { h, as, begin, finish } = await site(t), owner = await as('owner@gmail.com');
  assert.equal((await begin({})).status, 401);
  for (const wrong of [undefined, '', 'short', 'x'.repeat(44), 7, null]) assert.equal((await begin(owner, wrong ?? null)).status, 400, String(wrong));
  const { code } = (await begin(owner)).body;
  for (const [c, v] of [[code, 'w'.repeat(43)], [code, ''], [code, 7], ['x'.repeat(43), VERIFIER], ['', VERIFIER], [null, null], [sha(VERIFIER), VERIFIER]]) assert.equal((await finish(c, v)).status, 400);
  assert.equal((await finish(code)).status, 201, 'somebody else trying does not end it');
  assert.equal((await finish(code)).status, 400, 'only once');
  const late = (await begin(owner)).body.code;
  h.clock.advance(2 * MINUTE);
  assert.equal((await finish(late)).status, 400);
});

test('no key, a wrong one and a removed one open nothing, and removing works at once', async (t) => {
  const { ask, as, connect, me, list } = await site(t), owner = await as('owner@gmail.com'), member = await as('member@gmail.com');
  const key = await connect(owner), other = await connect(member);
  assert.equal((await ask('GET', '/api/extension/me')).status, 401);
  for (const authorization of ['', 'Bearer', 'Bearer ', 'Bearer wrong', `Basic ${key}`, key, `Bearer ${key}x`]) {
    assert.equal((await ask('GET', '/api/extension/me', { authorization })).status, 401, authorization);
    assert.equal((await ask('GET', '/api/extension/me', { authorization, ...owner })).status, 401, 'my sign-in does not help a wrong key');
  }
  const { id } = (await list(owner)).keys[0];
  assert.equal((await ask('DELETE', '/api/extension/keys/' + id)).status, 401);
  assert.equal((await ask('DELETE', '/api/extension/keys/' + id, member)).status, 404, "another account's");
  assert.equal((await me(key)).status, 200);
  assert.equal((await ask('DELETE', '/api/extension/keys/' + id, owner)).status, 204);
  assert.equal((await me(key)).status, 401);
  assert.deepEqual((await list(owner)).keys, []);
  assert.equal((await me(other)).body.email, 'member@gmail.com');
});

test('a key opens only what the extension uses: not the rest of youtubeIQ, not the keys, not /mcp', async (t) => {
  const { ask, as, connect, begin } = await site(t), owner = await as('owner@gmail.com');
  const key = await connect(owner), authorization = `Bearer ${key}`;
  for (const [method, path] of [['GET', '/api/me'], ['GET', '/api/team'], ['GET', '/api/drafts'], ['GET', '/api/apps'], ['GET', '/api/extension'], ['DELETE', '/api/extension/keys/1'], ['DELETE', '/api/analytics/connection'], ['POST', '/api/extension/connect'], ['POST', '/api/channels'], ['GET', '/api/extension/me/'], ['POST', '/api/extension/me']]) {
    const body = method === 'POST' ? {} : undefined;
    assert.equal((await ask(method, path, { authorization }, body)).status, 403, `${method} ${path}`);
    assert.equal((await ask(method, path, { authorization, ...owner }, body)).status, 403, 'also with my sign-in next to it');
  }
  assert.equal((await ask('POST', '/mcp', { authorization }, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, 401);
  assert.equal((await ask('GET', '/api/extension/me', { authorization, host: 'evil.example' })).status, 403);
  assert.equal((await begin(owner)).status, 201);
});

test('no website can use these addresses: the browser gets no permission for another origin', async (t) => {
  const { h } = await site(t);
  for (const origin of ['https://www.youtube.com', 'https://evil.example', 'chrome-extension://abc']) {
    const res = await h.raw('/api/extension/key', { method: 'OPTIONS', headers: { origin, 'access-control-request-method': 'POST' } });
    assert.ok(res.status >= 400);
    assert.equal(res.headers.get('access-control-allow-origin'), null);
  }
  assert.equal((await h.raw('/api/extension/key', { method: 'POST', headers: { 'content-type': 'text/plain' }, body: '{}' })).status, 415);
});

test('each account gets its own channel, and an account keeps at most 20 keys', async (t) => {
  const { h, as, connect, me, list } = await site(t), owner = await as('owner@gmail.com'), member = await as('member@gmail.com');
  await h.app.store.run('UPDATE accounts SET channel_id = $1, handle = $2 WHERE email = $3', ['UC' + 'm'.repeat(22), '@member', 'member@gmail.com']);
  const mine = await connect(owner), theirs = await connect(member);
  assert.deepEqual([(await me(mine)).body.channel.handle, (await me(theirs)).body.channel.handle], ['@agentdesk', '@member']);
  for (let i = 0; i < 20; i++) await connect(member);
  assert.deepEqual([(await list(member)).keys.length, (await me(theirs)).status, (await me(mine)).status], [20, 401, 200]);
});

test('the extension can sign itself out', async (t) => {
  const { ask, as, connect, me, list } = await site(t), owner = await as('owner@gmail.com');
  const key = await connect(owner), second = await connect(owner);
  assert.equal((await ask('DELETE', '/api/extension/key', { authorization: `Bearer ${key}` })).status, 204);
  assert.equal((await me(key)).status, 401);
  assert.equal((await me(second)).status, 200, 'only itself');
  assert.equal((await list(owner)).keys.length, 1);
});

test('a key ends when it is not used for 90 days, and every use starts them again', async (t) => {
  const { h, as, connect, me, list } = await site(t), owner = await as('owner@gmail.com'), key = await connect(owner);
  h.clock.advance(80 * DAY);
  assert.equal((await me(key)).status, 200);
  h.clock.advance(80 * DAY);
  assert.equal((await me(key)).status, 200);
  h.clock.advance(90 * DAY);
  assert.equal((await me(key)).status, 401);
  assert.deepEqual((await list(await as('owner@gmail.com'))).keys, []);
});

test('somebody taken off the list loses the extension too, for good', async (t) => {
  const dataDir = join(tempDir('yiq-ext-'), 'pglite');
  const first = await startTestApp({ env: AUTH_ENV, dataDir, fixtures: fakeGoogle({ email: 'second@gmail.com' }) });
  const cookie = sessionCookie(await signIn(first))!, headers = { cookie, 'content-type': 'application/json' };
  const { code } = JSON.parse(await (await first.raw('/api/extension/connect', { method: 'POST', headers, body: JSON.stringify({ challenge: sha(VERIFIER) }) })).text());
  const { key } = JSON.parse(await (await first.raw('/api/extension/key', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, verifier: VERIFIER }) })).text());
  await first.close();
  const { me, h } = await site(t, { dataDir, env: { ALLOWED_EMAILS: 'member@gmail.com' } });
  assert.equal((await me(key)).status, 401);
  assert.equal((await h.app.store.all('SELECT * FROM extension_keys')).length, 0);
});

test('where youtubeIQ runs without a sign-in, the extension connects the same way', async (t) => {
  const h = await startTestApp();
  t.after(h.close);
  const { code } = (await h.send('POST', '/api/extension/connect', { challenge: sha(VERIFIER) })).body;
  const { key } = (await h.send('POST', '/api/extension/key', { code, verifier: VERIFIER })).body;
  const res = await h.raw('/api/extension/me', { headers: { authorization: `Bearer ${key}` } });
  assert.equal(JSON.parse(await res.text()).email, null);
});
