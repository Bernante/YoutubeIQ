import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { startPostgresServer, startTestApp, tempDir } from './harness.ts';
import { AUTH_ENV, fakeGoogle, sessionCookie, signIn } from './fake-google.ts';
import { appClient, CLAUDE } from './mcp-client.ts';

const SITE = 'https://yiq.example', MINUTE = 60_000, HOUR = 60 * MINUTE, DAY = 24 * HOUR;

async function site(t: TestContext, opts: { env?: object; dataDir?: string; webRoot?: string } = {}) {
  const who = { email: 'owner@gmail.com' };
  const h = await startTestApp({ ...opts, env: { ...AUTH_ENV, ...opts.env }, fixtures: fakeGoogle(who) });
  t.after(h.close);
  const as = async (email: string) => { who.email = email; return sessionCookie(await signIn(h))!; };
  const mine = async (cookie: string) => JSON.parse(await (await h.raw('/api/apps', { headers: { cookie } })).text());
  const works = async (token: string) => (await appClient(h).rpc(token, 'ping')).status;
  return { h, who, as, mine, works };
}

test('without a token /mcp says where to sign in, and from there an app finds everything it needs', async (t) => {
  const { h } = await site(t);
  for (const method of ['GET', 'POST', 'DELETE']) {
    const res = await h.raw('/mcp', { method, headers: { 'content-type': 'application/json' } });
    assert.equal(res.status, 401, method);
    assert.equal(res.headers.get('www-authenticate'), `Bearer resource_metadata="${SITE}/.well-known/oauth-protected-resource/mcp", scope="read"`);
  }
  for (const path of ['/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-protected-resource']) {
    const about = JSON.parse(await (await h.raw(path)).text());
    assert.deepEqual([about.resource, about.authorization_servers, about.scopes_supported], [SITE + '/mcp', [SITE], ['read']]);
  }
  const server = JSON.parse(await (await h.raw('/.well-known/oauth-authorization-server')).text());
  assert.deepEqual([server.issuer, server.authorization_endpoint, server.token_endpoint, server.registration_endpoint], [SITE, SITE + '/oauth/authorize', SITE + '/oauth/token', SITE + '/oauth/register']);
  assert.deepEqual([server.code_challenge_methods_supported, server.token_endpoint_auth_methods_supported, server.authorization_response_iss_parameter_supported], [['S256'], ['none'], true]);
  assert.equal((await h.raw('/.well-known/oauth-nothing')).status, 404);
  assert.equal((await h.raw('/mcp', { headers: { host: 'evil.example' } })).status, 403);
});

test('Vercel sends all of these addresses to our server', () => {
  const { src, dest } = JSON.parse(readFileSync('vercel.json', 'utf8')).routes[1];
  assert.equal(dest, '/api/index');
  for (const path of ['/mcp', '/oauth/token', '/.well-known/oauth-protected-resource/mcp', '/.well-known/oauth-authorization-server']) assert.match(path, new RegExp(`^${src}$`), path);
  for (const path of ['/mcpx', '/assets/a.js', '/.well-known/acme-challenge/x']) assert.doesNotMatch(path, new RegExp(`^${src}$`), path);
});

test('an app signs in through youtubeIQ: the person sees who asks and says yes, and the app gets tokens that work', async (t) => {
  const { h, as, mine } = await site(t), cookie = await as('owner@gmail.com'), app = appClient(h, { cookie });
  const { status, body } = await app.register();
  assert.equal(status, 201);
  assert.deepEqual([body.redirect_uris, body.token_endpoint_auth_method, 'client_secret' in body], [[CLAUDE], 'none', false]);

  const page = await app.ask(app.question(body.client_id)), html = await page.text();
  assert.equal(page.status, 200);
  assert.match(html, /Let Claude read your youtubeIQ\?/);
  assert.match(html, /owner@gmail\.com/);
  assert.match(html, /<dd>claude\.ai<\/dd>/);
  assert.match(html, /Only allow this if you started it yourself just now in Claude\. If somebody sent you a link/);
  assert.match(page.headers.get('content-security-policy')!, /frame-ancestors 'none'/);
  assert.equal(page.headers.get('cache-control'), 'no-store');
  assert.deepEqual((await mine(cookie)).apps, [], 'looking at the page allows nothing');

  const { status: sent, back } = await app.click(html);
  assert.equal(sent, 302);
  assert.equal(back!.origin + back!.pathname, CLAUDE);
  assert.deepEqual([back!.searchParams.get('state'), back!.searchParams.get('iss')], ['st-1', SITE]);
  const tokens = await app.swap(body.client_id, back!.searchParams.get('code')!);
  assert.equal(tokens.status, 200);
  assert.deepEqual([tokens.body.token_type, tokens.body.expires_in], ['Bearer', 3600]);
  assert.equal((await app.rpc(tokens.body.access_token, 'tools/list')).status, 200);
  assert.deepEqual(await mine(cookie), { address: SITE + '/mcp', apps: [{ id: 1, app: 'Claude', connectedAt: '2026-12-18T12:00:00.000Z', usedAt: '2026-12-18T12:00:00.000Z' }] });

  const kept = JSON.stringify([await h.app.store.all('SELECT * FROM app_tokens'), await h.app.store.all('SELECT * FROM app_access')]);
  for (const secret of [tokens.body.access_token, tokens.body.refresh_token, back!.searchParams.get('code')!]) assert.ok(!kept.includes(secret), 'only hashes are stored');
});

test('somebody who is not signed in signs in first and then comes back to the question', async (t) => {
  const webRoot = tempDir('yiq-web-');
  mkdirSync(webRoot, { recursive: true });
  writeFileSync(join(webRoot, 'index.html'), 'the app');
  const { h, as } = await site(t, { webRoot }), app = appClient(h), id = (await app.register()).body.client_id;
  const away = await app.ask(app.question(id));
  assert.deepEqual([away.status, away.headers.get('location')], [302, '/']);
  const waiting = away.setCookies[0];
  assert.match(waiting, /^yiq_app=[\w-]+; Path=\/; Max-Age=600; HttpOnly; Secure; SameSite=Lax$/);
  assert.match(await (await h.raw('/', { headers: { cookie: waiting.split(';')[0] } })).text(), /Welcome to youtubeIQ/);

  const session = await as('member@gmail.com'), cookie = `${session}; ${waiting.split(';')[0]}`, back = await h.raw('/', { headers: { cookie } });
  assert.equal(back.status, 302);
  assert.match(back.headers.get('location')!, /^\/oauth\/authorize\?/);
  assert.ok(back.setCookies.some((c) => c.startsWith('yiq_app=;')), 'only once');
  assert.match(await (await h.raw(back.headers.get('location')!, { headers: { cookie: session } })).text(), /Let Claude read your youtubeIQ\?[\s\S]*member@gmail\.com/);
  const odd = Buffer.from('//evil.example').toString('base64url');
  assert.match((await h.raw('/', { headers: { cookie: `${session}; yiq_app=${odd}` } })).headers.get('location')!, /^\/oauth\/authorize\?/, 'it leads nowhere else');
});

test('an app can only register the return addresses of Claude, ChatGPT and programs on this computer', async (t) => {
  const { h } = await site(t), app = appClient(h);
  for (const good of [CLAUDE, 'https://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/connector/oauth/abc_1-2', 'http://localhost/callback', 'http://127.0.0.1:43111/callback/x1', 'http://localhost:7777/oauth/callback']) {
    assert.equal((await app.register([good])).status, 201, good);
  }
  for (const bad of ['https://evil.example/cb', 'https://claude.ai.evil.example/api/mcp/auth_callback', 'https://claude.ai@evil.example/api/mcp/auth_callback', 'https://claude.ai/api/mcp/auth_callback/../../../x', CLAUDE + '?next=https://evil.example', CLAUDE + '#x', CLAUDE + '#',
    'http://claude.ai/api/mcp/auth_callback', 'https://chatgpt.com/connector/oauth/a/b', 'http://localhost.evil.example/cb', 'http://localhost@evil.example/cb', 'http://192.168.1.5/cb', 'https://localhost/cb', 'javascript:alert(1)', 'claude://x', '', 7]) {
    const { status, body } = await app.register([bad]);
    assert.deepEqual([status, body.error], [400, 'invalid_redirect_uri'], String(bad));
  }
  assert.equal((await app.register([CLAUDE, 'https://evil.example/cb'])).status, 400, 'one wrong address is enough');
  for (const none of [[], undefined, 'x', Array(6).fill(CLAUDE)]) assert.equal((await app.register(none === undefined ? null : none)).status, 400);
  assert.equal((await h.raw('/oauth/register', { method: 'POST', body: 'no json' })).status, 400);
  for (const name of ['a'.repeat(59) + ' long name', '𝒜'.repeat(70), '', '<<>>']) {
    const named = appClient(h, { name });
    assert.equal((await named.ask(named.question((await named.register()).body.client_id))).status, 302, 'its ID is known again: on to the sign-in');
  }
});

test('a wrong return address or an unknown app is refused on our own page: nothing is sent anywhere', async (t) => {
  const { h, as } = await site(t), app = appClient(h, { cookie: await as('owner@gmail.com') }), id = (await app.register()).body.client_id;
  const forged = Buffer.from(JSON.stringify(['Claude', 'https://evil.example/cb'])).toString('base64url');
  const cases: [string, Record<string, string>][] = [
    [id, { redirect_uri: 'https://evil.example/cb' }], [id, { redirect_uri: CLAUDE + '/' }], [id, { redirect_uri: CLAUDE + '?a=1' }], [id, { redirect_uri: '' }],
    [id, { redirect_uri: 'https://chatgpt.com/connector_platform_oauth_redirect' }], [id, { redirect_uri: 'http://localhost/callback' }], ['nobody', {}], [forged, { redirect_uri: 'https://evil.example/cb' }], ['', {}],
  ];
  for (const [client, extra] of cases) {
    const res = await app.ask(app.question(client, extra));
    assert.deepEqual([res.status, res.headers.get('location')], [400, null], JSON.stringify(extra));
  }
  // The page was right, but the address is changed before the click.
  const html = await (await app.ask(app.question(id))).text(), claude = CLAUDE.replace(/[&<>"']/g, '');
  const changed = await app.click(html.replace(`name="redirect_uri" value="${claude}"`, 'name="redirect_uri" value="https://evil.example/cb"'));
  assert.deepEqual([changed.status, changed.back], [400, null]);
});

test('a program on this computer may use any free port, and the page warns that its name is only what it says', async (t) => {
  const { h, as, mine } = await site(t), cookie = await as('owner@gmail.com'), app = appClient(h, { cookie, to: 'http://127.0.0.1/callback', name: 'Codex <b>' }), id = (await app.register()).body.client_id;
  const at = (redirect_uri: string) => app.ask(app.question(id, { redirect_uri }));
  const html = await (await at('http://127.0.0.1:51234/callback')).text();
  assert.match(html, /It calls itself “Codex b”/);
  assert.match(html, /127\.0\.0\.1:51234, a program on this computer/);
  for (const other of ['http://localhost:51234/callback', 'http://127.0.0.1:51234/other', 'https://127.0.0.1:51234/callback']) assert.equal((await at(other)).status, 400, other);
  const { back } = await app.click(html);
  assert.equal(back!.origin, 'http://127.0.0.1:51234');
  assert.equal((await app.swap(id, back!.searchParams.get('code')!, { redirect_uri: 'http://127.0.0.1:51234/callback' })).status, 200);
  assert.equal((await mine(cookie)).apps[0].app, 'Codex b');
});

test('without PKCE, for another server, or in another way, the app is told no', async (t) => {
  const { h, as } = await site(t), app = appClient(h, { cookie: await as('owner@gmail.com') }), id = (await app.register()).body.client_id;
  for (const [extra, error] of [[{ code_challenge: '' }, 'invalid_request'], [{ code_challenge_method: 'plain' }, 'invalid_request'], [{ resource: 'https://other.example/mcp' }, 'invalid_target'], [{ response_type: 'token' }, 'unsupported_response_type']] as const) {
    const res = await app.ask(app.question(id, extra)), back = new URL(res.headers.get('location')!);
    assert.deepEqual([back.origin + back.pathname, back.searchParams.get('error'), back.searchParams.get('state'), back.searchParams.get('iss'), back.searchParams.get('code')], [CLAUDE, error, 'st-1', SITE, null]);
  }
});

test('only a click on our own page counts, for the account that saw it; Cancel gives nothing', async (t) => {
  const { h, as, mine } = await site(t), cookie = await as('owner@gmail.com'), member = await as('member@gmail.com'), app = appClient(h, { cookie });
  const html = await (await app.ask(app.question((await app.register()).body.client_id))).text();
  for (const headers of [{ origin: 'https://evil.example' }, { origin: 'null' }, { cookie: '' }, { cookie: member }] as Record<string, string>[]) {
    const { status, back } = await app.click(html, 'yes', headers);
    assert.deepEqual([status, back], [400, null], JSON.stringify(headers));
  }
  const { back } = await app.click(html, 'no');
  assert.deepEqual([back!.searchParams.get('error'), back!.searchParams.get('code')], ['access_denied', null]);
  assert.equal((await h.app.store.all('SELECT * FROM app_access')).length, 0);
  assert.deepEqual((await mine(cookie)).apps, []);
});

test('a code works once, for 2 minutes, for the app that asked and can prove it', async (t) => {
  const { h, as, works } = await site(t), app = appClient(h, { cookie: await as('owner@gmail.com') });
  const other = (await appClient(h, { name: 'Other' }).register()).body.client_id;
  const { id, code } = await app.code();
  for (const [client, extra] of [[id, { code_verifier: 'x'.repeat(43) }], [id, { code_verifier: '' }], [id, { redirect_uri: CLAUDE + '/' }], [other, {}], [id, { code: 'nothing' }]] as const) {
    assert.deepEqual(await app.swap(client, code, extra), { status: 400, body: { error: 'invalid_grant' } }, JSON.stringify(extra));
  }
  assert.deepEqual((await app.swap(id, code, { resource: 'https://other.example/mcp' })).body, { error: 'invalid_target' });
  assert.deepEqual((await app.swap(id, code, { grant_type: 'password' })).body, { error: 'unsupported_grant_type' });
  const { body } = await app.swap(id, code);
  assert.equal(await works(body.access_token), 200);
  assert.deepEqual((await app.swap(id, code)).body, { error: 'invalid_grant' });
  assert.equal(await works(body.access_token), 401, 'a code used twice was copied: the access ends');

  const late = await app.code();
  h.clock.advance(2 * MINUTE);
  assert.deepEqual((await app.swap(late.id, late.code)).body, { error: 'invalid_grant' });
  assert.equal((await h.raw('/oauth/token', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 415);
});

test('no token, a wrong one, an old one or the wrong kind reads nothing', async (t) => {
  const { h, as, works } = await site(t), cookie = await as('owner@gmail.com'), app = appClient(h, { cookie }), { id, access, refresh } = await app.connect();
  assert.equal(await works(access), 200);
  for (const wrong of ['x'.repeat(43), access.slice(0, -1), refresh, cookie.split('=')[1]]) {
    const res = await app.raw(wrong, { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'my_videos' } });
    assert.equal(res.status, 401);
    assert.match(res.headers.get('www-authenticate')!, /error="invalid_token"/);
  }
  assert.equal((await h.raw('/mcp', { method: 'POST', headers: { cookie, 'content-type': 'application/json' }, body: '{}' })).status, 401, 'a session is no token');
  assert.equal((await h.raw('/mcp?access_token=' + access, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' })).status, 401, 'never in the address');
  assert.equal((await h.raw('/api/channels', { headers: { authorization: 'Bearer ' + access } })).status, 401, 'and a token opens nothing but /mcp');
  h.clock.advance(HOUR);
  assert.equal(await works(access), 401);
  assert.equal(await works((await app.refresh(id, refresh)).body.access_token), 200);
});

test('a refresh token works once; asked again at once is a lost answer, later it was copied and everything ends', async (t) => {
  const { h, as, works } = await site(t), app = appClient(h, { cookie: await as('owner@gmail.com') }), { id, refresh } = await app.connect();
  const other = (await appClient(h, { name: 'Other' }).register()).body.client_id;
  assert.deepEqual((await app.refresh(other, refresh)).body, { error: 'invalid_grant' });
  const second = (await app.refresh(id, refresh)).body;
  h.clock.advance(MINUTE / 2);
  const again = (await app.refresh(id, refresh)).body;
  assert.equal(await works(again.access_token), 200);
  h.clock.advance(MINUTE);
  assert.deepEqual((await app.refresh(id, refresh)).body, { error: 'invalid_grant' });
  for (const token of [second.access_token, again.access_token]) assert.equal(await works(token), 401);
  assert.deepEqual((await app.refresh(id, again.refresh_token)).body, { error: 'invalid_grant' });

  const unused = await app.connect();
  h.clock.advance(30 * DAY);
  assert.deepEqual((await app.refresh(unused.id, unused.refresh)).body, { error: 'invalid_grant' });
});

test('each account sees and removes only its own apps, and a removed one stops at once', async (t) => {
  const { h, as, mine, works } = await site(t), owner = await as('owner@gmail.com'), member = await as('member@gmail.com');
  const one = await appClient(h, { cookie: owner }).connect(), two = await appClient(h, { cookie: member }).connect();
  const [{ id }] = (await mine(owner)).apps;
  assert.equal((await mine(member)).apps.length, 1);
  assert.notEqual((await mine(member)).apps[0].id, id);
  const remove = async (cookie: string) => (await h.raw('/api/apps/' + id, { method: 'DELETE', headers: { cookie } })).status;
  assert.equal(await remove(member), 404);
  assert.equal(await works(one.access), 200);
  assert.equal(await remove(owner), 204);
  assert.equal(await works(one.access), 401);
  assert.deepEqual((await appClient(h).refresh(one.id, one.refresh)).body, { error: 'invalid_grant' });
  assert.deepEqual((await mine(owner)).apps, []);
  assert.equal(await works(two.access), 200);
  assert.equal((await h.raw('/api/apps')).status, 401);

  assert.equal((await appClient(h).post('/oauth/revoke', { client_id: two.id, token: two.refresh })).status, 200);
  assert.equal(await works(two.access), 401, 'an app can sign itself out');
  assert.equal((await appClient(h).post('/oauth/revoke', { token: 'nothing' })).status, 200);
});

test('somebody taken off the list loses the access of their apps too, for good', async (t) => {
  const dataDir = join(tempDir('yiq-apps-'), 'pglite');
  const first = await startTestApp({ env: AUTH_ENV, dataDir, fixtures: fakeGoogle({ email: 'second@gmail.com' }) });
  const { access } = await appClient(first, { cookie: sessionCookie(await signIn(first))! }).connect();
  await first.close();
  const { works, h } = await site(t, { dataDir, env: { ALLOWED_EMAILS: 'member@gmail.com' } });
  assert.equal(await works(access), 401);
  assert.equal((await h.app.store.all('SELECT * FROM app_access')).length, 0);
});

test('the whole sign-in works over the network database too, as live', async (t) => {
  const pg = await startPostgresServer();
  t.after(pg.close);
  const { h, as, works } = await site(t, { env: { DATABASE_URL: pg.url } });
  const app = appClient(h, { cookie: await as('owner@gmail.com') }), { id, access, refresh } = await app.connect();
  assert.equal(await works(access), 200);
  const next = (await app.refresh(id, refresh)).body;
  assert.equal(await works(next.access_token), 200);
  await app.post('/oauth/revoke', { client_id: id, token: next.access_token });
  assert.equal(await works(next.access_token), 401);
});
